"""Isolated agent replacement with a simulated service manager, no network."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("sync", Path(__file__).parents[1]/"server/sync-agent.py")
sync = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sync)
for healthy in (True, False):
    with TemporaryDirectory() as d:
        sync.ROOT = root = Path(d)
        sync.STATE = state = root / "state"
        state.mkdir()
        sync.LOCK = root / "test.lock"
        (root / "helper-config.json").write_text(json.dumps({"id":"local"}))
        files = {name:"# updated\n" for name in sync.FILES}
        digest = hashlib.sha256()
        for name, content in files.items():
            (root / name).write_text("# initial\n")
            digest.update(hashlib.sha256(content.encode()).digest())
        release = digest.hexdigest()
        actions = []
        def command(*args):
            actions.append(args[1])
            if args[1] == "start" and healthy:
                (state / ("ready-99999-"+release)).touch()
        def pid():
            return 99999 if "start" in actions else os.getpid()
        with patch.object(sync,"run",command), patch.object(sync,"pid",pid), patch.object(sync.time,"sleep"):
            try:
                sync.deploy({"files":files,"release":release,"id":"local"})
                assert healthy
            except SystemExit as e:
                assert not healthy and e.code == 44 and actions[-1] == "restart"
        for name in files:
            assert (root / name).read_text() == ("# updated\n" if healthy else "# initial\n")
        assert (root / "release").exists() == healthy
print("Successful sync and missing-heartbeat rollback passed")
