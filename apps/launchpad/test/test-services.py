"""Validate generated service definitions without starting containers."""
import os
import subprocess
import json
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch
import importlib.util
from unittest.mock import MagicMock

if sys.platform == "win32":
    sys.modules["fcntl"] = MagicMock()
    sys.modules["pwd"] = MagicMock()
server = Path(__file__).resolve().parents[1] / "server"
spec = importlib.util.spec_from_file_location("agent", server / "vps-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
script = (server / "deploy-remote.sh").read_text()
generator = script.split("<<'WORKERS'\n")[1].split("\nWORKERS")[0]

def validate(file):
    return json.loads(subprocess.check_output(["docker", "compose", "-p", "lp-test", "-f", str(file), "config", "--format", "json"]))["services"]

with tempfile.TemporaryDirectory() as tmp:
    file = Path(tmp) / "compose.yml"
    for name in ["pocketbase", "directus"]:
        file.write_text(json.dumps(agent.template_config(name, 14500, "test-password")))
        assert validate(file)["main"]["ports"][0]["host_ip"] == "127.0.0.1"
    file.write_text("""services:
  app:
    image: example:latest
    ports:
      - "127.0.0.1:12345:3000"
    networks:
      default: {}
      proxy:
        aliases:
          - site
""")
    workers = [{"name":"queue","command":"node worker.js","minutes":0},
               {"name":"sync","command":"node sync.js","minutes":5}]
    with patch.dict(os.environ, LAUNCHPAD_WORKERS=json.dumps(workers)), patch.object(sys, "argv", ["-", str(file)]):
        exec(generator, {})
    with file.open("a") as out:
        out.write("networks:\n  proxy: {}\n")
    services = validate(file)
    assert services["job-queue"]["entrypoint"] == ["node","worker.js"]
    assert "sleep 300" in services["job-sync"]["entrypoint"][2]
    for key in ["job-queue","job-sync"]:
        assert "ports" not in services[key] and "proxy" not in services[key]["networks"]
print("Marketplace and worker Compose validation passed")
