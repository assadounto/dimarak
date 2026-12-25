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
for key in ("postgres","mysql","redis","mongo","n8n","wordpress","pocketbase","directus"):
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
print("8 marketplace templates, host samples and filtered build logs passed")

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

capacity=dict(minimum=1,maximum=3,threshold=75)
assert [agent.desired_replicas(n,cpu,capacity) for n,cpu in [(1,90),(2,45),(2,20),(3,97),(1,0)]]==[2,2,1,3,1]
for source in ("0.0.0.0","127.0.0.1","1.2.3.0/24","::1","224.0.0.2"):
    try:
        agent.grant_details(dict(kind="rule",source=source,port=1234))
        raise AssertionError("Invalid access source")
    except ValueError:
        pass
grant=agent.grant_details(dict(kind="rule",source="192.0.2.5",port=8080))
with patch.object(agent.subprocess,"check_output",return_value="Status: active"),patch.object(agent.subprocess,"run") as mocked:
    agent.firewall_grant(grant,"pad-example",False)
    assert mocked.call_args[0][0]==["ufw","allow","proto","tcp","from","192.0.2.5","to","any","port","8080","comment","pad-example"]
    try:
        agent.firewall_grant(grant,"pad-example",True)
        raise AssertionError("Missing UFW grant removed")
    except ValueError:
        pass
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp)/"observer"
    home.mkdir()
    script=home/"report"
    script.touch()
    key="ssh-ed25519 "+agent.base64.b64encode(bytes.fromhex("0000000b7373682d6564323535313900000020")+"a".encode()*32).decode()
    grant=agent.grant_details(dict(kind="key",source="192.0.2.5",publicKey=key))
    with patch.object(agent,"OBSERVER_HOME",home),patch.object(agent.pwd,"getpwnam",return_value=SimpleNamespace(pw_uid=500,pw_dir=str(home),pw_shell=str(script))):
        if sys.platform!="win32" and agent.os.geteuid()==0:
            agent.write_observer({"one":grant})
            line=(home/".ssh"/"authorized_keys").read_text()
            assert line.startswith('restrict,from="192.0.2.5",command=') and line.endswith(key+"\n")
            agent.write_observer({})
            assert not (home/".ssh"/"authorized_keys").read_text()
print("Autoscaling bounds and restricted grant validation passed")

with tempfile.TemporaryDirectory() as folder:
    base=Path(folder)
    app=base/"apps/shop/production"
    app.mkdir(parents=True)
    (app/".launchpad-owner").write_text("org/shop\nshop.example.org\n13001\n")
    (app/"compose.yml").write_text('services:\n  app:\n    ports:\n      - "127.0.0.1:13001:3000"\n  db:\n    ports:\n      - "127.0.0.1:15000:5432"\n')
    record={"app":"shop","repository":"org/shop","appPort":3000,"secret":"DO_NOT_COPY",
            "environments":[dict(name="production",domain="shop.example.org",hostPort=13001,branch="stable",healthPath="/")]}
    (base/"shop.json").write_text(json.dumps(record))
    stacks=base/"stacks"
    (stacks/"shop").mkdir(parents=True)
    (stacks/"broken").mkdir()
    with patch.object(agent,"STACK_ROOT",stacks),patch.object(agent,"current_release",side_effect=[ValueError(),(stacks, stacks/"release.a")]):
        report=agent.discovery_report(base/"apps",base)
        assert report["stacks"]==[dict(name="shop",release="release.a")]
        env=report["projects"][0]["environments"][0]
        assert env["branch"]=="stable" and env["homepageCheck"] and "DO_NOT_COPY" not in str(report)
    record["repository"]="org/other"
    (base/"shop.json").write_text(json.dumps(record))
    with patch.object(agent,"STACK_ROOT",base/"missing"):
        assert agent.discovery_report(base/"apps",base)["projects"][0]["environments"][0]["branch"]==""

# Stop at the enrollment boundary. No real system user, files or services are modified.
import io
with tempfile.TemporaryDirectory() as tmp:
    args=SimpleNamespace(url="https://vps.example.org",stack=[],enrollment_stdin=True)
    sample="x"*43
    with patch.object(agent.os,"geteuid",return_value=0,create=True), \
         patch.object(agent,"ROOT",Path(tmp)/"root"), patch.object(agent,"UNIT",Path(tmp)/"unit"), \
         patch.object(agent,"STATE",Path(tmp)/"state"), patch.object(agent.shutil,"which",return_value="/bin/tool"), \
         patch.object(agent.pwd,"getpwnam",side_effect=KeyError), patch.object(agent.getpass,"getpass",side_effect=AssertionError), \
         patch.object(Path,"exists",return_value=False), patch.object(agent,"post",return_value={}) as sender, patch.object(sys,"stdin",io.StringIO(sample+"\n")):
        try:
            agent.install(args)
            raise AssertionError("Missing signing key")
        except ValueError as error:
            assert "signed jobs" in str(error)
        sender.assert_called_once_with(args.url,"/agent/enroll",{"token":sample,"automatic":True})

project={"app":"shop","repository":"test/shop","environments":[dict(name=n,postgres=True,redis=True) for n in ("production","development")]}
ids=[ch*64 for ch in "abcde"]
lines=[]
for env in project["environments"]:
    for service,(engine,vol,path) in agent.PROJECT_ENGINES.items():
        group="shop-"+env["name"]
        lines.append("|".join([ids[len(lines)],group,service,engine+":16","running","healthy","volume:"+group+"_"+vol+":"+path+":true;"]))
def check_rows(extra):
    with patch.object(agent,"discover_projects",return_value=[project]),patch.object(agent.subprocess,"check_output",side_effect=["\n".join(ids),"","\n".join(lines+extra)]):
        return agent.project_databases()
rows=check_rows([])
assert len(rows)==4
assert len(check_rows([lines[0].replace(ids[0],ids[4])]))==3
assert len(check_rows([lines[0].replace("shop-production","unrelated")]))==4
with patch.object(agent.fcntl,"flock",create=True),patch.object(agent,"project_databases",return_value=rows),patch.object(agent,"open",side_effect=lambda *args: tempfile.TemporaryFile()),patch.object(agent.subprocess,"run") as run,patch.object(agent,"encrypted_dump") as dump:
    for change in ({"id":"9"*64},{"environment":"staging"},{"volume":"wrong"}):
        try:
            agent.project_database_action({"operation":"project-db-restart","payload":{**rows[0],**change}})
            raise AssertionError("Allowed a mismatched target")
        except ValueError:
            pass
    run.assert_not_called()
    for row in rows:
        agent.project_database_action({"operation":"project-db-backup","payload":row})
        assert dump.call_args.args[0]==row["id"]
        agent.project_database_action({"operation":"project-db-restart","payload":row})
        assert run.call_args.args[0]==["docker","restart","--timeout","-1",row["id"]]
print("Production and development database isolation and mocked backup/restart checks passed")

with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    env=dict(name="production",domain="shop.example.org",hostPort=13000)
    (root/".launchpad-owner").write_text("example/shop\nshop.example.org\n13000\n")
    (root/"build.env").write_bytes(b"BUILD_KEY=build_secret\n")
    pairs=[["TOKEN","not_public"],["MULTI","line1\nline2"],["MISSING","absent"],["EMPTY",""]]
    first,records=agent.env_input(pairs).split("\n",1)
    assert first.startswith("append:")
    source=agent.base64.b64decode(first[7:])
    (root/"app.env").write_bytes(source)
    (root/".app.env.launchpad-values").write_bytes((agent.hashlib.sha256(source).hexdigest()+"\n"+records).encode())
    containers=[dict(TOKEN="not_public",MULTI="line1\nline2",EMPTY=""),dict(TOKEN="different",MULTI="line1\nline2",EMPTY="")]
    report=agent.environment_report(root,"example/shop",env,containers)
    assert "not_public" not in report and "build_secret" not in report
    status=json.loads(report)
    assert status["runtime"]==dict(TOKEN="changed",MULTI="matched",MISSING="missing",EMPTY="matched")
    assert status["empty"]=={"app.env":["EMPTY"],"build.env":[]}
    assert status["build"]==["BUILD_KEY"] and status["replicas"]==2
    assert json.loads(agent.environment_report(root,"example/shop",env,[]))["runtime"]["EMPTY"]=="offline"
    (root/"app.env").write_bytes(b"modified")
    try:
        agent.environment_report(root,"example/shop",env,containers)
        raise AssertionError("Stale checksum accepted")
    except ValueError:
        pass
print("CLI and dashboard settings, per-replica checks and redaction passed")

with tempfile.TemporaryDirectory() as folder:
    base=Path(folder)
    for stage in ("production","development"):
        path=base/"shop"/stage
        path.mkdir(parents=True)
        (path/".launchpad-owner").write_bytes(b"org/shop\nshop.example.org\n13000\n")
        (path/"app.env").write_bytes(b"KEY=only-local\nOTHER=not-selected\n")
    src=dict(env,name="development",branch="dev")
    def revision(stage):
        return json.loads(agent.environment_report(base/"shop"/stage,"org/shop",env,[]))["revision"]["app.env"]
    payload=dict(scope="app.env",keys=["KEY"],sourceRevision=revision("development"),revision=revision("production"),
                 source=dict(app="shop",repository="org/shop",environment=src,appPort=3000))
    def transfer(restore=False):
        return agent.prepare_transfer(payload,"shop","org/shop",env,restore,base)
    copy=transfer()
    assert copy.startswith("append:") and "KEY:" in copy and "OTHER" not in copy
    for field in ("revision","sourceRevision"):
        stamp=payload[field]
        payload[field]="absent"
        try:
            transfer()
            raise AssertionError("Changed file accepted")
        except ValueError:
            pass
        payload[field]=stamp
    version="1798053255027056170"
    payload["snapshot"]=version
    snapshot=base/"shop"/"production"/".app.env.vpspad-history"/version
    snapshot.mkdir(parents=True)
    hashes=""
    for name,data in (("source",b"# comment\nA=original\n"),("records",b"A=original\n"),("repository",b"org/shop\n")):
        (snapshot/name).write_bytes(data)
        hashes+=agent.hashlib.sha256(data).hexdigest()+"  "+name+"\n"
    (snapshot/"checksums").write_bytes(hashes.encode())
    assert transfer(True).endswith("\nA=original\n")
    info=agent.environment_report(base/"shop"/"production","org/shop",env,[])
    assert "original" not in info and version in info
    (snapshot/"source").write_bytes(b"changed")
    try:
        transfer(True)
        raise AssertionError("Damaged version accepted")
    except ValueError:
        pass
print("Selected key transfer, revision checks and private history passed")

with patch.object(agent,"db_read_command") as command:
    for query in ["SELECT pg_sleep(10) FROM x","DELETE FROM x","SELECT * FROM x; DELETE FROM x","SELECT * FROM x FOR UPDATE","SELECT * FROM x LIMIT 26","SELECT * FROM x WHERE a='a' OR true"]:
        try:
            agent.postgres_read("dummy",dict(action="select",query=query))
            raise AssertionError("Unsupported query")
        except ValueError:
            pass
    for prefix in ["*","a\\b","a\nscan"]:
        try:
            agent.redis_read("dummy",dict(action="scan",prefix=prefix),False)
            raise AssertionError("Invalid prefix accepted")
        except ValueError:
            pass
    command.assert_not_called()
print("Read-only database restrictions passed")

endpoint=dict(hostname="db.example.org",port=24033,sources=["8.8.8.8"])
assert agent.endpoint_settings(endpoint)[1]=="DNS:db.example.org"
assert agent.endpoint_settings(dict(endpoint,hostname="8.8.4.4"))[1]=="IP:8.8.4.4"
for patch_data in [dict(sources=[]),dict(sources=["0.0.0.0"]),dict(sources=["192.168.1.2"]),dict(port=22),dict(port=27017),dict(hostname="bad;host")]:
    try:
        agent.endpoint_settings({**endpoint,**patch_data})
        raise AssertionError("Unsafe endpoint accepted")
    except ValueError:
        pass
with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    with patch.object(agent,"database_info",side_effect=lambda name:dict(engine=name,password="1"*64)):
        connections={**agent.database_connection("postgres",root),**agent.database_connection("redis",root,True)}
        assert connections["LAUNCHPAD_CACHE_NAME"]=="redis" and connections["LAUNCHPAD_DB_NAME"]=="postgres"
        assert (root/"cache.env").read_text().startswith("REDIS_URL=")
        assert (root/"connection.env").read_text().startswith("DATABASE_URL=")
print("Managed database, cache and TLS endpoint checks passed")

with tempfile.TemporaryDirectory() as folder:
    root=Path(folder)
    for env in ("development","production"):
        directory=root/"shop"/env
        directory.mkdir(parents=True)
        (directory/".launchpad-owner").write_text("org/shop\ndb.example.org\n14000\n")
        for engine,key in (("postgres","POSTGRES_PASSWORD"),("redis","REDISCLI_AUTH")):
            payload=dict(engine=engine,environment=env,app="shop",repository="org/shop")
            password=agent.secrets.token_hex(32)
            (directory/(engine+".env")).write_text(key+"="+password+"\n")
            assert agent.connection_password(payload,root)==password
            name,path,network,host=agent.cli_endpoint(payload)
            assert network=="shop-"+env+"_default" and host==("db" if engine=="postgres" else "redis")
            try:
                agent.connection_password(dict(payload,repository="other/shop"),root)
                raise AssertionError("Ownership mismatch accepted")
            except ValueError:
                pass
print("CLI credential isolation and private service hosts passed")
