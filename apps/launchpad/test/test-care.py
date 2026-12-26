"""Run in a disposable Linux container. All system operations use fixtures."""
import importlib.util, json, tarfile, tempfile, time, io, os
from pathlib import Path

spec = importlib.util.spec_from_file_location("agent", Path(__file__).resolve().parents[1]/"server/vps-agent.py")
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    a.CARE_APPS = root/"apps"
    a.CARE_BACKUPS = root/"backups"
    a.CARE_BACKUPS.mkdir(mode=0o700)
    a.CARE_CONF = root/"policy"
    env = dict(name="production", domain="demo.example.org", hostPort=13000, branch="main")
    payload = dict(app="demo", repository="owner/demo", environment=env, appPort=3000, removeData=True, approved=int(time.time()))
    path = a.CARE_BACKUPS/("demo-production-"+"a"*36+".tar.gz")
    target = a.CARE_APPS/"demo/production"
    volume = root/"volumes/demo-production_pgdata/_data"
    nonce = ""
    settings = {k:"0" for k in a.CARE_SETTINGS}
    images = ["demo-production:"+str(i)*40+"-tag sha256:"+str(i)*64 for i in range(6)]
    def fake(*args):
        global nonce
        if args[0]=="sshd":
            return "permitrootlogin yes\nsecret hidden"
        if args[0]=="sysctl":
            if args[1]=="-n":
                return settings[args[2]]
            key,value=args[2].split("=")
            settings[key]=value
            return ""
        if args[:3]==("docker","volume","create"):
            nonce = args[-2].split("=")[1]
            volume.mkdir(parents=True)
        if args[:3]==("docker","volume","inspect"):
            return json.dumps([dict(Mountpoint=str(volume),Driver="local",Labels={"dimarak.restore":nonce,
              "com.docker.compose.project":"demo-production","com.docker.compose.volume":"pgdata"})])
        if args[:3]==("docker","image","ls"):
            return "\n".join(images)
        if args[1]=="ps" and args[-1].endswith("4"*64):
            return "busy"
        return ""
    a.care_run=fake
    def archive(bad=False):
        with tarfile.open(path,"w:gz") as tar:
            def add(name,data):
                item=tarfile.TarInfo(name)
                item.size=len(data)
                tar.addfile(item,io.BytesIO(data))
            add("plan.json",json.dumps(dict(app="demo",repository="owner/demo",appPort=3000,environments=[env])).encode())
            add("opt/apps/demo/production/.launchpad-owner",b"owner/demo\ndemo.example.org\n13000\n")
            add("opt/apps/demo/production/postgres.env",b"fixture")
            add("opt/apps/demo/production/compose.yml",b"ignored")
            if bad:
                add("../outside",b"bad")
            else:
                item=tarfile.TarInfo("var/lib/docker/volumes/demo-production_pgdata/_data")
                item.type=tarfile.DIRTYPE
                tar.addfile(item)
                add(item.name+"/row",b"fixture")
        path.chmod(0o600)
    archive(True)
    payload["file"]=a.care_backups()[0]
    assert not a.host_care("deleted-restore",payload)[0] and not target.exists()
    archive()
    assert not a.host_care("deleted-purge",payload)[0] and path.exists()
    payload["file"]=a.care_backups()[0]
    result=a.host_care("deleted-restore",payload)
    assert result[0], result
    assert (volume/"row").read_bytes()==b"fixture" and not (target/"compose.yml").exists()
    assert not a.host_care("deleted-restore",payload)[0]
    assert a.host_care("deleted-purge",payload)[0] and not path.exists()
    (target/"compose.yml").write_text(images[3].split()[0])
    assert [x["ref"] for x in a.care_images([("demo","production","owner/demo")])]==[images[5].split()[0]]
    assert a.care_security()["ssh"]=={"permitrootlogin":"yes"}
    a.care_harden(list(settings))
    assert not a.care_security()["changes"] and len(a.CARE_CONF.read_text().splitlines())==3
    print("Archive, stale purge, offline data restore, conflict, deletion, image protection and kernel settings passed")
