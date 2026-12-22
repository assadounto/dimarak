"""Inspect names and fill gaps without sending server secrets to the client."""
import fcntl
import json
import os
from pathlib import Path
import re
import sys
import tempfile

LIMIT = 65536
HEADER = "# Launchpad server settings"
NAME = re.compile(r"[A-Z_][A-Z0-9_]*")


def read_values(text):
    found = {}
    for i, line in enumerate(text.splitlines()):
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = re.fullmatch(r"\s*(?:export\s+)?([a-zA-Z_][a-zA-Z_0-9]*)\s*=(.*)", line)
        if not match or match[1] in found:
            raise ValueError("Check malformed or duplicate settings at line " + str(i + 1))
        value = match[2].strip()
        if value.startswith(("'", '"')):
            quoted = re.fullmatch(r"""(['"])(.*?)\1\s*(?:#.*)?""", value)
            if not quoted:
                raise ValueError("Only single-line settings are supported.")
            value = quoted[2]
        else:
            value = re.split(r"\s+#", value)[0]
        found[match[1]] = (i, bool(value))
    return found


def inspect_file(env, names):
    if env.is_symlink() or (env.exists() and (not env.is_file() or env.stat().st_size > LIMIT)):
        raise ValueError("Expected a regular .env of at most 64 KiB.")
    text = env.read_text(encoding="utf-8-sig") if env.exists() else ""
    found = read_values(text)
    return text, found, {"exists": env.exists(), "present": [k for k in names if k in found and found[k][1]]}


def manage(env, policy, incoming=None):
    required = policy["keys"]
    names = required + policy.get("optional", [])
    if any(not NAME.fullmatch(k) or k.startswith(("DOCKER_", "COMPOSE_", "LD_")) for k in names):
        raise ValueError("Unsupported Compose variable name.")
    if incoming is None:
        return inspect_file(env, names)[2]
    if len(incoming) > LIMIT:
        raise ValueError("Settings exceed 64 KiB.")
    raw = incoming.decode().split("\n")
    if raw[0] != HEADER or raw[-1] != "":
        raise ValueError("Invalid settings format.")
    env.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (env.parent / "deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        text, found, status = inspect_file(env, names)
        lines = text.splitlines() if text else [HEADER]
        seen = set(status["present"])
        for line in raw[1:-1]:
            pair = re.fullmatch(r"([A-Z_][A-Z0-9_]*)='[^'\\\x00-\x1f\x7f]+'", line)
            if not pair or pair[1] not in names or pair[1] in seen:
                raise ValueError("Unexpected or already configured key. Recheck settings.")
            key = pair[1]
            seen.add(key)
            if key in found:
                lines[found[key][0]] = line
            else:
                lines.append(line)
        if set(required) - seen:
            raise ValueError("Missing required settings. Recheck the stack configuration.")
        data = ("\n".join(lines) + "\n").encode()
        if len(data) > LIMIT:
            raise ValueError("Merged settings exceed 64 KiB.")
        temp = tempfile.NamedTemporaryFile(dir=env.parent, delete=False)
        try:
            with temp:
                temp.write(data)
                temp.flush()
                os.fsync(temp.fileno())
            if status["exists"]:
                if env.is_symlink() or env.read_text(encoding="utf-8-sig") != text:
                    raise ValueError("Settings changed during the update. Retry.")
                os.replace(temp.name, env)
            else:
                os.link(temp.name, env)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    return inspect_file(env, names)[2]


if __name__ == "__main__":
    os.umask(0o077)
    config = json.loads(sys.stdin.buffer.readline(LIMIT))
    if not re.fullmatch(r"[a-z][a-z0-9-]{0,40}", config["name"]):
        raise ValueError("Invalid project name.")
    target = Path.home() / ".vps-launchpad" / "stacks" / config["name"] / ".env"
    try:
        print(json.dumps(manage(target, config, sys.stdin.buffer.read(LIMIT+1) if config["write"] else None)))
    except (OSError, ValueError) as error:
        sys.exit("Check your server settings. " + (str(error) if type(error) is ValueError else "Could not process the private .env."))
