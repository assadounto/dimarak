import io,tarfile,hashlib,os,runpy,tempfile,stat
from pathlib import Path
if os.name!='posix': raise SystemExit('Run this test on Linux')
unpack=runpy.run_path(str(Path(__file__).parent.parent / 'server' / 'team-stack.py'))['unpack']
os.umask(0o077)
payload=io.BytesIO()
with tarfile.open(fileobj=payload,mode='w:gz') as out:
    for path in ['compose.yaml','website/assets/fonts/font','emailpad/src/server.js','launchpad/web-public/index.html']:
        out.addfile(tarfile.TarInfo(path))
payload.seek(0)
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    unpack(payload,root,{'compose.yaml':hashlib.sha256(b'').hexdigest()})
    for p in [root,root/'website/assets',root/'website/assets/fonts',root/'emailpad/src',root/'launchpad/web-public']:
        print(p.name,oct(stat.S_IMODE(p.stat().st_mode)))
    assert stat.S_IMODE(root.stat().st_mode)==0o700
    assert all(stat.S_IMODE(x.stat().st_mode)==0o755 for x in root.rglob('*') if x.is_dir())
