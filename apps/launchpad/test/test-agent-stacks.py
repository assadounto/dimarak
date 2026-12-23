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
    with patch.object(agent.subprocess,"run") as run, patch.object(agent,"service_inventory",return_value=[]), \
            patch.object(agent.subprocess,"check_output",return_value=""), patch.object(agent.shutil,"which",return_value=None):
        run.return_value.stdout = "api\trunning\tUp 2 hours (healthy)\ndb\trunning\tUp 1 hour (unhealthy)\n"
        assert not agent.execute(job, {})[0]
        assert not agent.execute(dict(job,payload={"name":"demo","release":"release.old"}),config)[0]
        with (base / "deploy.lock").open("a") as lock:
            fcntl.flock(lock,fcntl.LOCK_EX)
            assert not agent.execute(job,config)[0]
        run.assert_not_called()
        ok, report = agent.execute(job,config)
        assert ok and "not-in-reports" not in report
        assert [s["health"] for s in json.loads(report)["stacks"][0]["services"]] == ["healthy","unhealthy"]
        assert run.call_count == 4
        assert "build" in run.call_args_list[1].args[0]
        assert "--wait" in run.call_args_list[2].args[0]
        (base / "current").unlink()
        (base / "current").symlink_to(agent.ROOT)
        assert not agent.execute(job,config)[0]
    print("Stack validation, release lock, health reporting and rebuild commands passed")

cid = "a"*64
containers = cid + "|project-app|running|Up 1 hour|shop-production|app|127.0.0.1:9000->80/tcp\n" + "b"*64 + "|db|running|Up|shop-production|db|5432/tcp\n"
with patch.object(agent,"discover_projects",return_value=[{"app":"shop","environments":[{"name":"production"}]}]), \
        patch.object(agent.subprocess,"check_output",side_effect=[containers,"sshd.service loaded active running SSH\n"]):
    inventory=agent.service_inventory()
    assert [s["managed"] for s in inventory]==[True,False,False]
with tempfile.TemporaryDirectory() as tmp, patch.object(agent,"service_inventory",return_value=inventory), \
        patch.object(agent.subprocess,"run") as run, patch.object(agent,"open",side_effect=lambda *args: tempfile.TemporaryFile(dir=tmp)):
    assert not agent.service_action({"operation":"service-stop","payload":{"container":"b"*64}})
    assert not agent.service_action({"operation":"service-start","payload":{"container":cid}})
    run.assert_not_called()
    assert agent.service_action({"operation":"service-restart","payload":{"container":cid}})
    assert run.call_args.args[0]==["docker","restart",cid]
print("Service selection and protected infrastructure checks passed")

# Exercise a service-only replacement and failed health check without Docker.
import io, tarfile
with tempfile.TemporaryDirectory() as tmp:
    root=Path(tmp)
    base=root/"shop"
    dest=base/"release.old"
    dest.mkdir(parents=True)
    dockerfile=dest/"Dockerfile"
    dockerfile.write_text("FROM scratch")
    (base/".env").write_text("PRESERVE=1")
    svc={"name":"web","health":"healthy","state":"running","eligible":True,"container":"a"*64}
    previous="sha256:"+"b"*64
    candidate="sha256:"+"c"*64
    payload={"service":"web","container":svc["container"],"repository":"chris/shop","sha":"a"*40,"branch":"main"}
    def fetch(repo,sha,cfg,archive):
        assert not cfg.get("github")
        with tarfile.open(archive,"w:gz") as tar:
            for name in ("app.js",".env","stack-override.json"):
                entry=tarfile.TarInfo("source/"+name)
                entry.size=1
                tar.addfile(entry,io.BytesIO(b"x"))
        return sha
    def output(args,**kw):
        if "ps" in args:return svc["container"]
        if "{{json .Config.Volumes}}" in args:return "null"
        if "{{.Image}} {{.State.Health.Status}}" in args:return active[0]+" healthy"
        if ":pad-" in args[-1]:return candidate
        return previous
    def command(args,**kw):
        if args[1]=="build":
            tree=Path(args[-1])
            assert sorted(i.name for i in tree.iterdir())==["app.js"]
            assert kw["stdin"].read()==dockerfile.read_bytes()
        if args[1]=="tag" and args[-1]=="shop-web":active[0]=args[2]
        if "up" in args:
            assert args[-1]=="web" and "--no-deps" in args and "--no-build" in args
            if fail and active[0]==candidate:raise ValueError("startup")
        assert not set(args)&{"down","--volumes","--remove-orphans"}
    with patch.object(agent,"stack_report",return_value={"services":[svc]}),patch.object(agent,"current_release",return_value=(base,dest)),patch.object(agent,"stack_builds",return_value={"web":(dest,dockerfile,{},"shop-web")}),patch.object(agent,"github_source",side_effect=fetch),patch.object(agent.subprocess,"check_output",side_effect=output),patch.object(agent.subprocess,"run",side_effect=command):
        for fail in (True,False):
            active=[previous]
            try:
                agent.stack_switch(base,dest,payload,None)
                assert not fail
            except ValueError as err:
                assert fail and str(err)=="startup"
            assert active[0]==(previous if fail else candidate)
            assert (base/".env").read_text()=="PRESERVE=1"
    print("Isolated app builds, protected files and automatic image recovery passed")
