import importlib.util
import tempfile
import json
import fcntl
from pathlib import Path
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("agent", Path(__file__).parents[1]/"server/vps-agent.py")
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
with tempfile.TemporaryDirectory() as tmp:
    agent.ROOT = agent.STACK_ROOT = Path(tmp)
    base = agent.ROOT / "demo"
    dest = base / "release.valid"
    dest.mkdir(parents=True)
    (base / "current").symlink_to(dest)
    (base / ".env").write_text("PRIVATE=not-in-reports")
    (dest / "compose.yaml").touch()
    config = {"stacks":["demo"]}
    job = {"id":"sample","operation":"stack-redeploy","payload":{"name":"demo","release":"release.valid"}}
    with patch.object(agent.subprocess,"run") as run:
        run.return_value.stdout = "api\trunning\tUp 2 hours (healthy)\ndb\trunning\tUp 1 hour (unhealthy)\n"
        assert not agent.execute(job, {})[0]
        assert not agent.execute(dict(job,payload={"name":"demo","release":"release.old"}),config)[0]
        with (base / "deploy.lock").open("a") as lock:
            fcntl.flock(lock,fcntl.LOCK_EX)
            assert not agent.execute(job,config)[0]
        run.assert_not_called()
        ok, report = agent.execute(job,config)
        assert ok and "not-in-reports" not in report
        assert [s["health"] for s in json.loads(report)[0]["services"]] == ["healthy","unhealthy"]
        assert run.call_count == 4
        assert "build" in run.call_args_list[1].args[0]
        assert "--wait" in run.call_args_list[2].args[0]
        (base / "current").unlink()
        (base / "current").symlink_to(agent.ROOT)
        assert not agent.execute(job,config)[0]
    print("Stack validation, release lock, health reporting and rebuild commands passed")
