#!/usr/bin/env python3
"""Dimarak VPS agent. Install on a dedicated, supported Ubuntu/Debian VPS."""
import argparse
from collections import deque
import ipaddress
import hashlib
import base64
import getpass
import contextlib
import fcntl
import importlib.util
import json
import os
import pwd
import re
import shutil
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path("/opt/dimarak-vps-agent")
UNIT = Path("/etc/systemd/system/dimarak-vps-agent.service")
STATE = Path("/var/lib/dimarak-vps-agent")
AGENT_USER = "dimarak-agent"
BUILD_USER = "dimarak-build"


def safe_url(url):
    parsed = urllib.parse.urlparse(url)
    if parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path not in ("", "/"):
        raise ValueError("Use the Launchpad origin only.")
    if parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost")):
        raise ValueError("A publicly reachable HTTPS Launchpad URL is required.")
    return url.rstrip("/")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class GitHubArchiveRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urllib.parse.urlparse(newurl)
        if target.scheme != "https" or target.hostname not in ("codeload.github.com", "api.github.com"):
            raise ValueError("Unexpected GitHub archive redirect.")
        redirected = super().redirect_request(req, fp, code, msg, headers, newurl)
        if redirected and target.hostname != "api.github.com":
            redirected.remove_header("Authorization")
        return redirected


def post(url, path, body, credential=None):
    headers = {"Content-Type": "application/json"}
    if credential:
        headers["Authorization"] = "Bearer " + credential
    request = urllib.request.Request(url + path, json.dumps(body).encode(), headers, method="POST")
    with urllib.request.build_opener(NoRedirect).open(request, timeout=30) as response:
        return json.load(response)


def write_private(path, value):
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as stream:
        stream.write(value)
    os.chmod(path, 0o600)


def install(args):
    if os.geteuid() != 0:
        raise ValueError("Run installation with sudo.")
    if ROOT.exists() or UNIT.exists():
        raise ValueError("An agent installation already exists. Inspect it before reinstalling.")
    url = safe_url(args.url)
    stacks = args.stack
    for name in stacks:
        current_release(name)
    unattended = getattr(args, "enrollment_stdin", False)
    enrollment = sys.stdin.readline(128).strip() if unattended else getpass.getpass("One-time enrollment token: ")
    if unattended and not re.fullmatch(r"[A-Za-z0-9_-]{43}", enrollment):
        raise ValueError("Invalid enrollment input.")
    for tool in ("sudo", "visudo", "openssl", "useradd", "systemctl"):
        if not shutil.which(tool):
            raise ValueError("Install " + tool + " before installing the agent.")
    for user in (AGENT_USER, BUILD_USER):
        try:
            pwd.getpwnam(user)
        except KeyError:
            continue
        raise ValueError("An account named " + user + " already exists. Inspect it before installation.")
    if STATE.exists() or Path("/etc/sudoers.d/dimarak-vps-helper").exists():
        raise ValueError("Previous agent state exists. Inspect it before installation.")
    registration = post(url, "/agent/enroll", {"token": enrollment, "automatic": unattended})
    if not registration.get("signingPublicKey"):
        raise ValueError("Launchpad must support signed jobs before installation.")
    ROOT.mkdir(mode=0o755, parents=True, exist_ok=False)
    os.chmod(ROOT, 0o755)
    shutil.copyfile(Path(__file__).resolve(), ROOT / "agent.py")
    os.chmod(ROOT / "agent.py", 0o644)
    for name in ("deploy", "manage"):
        write_private(ROOT / (name + ".sh"), registration["scripts"][name])
    write_private(ROOT / "backup.py", registration["scripts"]["backup"])
    digest = hashlib.sha256()
    for name in ("agent.py", "deploy.sh", "manage.sh", "backup.py"):
        digest.update(hashlib.sha256((ROOT / name).read_bytes()).digest())
    (ROOT / "release").write_text(digest.hexdigest())
    (ROOT / "release").chmod(0o644)
    for user in (AGENT_USER, BUILD_USER):
        subprocess.run(["useradd", "--system", "--no-create-home", "--shell", "/usr/sbin/nologin", user], check=True)
    account = pwd.getpwnam(AGENT_USER)
    STATE.mkdir(mode=0o700)
    os.chown(STATE, account.pw_uid, account.pw_gid)
    github = "" if unattended else getpass.getpass("GitHub token for private repositories (leave empty for public repos): ")
    write_private(ROOT / "helper-config.json", json.dumps({
        "id": registration["id"], "signingPublicKey": registration["signingPublicKey"], "github": github,
        "stacks": stacks
    }))
    write_private(STATE / "config.json", json.dumps({
        "url": url, "id": registration["id"], "credential": registration["credential"]
    }))
    os.chown(STATE / "config.json", account.pw_uid, account.pw_gid)
    helper = ROOT / "helper"
    helper.write_text("#!/bin/sh\nexec /usr/bin/python3 -I /opt/dimarak-vps-agent/agent.py helper\n")
    os.chmod(helper, 0o755)
    rule = "dimarak-agent ALL=(root) NOPASSWD: /opt/dimarak-vps-agent/helper \"\"\n"
    with tempfile.NamedTemporaryFile(mode="w", prefix="dimarak-sudoers-", delete=False) as stream:
        stream.write(rule)
        rule_path = Path(stream.name)
    try:
        os.chmod(rule_path, 0o440)
        subprocess.run(["visudo", "-cf", str(rule_path)], check=True, stdout=subprocess.DEVNULL)
        subprocess.run(["install", "-o", "root", "-g", "root", "-m", "0440", str(rule_path),
                        "/etc/sudoers.d/dimarak-vps-helper"], check=True)
    finally:
        rule_path.unlink(missing_ok=True)
    UNIT.write_text("""[Unit]
Description=Dimarak VPS Launchpad agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=dimarak-agent
ExecStart=/usr/bin/python3 /opt/dimarak-vps-agent/agent.py run
Restart=always
RestartSec=10
UMask=0077

[Install]
WantedBy=multi-user.target
""")
    subprocess.run(["systemctl", "daemon-reload"], check=True)
    subprocess.run(["systemctl", "enable", "--now", "dimarak-vps-agent"], check=True)
    print("Dimarak restricted VPS agent installed and started.")


def checked_payload(payload):
    app = payload["app"]
    repo = payload["repository"]
    env = payload["environment"]
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", app):
        raise ValueError("Invalid app.")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}", repo):
        raise ValueError("Invalid repository.")
    if env["name"] not in ("production", "development"):
        raise ValueError("Invalid environment.")
    if env.get("internal") is True and env.get("domain") == "":
        env = {**env, "domain": app + "-" + env["name"] + ".internal.invalid"}
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]", env["domain"]):
        raise ValueError("Invalid domain.")
    for port in (payload["appPort"], env["hostPort"]):
        if type(port) is not int or not 1 <= port <= 65535:
            raise ValueError("Invalid port.")
    if not re.fullmatch(r"[A-Za-z0-9_./-]{1,200}", env["branch"]) or ".." in env["branch"]:
        raise ValueError("Invalid branch.")
    email = payload.get("email", "")
    if email and not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9.!_+%-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+", email):
        raise ValueError("Invalid certificate contact.")
    return app, repo, env, email


def copy_github_archive(response,output):
    for _ in range(256):
        block=response.read(1024*1024)
        if not block:
            return
        output.write(block)
    if response.read(1):
        raise ValueError("Source archive too large.")


def github_source(repo, branch, config, archive):
    if config.get("scopedToken"):
        headers = {"User-Agent": "Dimarak-VPS-Agent", "Accept": "application/vnd.github+json",
                   "Authorization": "Bearer " + config["scopedToken"]}
        opener = urllib.request.build_opener(GitHubArchiveRedirect)
        url = "https://api.github.com/repos/" + repo + "/commits?" + urllib.parse.urlencode({"sha": branch, "per_page": 1})
        with opener.open(urllib.request.Request(url, headers=headers), timeout=60) as response:
            commit = json.load(response)[0]["sha"]
        if not re.fullmatch(r"[0-9a-f]{40}", commit):
            raise ValueError("GitHub returned an invalid commit.")
        request = urllib.request.Request("https://api.github.com/repos/" + repo + "/tarball/" + commit, headers=headers)
        with opener.open(request, timeout=120) as response, archive.open("wb") as output:
            copy_github_archive(response,output)
        return commit
    # GitHub CLI handles authenticated API requests for private repositories.
    if config.get("github"):
        env = dict(os.environ, GH_TOKEN=config["github"], GH_HOST="github.com")
        commit = subprocess.check_output(
            ["gh", "api", "--method", "GET", "repos/" + repo + "/commits",
             "-f", "sha=" + branch, "-f", "per_page=1", "--jq", ".[0].sha"],
            env=env, timeout=60, text=True).strip()
        if not re.fullmatch(r"[0-9a-f]{40}", commit):
            raise ValueError("GitHub returned an invalid commit.")
        with archive.open("wb") as output:
            subprocess.run(["gh", "api", "repos/" + repo + "/tarball/" + commit],
                           env=env, stdout=output, timeout=300, check=True)
        return commit
    headers = {"User-Agent": "Dimarak-VPS-Agent", "Accept": "application/vnd.github+json"}
    url = "https://api.github.com/repos/" + repo + "/commits?" + urllib.parse.urlencode({"sha": branch, "per_page": 1})
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=60) as response:
        commit = json.load(response)[0]["sha"]
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("GitHub returned an invalid commit.")
    request = urllib.request.Request("https://api.github.com/repos/" + repo + "/tarball/" + commit, headers=headers)
    with urllib.request.urlopen(request, timeout=120) as response, archive.open("wb") as output:
        copy_github_archive(response,output)
    return commit


def discover_projects(root=Path("/opt/apps")):
    """Read Launchpad deployment metadata only. Never return compose contents or secrets."""
    projects = []
    if not root.is_dir() or root.is_symlink():
        return projects
    for app_dir in sorted(root.iterdir()):
        if len(projects) >= 30:
            break
        if app_dir.is_symlink() or not app_dir.is_dir() or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", app_dir.name):
            continue
        environments, repository, app_port = [], None, None
        for name in ("production", "development"):
            directory = app_dir / name
            owner, compose = directory / ".launchpad-owner", directory / "compose.yml"
            if directory.is_symlink() or owner.is_symlink() or compose.is_symlink() or not owner.is_file() or not compose.is_file():
                continue
            try:
                with owner.open() as stream:
                    lines = [stream.readline(256).strip() for _ in range(3)]
                repo, domain, recorded_port = lines
                if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}", repo) or not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]", domain):
                    continue
                if compose.stat().st_size > 1024 * 1024:
                    continue
                content = compose.read_text()
                # Other services can expose different ports. Only trust the app mapping.
                block = re.search(r"^  app:[ \t]*\n((?:    [^\n]*\n|\n)+)", content, re.MULTILINE)
                if block:
                    content_ports = block[1]
                else:
                    content_ports = content
                mappings = re.findall(r'^\s*-\s*"127\.0\.0\.1:(\d+):(\d+)"\s*$', content_ports, re.MULTILINE)
                if not mappings or len({int(p[1]) for p in mappings}) != 1:
                    continue
                host_port, container_port = map(int, mappings[0])
                if not 1024 <= host_port <= 65535 or not 1 <= container_port <= 65535:
                    continue
                if repository and (repo != repository or container_port != app_port):
                    continue
                repository, app_port = repo, container_port
                environments.append({"name": name, "branch": "", "domain": domain, "hostPort": host_port,
                                     "postgres": bool(re.search(r"^  db:$", content, re.MULTILINE)),
                                     "redis": bool(re.search(r"^  redis:$", content, re.MULTILINE)),
                                     "prisma": False, "actions": False})
            except (OSError, UnicodeError, ValueError):
                continue
        if environments and environments[0]["name"] == "production":
            projects.append({"app": app_dir.name, "repository": repository, "appPort": app_port, "environments": environments})
    return projects


STACK_ROOT = Path("/root/.vps-launchpad/stacks")


def current_release(name):
    if not isinstance(name, str) or not re.fullmatch(r"[a-z][a-z0-9-]{0,40}", name):
        raise ValueError("Invalid stack name.")
    base = STACK_ROOT / name
    dest = (base / "current").resolve(strict=True)
    if dest.parent != base or not re.fullmatch(r"release\.[a-zA-Z0-9_-]+", dest.name):
        raise ValueError("Invalid stack release.")
    paths = [base, dest, base / ".env", dest / "compose.yaml"]
    if (dest / "stack-override.json").exists():
        paths.append(dest / "stack-override.json")
    for path in paths:
        if path.is_symlink() or path.stat().st_uid != 0 or path.stat().st_mode & 0o022:
            raise ValueError("Expected private root-owned stack files.")
    return base, dest



# Source changes use the installed Compose definition and Dockerfile, never a
# checkout's Compose hooks, volumes, secrets or build privileges.
def stack_dc(base, dest):
    cmd = ["docker", "compose", "--env-file", str(base / ".env"), "-p", base.name, "-f", str(dest / "compose.yaml")]
    if (dest / "stack-override.json").exists():
        cmd.extend(["-f", str(dest / "stack-override.json")])
    return cmd


def stack_builds(base, dest):
    spec = json.loads(subprocess.check_output(stack_dc(base, dest)+["config","--format","json"],
                                              cwd=dest, timeout=45))
    result = {}
    for service, item in spec["services"].items():
        build = item.get("build")
        if not isinstance(build, dict) or not re.fullmatch("[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}",service):
            continue
        if re.search(r"(^|[-_.])(db|database|postgres(ql)?|mysql|redis|mongo(db)?|mariadb|caddy|proxy|traefik|nginx|keycloak|worker-db)([-_.]|$)",service,re.I):
            continue
        if base.name=="dimarak" and service not in ("website","emailpad","console","api"):
            continue
        if any(item.get(k) for k in ("privileged","devices","cap_add","volumes","volumes_from","configs","secrets",
                                      "post_start","pre_stop","use_api_socket","pid","ipc","network_mode","container_name")):
            continue
        if build.get("args"):
            continue
        if set(build)-{"context","dockerfile","target","args","tags"} or build.get("tags"):
            continue
        context = Path(build["context"]).resolve()
        dockerfile = (context/build.get("dockerfile","Dockerfile")).resolve()
        if not context.is_relative_to(dest) or not dockerfile.is_relative_to(dest) or not dockerfile.is_file():
            continue
        if dockerfile.stat().st_uid or dockerfile.stat().st_mode & 0o022:
            continue
        image = item.get("image") or base.name+"-"+service
        if image not in (base.name+"-"+service,base.name+"-"+service+":latest"):
            continue
        result[service] = (context, dockerfile, build, image)
    return result


def stack_sources(base,dest,services):
    builds=stack_builds(base,dest)
    for row in services:
        name=row["name"]
        if name not in builds or row["health"]!="healthy" or row["state"]!="running":
            continue
        cid=subprocess.check_output(stack_dc(base,dest)+["ps","-q",name],cwd=dest,text=True,timeout=20).strip()
        if not re.fullmatch("[a-f0-9]{64}",cid):
            continue
        container=json.loads(subprocess.check_output(["docker","inspect",cid],timeout=20))[0]
        if container.get("Mounts") or container["Config"]["Image"].removesuffix(":latest")!=builds[name][3].removesuffix(":latest"):
            continue
        row.update({"eligible":True,"container":cid})
        labels=container["Config"].get("Labels") or {}
        repo=labels.get("com.dimarak.repository") or labels.get("org.opencontainers.image.source","")
        repo=repo.removeprefix("https://github.com/").removesuffix(".git")
        if base.name=="dimarak":
            repo="assadounto/dimarak"
        if not repo:
            pkg=builds[name][0]/"package.json"
            if pkg.is_file() and not pkg.is_symlink() and pkg.stat().st_size<512000:
                with contextlib.suppress(ValueError,AttributeError):
                    value=json.loads(pkg.read_text()).get("repository","")
                    if isinstance(value,dict):
                        value=value.get("url","")
                    if isinstance(value,str) and re.match(r"^(?:git\+)?https://github\.com/",value):
                        repo=value.split("github.com/",1)[1].removesuffix(".git")
                        row["suggestion"]=True
        if re.fullmatch(r"[\w-]+/[\w.-]+",repo,re.ASCII):
            row["repository"]=repo
        sha=labels.get("com.dimarak.commit") or labels.get("org.opencontainers.image.revision","")
        if re.fullmatch("[a-f0-9]{40}",sha):
            row["sha"]=sha
        branch=labels.get("com.dimarak.branch","")
        if re.fullmatch("[a-zA-Z0-9_./-]{1,200}",branch):
            row["branch"]=branch
        record=base/("pad-backup-"+name+".json")
        if record.is_file():
            saved=json.loads(record.read_text())
            if saved["release"]==dest.name and saved["current"]==container["Image"]:
                row["rollback"]=saved["previous"]


def extract_stack(archive, root):
    import tarfile
    total=0
    with tarfile.open(archive,"r:gz") as tar:
        for count,entry in enumerate(tar):
            parts=entry.name.split("/")
            if entry.isdir():
                continue
            total+=entry.size
            if (len(parts)<2 or not entry.isreg() or count>50000 or total>512*1024**2
                    or any(p in ("",".","..",".git") for p in parts) or "\\" in entry.name):
                raise ValueError("Unsupported source archive.")
            if parts[-1] in (".env","app.env",".dockerignore","stack-override.json"):
                continue
            target=root.joinpath(*parts[1:])
            target.parent.mkdir(parents=True,exist_ok=True)
            with target.open("xb") as out:
                shutil.copyfileobj(tar.extractfile(entry),out)
            target.chmod(0o755 if entry.mode&0o111 else 0o644)


def stack_switch(base,dest,payload,log):
    service=payload["service"]
    rows=stack_report(base.name)["services"]
    current=next((s for s in rows if s["name"]==service and s.get("eligible")),None)
    if not current or current["container"]!=payload["container"]:
        raise ValueError("Service changed.")
    context,dockerfile,build,image=stack_builds(base,dest)[service]
    dc=stack_dc(base,dest)
    def get(*args):
        return subprocess.check_output(["docker",*args],cwd=dest,timeout=45,text=True).strip()
    def run(args,timeout=60,**kwargs):
        subprocess.run(args,cwd=dest,stdout=log,stderr=subprocess.STDOUT,timeout=timeout,check=True,**kwargs)
    previous=get("inspect","-f","{{.Image}}",current["container"])
    if previous!=get("image","inspect","-f","{{.Id}}",image):
        raise ValueError("The active image is not available for recovery.")
    record=base/("pad-backup-"+service+".json")
    if payload.get("rollback"):
        if payload["rollback"]!=current.get("rollback") or not re.fullmatch("sha256:[0-9a-f]{64}",payload["rollback"]):
            raise ValueError("Invalid rollback.")
        candidate=payload["rollback"]
        if get("image","inspect","-f","{{.Id}}",candidate)!=candidate:
            raise ValueError("Recovery image unavailable.")
    else:
        repo,branch,sha=payload["repository"],payload["branch"],payload["sha"]
        if (not re.fullmatch(r"[a-zA-Z0-9-]+/[a-zA-Z0-9_.-]+",repo) or repo.split("/")[1] in (".","..")
                or not re.fullmatch("[a-zA-Z0-9_./-]{1,200}",branch) or not re.fullmatch("[a-f0-9]{40}",sha)
                or (not current.get("suggestion") and current.get("repository",repo).lower()!=repo.lower())):
            raise ValueError("Invalid or conflicting repository.")
        with tempfile.TemporaryDirectory(dir=base) as folder:
            archive=Path(folder)/"source.tar.gz"
            source=Path(folder)/"tree"
            if github_source(repo,sha,{"scopedToken":payload.get("githubToken")},archive)!=sha:
                raise ValueError("Source mismatch.")
            extract_stack(archive,source)
            ctx=source/context.relative_to(dest)
            if not ctx.is_dir() and (source/"Dockerfile").is_file():
                ctx=source
            if not ctx.is_dir():
                raise ValueError("Build context missing.")
            if (context/".dockerignore").is_file():
                shutil.copyfile(context/".dockerignore",ctx/".dockerignore")
            tag=base.name+"-"+service+":pad-"+secrets.token_hex(8)
            cmd=["docker","build","-f","-","-t",tag]
            if build.get("target"):
                cmd.extend(["--target",build["target"]])
            for key,value in (("repository",repo),("branch",branch),("commit",sha)):
                cmd.extend(["--label","com.dimarak."+key+"="+value])
            with dockerfile.open("rb") as df:
                run(cmd+[str(ctx)],3000,stdin=df)
            candidate=get("image","inspect","-f","{{.Id}}",tag)
            if get("image","inspect","-f","{{json .Config.Volumes}}",tag) not in ("null","{}"):
                raise ValueError("Image declares volumes.")
    if current_release(base.name)[1]!=dest or get(*dc[1:],"ps","-q",service)!=current["container"]:
        raise ValueError("Service changed during build.")
    run(["docker","tag",previous,base.name+"-"+service+":recovery-"+secrets.token_hex(8)])
    def activate(target):
        run(["docker","tag",target,image])
        run(dc+["up","-d","--no-deps","--no-build","--pull","never","--wait","--wait-timeout","240",service],320)
        cid=get(*dc[1:],"ps","-q",service)
        if get("inspect","-f","{{.Image}} {{.State.Health.Status}}",cid)!=target+" healthy":
            raise ValueError("Service unhealthy.")
    try:
        activate(candidate)
        temp=record.with_suffix(".tmp")
        temp.write_text(json.dumps({"release":dest.name,"previous":previous,"current":candidate}))
        temp.replace(record)
    except Exception:
        activate(previous)
        raise


def stack_report(name):
    _, dest = current_release(name)
    result = subprocess.run(["docker", "ps", "-a", "--filter", "label=com.docker.compose.project=" + name,
        "--format", '{{.Label "com.docker.compose.service"}}\t{{.State}}\t{{.Status}}'],
        capture_output=True, text=True, check=True, timeout=20)
    services = []
    for line in result.stdout.splitlines()[:80]:
        fields = line.split("\t")
        if len(fields) != 3 or not re.fullmatch(r"[\w.-]{1,100}", fields[0]):
            continue
        service, state, status = fields
        health = next((v for v in ("healthy", "unhealthy", "health: starting") if "(" + v + ")" in status), "")
        services.append({"name": service, "state": state, "health": health})
    if services and (dest/"compose.yaml").stat().st_size:
        with contextlib.suppress(OSError,ValueError,KeyError,TypeError,subprocess.SubprocessError):
            stack_sources(dest.parent,dest,services)
    return {"name": name, "release": dest.name, "services": sorted(services, key=lambda s: s["name"])}


def discovery_report(root=Path("/opt/apps"), registry=Path("/var/lib/vps-launchpad/projects")):
    projects = discover_projects(root)
    for project in projects:
        path = registry / (project["app"] + ".json")
        try:
            if registry.is_symlink() or path.is_symlink() or not path.is_file() or path.stat().st_size > 65536:
                continue
            saved = json.loads(path.read_text())
            if any(saved[k] != project[k] for k in ("app", "repository", "appPort")):
                continue
            for env in project["environments"]:
                for item in saved["environments"]:
                    if not all(item[k] == env[k] for k in ("name", "domain", "hostPort")):
                        continue
                    branch = item.get("branch")
                    if isinstance(branch, str) and re.fullmatch("[A-Za-z0-9._/-]{1,200}", branch):
                        env["branch"] = branch
                    env["homepageCheck"] = item.get("healthPath") == "/"
                    env["prisma"] = env["postgres"] and item.get("prisma") is True
                    env["actions"] = item.get("actions") is True
                    break
        except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
            continue
    report = {"version": 2, "projects": projects, "stacks": [], "truncated": len(projects) == 30}
    if STACK_ROOT.is_dir() and not STACK_ROOT.is_symlink():
        for folder in sorted(STACK_ROOT.iterdir()):
            if len(report["stacks"]) >= 30:
                report["truncated"] = True
                break
            try:
                _, release = current_release(folder.name)
                report["stacks"].append({"name": folder.name, "release": release.name})
            except (ValueError, OSError, RuntimeError):
                continue
    while len(json.dumps(report)) > 63000:
        projects.pop()
        report["truncated"] = True
    return report


def service_inventory():
    # Select specific fields only. Docker inspect, arguments and environment can contain secrets.
    fmt = '{{.ID}}|{{.Names}}|{{.State}}|{{.Status}}|{{.Label "com.docker.compose.project"}}|{{.Label "com.docker.compose.service"}}|{{.Ports}}|{{.Image}}'
    containers = subprocess.check_output(["docker", "ps", "-a", "--no-trunc", "--format", fmt], text=True, timeout=20)
    projects = {p["app"] + "-" + e["name"] for p in discover_projects() for e in p["environments"]}
    items = []
    for line in containers.splitlines():
        fields = line.split("|")
        if len(fields) not in (7,8):
            continue
        cid, name, state, status, project, service, ports = fields[:7]
        if not re.fullmatch("[0-9a-f]{64}", cid):
            continue
        allowed = project in projects and bool(re.fullmatch(r"app(_[2-8])?", service))
        items.append(dict(kind="Docker", id=cid, name=name[:128], state=state, group=project[:80],
                          detail=status[:80], ports=ports[:160], managed=allowed))
        if allowed and state=="running" and len(fields)==8:
            match=re.fullmatch(re.escape(project)+r":([0-9a-f]{40})(?:-[A-Za-z0-9._-]+)?",fields[7])
            if match:
                items[-1]["revision"]=match.group(1)
    units = subprocess.check_output(["systemctl", "list-units", "--type=service", "--state=running,failed",
                                     "--plain", "--no-legend", "--no-pager", "--full"], timeout=20, text=True)
    for line in units.splitlines():
        fields = line.split(None, 4)
        if len(fields) >= 4 and fields[0].endswith(".service"):
            items.append(dict(kind="System", name=fields[0][:128], state=fields[3], managed=False))
    return items


def service_action(job):
    cid = job["payload"].get("container")
    action = job["operation"].split("-")[1]
    if action not in ("start", "stop", "restart") or not isinstance(cid, str) or not re.fullmatch("[0-9a-f]{64}", cid):
        raise ValueError("Invalid service action.")
    with open("/run/lock/vps-launchpad.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        item = next((s for s in service_inventory() if s.get("id") == cid and s["managed"]), None)
        if not item or item["state"] not in (("exited", "created") if action == "start" else ("running",)):
            return False
        subprocess.run(["docker", action, cid], check=True, timeout=90, capture_output=True)
    return True


def template_config(template, port, password):
    images = {
        "postgres": ("postgres:16-alpine", 5432, "/var/lib/postgresql/data", {"POSTGRES_PASSWORD":password}),
        "mongo": ("mongo:8.0", 27017, "/data/db", {"MONGO_INITDB_ROOT_USERNAME":"admin","MONGO_INITDB_ROOT_PASSWORD":password}),
        "mysql": ("mysql:8.4", 3306, "/var/lib/mysql", {"MYSQL_ROOT_PASSWORD":password}),
        "redis": ("redis:7-alpine", 6379, "/data", {}),
        "directus": ("directus/directus:12.8.0",8055,"/directus/database",
                     {"SECRET":secrets.token_hex(32),"DB_CLIENT":"sqlite3","DB_FILENAME":"/directus/database/data.db",
                      "ADMIN_EMAIL":"admin@example.com","ADMIN_PASSWORD":password}),
        "pocketbase": (None,8090,"/pb/pb_data",{}),
        "n8n": ("docker.n8n.io/n8nio/n8n:2", 5678, "/home/node/.n8n", {"N8N_ENCRYPTION_KEY":password}),
        "wordpress": ("wordpress:6-apache", 80, "/var/www/html", {"WORDPRESS_DB_HOST":"db:3306",
                       "WORDPRESS_DB_USER":"wordpress","WORDPRESS_DB_PASSWORD":password,"WORDPRESS_DB_NAME":"wordpress"})
    }
    if not isinstance(template, str) or template not in images or type(port) is not int or not 1024 <= port <= 65535:
        raise ValueError("Invalid template or port.")
    image, target, volume, env = images[template]
    primary = {"image":image, "ports":["127.0.0.1:%d:%d"%(port,target)], "volumes":["data:"+volume],
               "restart":"unless-stopped", "environment":env}
    data = {"services":{"main":primary}, "volumes":{"data":{}}}
    if template == "redis":
        primary["command"] = ["redis-server","/config/redis.conf"]
        primary["volumes"].append("./redis.conf:/config/redis.conf:ro")
    if template == "directus":
        data["volumes"]["uploads"]={}
        primary["volumes"].append("uploads:/directus/uploads")
    if template == "pocketbase":
        del primary["image"]
        primary["build"]={"context":".","dockerfile_inline":"""FROM alpine:3
ARG TARGETARCH
WORKDIR /pb
RUN case "$TARGETARCH" in amd64) hash=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f ;; arm64) hash=d22c66ceb67ca92b7d767f36d826e848a276bcfa3c197ead20bf87c42208984f ;; *) exit 1 ;; esac && wget -O /tmp/pb.zip "https://github.com/pocketbase/pocketbase/releases/download/v0.40.6/pocketbase_0.40.6_linux_${TARGETARCH}.zip" && echo "$hash  /tmp/pb.zip" | sha256sum -c - && unzip /tmp/pb.zip pocketbase && rm /tmp/pb.zip
ENTRYPOINT ["/pb/pocketbase","serve","--http=0.0.0.0:8090"]
""".replace("$","$$")}
    if template == "wordpress":
        data["volumes"]["database"] = {}
        data["services"]["db"] = {"image":"mysql:8.4", "restart":"unless-stopped", "volumes":["database:/var/lib/mysql"],
          "environment":{"MYSQL_ROOT_PASSWORD":secrets.token_hex(32),"MYSQL_DATABASE":"wordpress","MYSQL_USER":"wordpress","MYSQL_PASSWORD":password}}
        primary["depends_on"] = ["db"]
    return data


DATABASES = {
    "postgres": ("postgresql", 5432, "DATABASE_URL"),
    "mysql": ("mysql", 3306, "DATABASE_URL"),
    "mongo": ("mongodb", 27017, "DATABASE_URL"),
    "redis": ("redis", 6379, "REDIS_URL"),
}


def database_path(name):
    if not isinstance(name, str) or not re.fullmatch("[a-z][a-z0-9-]{0,23}", name):
        raise ValueError("Invalid database.")
    path = ROOT / "marketplace" / name
    if path.is_symlink() or (path / "database.json").is_symlink():
        raise ValueError("Unexpected database link.")
    return path


def database_info(name):
    data = json.loads((database_path(name) / "database.json").read_text())
    engine, port = data["engine"], data["port"]
    if engine not in DATABASES or type(port) is not int or not 1024 <= port <= 65535:
        raise ValueError("Invalid database metadata.")
    if not re.fullmatch("[0-9a-f]{64}", data["password"]):
        raise ValueError("Invalid application credential.")
    return data


# This code runs unprivileged in a separate container. It has no Docker socket or DB passwords.
TLS_GATEWAY = r"""
import asyncio,ssl,json
config=json.load(open("/tls/endpoint.json"))
ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.minimum_version=ssl.TLSVersion.TLSv1_2
ctx.load_cert_chain("/tls/server.pem","/tls/server.key")
if config["engine"]=="postgres":
    ctx.set_alpn_protocols(["postgresql"])

async def pipe(src,dst):
    while True:
        data=await asyncio.wait_for(src.read(32768),3600)
        if not data: return
        dst.write(data)
        await asyncio.wait_for(dst.drain(),30)

async def client(reader,writer):
    upstream=None
    jobs=[]
    try:
        if writer.get_extra_info("peername")[0] not in config["sources"]: return
        remote,upstream=await asyncio.wait_for(asyncio.open_connection(
            config["target"],config["targetPort"]),8)
        jobs=[asyncio.create_task(pipe(reader,upstream)),asyncio.create_task(pipe(remote,writer))]
        await asyncio.wait(jobs,return_when=asyncio.FIRST_COMPLETED)
    except (OSError,TimeoutError):
        pass
    finally:
        for job in jobs: job.cancel()
        if jobs: await asyncio.gather(*jobs,return_exceptions=True)
        if upstream: upstream.close()
        writer.close()

async def main():
    server=await asyncio.start_server(client,"0.0.0.0",8443,ssl=ctx,ssl_handshake_timeout=5,backlog=64)
    async with server: await server.serve_forever()
asyncio.run(main())
"""


def endpoint_settings(payload):
    host,port,sources=payload["hostname"],payload["port"],payload["sources"]
    if type(port) is not int or not 10000<=port<=65535 or port in (11211,27017):
        raise ValueError("Use a dedicated high port.")
    if not isinstance(sources,list) or not 1<=len(sources)<=8:
        raise ValueError("Specify one to eight client IPs.")
    for addr in sources:
        ip=ipaddress.IPv4Address(addr)
        if str(ip)!=addr or not ip.is_global or ip.is_multicast:
            raise ValueError("Use public client IPv4 addresses.")
    if not isinstance(host,str) or len(host)>253:
        raise ValueError("Invalid hostname.")
    if re.fullmatch("[0-9.]+",host):
        if str(ipaddress.IPv4Address(host))!=host:
            raise ValueError("Invalid IP.")
        san="IP:"+host
    else:
        if "." not in host or not all(re.fullmatch("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?",part) for part in host.split(".")):
            raise ValueError("Invalid hostname.")
        san="DNS:"+host
    return dict(hostname=host,port=port,sources=sorted(set(sources))),san


def gateway_id(name):
    rows=subprocess.check_output(["docker","ps","-aq","--no-trunc","--filter","name=^/pad-tls-"+re.escape(name)+"$",
        "--filter","label=dimarak.gateway="+name],text=True,timeout=12).strip()
    if rows and not re.fullmatch("[a-f0-9]{64}",rows):
        raise ValueError("Ambiguous gateway.")
    return rows


def cli_endpoint(row):
    group=row["app"]+"-"+row["environment"]
    # Separate namespace from all user-selectable marketplace instance names.
    name="project."+hashlib.sha256((group+"/"+row["repository"]+"/"+row["engine"]).encode()).hexdigest()[:32]
    return name,ROOT/"project-endpoints"/name,group+"_default","redis" if row["engine"]=="redis" else "db"


def connection_password(payload,root=Path("/opt/apps")):
    if "instance" in payload:
        return database_info(payload["instance"])["password"]
    app,env=payload["app"],payload["environment"]
    if not re.fullmatch("[a-z0-9][a-z0-9-]{0,39}",app) or env not in ("production","development"):
        raise ValueError("Invalid project.")
    directory=root/app/env
    engine=payload["engine"]
    key={"redis":"REDISCLI_AUTH","postgres":"POSTGRES_PASSWORD"}[engine]
    path=directory/(engine+".env")
    owner=directory/".launchpad-owner"
    if any(f.is_symlink() for f in (root,directory.parent,directory,path,owner)) or not path.is_file() or path.stat().st_size>4096:
        raise ValueError("Invalid project file.")
    if owner.read_text().splitlines()[0]!=payload["repository"]:
        raise ValueError("Project changed.")
    values=[s[len(key)+1:] for s in path.read_text().splitlines() if s.startswith(key+"=")]
    if len(values)!=1 or not re.fullmatch("[a-f0-9]{64}",values[0]):
        raise ValueError("Unsupported project credential.")
    return values[0]


def connection_test(cid,engine,password):
    # Use stdin and fixed commands. No passwords in job arguments, output or diagnostics.
    commands={
        "postgres":'export PGPASSWORD="$p"; exec psql -X -w -h 127.0.0.1 -U app -d app -Atqc "SELECT 1"',
        "redis":'export REDISCLI_AUTH="$p"; exec redis-cli --raw -h 127.0.0.1 PING',
        "mysql":'export MYSQL_PWD="$p"; exec mysql -h 127.0.0.1 -uapp app -N -e "SELECT 1"',
        "mongo":'''export PAD_CHECK_PASSWORD="$p"; exec mongosh app --quiet --eval 'if (!db.auth("app",process.env.PAD_CHECK_PASSWORD).ok) quit(1); print(db.runCommand({ping:1}).ok)' '''
    }
    proc=subprocess.run(["docker","exec","-i",cid,"sh","-ec","IFS= read -r p; "+commands[engine]],
        input=(password+"\n").encode(),capture_output=True,timeout=18,check=True)
    if proc.stdout.strip()!=(b"PONG" if engine=="redis" else b"1"):
        raise ValueError("Connection failed.")
    return {"connected":True}


def connection_info(payload,cid,action):
    password=connection_password(payload)
    engine=payload["engine"]
    if action=="test-connection":
        return connection_test(cid,engine,password)
    if "instance" in payload:
        name=payload["instance"]
        path=database_path(name)
        host="pad-db-"+name
        local=database_info(name)["port"]
    else:
        name,path,_,host=cli_endpoint(payload)
        local=DATABASES[engine][1]+10000
    data={"password":password,"engine":engine,"host":host,"port":DATABASES[engine][1],"local":local}
    cfg=path/"tls"/"endpoint.json"
    if cfg.is_file():
        endpoint=json.loads(cfg.read_text())
        gateway=gateway_id(name)
        if (gateway and endpoint.get("target")==host and endpoint["expires"]>time.time() and
            subprocess.check_output(["docker","inspect","--format","{{.State.Running}}",gateway],timeout=10,text=True).strip()=="true"):
            data["external"]={k:endpoint[k] for k in ("hostname","port")}
            data["certificate"]=(path/"tls"/"server.pem").read_text()
    return data


def gateway_change(payload,enable):
    if "instance" in payload:
        name=payload["instance"]
        info=database_info(name)
        parent=database_path(name)
        network,target="pad-market-"+name+"_default","pad-db-"+name
        expected=name
    else:
        name,parent,network,target=cli_endpoint(payload)
        expected=payload["app"]+"-"+payload["environment"]+"-"+payload["engine"]
        if parent.is_symlink() or parent.parent.is_symlink():
            raise ValueError("Invalid gateway path.")
        parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        info={"engine":payload["engine"],"port":0}
    directory=parent/"tls"
    if directory.is_symlink() or payload.get("confirm")!=expected:
        raise ValueError("Confirm the managed service.")
    cid=gateway_id(name)
    if not enable:
        if cid:
            subprocess.run(["docker","rm","-f",cid],check=True,timeout=30,capture_output=True)
        if directory.exists():
            for file in ("server.key","server.pem","endpoint.json","gateway.py"):
                (directory/file).unlink(missing_ok=True)
            directory.rmdir()
        return
    if cid or directory.exists():
        raise ValueError("Disable the current endpoint first.")
    cfg,san=endpoint_settings(payload)
    engine=info["engine"]
    db_read_target(dict(instance=name,engine=engine) if "instance" in payload else payload)
    cfg.update(engine=engine,target=target,targetPort=DATABASES[engine][1],
               expires=int(time.time())+365*86400)
    if cfg["port"]==info["port"]:
        raise ValueError("Choose a separate port.")
    directory.mkdir(mode=0o700)
    try:
        subprocess.run(["openssl","req","-x509","-newkey","rsa:3072","-nodes","-days","365","-sha256",
            "-subj","/CN="+name,"-addext","subjectAltName="+san,"-addext","extendedKeyUsage=serverAuth",
            "-addext","basicConstraints=critical,CA:FALSE","-keyout","server.key","-out","server.pem"],
            cwd=directory,check=True,capture_output=True,timeout=45)
        write_private(directory/"gateway.py",TLS_GATEWAY)
        write_private(directory/"endpoint.json",json.dumps(cfg))
        # Only this subdirectory is mounted. Its parent is root-only.
        for path in directory.iterdir():
            os.chmod(path,0o444)
        os.chmod(directory,0o555)
        subprocess.run(["docker","run","-d","--name","pad-tls-"+name,"--label","dimarak.gateway="+name,
            "--network",network,"--restart","unless-stopped","--read-only",
            "--cap-drop=ALL","--security-opt","no-new-privileges","--user","65534:65534",
            "--memory","96m","--cpus","0.5","--pids-limit","24","--log-opt","max-size=1m",
            "--mount","type=bind,src="+str(directory)+",dst=/tls,readonly",
            "-p","0.0.0.0:"+str(cfg["port"])+":8443/tcp","python:3.12-alpine","python","-IB","/tls/gateway.py"],
            capture_output=True,check=True,timeout=180)
        time.sleep(2)
        cid=gateway_id(name)
        if not cid:
            raise ValueError("Missing gateway.")
        probe="import ssl,socket;ctx=ssl.create_default_context(cafile='/tls/server.pem');ctx.wrap_socket(socket.create_connection(('127.0.0.1',8443),4),server_hostname="+repr(cfg["hostname"])+").close()"
        subprocess.run(["docker","exec",cid,"python","-IB","-c",probe],timeout=10,capture_output=True,check=True)
    except Exception:
        gateway_change(payload,False)
        raise


def service_details(payload,cid):
    if "instance" in payload:
        name=payload["instance"]
        path=database_path(name)
        network="pad-market-"+name+"_default"
    else:
        name,path,network,_=cli_endpoint(payload)
    stats=json.loads(subprocess.check_output(["docker","stats","--no-stream","--format","{{json .}}",cid],text=True,timeout=15))
    peers=subprocess.check_output(["docker","network","inspect",network,"--format",
        "{{range .Containers}}{{println .Name}}{{end}}"],text=True,timeout=10).splitlines()
    result=dict(cpu=stats.get("CPUPerc"),memory=stats.get("MemUsage"),network=stats.get("NetIO"),
                peers=[p for p in peers if re.fullmatch(r"[a-z0-9-]+-(?:development|production)-app(?:_[2-8])?-[0-9]+",p)][:40])
    tls=path/"tls"
    if tls.is_dir() and not tls.is_symlink() and (tls/"server.pem").is_file():
        result["certificate"]=(tls/"server.pem").read_text()
    return result


def database_inventory(items):
    result = []
    for file in sorted((ROOT / "marketplace").glob("*/database.json")):
        name = file.parent.name
        try:
            info = database_info(name)
            group = "pad-market-" + name
            service = next((s for s in items if s.get("group") == group), {})
            row=dict(name=name,engine=info["engine"],port=info["port"],state=service.get("state","missing"))
            tls=file.parent/"tls"/"endpoint.json"
            if tls.is_file() and not tls.is_symlink() and not tls.parent.is_symlink():
                cfg=json.loads(tls.read_text())
                row["endpoint"]={k:cfg[k] for k in ("hostname","port","sources","expires")}
                row["endpoint"]["active"]=any(s.get("name")=="pad-tls-"+name and s.get("state")=="running" for s in items)
            result.append(row)
        except (OSError, ValueError, KeyError, TypeError):
            continue
    return result[:80]


def configure_database(path, engine, port, password, data):
    if not re.fullmatch("[a-f0-9]{64}", password):
        raise ValueError("Invalid credential.")
    main = data["services"]["main"]
    main["networks"] = {"default":{"aliases":["pad-db-" + path.name]}}
    env = main["environment"]
    init = None
    if engine == "mysql":
        env.update(MYSQL_DATABASE="app", MYSQL_USER="app", MYSQL_PASSWORD=password)
    elif engine == "postgres":
        env["POSTGRES_DB"] = "app"
        init = ("app.sql", "CREATE ROLE app LOGIN PASSWORD '" + password + "'; ALTER DATABASE app OWNER TO app;")
    elif engine == "mongo":
        init = ("app.js", "db.getSiblingDB('app').createUser({user:'app',pwd:'" + password + "',roles:['readWrite']});")
    if init:
        filename, content = init
        write_private(path / filename, content)
        # Only the database process receives this mount. The parent directory is root-only.
        os.chmod(path / filename, 0o644)
        main["volumes"].append("./" + filename + ":/docker-entrypoint-initdb.d/" + filename + ":ro")
    write_private(path / "database.json", json.dumps(dict(engine=engine,port=port,password=password)))


def database_connection(name, directory, cache=False):
    data = database_info(name)
    scheme, port, key = DATABASES[data["engine"]]
    user, db = ("", "0") if scheme == "redis" else ("app", "app")
    url = f"{scheme}://{user}:{data['password']}@pad-db-{name}:{port}/{db}"
    if cache:
        if data["engine"]!="redis":
            raise ValueError("Expected Redis.")
        write_private(directory/"cache.env",key+"="+url+"\n")
        return dict(LAUNCHPAD_CACHE_NAME=name,LAUNCHPAD_CACHE_ENV=str(directory/"cache.env"))
    write_private(directory / "connection.env", key + "=" + url + "\n")
    return dict(LAUNCHPAD_DB_NAME=name, LAUNCHPAD_DB_ENV=str(directory / "connection.env"))


PROJECT_ENGINES = {
    "db": ("postgres", "pgdata", "/var/lib/postgresql/data"),
    "redis": ("redis", "redisdata", "/data"),
}


def project_databases(measure=False):
    """Match existing CLI deployments without reading environment variables or connection files."""
    projects = {p["app"]+"-"+e["name"]: (p,e) for p in discover_projects() for e in p["environments"]}
    if not projects:
        return []
    fmt = '{{.Id}}|{{index .Config.Labels "com.docker.compose.project"}}|{{index .Config.Labels "com.docker.compose.service"}}|{{.Config.Image}}|{{.State.Status}}|{{with index .State "Health"}}{{.Status}}{{else}}unknown{{end}}|{{range .Mounts}}{{if eq .Type "volume"}}{{.Type}}:{{.Name}}:{{.Destination}}:{{.RW}};{{end}}{{end}}'
    ids = set()
    for service in PROJECT_ENGINES:
        ids.update(subprocess.check_output(["docker","ps","-aq","--no-trunc","--filter",
            "label=com.docker.compose.service="+service],text=True,timeout=15).split())
    if not ids:
        return []
    if len(ids)>500 or not all(re.fullmatch("[a-f0-9]{64}",cid) for cid in ids):
        raise ValueError("Invalid container inventory.")
    lines = subprocess.check_output(["docker","container","inspect","--format",fmt,*sorted(ids)],text=True,timeout=30).splitlines()
    rows, seen = {}, set()
    for line in lines:
        fields = line.split("|")
        if len(fields)!=7:
            continue
        cid,group,service,image,state,health,mounts = fields
        if cid not in ids or group not in projects or service not in PROJECT_ENGINES:
            continue
        key = (group,service)
        if key in seen:
            rows.pop(key,None)
            continue
        seen.add(key)
        p,env = projects[group]
        engine,suffix,path = PROJECT_ENGINES[service]
        volume = group+"_"+suffix
        if (not env.get(engine) or not re.fullmatch(r"(?:docker\.io/(?:library/)?)?"+engine+r":[\w.-]+",image)
                or "volume:"+volume+":"+path+":true" not in mounts.split(";")):
            continue
        rows[key] = dict(id=cid,app=p["app"],repository=p["repository"],environment=env["name"],
                         engine=engine,state=state,health=health,volume=volume)
    if measure and rows:
        paths = {"/var/lib/docker/volumes/"+r["volume"]+"/_data":r for r in rows.values()}
        safe = [p for p in paths if Path(p).is_dir() and Path(p).resolve()==Path(p)]
        if safe:
            with contextlib.suppress(OSError,subprocess.SubprocessError):
                output = subprocess.run(["du","-skx","--",*safe],capture_output=True,text=True,timeout=8)
                if output.returncode==0:
                    for line in output.stdout.splitlines():
                        size,_,path = line.partition("\t")
                        if path in paths and size.isdigit():
                            paths[path]["sizeKiB"] = int(size)
    return sorted(rows.values(),key=lambda d:(d["app"],d["environment"],d["engine"]))


def db_read_target(payload):
    if "instance" not in payload:
        rows = [r for r in project_databases() if r["state"]=="running" and
                all(r[k]==payload.get(k) for k in ("app","environment","repository","volume","engine","id"))]
        if len(rows)!=1:
            raise ValueError("Database changed.")
        return rows[0]["id"]
    name = payload["instance"]
    engine = payload["engine"]
    if database_info(name)["engine"]!=engine:
        raise ValueError("Database changed.")
    row = subprocess.check_output(["docker","ps","--no-trunc","--filter",
        "label=com.docker.compose.project=pad-market-"+name,"--filter","label=com.docker.compose.service=main",
        "--format","{{.ID}}|{{.Image}}"],timeout=10,text=True).strip()
    if not re.fullmatch(r"[a-f0-9]{64}\|(?:docker\.io/(?:library/)?)?"+engine+r":[\w.-]+",row):
        raise ValueError("Invalid database container.")
    return row.split("|")[0]


def db_read_command(cid,args,source):
    result = subprocess.run(["docker","exec","-i",cid,*args],input=source.encode(),stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL,check=True,timeout=12)
    if len(result.stdout)>512000:
        raise ValueError("Response too large.")
    return json.loads(result.stdout)


def pg_query(cid,sql):
    # Never pass user SQL directly to psql. Only generated SELECTs reach this connection.
    return db_read_command(cid,["psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","app","-d","app"],
        "BEGIN READ ONLY; SET LOCAL search_path=pg_catalog; SET LOCAL statement_timeout='4s'; "
        "SET LOCAL lock_timeout='1s'; SET LOCAL work_mem='2MB'; SET LOCAL row_security=off; "
        "SET LOCAL standard_conforming_strings=on;\n"+sql+";\nROLLBACK;\n")


DB_IDENT = r'(?:"[a-zA-Z_][a-zA-Z0-9_]{0,62}"|[a-zA-Z_][a-zA-Z0-9_]{0,62})'
DB_SELECT = re.compile(
    rf"SELECT\s+(\*|{DB_IDENT}(?:\s*,\s*{DB_IDENT}){{0,15}})\s+FROM\s+(?:({DB_IDENT})\.)?({DB_IDENT})"
    rf"(?:\s+WHERE\s+({DB_IDENT})\s*=\s*('[^'\\\r\n]{{0,180}}'|-?[0-9]{{1,20}}|true|false))?"
    rf"(?:\s+ORDER\s+BY\s+({DB_IDENT})(?:\s+(ASC|DESC))?)?"
    r"(?:\s+LIMIT\s+([0-9]{1,2}))?(?:\s+OFFSET\s+([0-9]{1,5}))?\s*;?",re.ASCII|re.I)
DB_TABLES = """ FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE c.relkind='r' AND NOT c.relrowsecurity AND n.nspname !~ '^pg_'
    AND n.nspname <> 'information_schema' AND has_table_privilege(c.oid,'SELECT')
    AND n.nspname ~ '^[A-Za-z_][A-Za-z0-9_]*$' AND c.relname ~ '^[A-Za-z_][A-Za-z0-9_]*$'"""


def postgres_read(cid,req):
    if req["action"]=="tables":
        tables = pg_query(cid,"SELECT coalesce(json_agg(t),'[]') FROM (SELECT n.nspname AS schema,c.relname AS name,"
            "greatest(c.reltuples::bigint,0) AS estimate"+DB_TABLES+" ORDER BY 1,2 LIMIT 101) t")
        return dict(tables=tables[:100],more=len(tables)>100)
    sql = req["query"].strip()
    m = DB_SELECT.fullmatch(sql) if len(sql)<=1024 and req["action"]=="select" else None
    if not m:
        raise ValueError("Unsupported SELECT.")
    fields,schema,table,match,literal,sort,direction,limit,offset = m.groups()
    def ident(name):
        return name[1:-1] if name.startswith('"') else name.lower()
    schema,table = ident(schema or "public"),ident(table)
    limit,offset = int(limit or 15),int(offset or 0)
    if not 1<=limit<=25 or offset>10000:
        raise ValueError("Invalid page.")
    meta = pg_query(cid,"SELECT coalesce(json_agg(t),'[]') FROM (SELECT a.attname AS name,typ.typname AS type "
        "FROM pg_attribute a JOIN pg_type typ ON typ.oid=a.atttypid WHERE a.attrelid IN (SELECT c.oid"+
        DB_TABLES+f" AND n.nspname='{schema}' AND c.relname='{table}') AND a.attnum>0 AND NOT a.attisdropped "
        "AND typ.typnamespace='pg_catalog'::regnamespace AND typ.typtype='b' AND typ.typname NOT IN ('bytea','internal') "
        "AND a.attname ~ '^[A-Za-z_][A-Za-z0-9_]*$' ORDER BY a.attnum LIMIT 128) t")
    allowed = {c["name"]:c["type"] for c in meta if re.fullmatch(DB_IDENT,c["name"]) and '"' not in c["name"]}
    columns = list(allowed)[:16] if fields=="*" else [ident(s.strip()) for s in fields.split(",")]
    def sensitive(key):
        return re.search("password|passwd|secret|token|credential|private.?key|api.?key|session|hash|salt",key,re.I)
    for key in columns+[ident(k) for k in (match,sort) if k]:
        if key not in allowed:
            raise ValueError("Unknown field.")
    if not columns or any(sensitive(ident(k)) for k in (match,sort) if k):
        raise ValueError("Unsupported field.")
    cells = ["'[hidden]'::text" if sensitive(k) else f'left("{k}"::text,120)' for k in columns]
    source = f' FROM ONLY "{schema}"."{table}"'
    if match:
        value = literal.strip("'").encode().hex()
        source += f""" WHERE "{ident(match)}"::text=convert_from(decode('{value}','hex'),'UTF8')"""
    if sort:
        source += f' ORDER BY "{ident(sort)}" '+("DESC" if (direction or "").upper()=="DESC" else "ASC")
    rows = pg_query(cid,"SELECT coalesce(json_agg(t.cells),'[]') FROM (SELECT json_build_array("+
        ",".join(cells)+") AS cells"+source+f" LIMIT {limit+1} OFFSET {offset}) t")
    return dict(columns=columns,types=[allowed[k] for k in columns],rows=rows[:limit],more=len(rows)>limit,
                offset=offset,limit=limit,available=list(allowed))


def redis_read(cid,req,market):
    cursor,prefix = req.get("cursor","0"),req.get("prefix","")
    if req["action"]!="scan" or not re.fullmatch("[0-9]{1,20}",cursor) or not re.fullmatch("[A-Za-z0-9:_.@/-]{0,100}",prefix):
        raise ValueError("Unsupported scan.")
    # Read-only script returns metadata only, including for binary or oversized keys.
    script = """local r=redis.call('SCAN',ARGV[1],'MATCH',ARGV[2],'COUNT',20)
    local rows={}
    for _,k in ipairs(r[2]) do
      local label=string.sub(k,1,150)
      if string.find(label,'[^ -~]') then label='[binary key]' end
      table.insert(rows,{label,redis.call('TYPE',k).ok,redis.call('TTL',k)})
    end
    return {r[1],redis.call('DBSIZE'),rows}"""
    args=["redis-cli","--json","EVAL_RO",script,"0",cursor,prefix+"*"]
    if market:
        args=["sh","-ec",'''export REDISCLI_AUTH=$(awk '/^requirepass / {print $2}' /config/redis.conf); exec "$@"''',"redis",*args]
    next_cursor,count,rows = db_read_command(cid,args,"")
    return dict(columns=["Key","Type","TTL (seconds)"],rows=rows or [],cursor=str(next_cursor),total=count)


def database_read(payload):
    try:
        req=json.loads(payload["value"])
        if payload["engine"] not in DATABASES or (payload["engine"] not in ("postgres","redis") and req.get("action") not in ("details","connection","test-connection")):
            raise ValueError("Invalid engine.")
        with open("/run/lock/vps-launchpad.lock","a") as lock:
            fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
            cid=db_read_target(payload)
            if req["action"] in ("connection","test-connection"):
                data=connection_info(payload,cid,req["action"])
            elif req["action"]=="details":
                data=service_details(payload,cid)
            else:
                data=postgres_read(cid,req) if payload["engine"]=="postgres" else redis_read(cid,req,"instance" in payload)
        while len(json.dumps(data).encode())>18000 and len(data.get("rows",[]))>1:
            data["rows"].pop()
            data["more"]=True
        result=json.dumps(data)
        if len(result)>18000:
            raise ValueError("Result too large.")
        return True,result
    except (OSError,ValueError,TypeError,AttributeError,KeyError,subprocess.SubprocessError):
        return False,"Read failed. Refresh the inventory and check the query or database permissions."


def project_database_action(job):
    request = job["payload"]
    action = job["operation"].removeprefix("project-db-")
    with open("/run/lock/vps-launchpad.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        found = [row for row in project_databases() if all(row[k]==request.get(k)
                 for k in ("id","app","repository","environment","engine","volume"))]
        if len(found)==1 and action in ("publish","unpublish"):
            gateway_change(request,action=="publish")
            return
        if len(found)!=1 or (found[0]["state"] not in ("exited","created") if action=="start" else found[0]["state"]!="running"):
            raise ValueError("Stale or ambiguous project database.")
        row = found[0]
        if action in ("start","stop","restart"):
            flags = [] if action=="start" else ["--timeout","-1"]
            subprocess.run(["docker",action,*flags,row["id"]],capture_output=True,timeout=300,check=True)
        elif action=="backup":
            commands = {"postgres":'pg_dump -U app -Fc app',
                        "redis":'f=$(mktemp); trap \'rm -f "$f"\' EXIT; redis-cli --rdb "$f" >/dev/null && test -s "$f" && cat "$f"'}
            encrypted_dump(row["id"],row["engine"],request.get("recipient",""),commands,
                           "db-"+row["app"]+"-"+row["environment"])
        else:
            raise ValueError("Unknown project database action.")


def rotate_database(name,cid,credential):
    if not isinstance(credential,str) or not re.fullmatch("[a-f0-9]{64}",credential):
        raise ValueError("Invalid replacement credential.")
    info=database_info(name)
    engine=info["engine"]
    path=database_path(name)
    staged=path/"database.next"
    if staged.exists() or staged.is_symlink():
        raise ValueError("Incomplete previous rotation. Check credentials first.")
    def apply(value):
        if engine=="postgres":
            args=["psql","-X","-U","postgres","-d","app","-v","ON_ERROR_STOP=1"]
            command="ALTER ROLE app PASSWORD '"+value+"';\n"
        elif engine=="mysql":
            args=["sh","-ec",'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot app']
            command="ALTER USER 'app'@'%' IDENTIFIED BY '"+value+"';\n"
        elif engine=="mongo":
            args=["sh","-ec",'exec mongosh app -u admin -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --quiet --file /dev/stdin']
            command='db.updateUser("app",{pwd:"'+value+'"})\n'
        elif engine=="redis":
            args=["sh","-ec",'''export REDISCLI_AUTH=$(awk '/^requirepass / {print $2}' /config/redis.conf); exec redis-cli --raw -x CONFIG SET requirepass''']
            command=value
        result=subprocess.run(["docker","exec","-i",cid,*args],input=command.encode(),timeout=25,
                              capture_output=True,check=True)
        if engine=="redis":
            if result.stdout.strip()!=b"OK":
                raise ValueError("Rotation rejected.")
            # Redis uses a single-file bind mount, so keep the inode and file length.
            with (path/"redis.conf").open("r+b") as config:
                content=config.read()
                match=re.fullmatch(rb"appendonly yes\nrequirepass ([a-f0-9]{64})\n",content)
                if not match:
                    raise ValueError("Invalid Redis configuration.")
                config.seek(match.start(1))
                config.write(value.encode())
                config.flush()
                os.fsync(config.fileno())
    if engine=="redis" and (path/"redis.conf").read_text()!="appendonly yes\nrequirepass "+info["password"]+"\n":
        raise ValueError("Redis configuration modified.")
    write_private(staged,json.dumps({**info,"password":credential}))
    try:
        apply(credential)
        staged.replace(path/"database.json")
    except Exception:
        apply(info["password"])
        staged.unlink(missing_ok=True)
        raise


def database_action(job):
    payload = job["payload"]
    name = payload["instance"]
    action = job["operation"].split("-")[1]
    with open("/run/lock/vps-launchpad.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        engine = database_info(name)["engine"]
        if action in ("publish","unpublish"):
            gateway_change(payload,action=="publish")
            return
        if action=="rotate":
            if payload.get("confirm")!=name:
                raise ValueError("Confirm service name.")
            rotate_database(name,db_read_target(dict(instance=name,engine=engine)),payload["value"])
            return
        project = "pad-market-" + name
        ids = subprocess.check_output(["docker","ps","-aq","--no-trunc","--filter",
              "label=com.docker.compose.project="+project,"--filter","label=com.docker.compose.service=main"],
              timeout=15,text=True).strip()
        if not re.fullmatch("[a-f0-9]{64}", ids):
            raise ValueError("Missing or ambiguous database.")
        if action in ("start","stop","restart"):
            subprocess.run(["docker",action,ids],capture_output=True,timeout=90,check=True)
            return
        recipient = payload.get("recipient","")
        if action != "backup" or not re.fullmatch("age1[023456789acdefghjklmnpqrstuvwxyz]{58}", recipient) or not shutil.which("age"):
            raise ValueError("A valid age recipient and age installation are required.")
        commands = {
            "postgres": 'pg_dump -U postgres -Fc app',
            "mysql": 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump --single-transaction -uroot app',
            "mongo": 'mongodump --username admin --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db app --archive',
            "redis": 'export REDISCLI_AUTH=$(awk "/^requirepass / {print \\$2}" /config/redis.conf); f=$(mktemp); trap \'rm -f "$f"\' EXIT; redis-cli --rdb "$f" >/dev/null && cat "$f"'
        }
        encrypted_dump(ids,engine,recipient,commands,"database-"+name)


def encrypted_dump(ids,engine,recipient,commands,folder_name):
    if not re.fullmatch("age1[023456789acdefghjklmnpqrstuvwxyz]{58}",recipient) or not shutil.which("age"):
        raise ValueError("A valid public recipient and age installation are required.")
    folder = ROOT / "backups" / folder_name
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    target = folder / (time.strftime("%Y%m%d-%H%M%S", time.gmtime()) + "." + engine + ".age")
    with tempfile.TemporaryDirectory(dir=folder) as tmp:
        encrypted = Path(tmp) / "dump.age"
        with subprocess.Popen(["docker","exec",ids,"sh","-ec",commands[engine]], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as dump:
            try:
                subprocess.run(["age","-r",recipient,"-o",str(encrypted)],stdin=dump.stdout,
                               timeout=1500,check=True,stderr=subprocess.DEVNULL)
                if dump.wait(timeout=30) or encrypted.stat().st_size < 220:
                    raise ValueError("Database dump failed.")
                os.link(encrypted,target)
            finally:
                if dump.poll() is None:
                    dump.kill()


def install_supabase(path, project, port):
    """Install the reviewed upstream Docker distribution, exposing only its local gateway."""
    revision = "9a003b4ac08434d9b2cdce9d024ebf3785f653ca"
    def run(cwd, *args):
        return subprocess.run(args, cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True,
                              text=True, timeout=480, check=True).stdout
    run(path, "git", "init", "--quiet")
    run(path, "git", "remote", "add", "origin", "https://github.com/supabase/supabase.git")
    run(path, "git", "fetch", "--depth=1", "--filter=blob:none", "origin", revision)
    run(path, "git", "checkout", revision, "--", "docker")
    root = path / "docker"
    env = root / ".env"
    write_private(env, (root / ".env.example").read_text())
    run(root, "sh", "utils/generate-keys.sh", "--update-env")
    values=env.read_text().replace("http://localhost:8000", "http://localhost:"+str(port))
    if "this_password_is_insecure_and_should_be_updated" in values:
        raise ValueError("Supabase credentials were not initialized.")
    write_private(env, values)
    # Bind only the gateway. Postgres and the pooler remain private to this stack.
    compose=root / "docker-compose.yml"
    source=compose.read_text()
    source,count=re.subn(r'^      - .*:8000/tcp$', '      - "127.0.0.1:%d:8000/tcp"'%port,source,flags=re.M)
    source,removed=re.subn(r'    ports:\n      - \$\{POSTGRES_PORT\}:5432\n      - \$\{POOLER_PROXY_PORT_TRANSACTION\}:6543\n','',source)
    if count!=1 or removed!=1:
        raise ValueError("Unexpected gateway configuration.")
    write_private(compose,source)
    cmd=["docker","compose","-p",project,"-f",compose.name]
    config=json.loads(run(root,*cmd,"config","--format","json"))
    bindings=[p for service in config["services"].values() for p in service.get("ports",[])]
    if len(bindings)!=1 or bindings[0].get("host_ip")!="127.0.0.1" or str(bindings[0]["published"])!=str(port):
        raise ValueError("Expected only a private gateway.")
    run(root,*cmd,"up","-d","--wait","--wait-timeout","300")
    return True


def install_template(payload):
    name, port, template = payload.get("instance"), payload.get("port"), payload.get("template")
    if not isinstance(name,str) or not re.fullmatch("[a-z][a-z0-9-]{0,23}", name):
        raise ValueError("Invalid instance name.")
    credential = payload.get("value", secrets.token_hex(32))
    password = credential if template == "redis" else secrets.token_hex(32)
    if type(port) is not int or not 1024<=port<=65535:
        raise ValueError("Invalid marketplace port.")
    data = None if template=="supabase" else template_config(template, port, password)
    project = "pad-market-" + name
    root = ROOT / "marketplace"
    root.mkdir(mode=0o700, exist_ok=True)
    path = root / name
    with open("/run/lock/vps-launchpad.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if path.exists() or subprocess.check_output(["docker","ps","-aq","--filter","label=com.docker.compose.project="+project],timeout=15):
            return False
        if subprocess.check_output(["docker","volume","ls","-q","--filter","name=^"+project+"_"],timeout=15):
            return False
        path.mkdir(mode=0o700)
        if template=="supabase":
            return install_supabase(path,project,port)
        if template in DATABASES:
            configure_database(path, template, port, credential, data)
        if template == "redis":
            write_private(path/"redis.conf", "appendonly yes\nrequirepass " + password + "\n")
            # The host directory is root-only. Docker mounts just this file into Redis.
            os.chmod(path/"redis.conf", 0o644)
        write_private(path/"compose.json",json.dumps(data,indent=2))
        result = subprocess.run(["docker","compose","-p",project,"-f","compose.json","up","-d","--wait","--wait-timeout","150"],
                                cwd=path, stdin=subprocess.DEVNULL,capture_output=True, timeout=600)
        return result.returncode == 0


def backup_names(root):
    return [str(path.relative_to(root)) for path in sorted(root.glob("*/*.age"),
            key=lambda path:path.name,reverse=True)[:30] if path.is_file() and not path.is_symlink()]


OBSERVER = "pad-observer"
OBSERVER_HOME = ROOT / "observer"


def grant_details(payload):
    kind, source = payload.get("kind"), payload.get("source")
    ip = ipaddress.IPv4Address(source)
    if str(ip) != source or ip.is_unspecified or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
        raise ValueError("Use one source IPv4 address.")
    if kind == "key":
        key = payload.get("publicKey","")
        if not re.fullmatch(r"ssh-ed25519 [A-Za-z0-9+/]{68}",key):
            raise ValueError("Expected an Ed25519 public key.")
        raw = base64.b64decode(key.split()[1], validate=True)
        if not raw.startswith(b"\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20") or len(raw)!=51:
            raise ValueError("Invalid public key.")
        fingerprint = base64.b64encode(hashlib.sha256(raw).digest()).decode().rstrip("=")
        return dict(kind=kind,source=source,publicKey=key,label="SHA256:"+fingerprint)
    port = payload.get("port")
    if kind != "rule" or type(port) is not int or not 1024<=port<=65535 or port in (2375,2376,3306,5432,6379,11211,27017):
        raise ValueError("Invalid application port.")
    return dict(kind=kind,source=source,port=port,label="TCP "+str(port))


def read_grants():
    path = ROOT / "access.json"
    if not path.exists():
        return {}
    return json.loads(path.read_text())


def write_observer(grants):
    home = OBSERVER_HOME
    script = home / "report"
    try:
        user = pwd.getpwnam(OBSERVER)
    except KeyError:
        if home.exists():
            raise ValueError("Observer directory already exists.")
        home.mkdir(mode=0o755)
        home.chmod(0o755)
        script.write_text("#!/bin/sh\n/usr/bin/uptime\n/usr/bin/free -h\n/usr/bin/df -h /\n")
        script.chmod(0o755)
        subprocess.run(["useradd","--system","--no-create-home","--home-dir",str(home),
                        "--shell",str(script),OBSERVER],capture_output=True,check=True,timeout=15)
        user = pwd.getpwnam(OBSERVER)
    if (user.pw_uid==0 or user.pw_dir!=str(home) or user.pw_shell!=str(script)
            or home.is_symlink() or home.stat().st_uid!=0 or home.stat().st_mode & 0o022
            or script.is_symlink() or script.stat().st_uid!=0 or script.stat().st_mode & 0o022):
        raise ValueError("Unmanaged account.")
    folder = home / ".ssh"
    folder.mkdir(mode=0o755,exist_ok=True)
    if folder.is_symlink() or folder.stat().st_uid!=0 or folder.stat().st_mode & 0o022:
        raise ValueError("Unmanaged key directory.")
    folder.chmod(0o755)
    lines = ['restrict,from="'+g["source"]+'",command="'+str(script)+'" '+g["publicKey"]+"\n"
             for g in grants.values() if g["kind"]=="key"]
    with tempfile.NamedTemporaryFile("w",dir=folder,delete=False) as out:
        out.writelines(lines)
        os.fchmod(out.fileno(),0o644)
    os.replace(out.name,folder/"authorized_keys")


def firewall_grant(info, tag, remove):
    status = subprocess.check_output(["ufw","status"],text=True,timeout=10,env=dict(os.environ,LC_ALL="C"))
    if not status.startswith("Status: active"):
        raise ValueError("UFW is inactive.")
    port, source = str(info["port"]),info["source"]
    rules = [line for line in status.splitlines() if line.split() and line.split()[0] in (port,port+"/tcp") and source in line.split()]
    if remove:
        if len(rules)!=1 or not rules[0].endswith("# "+tag):
            raise ValueError("The original firewall rule has changed.")
    elif rules:
        raise ValueError("Existing firewall rule.")
    args = ["allow","proto","tcp","from",source,"to","any","port",port,"comment",tag]
    subprocess.run(["ufw",*(["--force","delete"] if remove else []),*args],check=True,capture_output=True,timeout=25)


def access_change(payload):
    with open("/run/lock/vps-launchpad.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        grants = read_grants()
        remove = payload.get("remove")
        if remove:
            if not re.fullmatch("[0-9a-f]{16}",remove) or remove not in grants:
                raise ValueError("Unknown grant.")
            info = grant_details(grants.pop(remove))
            tag = remove
        else:
            info = grant_details(payload)
            if info in grants.values() or len(grants)>=40:
                raise ValueError("Duplicate grant or grant limit reached.")
            tag = secrets.token_hex(8)
            grants[tag] = info
        # Stage the registry before changing host state, including on a full disk.
        write_private(ROOT/"access.next",json.dumps(grants))
        if info["kind"]=="key":
            write_observer(grants)
        else:
            firewall_grant(info,"pad-"+tag,bool(remove))
        os.replace(ROOT/"access.next",ROOT/"access.json")


def maintenance():
    data = {"grants":[dict(id=k,kind=v["kind"],source=v["source"],label=v["label"]) for k,v in read_grants().items()]}
    if shutil.which("apt"):
        result = subprocess.run(["apt","list","--upgradable"],text=True,capture_output=True,timeout=15,env=dict(os.environ,LC_ALL="C"))
        if result.returncode==0:
            packages=[s for s in result.stdout.splitlines() if "/" in s]
            data.update(updates=len(packages),security=sum("-security" in s for s in packages))
    return data


def stack_operation(job, config):
    approved = config.get("stacks", [])
    try:
        if job["operation"] == "access-change":
            try:
                access_change(job["payload"])
            except (ValueError,OSError,subprocess.SubprocessError):
                return False, "Access change failed. Check active UFW, overlapping rules and the managed observer account."
        if job["operation"].startswith("project-db-"):
            try:
                project_database_action(job)
            except (OSError, ValueError, subprocess.SubprocessError):
                return False, "Project database action failed. Refresh services and check the volume, state and backup prerequisites."
        if job["operation"].startswith("database-"):
            database_action(job)
        if job["operation"] == "template-install" and not install_template(job["payload"]):
            return False, "Existing instance, reserved storage or startup failure. Inspect the server before retrying."
        if job["operation"].startswith("service-") and not service_action(job):
            return False, "Service changed or is protected. Refresh the inventory."
        if job["operation"] in ("stack-redeploy","stack-release"):
            name = job["payload"].get("name")
            if name not in approved:
                return False, "Stack not approved on this server."
            base, _ = current_release(name)
            with (base / "deploy.lock").open("a") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    return False, "Another deployment is running. Refresh after it finishes."
                _, dest = current_release(name)
                if dest.name != job["payload"].get("release"):
                    return False, "The active release changed. Refresh before redeploying."
                if job["operation"]=="stack-release":
                    try:
                        with (ROOT / ("job-" + job["id"] + ".log")).open("xb") as log:
                            stack_switch(base,dest,job["payload"],log)
                    except (ValueError,OSError,KeyError,TypeError,subprocess.SubprocessError):
                        return False,"Release failed. Refresh services and verify health, GitHub access and local image availability before retrying."
                else:
                    dc = ["docker", "compose", "--env-file", str(base / ".env"), "-p", name, "-f", "compose.yaml"]
                    if (dest / "stack-override.json").exists():
                        dc.extend(["-f", "stack-override.json"])
                    with (ROOT / ("job-" + job["id"] + ".log")).open("xb") as log:
                        for args, limit in [(["config","-q"],60), (["build"],3000),
                                            (["up","-d","--no-build","--wait","--wait-timeout","300"],400)]:
                            subprocess.run(dc + args, cwd=dest, check=True, timeout=limit, stdin=subprocess.DEVNULL,
                                           stdout=log, stderr=subprocess.STDOUT)
        snapshot = {"stacks": [], "services": []}
        for name in approved:
            with contextlib.suppress(OSError,ValueError,subprocess.SubprocessError):
                snapshot["stacks"].append(stack_report(name))
        try:
            items = service_inventory()
            volumes = subprocess.check_output(["docker","volume","ls","--format","{{.Name}}"], timeout=15, text=True)
            with contextlib.suppress(OSError,ValueError,subprocess.SubprocessError):
                snapshot["maintenance"] = maintenance()
            snapshot["databases"] = database_inventory(items)
            snapshot["ageAvailable"] = bool(shutil.which("age"))
            try:
                rows = project_databases(measure=True)
                snapshot["projectDatabases"] = []
                budget = 44000 - len(json.dumps(snapshot))
                for row in rows:
                    name,path,_,_=cli_endpoint(row)
                    endpoint=path/"tls"/"endpoint.json"
                    if endpoint.is_file():
                        cfg=json.loads(endpoint.read_text())
                        row["endpoint"]={k:cfg[k] for k in ("hostname","port","sources","expires")}
                        row["endpoint"]["active"]=any(s.get("name")=="pad-tls-"+name and s.get("state")=="running" for s in items)
                    budget -= len(json.dumps(row)) + 2
                    if budget < 0:
                        snapshot["truncated"] = True
                        break
                    snapshot["projectDatabases"].append(row)
            except (OSError, ValueError, subprocess.SubprocessError):
                snapshot["databaseScanFailed"] = True
            snapshot["volumes"] = [v[:100] for v in volumes.splitlines()[:50]]
            snapshot["backups"] = backup_names(ROOT/"backups")
            snapshot["reboot"] = Path("/var/run/reboot-required").exists()
            snapshot["firewall"] = "Unknown"
            if shutil.which("ufw"):
                status = subprocess.run(["ufw","status"], timeout=10, capture_output=True, text=True, env=dict(os.environ,LC_ALL="C"))
                snapshot["firewall"] = "Active" if status.stdout.startswith("Status: active") else "Inactive" if status.stdout.startswith("Status: inactive") else "Unknown"
            budget = 48000 - len(json.dumps(snapshot))
            for item in items:
                budget -= len(json.dumps(item)) + 2
                if budget < 0:
                    snapshot["truncated"] = True
                    break
                snapshot["services"].append(item)
        except (OSError, subprocess.SubprocessError):
            snapshot["unavailable"] = True
        return True, json.dumps(snapshot, separators=(",",":"))
    except (OSError, ValueError, subprocess.SubprocessError):
        if job["operation"]=="database-publish":
            return False,"TLS gateway failed. Check public client IPs, an unused port, Docker image access and OpenSSL. Scan for current status."
        if job["operation"]=="database-rotate":
            return False,"Password change failed. Verify credentials before retrying."
        return False, "Stack operation failed. Check the active release and local agent logs."


def stream_logs(common, container):
    import select
    # Limit each subscription so other signed jobs can run between windows.
    with subprocess.Popen(["bash", str(ROOT / "manage.sh"), *common, "logs-read"],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT) as proc:
        proc.stdin.write((container + "\n100\n1\n").encode())
        proc.stdin.close()
        end, last, tail = time.monotonic() + 10, 0, b""
        try:
            while time.monotonic() < end:
                if select.select([proc.stdout], [], [], 0.5)[0]:
                    data = os.read(proc.stdout.fileno(), 8192)
                    if not data:
                        break
                    tail = (tail + data)[-8000:]
                if tail and time.monotonic() - last >= 2:
                    print(json.dumps({"tail": tail.decode(errors="replace")}), flush=True)
                    last = time.monotonic()
        finally:
            if proc.poll() is None:
                proc.kill()
        return True, tail.decode(errors="replace") or "No recent output."


def build_options(build):
    root = build.get("root", "")
    script = build.get("script", "")
    if len(root) > 180 or root and any(not re.fullmatch(r"[a-zA-Z0-9_@-][a-zA-Z0-9_@.-]*", part) for part in root.split("/")):
        raise ValueError("Invalid build directory.")
    if script and not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_:.-]{0,79}", script):
        raise ValueError("Invalid build script.")
    return dict(LAUNCHPAD_SOURCE_ROOT=root, LAUNCHPAD_BUILD_SCRIPT=script)


def env_records(pairs):
    records = {}
    if not isinstance(pairs, list) or not 1 <= len(pairs) <= 100:
        raise ValueError("Invalid environment.")
    for name, value in pairs:
        if (not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,127}", name) or name in ("PORT", "NODE_ENV")
                or name in records or not isinstance(value, str) or "\0" in value or len(value.encode()) > 16000):
            raise ValueError("Invalid variable.")
        encoded = base64.b64encode(value.encode()).decode()
        records[name] = name + (":" + encoded if encoded else "=") + "\n"
    return "".join(records.values())


def saved_env(path):
    index = path.with_name("."+path.name+".launchpad-values")
    for file in (path,index):
        if file.is_symlink() or (file.exists() and (not file.is_file() or file.stat().st_size>1048576)):
            raise ValueError("Invalid settings file.")
    if not path.exists() and not index.exists():
        return None
    raw = path.read_bytes()
    if index.exists():
        checksum,_,raw_records = index.read_bytes().partition(b"\n")
        if hashlib.sha256(raw).hexdigest().encode()!=checksum:
            raise ValueError("Settings index mismatch.")
        raw = raw_records
    result = {}
    for line in raw.decode().split("\n"):
        if not line or line.startswith("#"):
            continue
        match = re.fullmatch(r"([A-Za-z_][A-Za-z0-9_]*)([:=])(.*)",line)
        if not match:
            raise ValueError("Invalid environment record.")
        name,sep,value = match.groups()
        result[name] = base64.b64decode(value,validate=True).decode() if sep==":" else value
    return result


def snapshot_files(directory,scope,repo,version):
    if scope not in ("app.env","build.env") or not re.fullmatch(r"[0-9]{19}",version):
        raise ValueError("Invalid version.")
    history = directory/("."+scope+".vpspad-history")
    folder = history/version
    if history.is_symlink() or folder.is_symlink():
        raise ValueError("Unsafe history.")
    files = {}
    for name in ("source","records","repository","checksums"):
        file = folder/name
        if file.is_symlink() or not file.is_file() or file.stat().st_size>1048576:
            raise ValueError("Invalid snapshot.")
        files[name] = file.read_bytes()
    expected = "".join(hashlib.sha256(files[n]).hexdigest()+"  "+n+"\n" for n in ("source","records","repository"))
    if files["checksums"]!=expected.encode() or files["repository"].decode().strip()!=repo:
        raise ValueError("Snapshot mismatch.")
    return files["source"],files["records"]


def history_list(directory,scope,repo):
    root = directory/("."+scope+".vpspad-history")
    if root.is_symlink() or not root.is_dir():
        return []
    versions = sorted((p.name for p in root.iterdir() if re.fullmatch("[0-9]{19}",p.name)),reverse=True)
    result = []
    for version in versions[:10]:
        try:
            _,records = snapshot_files(directory,scope,repo,version)
            count = sum(bool(re.match(rb"^[A-Za-z_][A-Za-z0-9_]*[:=]",line)) for line in records.splitlines())
            result.append({"id":version,"count":count})
        except (OSError,ValueError):
            continue
    return result


def environment_report(directory,repo,env,containers):
    owner = directory/".launchpad-owner"
    if directory.is_symlink() or directory.parent.is_symlink() or (directory.exists() and
            (owner.is_symlink() or not owner.is_file() or owner.read_text().splitlines()[:3]!=[repo,env["domain"],str(env["hostPort"])])):
        raise ValueError("Environment ownership mismatch.")
    runtime,build = (saved_env(directory/name) for name in ("app.env","build.env"))
    report = {"replicas":len(containers),"runtime":None,"build":None,"empty":{},"revision":{},"history":{}}
    for scope,values in (("app.env",runtime),("build.env",build)):
        report["history"][scope] = history_list(directory,scope,repo)
        report["empty"][scope] = sorted(k for k,v in (values or {}).items() if v=="")
        if values is None:
            report["revision"][scope] = "absent"
        else:
            st = (directory/scope).stat()
            report["revision"][scope] = f"{st.st_dev}:{st.st_ino}:{st.st_size}:{st.st_mtime_ns//1000000000}"
    if runtime is not None:
        report["runtime"] = {key:("offline" if not containers else
            "missing" if any(key not in c for c in containers) else
            "matched" if all(c[key]==value for c in containers) else "changed")
            for key,value in sorted(runtime.items())}
    if build is not None:
        report["build"] = sorted(build)
    result = json.dumps(report)
    if len(result)>60000:
        raise ValueError("Too many keys to display.")
    return result


def check_environment(app,repo,env):
    with open("/run/lock/vps-launchpad.lock","a") as lock:
        fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
        group = app+"-"+env["name"]
        ids = [s["id"] for s in service_inventory() if s["managed"] and s["group"]==group and s["state"]=="running"]
        containers = []
        if ids:
            output = subprocess.check_output(["docker","container","inspect","--format","{{json .Config.Env}}",*ids],
                                              text=True,timeout=20,stderr=subprocess.DEVNULL)
            for line in output.splitlines():
                containers.append(dict(entry.split("=",1) for entry in json.loads(line) if "=" in entry))
            if len(containers)!=len(ids):
                raise ValueError("App replicas changed.")
        return environment_report(Path("/opt/apps")/app/env["name"],repo,env,containers)


def prepare_transfer(payload,app,repo,env,restore,root=Path("/opt/apps")):
    scope = payload["scope"]
    if scope not in ("app.env","build.env"):
        raise ValueError("Invalid scope.")
    directory = root/app/env["name"]
    target = json.loads(environment_report(directory,repo,env,[]))
    if target["revision"][scope]!=payload["revision"]:
        raise ValueError("Destination changed.")
    if restore:
        source,records = snapshot_files(directory,scope,repo,payload["snapshot"])
        lines = [line for line in records.decode().split("\n") if line and not line.startswith("#")]
        return base64.b64encode(source).decode()+"\n"+"".join(line+"\n" for line in lines)
    src,repository,source_env,_ = checked_payload(payload["source"])
    origin = root/src/source_env["name"]
    if origin==directory:
        raise ValueError("Choose another environment.")
    report = json.loads(environment_report(origin,repository,source_env,[]))
    if report["revision"][scope]!=payload["sourceRevision"]:
        raise ValueError("Source changed.")
    values = saved_env(origin/scope)
    return env_input([[key,values[key]] for key in payload["keys"]])


def env_input(pairs):
    records = env_records(pairs)
    # Use the CLI append protocol, preserving comments, untouched keys and its checksum index.
    source = []
    for name,value in pairs:
        for quote in ("'", '"', "`"):
            if quote not in value and (quote != '"' or not re.search(r"\\[nr]", value)):
                source.append(name+"="+quote+value+quote+"\n")
                break
        else:
            raise ValueError("Cannot serialize this variable as dotenv.")
    encoded = base64.b64encode("".join(source).encode()).decode()
    return "append:"+encoded+"\n"+records


def project_action(app, repo, env, action):
    project = app + "-" + env["name"]
    owner = Path("/opt/apps") / app / env["name"] / ".launchpad-owner"
    with open("/run/lock/vps-launchpad.lock", "a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if owner.is_symlink() or owner.read_text().splitlines()[:3] != [repo, env["domain"], str(env["hostPort"])]:
            raise ValueError("Project settings differ from the deployed app.")
        states = ("created", "exited") if action == "start" else ("running",)
        ids = [s["id"] for s in service_inventory() if s["managed"] and s["group"] == project and s["state"] in states]
        if not ids:
            return False, "No eligible application replicas. Check Services on the server."
        subprocess.run(["docker", action, *ids], check=True, capture_output=True, timeout=150)
        return True, "Applied " + action + " to " + str(len(ids)) + " app replica(s)."


# Build commands, source excerpts and arbitrary container output may contain secrets.
# Only pass recognized messages or fixed summaries across the privileged helper boundary.
def build_message(line):
    line = re.sub(r"\x1b\[[0-9;]*m", "", line).strip()
    if line in ("Rollback completed.", "Rollback incomplete. The next deployment will retry recovery."):
        return line
    if re.fullmatch(r"VPS port \d{1,5} is already in use. Choose another port in Launchpad\.", line):
        return "VPS port already in use"
    if line.startswith("VPS_STAGE "):
        stage = line[10:]
        return stage if stage in ("Preparing source", "Building image", "Starting services",
                                  "Checking app health", "Updating HTTPS", "Rolling update", "Starting candidate",
                                  "Routing candidate", "Handoff complete", "Handoff unavailable") else None
    step = re.fullmatch(r"#(\d{1,4}) (.+)", line)
    if not step:
        return None
    number, body = step.groups()
    if re.fullmatch(r"(DONE|CACHED|ERROR)( \d{1,5}(\.\d{1,3})?s)?", body):
        return "Build step " + number + " " + body
    if body.startswith("ERROR:"):
        code = re.search(r"exit code: (\d{1,3})\b", body)
        return "Build step " + number + " ERROR" + (" · exit code " + code[1] if code else "")
    prefix = "#" + number + " "
    layer = re.match(r"\[[^]]{1,64}\] (RUN|COPY|WORKDIR|FROM|ADD|ENV|CMD|ENTRYPOINT)\b", body)
    if layer:
        return prefix + layer[1] + " layer"
    if body.startswith("[internal] load build context"):
        return prefix + "Loading build context"
    if body.startswith("exporting "):
        return prefix + "Exporting image"
    body = re.sub(r"^\d{1,5}\.\d{1,4}\s+", "", body).strip()
    message = re.fullmatch(
        r"(?:[✓▲○]\s*)?(?:"
        r"Next\.js \d{1,3}\.\d{1,3}\.\d{1,4}(?: \((?:Turbopack|webpack)\))?|"
        r"Creating an optimized production build|Running TypeScript|Checking validity of types|"
        r"Collecting page data|Finalizing page optimization|Collecting build traces|"
        r"Generat(?:ing|ed) static pages(?: \(\d{1,6}/\d{1,6}\))?|"
        r"Compiled successfully|Failed to compile|Build failed|computing gzip size|"
        r"rendering chunks|transforming|built|vite v\d{1,2}\.\d{1,3}\.\d{1,4} building for production|"
        r"\d{1,6} modules transformed|added \d{1,6} packages?(?:, and audited \d{1,6} packages?)?|"
        r"found \d{1,5} vulnerabilities|Packages: \+\d{1,6}|"
        r"Progress: resolved \d{1,6}, reused \d{1,6}, downloaded \d{1,6}, added \d{1,6}(?:, done)?|"
        r"npm (?:ERR!|error) code (?:ERESOLVE|EACCES|ENOENT|E404|E401|EINTEGRITY|ETIMEDOUT|EUSAGE|ENOSPC)"
        r")(?: using \d{1,3} workers?)?(?: \(\d{1,6}/\d{1,6}\))?(?: in \d{1,5}(?:\.\d{1,3})?m?s)?[. …]{0,5}", body)
    if message:
        return prefix + body
    issue = re.search(r"\berror TS(\d{3,5}):", body)
    if issue:
        return prefix + "TypeScript error TS" + issue[1]
    for marker in ("Module not found", "Type error", "JavaScript heap out of memory",
                   "No space left on device", "Cannot find module", "SyntaxError"):
        if marker in body:
            return prefix + marker
    return None


def build_events(path, stop):
    previous = None
    with path.open(errors="replace") as stream:
        while True:
            finished = stop.wait(1)
            if not finished:
                # Keep accepting cancellation during quiet builds.
                print(json.dumps({"progress": ""}), flush=True)
            for _ in range(4000):
                line = stream.readline(4096)
                if not line:
                    break
                event = build_message(line)
                if event and event != previous:
                    previous = event
                    print(json.dumps({"progress": event}), flush=True)
            if finished:
                break


def console_command(payload):
    diagnostic = payload.get("diagnostic")
    if diagnostic:
        return {"uptime":["uptime"],"disk":["df","-h","/"],"memory":["free","-h"],
                "containers":["docker","stats","--no-stream","--format","{{.Name}}  {{.CPUPerc}}  {{.MemUsage}}"],
                "failed":["systemctl","--failed","--no-pager","--no-legend"]}[diagnostic], None
    cid, command = payload["container"], payload["value"]
    if (not re.fullmatch("[a-f0-9]{64}",cid) or not command.strip() or len(command.encode()) > 4096
            or "\0" in command or not any(s.get("id")==cid and s["managed"] and s["state"]=="running" for s in service_inventory())):
        raise ValueError("Select a managed application.")
    meta = json.loads(subprocess.check_output(["docker","inspect","--type","container",cid],timeout=10))[0]
    host = meta["HostConfig"]
    if (host["Privileged"] or host.get("CapAdd") or host.get("Devices") or host.get("PidMode")=="host"
            or host.get("NetworkMode")=="host" or any(m["Type"]=="bind" for m in meta["Mounts"])):
        raise ValueError("Container does not qualify for console access.")
    # Input only goes to a shell inside the selected app.
    return ["docker","exec","-i",cid,"timeout","-k","2","20","sh","-s"], command.encode()+b"\n"


def console_run(payload):
    import select
    args, data = console_command(payload)
    with subprocess.Popen(args,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.STDOUT) as proc:
        try:
            if data:
                proc.stdin.write(data)
            proc.stdin.close()
            output = bytearray()
            deadline = time.monotonic() + 26
            while time.monotonic() < deadline:
                if not select.select([proc.stdout],[],[],0.5)[0]:
                    continue
                chunk = os.read(proc.stdout.fileno(),4096)
                if not chunk:
                    return proc.wait(timeout=3)==0, output.decode(errors="replace") or "(no output)"
                output.extend(chunk)
                if len(output)>16000:
                    return False, output[:16000].decode(errors="replace")+"\nOutput limit reached."
            return False, "Time limit reached."
        finally:
            if proc.poll() is None:
                proc.kill()


def desired_replicas(current, cpu, settings):
    low, high, threshold = (settings[k] for k in ("minimum", "maximum", "threshold"))
    if (not all(type(n) is int for n in (low,high,threshold,current)) or not 1 <= low <= high <= 8
            or not 1 <= current <= 8 or not 30 <= threshold <= 95 or not 0 <= cpu <= 100000):
        raise ValueError("Invalid capacity policy.")
    if current < low or (current < high and cpu >= threshold):
        return current + 1
    if current > high or (current > low and cpu < threshold / 3):
        return current - 1
    return current


def replica_cpu(project, count):
    ids = [s["id"] for s in service_inventory() if s["managed"] and s["group"] == project and s["state"] == "running"]
    if len(ids) != count:
        return None
    values = []
    for sample in range(3):
        report = subprocess.check_output(["docker","stats","--no-stream","--format","{{.CPUPerc}}",*ids], text=True, timeout=20)
        lines = report.strip().splitlines()
        if len(lines) != count or not all(re.fullmatch(r"[0-9]+(?:[.][0-9]+)?%", line) for line in lines):
            return None
        values.extend(float(v[:-1]) for v in lines)
    return sum(values)/len(values)



# Owner maintenance uses only signed operations, never caller-supplied paths.
CARE_BACKUPS = Path("/var/backups/dimarak-projects")
CARE_APPS = Path("/opt/apps")
CARE_SETTINGS = ("fs.protected_hardlinks", "fs.protected_symlinks", "kernel.dmesg_restrict")
CARE_CONF = Path("/etc/sysctl.d/99-dimarak-launchpad.conf")


class CareError(Exception):
    pass


def require_care(ok, message="VPS state changed. Run another review."):
    if not ok:
        raise CareError(message)


def care_run(*args):
    return subprocess.check_output(args, text=True, timeout=30, stderr=subprocess.DEVNULL).strip()


def care_backups():
    require_care(CARE_BACKUPS.resolve() == CARE_BACKUPS)
    if not CARE_BACKUPS.exists():
        return []
    info = CARE_BACKUPS.stat()
    require_care(info.st_uid == 0 and not info.st_mode & 0o077, "Check private backup directory permissions.")
    files = []
    for path in CARE_BACKUPS.glob("*.tar.gz"):
        match = re.fullmatch(r"[a-z0-9-]{1,40}-(?:production|development)-([a-f0-9-]{36})\.tar\.gz", path.name)
        if not match or path.is_symlink() or not path.is_file():
            continue
        info = path.stat()
        if info.st_uid or info.st_nlink != 1 or info.st_mode & 0o077:
            continue
        files.append(dict(name=path.name, id=match[1], size=info.st_size, date=int(info.st_mtime),
                          stamp=f"{info.st_dev}-{info.st_ino}-{info.st_ctime_ns}"))
    return sorted(files, key=lambda f: (-f["date"], f["name"]))


def care_volume(project, kind, existing, created):
    name = project + "_" + kind
    if not existing:
        nonce = secrets.token_hex(16)
        care_run("docker", "volume", "create", "--label", "com.docker.compose.project="+project,
                 "--label", "com.docker.compose.volume="+kind, "--label", "dimarak.restore="+nonce, name)
    volume = json.loads(care_run("docker", "volume", "inspect", name))[0]
    labels = volume.get("Labels") or {}
    if not existing:
        require_care(labels.get("dimarak.restore") == nonce)
        created.append(name)
    mount = Path(volume["Mountpoint"])
    require_care(volume["Driver"] == "local" and not volume.get("Options") and
                 labels.get("com.docker.compose.project") == project and labels.get("com.docker.compose.volume") == kind
                 and mount.is_absolute() and mount.parts[-3:] == ("volumes", name, "_data")
                 and mount.resolve() == mount and mount.is_dir()
                 and not care_run("docker", "ps", "-aq", "--filter", "volume="+name),
                 "A data volume is attached or has unexpected ownership.")
    if not existing:
        require_care(not any(mount.iterdir()))
    return mount


def restore_archive(path, payload):
    import tarfile
    app, repo, env, _ = checked_payload(payload)
    project = app + "-" + env["name"]
    target = CARE_APPS / app / env["name"]
    base = Path("/usr/local/lib/vps-launchpad")
    require_care(target.resolve() == target and not os.path.lexists(target) and
                 not any(os.path.lexists(p) for p in (base/"blocked-targets"/project, base/"team-targets"/project,
                                                       base/("deploy-"+project))) and
                 not care_run("docker", "ps", "-aq", "--filter", "label=com.docker.compose.project="+project),
                 "The target already exists or is managed elsewhere.")
    target.parent.mkdir(parents=True, exist_ok=True)
    for directory in (CARE_APPS, target.parent):
        require_care(directory.stat().st_uid == 0 and not directory.stat().st_mode & 0o022)
    allowed = {".launchpad-owner", "app.env", "build.env", ".app.env.launchpad-values",
               ".build.env.launchpad-values", "postgres.env", "redis.env"}
    prefix = f"opt/apps/{app}/{env['name']}/"
    existing = set(care_run("docker", "volume", "ls", "-q").splitlines())
    created, volumes = [], {}
    try:
        with tempfile.TemporaryDirectory(dir=target.parent) as temp, tarfile.open(path, "r:gz") as archive:
            stage = Path(temp)/"restore"
            stage.mkdir(mode=0o700)
            plan = None
            for item in archive:
                name = item.name
                require_care(not name.startswith("/") and ".." not in name.split("/"))
                if name == "plan.json":
                    require_care(plan is None and item.isfile() and item.size <= 131072)
                    plan = json.load(archive.extractfile(item))
                    require_care(plan == dict(app=app, repository=repo, appPort=payload["appPort"], environments=[env]))
                    continue
                if name.startswith(prefix) and name[len(prefix):] in allowed:
                    require_care(item.isfile() and item.size <= 16777216)
                    with (stage/name[len(prefix):]).open("xb") as out:
                        os.fchmod(out.fileno(), 0o600)
                        shutil.copyfileobj(archive.extractfile(item), out)
                    continue
                match = re.fullmatch(r".+/volumes/"+re.escape(project)+r"_(pgdata|redisdata)/_data(?:/(.*))?", name)
                if not match:
                    continue
                kind, relative = match.groups()
                present = project+"_"+kind in existing
                if kind not in volumes:
                    require_care(not relative and item.isdir() and not (present and payload["removeData"]),
                                 "A replacement data volume exists. Use the latest matching backup or restore manually.")
                    volumes[kind] = care_volume(project, kind, present, created)
                if present:
                    continue
                require_care((item.isdir() or item.isfile()) and 0 <= item.uid <= 65535 and 0 <= item.gid <= 65535)
                dest = volumes[kind]/(relative or "")
                require_care(not relative or all(part not in ("", ".", "..") for part in relative.split("/")))
                if item.isdir():
                    if relative:
                        dest.mkdir()
                else:
                    with dest.open("xb") as out:
                        shutil.copyfileobj(archive.extractfile(item), out)
                os.chown(dest, item.uid, item.gid)
                os.chmod(dest, item.mode & 0o777)
            require_care(plan and (stage/".launchpad-owner").read_text().splitlines() ==
                         [repo, env["domain"], str(env["hostPort"])])
            for kind, credential in (("pgdata","postgres.env"), ("redisdata","redis.env")):
                require_care((project+"_"+kind not in existing or kind in volumes) and
                             (kind not in volumes or (stage/credential).is_file()), "Data and credentials do not match.")
            require_care(not os.path.lexists(target))
            stage.rename(target)
    except Exception:
        for name in created:
            with contextlib.suppress(Exception):
                care_run("docker", "volume", "rm", name)
        raise


def care_images(projects):
    items = []
    for app, env, repo in projects:
        require_care(re.fullmatch(r"[a-z0-9][a-z0-9-]{0,39}", app) and env in ("production","development"))
        project = app+"-"+env
        directory = CARE_APPS/app/env
        owner = directory/".launchpad-owner"
        if owner.resolve() != owner or not owner.is_file() or owner.read_text().splitlines()[:1] != [repo]:
            continue
        configs = [p for p in directory.glob("*.y*ml*") if p.is_file() and not p.is_symlink()]
        if not configs:
            continue
        protected = "\n".join(p.read_text() for p in configs)
        listing = care_run("docker","image","ls","--no-trunc","--format","{{.Repository}}:{{.Tag}} {{.ID}}",project)
        releases = [line.split() for line in listing.splitlines() if re.fullmatch(
            re.escape(project)+r":[0-9a-f]{40}-[A-Za-z0-9]+ sha256:[0-9a-f]{64}",line)]
        for ref, digest in releases[3:]:
            if ref not in protected and not care_run("docker","ps","-aq","--filter","ancestor="+digest):
                items.append(dict(ref=ref,digest=digest))
                if len(items) == 40:
                    return items
    return items


def care_security():
    settings = {}
    for key in CARE_SETTINGS:
        try:
            settings[key] = care_run("sysctl","-n",key)
        except (OSError, subprocess.SubprocessError):
            settings[key] = "unknown"
    ssh = {}
    with contextlib.suppress(OSError, subprocess.SubprocessError):
        for line in care_run("sshd","-T").splitlines():
            key, _, value = line.partition(" ")
            if key in ("passwordauthentication","permitrootlogin","maxauthtries"):
                ssh[key] = value
    return dict(settings=settings, ssh=ssh, changes=[k for k,v in settings.items() if v=="0"])


def care_harden(changes):
    require_care(changes and changes == care_security()["changes"])
    require_care(CARE_CONF.resolve() == CARE_CONF)
    old = CARE_CONF.read_text() if CARE_CONF.exists() else ""
    require_care(all(line in {k+" = 1" for k in CARE_SETTINGS} for line in old.splitlines()),
                 "Existing system policy is managed separately.")
    applied = []
    with tempfile.TemporaryDirectory(dir=CARE_CONF.parent) as temp:
        conf = Path(temp)/"policy"
        conf.write_text("".join(k+" = 1\n" for k in CARE_SETTINGS if k in changes or k+" = 1" in old.splitlines()))
        try:
            for key in changes:
                care_run("sysctl","-w",key+"=1")
                applied.append(key)
                require_care(care_run("sysctl","-n",key) == "1")
            conf.replace(CARE_CONF)
        except Exception:
            for key in applied:
                with contextlib.suppress(Exception):
                    care_run("sysctl","-w",key+"=0")
            raise CareError("Policy update failed. Review live settings before retrying.")


def host_care(operation, payload):
    try:
        with open("/run/lock/vps-launchpad.lock","a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            require_care(-30 <= time.time()-payload["approved"] < 300, "Approval expired. Run a fresh review.")
            if operation == "host-review":
                if payload["section"] == "backups":
                    files = care_backups()
                    offset = payload["page"]*50
                    report = dict(files=files[offset:offset+50], more=len(files)>offset+50)
                elif payload["section"] == "cleanup":
                    usage = shutil.disk_usage("/")
                    report = dict(images=care_images(payload["projects"]),free=usage.free,total=usage.total)
                else:
                    report = care_security()
                return True, json.dumps(report)
            if operation == "host-harden":
                care_harden(payload["changes"])
                return True, "Kernel protections applied and verified."
            if operation == "host-cleanup":
                images = care_images(payload["projects"])
                require_care(images and images == payload["images"])
                count = 0
                for image in images:
                    ref = image["ref"]
                    if (care_run("docker","image","inspect","--format","{{.Id}}",ref) == image["digest"]
                            and not care_run("docker","ps","-aq","--filter","ancestor="+image["digest"])):
                        care_run("docker","image","rm","--no-prune",ref)
                        count += 1
                return True, f"Removed {count} of {len(images)} release tags."
            file = payload["file"]
            require_care(file in care_backups())
            path = CARE_BACKUPS/file["name"]
            if operation == "deleted-purge":
                path.unlink()
                return True, "Recovery archive permanently deleted."
            require_care(operation == "deleted-restore")
            restore_archive(path,payload)
            return True, "Restored offline. Check environment settings and redeploy to enable traffic."
    except CareError as error:
        return False, str(error)
    except BlockingIOError:
        return False, "VPS busy. Review again after deployment."
    except Exception:
        return False, "Operation stopped. Check disk space, ownership and VPS services, then review again."


def execute(job, config):
    if job["operation"] in ("host-review", "host-cleanup", "host-harden", "deleted-purge", "deleted-restore"):
        return host_care(job["operation"],job["payload"])
    payload, operation = job["payload"], job["operation"]
    if operation == "database-read":
        return database_read(payload)
    if operation == "console-run":
        return console_run(payload)
    if operation in ("access-change", "stack-status", "stack-redeploy", "stack-release", "project-db-start", "project-db-stop", "project-db-restart", "project-db-backup", "project-db-publish", "project-db-unpublish", "database-publish", "database-unpublish", "database-rotate", "service-start", "service-stop", "service-restart", "database-start", "database-stop", "database-restart", "database-backup", "template-install"):
        return stack_operation(job, config)
    if operation in ("project-stop", "project-start", "project-restart"):
        app, repo, env, _ = checked_payload(payload)
        return project_action(app, repo, env, operation.split("-")[1])
    if operation == "discover":
        return True, json.dumps(discovery_report())
    app, repo, env, email = checked_payload(payload)
    if operation=="env-check":
        try:
            return True,check_environment(app,repo,env)
        except (ValueError,OSError,subprocess.SubprocessError):
            return False,"Cannot verify project ownership, environment files or app containers. Run checks and retry."
    runtime = dict(os.environ)
    if env.get("homepageCheck") is True or env.get("internal") is True:
        runtime["LAUNCHPAD_HEALTH_PATH"] = "/"
    if operation=="deploy" and env.get("workers"):
        if "LAUNCHPAD_WORKERS" not in (ROOT / "deploy.sh").read_text():
            return False, "Update the deployment helper before adding workers."
        runtime["LAUNCHPAD_WORKERS"]=json.dumps(env["workers"])
    aliases = env.get("aliases", [])
    if not isinstance(aliases, list) or len(aliases) > 19 or any(
            not isinstance(host, str) or not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]", host)
            for host in aliases):
        raise ValueError("Invalid aliases.")
    directives = []
    for rule in env.get("rules", []):
        paths = [rule["from"], rule["to"]]
        if any(not re.fullmatch(r"/(?!/)[a-zA-Z0-9_./-]{0,180}", p) or ".." in p for p in paths):
            raise ValueError("Invalid path.")
        directive = {"redirect":"redir", "rewrite":"rewrite"}[rule["kind"]]
        directives.append("  " + directive + " " + " ".join(paths))
    runtime["LAUNCHPAD_RULES"] = "\n".join(directives)
    runtime["LAUNCHPAD_REDIRECT"] = "1" if env.get("redirect") is True else "0"
    runtime.update(LAUNCHPAD_WEB_ROUTES="1", LAUNCHPAD_ALIASES=" ".join(aliases))
    common = [app, env["name"], env["domain"], str(env["hostPort"]), str(payload["appPort"]), repo]
    if operation in ("project-preview", "project-archive", "project-unarchive", "project-delete"):
        action = operation[8:]
        if action != "preview" and payload.get("confirm") != app + "/" + env["name"]:
            return False, "Environment confirmation required."
        if action != "preview" and not 0 <= time.time() - payload.get("approved", 0) < 600:
            return False, "Confirmation expired. Review the project again."
        runtime.update(LP_ACTION=action, LP_JOB=job["id"], LP_PROOF=payload.get("proof", ""),
                       LP_REMOVE_DATA="1" if payload.get("removeData") is True else "0",
                       LP_PLAN=json.dumps(dict(app=app, repository=repo, environments=[env], appPort=payload["appPort"])))
        args = ["bash", str(ROOT / "deploy.sh"), *common, "0"*40, "", "0", "0", "0", "lifecycle"]
        preview = None
        with subprocess.Popen(args, env=runtime, text=True, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL, stdin=subprocess.DEVNULL) as proc:
            for line in proc.stdout:
                if line.startswith("LP "):
                    print(json.dumps({"progress": line[3:260].strip()}), flush=True)
                elif line.startswith("LP_PREVIEW "):
                    _, proof, archived, images, count, services, *volumes = line.split()
                    preview = json.dumps(dict(proof=proof, archived=archived=="1", images=int(images), services=int(services), volumes=volumes))
            if proc.wait():
                return False, "Stopped. Check deployment ownership, shared volumes, route and backup space before retrying."
        if action=="preview":
            return (True, preview) if preview else (False, "No deployment preview.")
        return True, {"archive":"Archived", "unarchive":"Restored. Redeploy to go live.", "delete":"Environment deleted"}[action]
    with tempfile.TemporaryDirectory(prefix="dimarak-job-") as directory:
        directory = Path(directory)
        if operation == "cleanup":
            project = app + "-" + env["name"]
            owner = Path("/opt/apps") / app / env["name"] / ".launchpad-owner"
            with open("/run/lock/vps-launchpad.lock", "a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                if owner.is_symlink() or owner.read_text().splitlines()[0] != repo:
                    raise ValueError("Unmanaged application.")
                refs = subprocess.check_output(["docker", "image", "ls", "--format", "{{.Repository}}:{{.Tag}}",
                                                project], text=True, timeout=15).splitlines()
                owned = [ref for ref in refs if re.fullmatch(re.escape(project)+r":[0-9a-f]{40}-[A-Za-z0-9]+",ref)]
                removed = 0
                for ref in owned[3:23]:
                    used = subprocess.check_output(["docker","ps","-aq","--filter","ancestor="+ref],timeout=15)
                    if not used.strip():
                        result = subprocess.run(["docker","image","rm","--no-prune",ref],timeout=30,capture_output=True)
                        removed += int(result.returncode == 0)
                return True, "Removed " + str(removed) + " unused project image tags."
        if operation == "backup":
            recipient = payload.get("recipient", "")
            if not re.fullmatch(r"age1[023456789acdefghjklmnpqrstuvwxyz]{58}", recipient):
                raise ValueError("Invalid age recipient.")
            if not shutil.which("age"):
                return False, "Install the age encryption tool on the VPS before creating a backup."
            spec = importlib.util.spec_from_file_location("dimarak_backup", ROOT / "backup.py")
            backup = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(backup)
            destination = ROOT / "backups"
            destination.mkdir(mode=0o700, exist_ok=True)
            target = app + "-" + env["name"]
            with open("/run/lock/vps-launchpad.lock", "w") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                result = backup.prepare(target, {"app": app, "repository": repo}, env,
                                        {"recipient": recipient}, Path("/opt/apps") / app / env["name"],
                                        destination, contextlib.nullcontext)
            return True, "Encrypted backup saved on the VPS: " + result["path"]
        if operation == "monitor":
            disk = shutil.disk_usage("/")
            memory = {}
            for line in Path("/proc/meminfo").read_text().splitlines():
                key, _, value = line.partition(":")
                if key in ("MemTotal", "MemAvailable"):
                    memory[key] = int(value.strip().split()[0]) * 1024
            return True, json.dumps({
                "loadAverage": os.getloadavg(),
                "diskTotalGiB": round(disk.total / 2**30, 2),
                "diskFreeGiB": round(disk.free / 2**30, 2),
                "memoryTotalMiB": round(memory.get("MemTotal", 0) / 2**20),
                "memoryAvailableMiB": round(memory.get("MemAvailable", 0) / 2**20)
            }, indent=2)
        if operation in ("routes", "preview-cleanup"):
            if operation == "preview-cleanup":
                if not re.fullmatch(r"[a-z0-9-]+-pr[0-9]{1,8}-[a-f0-9]{8}", app) or env["domain"] != app + ".deploy.dimarak.com" or aliases or env["name"] != "production":
                    raise ValueError("Not a preview.")
                runtime["LAUNCHPAD_RETIRE"] = "1"
            result = subprocess.run(["bash", str(ROOT / "deploy.sh"), *common, "0" * 40, "", "0", "0", "0", "routes"],
                                    env=runtime, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, timeout=180)
            if result.returncode:
                return False, "Routing failed. Check Caddy, the deployed project and port, then retry."
            if operation == "preview-cleanup":
                return True, "Closed preview. Route removed and containers stopped."
            return True, "Updated the live Caddy routes without rebuilding the application."
        if operation in ("deploy","build-check"):
            if payload.get("network"):
                network = payload["network"]
                if not re.fullmatch(r"pad-private-[a-f0-9]{16}-[a-z][a-z0-9-]{0,23}",network):
                    raise ValueError("Invalid private network.")
                runtime["LAUNCHPAD_PRIVATE_NETWORK"] = network
            if payload.get("database"):
                runtime.update(database_connection(payload["database"], directory))
            if payload.get("cache"):
                if env.get("redis") or (payload.get("database") and database_info(payload["database"])["engine"]=="redis"):
                    raise ValueError("Redis already configured.")
                runtime.update(database_connection(payload["cache"],directory,True))
            runtime.update(build_options(payload.get("build", {})))
            if operation == "deploy" and payload.get("handoff") is True:
                if "LAUNCHPAD_HANDOFF" not in (ROOT / "deploy.sh").read_text():
                    return False, "Update the VPS agent before requesting a protected handoff."
                runtime["LAUNCHPAD_HANDOFF"] = "1"
            runtime["LAUNCHPAD_CANCEL_FILE"] = str(STATE / ("cancel-" + job["id"]))
            limits = payload.get("limits", {})
            cpu, memory = limits.get("cpu", 0), limits.get("memory", 0)
            if type(cpu) is not int or not 0 <= cpu <= 64 or type(memory) is not int or (memory and not 128 <= memory <= 65536):
                raise ValueError("Invalid resource limits.")
            runtime.update(LAUNCHPAD_CPU=str(cpu), LAUNCHPAD_MEMORY=str(memory))
            archive = directory / "source.tar.gz"
            scoped_token = payload.get("githubToken")
            source_config = {"scopedToken": scoped_token} if scoped_token else ({} if payload.get("publicSource") else config)
            print(json.dumps({"progress": "Fetching GitHub source"}), flush=True)
            commit = github_source(repo, env["branch"], source_config, archive)
            if payload.get("revision") and payload["revision"] != commit:
                return False, "The requested Git revision was not returned."
            args = ["bash", str(ROOT / "deploy.sh"), *common, commit, email,
                    str(int(env.get("postgres") is True)), str(int(env.get("redis") is True)),
                    str(int(env.get("prisma") is True))]
            if operation == "build-check":
                args.append("build-check")
            log = ROOT / ("job-" + job["id"] + ".log")
            with archive.open("rb") as source, log.open("wb") as output:
                os.chmod(log, 0o600)
                stop = threading.Event()
                monitor = threading.Thread(target=build_events, args=(log,stop), daemon=True)
                monitor.start()
                try:
                    result = subprocess.run(args, stdin=source, stdout=output, stderr=subprocess.STDOUT, timeout=3600, env=runtime)
                finally:
                    stop.set()
                    monitor.join(2)
            if operation == "build-check":
                return result.returncode == 0, ("Test build passed for "+commit+". No deployment." if result.returncode == 0
                                                else "Test build failed. Check the environment files, source and build settings.")
            if result.returncode == 87 and Path(runtime["LAUNCHPAD_CANCEL_FILE"]).exists():
                return False, "Cancelled before activation."
            return result.returncode == 0, ("Deployed commit " + commit if result.returncode == 0 else
                                             "Deployment failed. Inspect the local agent job log on the VPS.")
        if operation in ("scale", "autoscale"):
            count = payload.get("count")
            compose = Path("/opt/apps") / app / env["name"] / "compose.yml"
            text = compose.read_text()
            previous = len(re.findall(r"^  app(?:_[1-9][0-9]*)?:$", text, re.MULTILINE))
            if not 1 <= previous <= 8:
                raise ValueError("Could not determine the current replica count.")
            if operation == "autoscale":
                if time.time()-payload.get("scheduledAt",0)>120:
                    return False, "Expired capacity check. Waiting for the next interval."
                owner = compose.parent / ".launchpad-owner"
                if (env.get("internal") or owner.is_symlink() or compose.is_symlink()
                        or owner.read_text().splitlines()[:3] != [repo,env["domain"],str(env["hostPort"])]):
                    raise ValueError("Deployment settings changed.")
                cpu = replica_cpu(app+"-"+env["name"],previous)
                if cpu is None:
                    return True, "Stable. Scaling skipped while replicas are stopped or unavailable."
                count = desired_replicas(previous,cpu,payload["capacity"])
                if count == previous:
                    return True, f"Stable at {count} replicas, average CPU {cpu:.1f}%."
            if type(count) is not int or not 1 <= count <= 8:
                raise ValueError("Invalid replica count.")
            runtime = dict(runtime, LAUNCHPAD_PREVIOUS_REPLICAS=str(previous), LAUNCHPAD_DEPLOY_SUMMARY="1")
            result = subprocess.run(["bash", str(ROOT / "deploy.sh"), *common, "0" * 40, "", "0", "0", "0",
                                     "scale", str(count)], env=runtime, stdin=subprocess.DEVNULL,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=900)
            return result.returncode == 0, ("Configured " + str(count) + " replicas." if result.returncode == 0
                                             else "Scaling failed. Inspect the VPS deployment log.")
        if operation in ("env-copy","env-restore"):
            with open("/run/lock/vps-launchpad.lock","a") as lock:
                fcntl.flock(lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
                record = prepare_transfer(payload,app,repo,env,operation=="env-restore")
            write_op = ("build-" if payload["scope"]=="build.env" else "")+"env-checked-source"
            result = subprocess.run(["bash",str(ROOT/"manage.sh"),*common,write_op],
                                    input=payload["revision"]+"\n"+record,text=True,env=dict(runtime,VPSPAD_HISTORY="1"),
                                    stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=90)
            return result.returncode==0, "Settings saved." if result.returncode==0 else "Verify again."
        if operation in ("env-set", "env-bulk", "build-env-set", "build-env-bulk", "env-replace", "build-env-replace"):
            replace = operation.endswith("env-replace")
            pairs = [[payload["name"], payload["value"]]] if operation.endswith("env-set") else json.loads(payload["value"])
            record = env_input(pairs)
            write_op = "env-source"
            if replace:
                revision = payload["revision"]
                if not re.fullmatch(r"(?:absent|[0-9]+:[0-9]+:[0-9]+:[0-9]+)",revision):
                    raise ValueError("Verify settings before replacing.")
                record = revision+"\n"+record.removeprefix("append:")
                write_op = "env-checked-source"
            if operation.startswith("build-"):
                write_op = "build-"+write_op
            result = subprocess.run(["bash", str(ROOT / "manage.sh"), *common, write_op],
                                    input=record, text=True, env=dict(runtime,VPSPAD_HISTORY="1"), stdout=subprocess.DEVNULL,
                                    stderr=subprocess.DEVNULL, timeout=90)
            return result.returncode == 0, ("Variable saved. Redeploy to apply it." if result.returncode == 0
                                             else "Could not save the variable.")
        if operation in ("info", "doctor", "logs"):
            def manage(op, data=""):
                return subprocess.run(["bash", str(ROOT / "manage.sh"), *common, op],
                                      input=data, text=True, capture_output=True, timeout=90, env=runtime)
            if operation == "doctor":
                ports = payload.get("candidates", [])
                if isinstance(ports, list) and len(ports) <= 256 and all(type(p) is int and 13000 <= p < 20000 for p in ports):
                    runtime["LAUNCHPAD_CANDIDATES"] = " ".join(map(str, ports))
                result = manage("doctor", str(env["hostPort"]) + "\n")
            elif operation == "info":
                result = manage("info")
            else:
                listing = manage("logs-list")
                if listing.returncode:
                    return False, "Could not list deployment containers."
                if payload.get("follow"):
                    for line in listing.stdout.splitlines():
                        fields = line.split("\t")
                        if len(fields) >= 2 and fields[1] == "app" and re.fullmatch(r"[a-f0-9]{12,64}", fields[0]):
                            return stream_logs(common, fields[0])
                    return False, "No application container found."
                outputs = []
                for line in listing.stdout.splitlines()[:20]:
                    container = line.split("\t")[0]
                    if re.fullmatch(r"[a-f0-9]{12,64}", container):
                        logs = manage("logs-read", container + "\n100\n0\n")
                        outputs.append(line + "\n" + logs.stdout)
                return True, "\n".join(outputs)[:60000] or "No deployment containers found."
            return result.returncode == 0, (result.stdout + result.stderr)[:60000]
    return False, "Unsupported operation."


def privileged_helper():
    if os.geteuid() != 0:
        raise ValueError("The helper requires root.")
    os.umask(0o077)
    os.environ.clear()
    os.environ.update({"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "HOME": "/root",
                       "LANG": "C.UTF-8", "LAUNCHPAD_BUILD_USER": BUILD_USER})
    config = json.loads((ROOT / "helper-config.json").read_text())
    raw = sys.stdin.buffer.read(131073)
    if len(raw) > 131072:
        raise ValueError("Job too large.")
    envelope = json.loads(raw)
    message = envelope["message"].encode("ascii")
    signature = base64.b64decode(envelope["signature"], validate=True)
    with tempfile.TemporaryDirectory(prefix="dimarak-verify-") as directory:
        directory = Path(directory)
        (directory / "public.pem").write_text(config["signingPublicKey"])
        (directory / "message").write_bytes(message)
        (directory / "signature").write_bytes(signature)
        verified = subprocess.run(["openssl", "pkeyutl", "-verify", "-pubin", "-inkey",
                                   str(directory / "public.pem"), "-rawin", "-in", str(directory / "message"),
                                   "-sigfile", str(directory / "signature")],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
        if verified.returncode:
            raise ValueError("Invalid job signature.")
    job = json.loads(base64.b64decode(message, validate=True))
    now = int(time.time())
    if (job.get("version") != 2 or job.get("agentId") != config["id"] or
            type(job.get("expires")) is not int or not now <= job["expires"] <= now + 330 or
            not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", job.get("id", "")) or
            job.get("operation") not in ("host-review", "host-cleanup", "host-harden", "deleted-purge", "deleted-restore", "database-read", "console-run", "autoscale", "access-change", "stack-status", "stack-redeploy", "stack-release", "project-db-start", "project-db-stop", "project-db-restart", "project-db-backup", "project-db-publish", "project-db-unpublish", "database-publish", "database-unpublish", "database-rotate", "service-start", "service-stop", "service-restart", "database-start", "database-stop", "database-restart", "database-backup", "template-install", "discover", "project-stop", "project-start", "project-restart", "project-preview", "project-archive", "project-unarchive", "project-delete", "preview-cleanup", "build-check", "env-copy", "env-restore", "env-replace", "build-env-replace", "env-check", "build-env-bulk", "build-env-set", "env-bulk", "cleanup", "routes", "deploy", "info", "logs", "doctor", "monitor", "scale", "env-set", "backup")):
        raise ValueError("Invalid or expired job.")
    receipts = ROOT / "receipts"
    receipts.mkdir(mode=0o700, exist_ok=True)
    # Mark before execution. Interrupted jobs require a fresh authorization.
    fd = os.open(receipts / job["id"], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    os.close(fd)
    success, result = execute(job, config)
    print(json.dumps({"success": success, "result": result}))


def invoke_helper(job, config):
    with subprocess.Popen(["sudo", "-n", "--", str(ROOT / "helper")], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True) as process:
        timer = threading.Timer(4000, process.kill)
        timer.start()
        try:
            process.stdin.write(json.dumps(job["envelope"]))
            process.stdin.close()
            history, response, last = deque(maxlen=200), None, 0
            for line in process.stdout:
                entry = json.loads(line)
                if "tail" in entry:
                    with contextlib.suppress(OSError, ValueError):
                        post(config["url"], "/agent/progress", {"id": config["id"], "jobId": job["id"],
                             "progress": entry["tail"]}, config["credential"])
                elif "progress" in entry:
                    if entry["progress"]:
                        history.append(time.strftime("%H:%M:%S", time.gmtime()) + " UTC  " + entry["progress"])
                    if time.monotonic() - last >= 2:
                        last = time.monotonic()
                        with contextlib.suppress(OSError, ValueError):
                            reply = post(config["url"], "/agent/progress", {"id":config["id"],"jobId":job["id"],
                                 "progress":"\n".join(history) or "Preparing build…"}, config["credential"])
                            if reply.get("cancel") and re.fullmatch(r"[a-f0-9-]{36}", job["id"]):
                                (STATE / ("cancel-" + job["id"])).touch(exist_ok=True)
                else:
                    response = entry
            if process.wait() or not response:
                raise ValueError("No result.")
            if history and job["operation"] != "project-preview":
                response["result"] += "\n" + "\n".join(history)
            return response
        finally:
            timer.cancel()
            if re.fullmatch(r"[a-f0-9-]{36}", job["id"]):
                (STATE / ("cancel-" + job["id"])).unlink(missing_ok=True)


def host_sample(previous, root=Path("/proc")):
    ticks = list(map(int,(root / "stat").read_text().splitlines()[0].split()[1:9]))
    total, idle = sum(ticks), ticks[3]+ticks[4]
    ram = {}
    for row in (root / "meminfo").read_text().splitlines():
        key, _, value = row.partition(":")
        if key in ("MemTotal", "MemAvailable"):
            ram[key] = int(value.split()[0])
    disk = shutil.disk_usage("/")
    incoming = outgoing = 0
    for row in (root / "net/dev").read_text().splitlines()[2:]:
        name, _, data = row.partition(":")
        if name.strip().startswith(("lo","docker","veth","br-")):
            continue
        parts = data.split()
        incoming += int(parts[0])
        outgoing += int(parts[8])
    now = time.monotonic()
    before = previous.copy()
    previous.update(total=total, idle=idle, incoming=incoming, outgoing=outgoing, time=now)
    if not before or total <= before["total"]:
        return None
    seconds = max(0.1, now - before["time"])
    return dict(cpu=round(100*(1-(idle-before["idle"])/(total-before["total"])),1),
                memory=round(100*(1-ram["MemAvailable"]/ram["MemTotal"]),1),
                memoryGiB=round(ram["MemTotal"]/2**20,2), disk=round(100*disk.used/disk.total,1),
                diskGiB=round(disk.total/2**30,2), uptime=int(float((root / "uptime").read_text().split()[0])),
                rx=max(0,round((incoming-before["incoming"])/seconds)), tx=max(0,round((outgoing-before["outgoing"])/seconds)))


def run():
    config = json.loads((STATE / "config.json").read_text())
    release = (ROOT / "release").read_text().strip() if (ROOT / "release").is_file() else ""
    identity = {"id": config["id"]}
    ready = None
    if re.fullmatch("[0-9a-f]{64}", release):
        identity["agentRelease"] = release
        ready = STATE / f"ready-{os.getpid()}-{release}"
    previous = {}
    pending = STATE / "pending-result.json"
    while True:
        try:
            if pending.exists():
                result = json.loads(pending.read_text())
                post(config["url"], "/agent/finish", {**identity, **result}, config["credential"])
                pending.unlink()
            sample = None
            with contextlib.suppress(OSError, KeyError, ValueError, IndexError, ArithmeticError):
                sample = host_sample(previous)
            job = post(config["url"], "/agent/poll", {**identity, "sample":sample, "handoff": True, "workers": True}, config["credential"]).get("job")
            if ready:
                with contextlib.suppress(OSError):
                    ready.touch()
                    ready = None
            if job:
                try:
                    if not job.get("envelope"):
                        raise ValueError("A signed job is required.")
                    response = invoke_helper(job,config)
                    success, output = response["success"], response["result"]
                except Exception:
                    success, output = False, "Agent operation failed. Inspect the VPS service journal and local deployment logs."
                if job["operation"]=="database-read":
                    # Never persist database rows in the on-disk retry queue.
                    write_private(pending,json.dumps({"jobId":job["id"],"success":False,"result":"Read interrupted."}))
                    post(config["url"],"/agent/finish",{**identity,"jobId":job["id"],"success":success,"result":output},config["credential"])
                    pending.unlink()
                    output=response=None
                else:
                    write_private(pending, json.dumps({"jobId": job["id"], "success": success, "result": output}))
                continue
        except (OSError, ValueError, urllib.error.URLError) as error:
            print("Agent connection error:", type(error).__name__, flush=True)
        time.sleep(5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    installer = commands.add_parser("install")
    installer.add_argument("--url", required=True)
    installer.add_argument("--enrollment-stdin", action="store_true", help="Read one enrollment token from stdin and skip personal GitHub credentials")
    installer.add_argument("--stack", action="append", default=[], help="Allow management of this existing owner stack")
    commands.add_parser("run")
    commands.add_parser("helper")
    args = parser.parse_args()
    try:
        if args.command == "install":
            install(args)
        elif args.command == "helper":
            privileged_helper()
        else:
            run()
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        sys.exit(str(error))
