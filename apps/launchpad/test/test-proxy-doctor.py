"""Run the diagnostics with simulated listeners only."""
from pathlib import Path
import os,subprocess,tempfile
base=Path(__file__).resolve().parents[1]/"server"
source=(base/"manage-remote.sh").read_text()
helper=(base/"server-prerequisites.sh").read_text().split("configure_container_proxy()")[0]
source=source.replace("# __LAUNCHPAD_PROXY_DISCOVERY__",helper).replace("# __LAUNCHPAD_PORT_CHECK__",(base/"vps-ports.sh").read_text()).replace("# __LAUNCHPAD_ENV_SOURCE__",(base/"env-source.sh").read_text())
prefix=r"""
systemctl(){ return 1; }
ss(){
  case "$*" in
   *443*) echo LISTEN;;
   *13001*) echo LISTEN;;
   -Hltn) echo 'LISTEN 0 512 127.0.0.1:13002 0.0.0.0:*';;
  esac
}
docker(){
  case "$*" in
    info|compose*) return 0;;
    'ps -q') echo proxy; echo app;;
    'ps -a'*) echo '127.0.0.1:13003->3000/tcp';;
    inspect*HostConfig*proxy) echo "proxy|/dimarak-proxy-1|dimarak-proxy|default|0.0.0.0:80->80/tcp,0.0.0.0:443->443/tcp,";;
    inspect*HostConfig*app) echo "app|/shop|node|default|127.0.0.1:13001->3000/tcp,";;
    inspect*) echo "$OWNER|app|127.0.0.1:13001/3000/tcp";;
    'exec proxy caddy version') [[ $PROXY == caddy ]];;
    *) exit 99;;
  esac
}
"""
with tempfile.TemporaryDirectory() as folder:
    script=Path(folder)/"check.sh"
    script.write_text(prefix+source.replace('/opt/apps',folder))
    def doctor(proxy="caddy",owner="shop-production",domain="shop.example.org"):
        return subprocess.check_output(["bash",str(script),"shop","production",domain,"13001","3000","demo/shop","doctor"],
          env=dict(os.environ,OWNER=owner,PROXY=proxy,LAUNCHPAD_CANDIDATES="13002 13003 13004"),input="13001\n",text=True)
    out=doctor()
    assert 'PASS Docker Caddy' in out and 'PASS VPS port 13001' in out and 'SUGGEST' not in out,out
    assert 'FAIL Port 80 or 443' in doctor("other")
    assert 'FAIL' not in doctor("other",domain="shop-production.internal.invalid")
    out=doctor(owner="other")
    assert "FAIL VPS port 13001" in out and "SUGGEST VPS port 13004" in out,out
print("Proxy detection, private routes, port reuse and free-port selection passed")
