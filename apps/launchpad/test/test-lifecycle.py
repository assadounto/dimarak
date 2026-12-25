"""Run only against a temporary tree with fake Docker, routes and volumes."""
from pathlib import Path
import subprocess, tempfile, os, tarfile, json, shutil
source = Path(__file__).resolve().parents[1]/"server"
with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    project = "demo-production"
    folder = root/"apps/demo/production"
    folder.mkdir(parents=True)
    volume = root/"volumes/demo-production_pgdata/_data"
    volume.mkdir(parents=True)
    (volume/"record").write_text("fixture")
    (folder/".launchpad-owner").write_text("owner/demo\ndemo.example.org\n13000\n")
    (folder/"compose.yml").write_text('      - "127.0.0.1:13000:3000"\n')
    (root/"route").write_text("demo.example.org {\n}\n")
    script = (source/"deploy-remote.sh").read_text().replace("# __LAUNCHPAD_DASHBOARD_LIFECYCLE__", (source/"dashboard-lifecycle.sh").read_text())
    for before, after in [("/opt/apps", "apps"),("/usr/local/lib/vps-launchpad","base"),("/run/lock/vps-launchpad.lock","lock"),("/var/backups/dimarak-projects","backups")]:
        script=script.replace(before,str(root/after))
    # Mock the commands inside the shell, never connect to the host daemon.
    prefix=r"""
ss(){ :; }
systemctl(){ :; }
prepare_proxy(){ site="$FIX/route"; }
write_proxy_config(){ [[ $FAIL != route ]]; }
tar(){ if [[ $FAIL == backup ]]; then return 1; fi; command tar "$@"; }
docker(){
  echo "$*" >> "$FIX/log"
  case "$*" in
    'compose '*config*) printf 'app\ndb\n';;
    'compose '*ps*) echo app;;
    'compose '*) :;;
    'image ls'*) echo demo-production:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa-test;;
    'image rm'*) touch "$FIX/image-removed";;
    'volume ls'*) echo demo-production_pgdata;;
    'volume inspect'*) echo "demo-production|pgdata|local|0|$FIX/volumes/demo-production_pgdata/_data";;
    'volume rm'*) touch "$FIX/removed";;
    'ps '*volume=*) if [[ $FAIL == shared ]]; then echo external; fi;;
    'ps '*) :;;
    *) exit 29;;
  esac
}
"""
    target=root/"deploy.sh"
    target.write_text(prefix+script)
    def run(action,proof="",fail="",erase=False,success=True):
        env=dict(os.environ,FIX=temp,FAIL=fail,LP_PLAN="{}",LP_REMOVE_DATA=str(int(erase)),
            LP_JOB="a"*36,LP_ACTION=action,LP_PROOF=proof,LAUNCHPAD_WEB_ROUTES="1")
        args=["bash",str(target),"demo","production","demo.example.org","13000","3000","owner/demo","0"*40,"","0","0","0","lifecycle"]
        result=subprocess.run(args,env=env,capture_output=True,text=True,check=False)
        assert (result.returncode==0)==success,(action,fail,result.stdout,result.stderr)
        if action=="preview" and success:return result.stdout.split("LP_PREVIEW ")[1].split()[0]
    run("preview",fail="shared",success=False)
    proof=run("preview")
    run("delete","0"*64,success=False)
    run("delete",proof,"backup",success=False)
    assert folder.exists() and (root/"route").exists() and "start app" in (root/"log").read_text()
    run("archive",proof,"route",success=False)
    assert (root/"route").exists()
    run("archive",proof)
    assert not (root/"route").exists() and folder.exists()
    run("unarchive")
    (root/"route").write_text("demo.example.org {\n}\n")
    run("delete",run("preview"))
    assert not folder.exists() and not (root/"removed").exists() and (root/"image-removed").exists()
    backup=next((root/"backups").glob("*.tar.gz"))
    with tarfile.open(backup) as archive:
        assert any(n.endswith("/record") for n in archive.getnames())
        assert any(n.endswith("/compose.yml") for n in archive.getnames())
        assert "plan.json" in archive.getnames()
    assert backup.stat().st_mode & 0o077==0
print("Isolated backup, recovery, shared volume, archive, restore and delete passed")
