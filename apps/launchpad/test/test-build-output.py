from pathlib import Path
from unittest.mock import MagicMock, patch
import ast
import re
import json
import tempfile

# The complete VPS helper requires Linux. Run its output filter on any build host.
src = Path(__file__).resolve().parents[1] / "server" / "vps-agent.py"
tree = ast.parse(src.read_text(encoding="utf8"))
tree.body = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ("build_message", "build_events")]
exec(compile(tree, str(src), "exec"))
for line, expected in [
    ("#4 DONE 1s", "Build step 4 DONE 1s"),
    ("#6 1.234 ✓ Compiled successfully in 3.2s", "#6 ✓ Compiled successfully in 3.2s"),
    ("#7 2.001 added 23 packages, and audited 24 packages in 2s", "#7 added 23 packages, and audited 24 packages in 2s"),
    ("#8 1.121 Generating static pages using 4 workers (1/6)", "#8 Generating static pages using 4 workers (1/6)"),
    ("#8 2.134 private.ts: error TS2322: secret", "#8 TypeScript error TS2322"),
    ("#3 [build 3/4] RUN echo secret", "#3 RUN layer"),
    ("#4 ERROR: secret exit code: 1", "Build step 4 ERROR · exit code 1"),
    ("#4 DONE secret", None),
    ("#4 1.234 Compiled successfully SECRET=value", None),
    ("VPS_STAGE Updating HTTPS", "Updating HTTPS"),
    ("VPS_STAGE Updating HTTPS secret", None),
    ("#7 2.123 DATABASE_URL=postgres://private", None),
]:
    assert build_message(line) == expected, line
with tempfile.TemporaryDirectory() as folder:
    log = Path(folder) / "log"
    log.write_text("VPS_STAGE Building image\n#5 DONE 1s\nSECRET=value\nVPS_STAGE Updating HTTPS\n")
    stop = MagicMock()
    stop.wait.return_value = True
    with patch("builtins.print") as out:
        build_events(log, stop)
    assert len(out.call_args_list) == 3
    assert "Updating HTTPS" in str(out.call_args_list) and "SECRET" not in str(out.call_args_list)
print("Build output filter and final log flush passed")
