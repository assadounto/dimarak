"""Named owner operations. Only administrator-installed code runs on the host."""
import fcntl
import hashlib
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

ROUTER = Path(__file__).resolve().with_name("stack-router.py")
RESERVED = {".env", "stack-ingress.json", "stack-override.json", "stack-internal.caddy", "lp-router.py"}


def unpack(stream, dest, pins):
    total = 0
    seen = set()
    try:
        with tarfile.open(fileobj=stream, mode="r|gz") as archive:
            for i, entry in enumerate(archive):
                path = PurePosixPath(entry.name)
                if (i > 60000 or path.is_absolute() or ".." in path.parts or
                        str(path) in RESERVED or "\\" in entry.name or entry.size < 0):
                    raise ValueError("Invalid stack archive path or size.")
                if entry.isdir():
                    continue
                total += entry.size
                if not entry.isfile() or entry.issparse() or total > 1024**3:
                    raise ValueError("Unsupported or oversized stack archive.")
                target = dest / path
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open("xb") as out:
                    shutil.copyfileobj(archive.extractfile(entry), out)
                target.chmod(0o755 if entry.mode & 0o111 else 0o644)
                if str(path) in pins or path.name == "Caddyfile":
                    if hashlib.sha256(target.read_bytes()).hexdigest() != pins.get(str(path)):
                        raise ValueError("Stack configuration changed. Reopen Server Owner setup.")
                    seen.add(str(path))
    except tarfile.TarError as error:
        raise ValueError("Invalid release archive.") from error
    if "compose.yaml" not in seen or seen != set(pins):
        raise ValueError("Missing approved stack configuration.")
    # The owner helper runs with umask 077. Docker COPY preserves directory
    # modes, so non-root image users need traversal inside the build context.
    # Keep the private release root, its siblings and the server .env untouched.
    for directory, children, _ in os.walk(dest):
        for child in children:
            (Path(directory) / child).chmod(0o755)


def server_settings(env, policy, stream=None):
    import importlib.util
    spec = importlib.util.spec_from_file_location("stack_settings", ROUTER.with_name("stack-settings.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if stream is None:
        return module.manage(env, policy)
    raw = bytearray()
    while len(raw) <= module.LIMIT:
        chunk = stream.read(module.LIMIT + 1 - len(raw))
        if not chunk:
            break
        raw.extend(chunk)
    return module.manage(env, policy, raw)


def handle(operation, policy, stream):
    name = policy["name"]
    home = Path("/root")
    base = home / ".vps-launchpad" / "stacks" / name
    env = base / ".env"
    router = [sys.executable, "-I", str(ROUTER), name]

    def run(*args, cwd=home):
        subprocess.run(args, cwd=cwd, check=True, stdin=subprocess.DEVNULL,
                       env={"HOME": str(home), "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"})

    if operation == "stack-login":
        return {"verified": True}
    elif operation == "stack-inspect":
        run(*router, "inspect")
    elif operation == "stack-state":
        return server_settings(env, policy)
    elif operation == "stack-env":
        base.mkdir(mode=0o700, parents=True, exist_ok=True)
        return server_settings(env, policy, stream)
    elif operation in ("stack-deploy","stack-switch"):
        migration = operation == "stack-switch" and policy.get("switchAction") == "migrate"
        switch = operation == "stack-switch" and not migration
        if not env.is_file() or not env.stat().st_size:
            raise ValueError("Create server settings first.")
        with (base / "deploy.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            dest = Path(tempfile.mkdtemp(prefix="release.", dir=base))
            try:
                unpack(stream, dest, policy["pins"])
                if switch:
                    run(*router, "switch-check", policy["switchAction"], *policy["checks"], cwd=dest)
                else:
                    run(*router, "plan", cwd=dest)
                dc = ["docker", "compose", "--env-file", str(env), "-p", name, "-f", "compose.yaml"]
                if (dest / "stack-override.json").exists():
                    dc.extend(["-f", "stack-override.json"])
                run(*dc, "config", "-q", cwd=dest)
                run(*dc, "build", cwd=dest)
            except Exception:
                shutil.rmtree(dest)
                raise
            if switch:
                run(*router, "switch", policy["switchAction"], *policy["checks"], cwd=dest)
            else:
                run(*dc, "up", "-d", "--no-build", "--wait", "--wait-timeout", "300", cwd=dest)
                print("[4/4] Verify public HTTPS and activate proxy routes", flush=True)
                run(*router, "migrate" if migration else "apply", *policy["checks"], cwd=dest)
            link = base / (dest.name + "-link")
            link.symlink_to(dest)
            link.replace(base / "current")
            run(*dc, "ps", cwd=dest)
    else:
        raise ValueError("Unknown stack operation.")
    return 0
