"""Fixed SSH maintenance command. Only the Launchpad server supplies the files."""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path("/opt/dimarak-vps-agent")
STATE = Path("/var/lib/dimarak-vps-agent")
LOCK = Path("/run/lock/vps-launchpad.lock")
UNIT = "dimarak-vps-agent"
FILES = ("agent.py", "deploy.sh", "manage.sh", "backup.py")


def run(*args):
    return subprocess.check_output(args, text=True, timeout=20, stderr=subprocess.DEVNULL).strip()


def pid():
    run("systemctl", "is-active", UNIT)
    value = int(run("systemctl", "show", "-p", "MainPID", "--value", UNIT))
    if value < 2:
        raise RuntimeError("Inactive agent")
    return value


def deploy(data):
    os.umask(0o077)
    if ROOT.is_symlink() or ROOT.stat().st_uid != 0 or ROOT.stat().st_mode & 0o022:
        raise ValueError("Unexpected installation")
    if json.loads((ROOT / "helper-config.json").read_text())["id"] != data["id"]:
        sys.exit(42)
    files = data["files"]
    if set(files) != set(FILES):
        raise ValueError("Invalid bundle")
    digest = hashlib.sha256()
    for name in FILES:
        digest.update(hashlib.sha256(files[name].encode()).digest())
    if digest.hexdigest() != data["release"]:
        raise ValueError("Invalid checksum")
    lock = LOCK.open("a")
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        sys.exit(43)
    old = pid()
    with tempfile.TemporaryDirectory(dir=ROOT) as folder:
        stage = Path(folder)
        for name in FILES:
            current = ROOT / name
            if current.is_symlink() or not current.is_file() or current.stat().st_uid != 0:
                raise ValueError("Unexpected agent file")
            item = stage / name
            item.write_text(files[name])
            os.chmod(item, 0o644 if name == "agent.py" else 0o600)
            if name.endswith(".py"):
                compile(files[name], name, "exec")
            else:
                run("bash", "-n", str(item))
        marker = stage / "release"
        marker.write_text(data["release"])
        marker.chmod(0o644)
        if (STATE / "pending-result.json").exists() or Path(f"/proc/{old}/task/{old}/children").read_text().strip() or pid() != old:
            sys.exit(43)
        names = (*FILES, "release")
        backup = Path(tempfile.mkdtemp(prefix="update.", dir=ROOT))
        for name in names:
            if (ROOT / name).is_symlink():
                raise ValueError("Unexpected link")
            if (ROOT / name).exists():
                shutil.copy2(ROOT / name, backup / name)
        try:
            run("systemctl", "stop", UNIT)
            for name in names:
                (stage / name).replace(ROOT / name)
            run("systemctl", "start", UNIT)
            new = pid()
            if new == old:
                raise RuntimeError("Expected a new process")
            # The new process confirms a successful authenticated poll before activation.
            for _ in range(30):
                time.sleep(1)
                if pid() != new:
                    break
                if (STATE / f"ready-{new}-{data['release']}").is_file():
                    return
            raise RuntimeError("Heartbeat failed")
        except BaseException:
            for name in names:
                if (backup / name).exists():
                    shutil.copy2(backup / name, stage / name)
                    (stage / name).replace(ROOT / name)
                elif name == "release":
                    (ROOT / name).unlink(missing_ok=True)
            run("systemctl", "restart", UNIT)
            pid()
            sys.exit(44)


if __name__ == "__main__":
    deploy(json.load(sys.stdin))
