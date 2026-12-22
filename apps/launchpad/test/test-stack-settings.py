import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sys
import types

spec = importlib.util.spec_from_file_location("settings",Path(__file__).parent.parent / 'server' / "stack-settings.py")
settings = importlib.util.module_from_spec(spec)
if sys.platform == "win32":
    with patch.dict(sys.modules, {"fcntl": types.SimpleNamespace(LOCK_EX=1, LOCK_NB=2, flock=lambda *args:None)}):
        spec.loader.exec_module(settings)
else:
    spec.loader.exec_module(settings)


class SettingsTests(unittest.TestCase):
    def test_fill(self):
        with tempfile.TemporaryDirectory() as root:
            env = Path(root)/".env"
            policy = {"keys":["DB","PASS"],"optional":["REGION"]}
            env.write_text("# existing\nDB='keep'\nPASS=\nOTHER=outside\n")
            status = settings.manage(env, policy)
            self.assertEqual(status, {"exists":True, "present":["DB"]})
            for line in ["DB='replace'", "OTHER='x'", "PASS='x'\nPASS='y'", "REGION='now'"]:
                with self.assertRaises(ValueError):
                    settings.manage(env, policy, ("# Launchpad server settings\n"+line+"\n").encode())
            updated=settings.manage(env, policy, b"# Launchpad server settings\nPASS='abc'\n")
            self.assertEqual(updated["present"], ["DB","PASS"])
            self.assertEqual(env.read_text(),"# existing\nDB='keep'\nPASS='abc'\nOTHER=outside\n")

    def test_new(self):
        with tempfile.TemporaryDirectory() as root:
            env=Path(root)/".env"
            policy={"keys":["PASS"]}
            self.assertFalse(settings.manage(env,policy)["exists"])
            result=settings.manage(env,policy,b"# Launchpad server settings\nPASS='value'\n")
            self.assertEqual(result["present"],["PASS"])
            self.assertNotIn("value",str(result))


if __name__ == "__main__":
    unittest.main()
