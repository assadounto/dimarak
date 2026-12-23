"""Agent logic with no Docker, SSH, GitHub, or real service changes."""
import importlib.util
import json
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch, MagicMock
from pathlib import Path
if sys.platform == "win32":
    sys.modules["fcntl"] = MagicMock()
    sys.modules["pwd"] = MagicMock()
spec=importlib.util.spec_from_file_location('agent', Path(__file__).parents[1]/"server/vps-agent.py")
agent=importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)
for key in ("postgres","mysql","redis","mongo","n8n","wordpress"):
    data=agent.template_config(key,14500,"test-password")
    primary=data["services"]["main"]
    assert primary["ports"][0].startswith("127.0.0.1:14500:")
    assert primary["volumes"] and not primary.get("privileged")
    assert "test-password" not in str(primary.get("command"))
    if key=="wordpress":
        assert "ports" not in data["services"]["db"]
for key,port in (("shell",1024),("postgres",80),("redis",True)):
    try:
        agent.template_config(key,port,"fake")
        raise AssertionError("Bad template allowed")
    except ValueError:
        pass
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    (root/"shop-production").mkdir()
    (root/"shop-production"/"daily.tar.gz.age").touch()
    (root/"shop-production"/"plain.tar.gz").touch()
    assert [Path(p).as_posix() for p in agent.backup_names(root)] == ["shop-production/daily.tar.gz.age"]
    (root/"net").mkdir()
    (root/"uptime").write_text("900.4 150.3")
    (root/"meminfo").write_text("MemTotal: 100000 kB\nMemAvailable: 25000 kB")
    (root/"stat").write_text("cpu  50 0 0 50 0 0 0 0")
    (root/"net/dev").write_text("header\nheader\neth0: 10 0 0 0 0 0 0 0 15")
    previous={}
    with patch.object(agent.shutil,'disk_usage',return_value=SimpleNamespace(total=100,used=60)):
        assert agent.host_sample(previous,root) is None
        (root/"stat").write_text("cpu  75 0 0 125 0 0 0 0")
        sample=agent.host_sample(previous,root)
        assert sample["cpu"]==25 and sample["disk"]==60 and sample["memory"]==75
    path=root/"log"
    path.write_text("VPS_STAGE Building image\n#4 DONE 1s\nSECRET=private-value\n")
    stop=MagicMock()
    stop.wait.side_effect=[False,True]
    with patch("builtins.print") as output:
        agent.build_events(path,stop)
        assert output.call_count==3 and "private-value" not in str(output.call_args_list)
print("6 marketplace templates, host samples and filtered build logs passed")

assert agent.env_records([["A","value"],["B",""]]) == "A:dmFsdWU=\nB=\n"
assert agent.build_options({"root":"apps/ui","script":"build:prod"})["LAUNCHPAD_SOURCE_ROOT"] == "apps/ui"
for data in [{"root":"../app"},{"root":"/home"},{"root":"ui/../../a"},{"script":"build;id"},{"script":"--help"}]:
    try:
        agent.build_options(data)
        raise AssertionError("Accepted invalid build settings")
    except ValueError:
        pass
with patch("builtins.open", MagicMock()), patch.object(agent.fcntl,"flock",create=True), patch.object(Path,"is_symlink",return_value=False), patch.object(Path,"read_text",return_value="a/b\nexample.com\n12345"), patch.object(agent,"service_inventory",return_value=[
    dict(managed=True,id="app",group="demo-production",state="running"),
    dict(managed=False,id="db",group="demo-production",state="running"),
    dict(managed=True,id="other",group="other-production",state="running")]), patch.object(agent.subprocess,"run") as command:
    assert agent.project_action("demo","a/b",dict(name="production",domain="example.com",hostPort=12345),"stop")[0]
    assert command.call_args[0][0] == ["docker","stop","app"]

with tempfile.TemporaryDirectory() as folder, patch.object(agent,"ROOT",Path(folder)):
    root = Path(folder)
    key = "c"*64
    for engine in agent.DATABASES:
        path = agent.database_path(engine)
        path.mkdir(parents=True)
        data = agent.template_config(engine,15000,"a"*64)
        agent.configure_database(path,engine,15000,key,data)
        assert agent.database_info(engine)["engine"] == engine
        assert key not in json.dumps(agent.database_inventory([]))
        connection = agent.database_connection(engine,path)
        url = Path(connection["LAUNCHPAD_DB_ENV"]).read_text()
        assert key in url and "@pad-db-"+engine+":" in url
    assert len(agent.database_inventory([])) == 4
    for name in ["../foo","infra_db","", "bad.name"]:
        try:
            agent.database_path(name)
            raise AssertionError("Invalid database path accepted")
        except ValueError:
            pass
print("Private database credentials, metadata filtering and connection files passed")

assert agent.console_command(dict(diagnostic="uptime")) == (["uptime"],None)
cid = "a"*64
with patch.object(agent,"service_inventory",return_value=[dict(id=cid,state="running",managed=True)]), patch.object(agent.subprocess,"check_output") as inspect:
    for privileged in (True,False):
        inspect.return_value = json.dumps([dict(HostConfig=dict(Privileged=privileged),Mounts=[])])
        try:
            args,data = agent.console_command(dict(container=cid,value="pwd"))
            assert not privileged and args[:4]==["docker","exec","-i",cid] and data==b"pwd\n"
        except ValueError:
            assert privileged
