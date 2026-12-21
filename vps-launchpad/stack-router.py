"""Launchpad stack ingress. The inspection mode never modifies the VPS."""
import json, os, sys, re, subprocess, shutil
from pathlib import Path

def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)

def run(*args, data=None):
    p = subprocess.run(args, input=data, text=True, stdout=subprocess.PIPE)
    need(p.returncode == 0, 'Command failed: ' + str(args[0]))
    return p.stdout

def admin(*args, **kw):
    prefix = [] if os.geteuid() == 0 else ['sudo','-n']
    return run(*prefix, *args, **kw)

def active(service):
    return bool(shutil.which('systemctl')) and subprocess.run(
        ['systemctl','is-active','--quiet',service],stderr=subprocess.DEVNULL).returncode == 0

def containers():
    ids = run('docker','ps','-aq').split()
    return json.loads(run('docker','inspect',*ids)) if ids else []

def label(c, key):
    return (c['Config'].get('Labels') or {}).get('com.docker.compose.'+key,'')

def classify(name,base,items,ports,systems):
    owners = []
    for c in items:
        ours = label(c,'project') == name
        if ours:
            wd = Path(label(c,'project.working_dir'))
            need(wd.parent == base and wd.name.startswith('release.'), 'Compose project name is already in use. Choose another stack name.')
        bindings = c['HostConfig'].get('PortBindings') or {}
        published = {p['HostPort'] for k,values in bindings.items() if k.endswith('/tcp') for p in values or []}
        if published & {'80','443'}:
            need(c['State']['Running'], 'A stopped container reserves web ports. Review its configuration first.')
            need({'80','443'} <= published, 'Split or partial web port ownership. No changes made.')
            owners.append(c)
    need(len(owners)+len(systems)<=1,'Multiple possible proxies. No changes made.')
    if owners:
        c=owners[0]
        if label(c,'project')==name:
            need(label(c,'service')=='proxy','Unexpected public service in this stack.')
            return 'own',None
        need('caddy' in Path(c['Config']['Image']).name.lower(),'Unsupported Docker proxy occupies 80/443.')
        return 'docker-caddy',c
    if systems:
        need(ports,'Proxy service has no active HTTP listener.')
        return systems[0],None
    need(not ports,'Unknown listener on 80/443. No changes made.')
    return 'free',None

def inspect(name,base):
    run('docker','compose','version')
    items=containers()
    ports=run('ss','-Hltn','( sport = :80 or sport = :443 )').strip()
    systems=[s for s in ['caddy','nginx'] if active(s)]
    kind,c=classify(name,base,items,ports,systems)
    if systems:
        listeners=admin('ss','-Hltnp','( sport = :80 or sport = :443 )').splitlines()
        need(listeners and all('"'+kind+'"' in line for line in listeners),'Mixed or unknown web port ownership. No routes changed.')
    print('Proxy:',{'free':'ports 80/443 free. Use the bundled stack proxy.',
        'own':'this stack already owns the web ports.',
        'caddy':'reuse host Caddy.','nginx':'reuse host Nginx with existing TLS certificates.',
        'docker-caddy':'check shared Docker Caddy.'}[kind],flush=True)
    return kind,c,items

def routes(text):
    hosts=[]
    lines=[]
    inside=False
    for raw in text.splitlines():
        line=raw.strip()
        if not line or line.startswith('#'):continue
        if not inside:
            match=re.fullmatch(r'([a-z0-9][a-z0-9.-]*\.[a-z]+)\s*\{',line)
            need(match,'Shared routing requires simple hostname blocks in the stack Caddyfile.')
            host=match[1]
            need(host not in hosts,'Duplicate hostname: '+host)
            hosts.append(host)
            lines.append('http://'+host+':8080 {')
            inside=True
        elif line=='}':
            lines.append('}')
            inside=False
        elif re.fullmatch(r'reverse_proxy (?:/[a-zA-Z0-9/_*-]+ )?[a-zA-Z0-9_.-]+:\d+',line):
            lines.extend(['  '+line+' {','    header_up X-Forwarded-Proto https','    header_up X-Forwarded-Port 443','  }'])
        else:
            need(re.fullmatch(r'redir https://[a-z0-9.-]+\{uri\} permanent',line),'Unsupported shared proxy directive: '+line)
            lines.append('  '+line)
    need(hosts and not inside,'Invalid or empty stack proxy routes.')
    return hosts,'\n'.join(lines)+'\n'

def external(c):
    args=c['Args']
    need('/etc/caddy/Caddyfile' in args and not {'--watch','--resume'}.intersection(args),'Unsupported Docker Caddy startup options.')
    mounts={m['Destination']:m['Source'] for m in c['Mounts'] if m['Type']=='bind'}
    path=mounts.get('/etc/caddy/Caddyfile')
    if not path and '/etc/caddy' in mounts:path=mounts['/etc/caddy']+'/Caddyfile'
    need(path and path.startswith('/'),'Docker Caddy needs a persistent host Caddyfile bind mount.')
    nets=[n for n in c['NetworkSettings']['Networks'] if n!='bridge']
    default=label(c,'project')+'_default'
    if default in nets:nets=[default]
    need(len(nets)==1 and re.fullmatch(r'[A-Za-z0-9_.-]+',nets[0]),'Ambiguous Caddy network.')
    need(run('docker','network','inspect','-f','{{.Driver}}',nets[0]).strip()=='bridge','Unsupported Caddy network.')
    return path,nets[0]

def plan(name,base,kind,c,items):
    spec=json.loads(run('docker','compose','--env-file',str(base/'.env'),'-p',name,'-f','compose.yaml','config','--format','json'))
    services=spec['services']
    published=[s for s,v in services.items() if any(str(p.get('published')) in ('80','443') for p in v.get('ports',[]))]
    if not published:return
    need('lp-disabled' not in os.environ.get('COMPOSE_PROFILES',''),'Reserved Compose profile enabled.')
    need(published==['proxy'],'Only the managed proxy may publish web ports.')
    if kind in ('own','free'):return
    service=services['proxy']
    build=service.get('build')
    if build:
        file=Path(build['context'])/'Caddyfile'
        need(file.resolve().is_relative_to(Path.cwd()),'Caddyfile outside release.')
        text=file.read_text()
    else:
        text=spec.get('configs',{}).get('routes',{}).get('content','')
    hosts,inner=routes(text)
    network=None
    path='/etc/caddy/Caddyfile'
    if kind=='docker-caddy':
        path,network=external(c)
    elif kind=='nginx':
        path='/etc/nginx/conf.d/launchpad-stack-'+name+'.conf'
    else:
        need('/etc/caddy/Caddyfile' in run('systemctl','show','-p','ExecStart','--value','caddy'),'Nonstandard host Caddy config.')
    edge='lp-edge-'+name
    need(edge not in services,'Reserved edge service name.')
    gateway={'image':'caddy:2-alpine','restart':'unless-stopped','volumes':['./stack-internal.caddy:/etc/caddy/Caddyfile:ro']}
    overlay={'services':{'proxy':{'profiles':['lp-disabled']},edge:gateway}}
    if network:
        for item in items:
            info=item['NetworkSettings']['Networks'].get(network) or {}
            need(label(item,'project')==name or edge not in (info.get('Aliases') or []),'Caddy network alias in use.')
        overlay['networks']={'lp-shared':{'external':True,'name':network}}
        gateway['networks']=['default','lp-shared']
        upstream=edge+':8080'
    else:
        port=''
        for item in items:
            if label(item,'project')==name and label(item,'service')==edge:
                previous=(item['NetworkSettings'].get('Ports') or {}).get('8080/tcp') or []
                if previous and previous[0]['HostIp']=='127.0.0.1':port=previous[0]['HostPort']
        gateway['ports']=['127.0.0.1:'+port+':8080']
        upstream=None
    info=dict(kind=kind,path=path,hosts=hosts,upstream=upstream,edge=edge,container=c['Id'] if c else None)
    Path('stack-internal.caddy').write_text(inner)
    Path('stack-override.json').write_text(json.dumps(overlay))
    Path('stack-ingress.json').write_text(json.dumps(info))
    print('Private gateway for '+', '.join(hosts),flush=True)

def marked(text,name):
    start='# BEGIN LAUNCHPAD STACK '+name
    end='# END LAUNCHPAD STACK '+name
    matches=list(re.finditer('^'+re.escape(start)+r'\n.*?^'+re.escape(end)+r'(?:\n|$)',text,re.M|re.S))
    need(len(matches)<=1 and len(matches)==sum(line==start for line in text.splitlines())==sum(line==end for line in text.splitlines()),'Malformed managed route block.')
    return (text[:matches[0].start()]+text[matches[0].end():],matches[0].group()) if matches else (text,'')

def conflict(hosts,text):
    words=re.findall(r'(?:\*\.)?[a-z0-9_.-]+\.[a-z0-9_-]+',text.lower())
    for host in hosts:
        need(not any(w==host or (w.startswith('*.') and host.endswith(w[1:])) or (w.startswith('.') and host.endswith(w)) for w in words),'Hostname already in use: '+host)

def nginx_routes(hosts,upstream):
    certs=admin('find','/etc/letsencrypt/live','-name','fullchain.pem').splitlines()
    output=''
    for host in hosts:
        cert=None
        for candidate in certs:
            if not re.fullmatch(r'/etc/letsencrypt/live/[a-zA-Z0-9_.-]+/fullchain.pem',candidate):continue
            if 'does match certificate' in admin('openssl','x509','-noout','-in',candidate,'-checkhost',host):
                admin('openssl','x509','-noout','-in',candidate,'-checkend','0')
                cert=candidate
                break
        need(cert,'Provision a matching Nginx TLS certificate for '+host+' first.')
        output+='server { listen 80; server_name '+host+'; return 308 https://$host$request_uri; }\n'
        output+='server {\n listen 443 ssl;\n server_name '+host+';\n ssl_certificate '+cert+';\n ssl_certificate_key '+str(Path(cert).parent/'privkey.pem')+';\n'
        output+=' location / { proxy_pass http://'+upstream+'; proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto https; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; }\n}\n'
    return output



def caddy_command(info,*args):
    if info['container']:return run('docker','exec',info['container'],'caddy',*args)
    return admin('caddy',*args)

def check_routes(info,name):
    path=info['path']
    nginx=info['kind']=='nginx'
    if nginx:
        original=admin('sh','-ec','if test -L "$1"; then exit 1; elif test -e "$1"; then cat "$1"; fi','sh',path)
        other,own=marked(original,name)
        need(not other.strip(),'Nginx route file already belongs to another application.')
        config=admin('nginx','-T')
        need(re.search(r'include\s+(/etc/nginx/)?conf\.d/\*\.conf\s*;',config),'Nginx conf.d is not enabled.')
        conflict(info['hosts'],marked(config,name)[0])
        nginx_routes(info['hosts'],'127.0.0.1:1234')
    else:
        admin('test','!','-L',path)
        original=admin('cat',path)
        other,own=marked(original,name)
        config=caddy_command(info,'adapt','--config','/etc/caddy/Caddyfile','--adapter','caddyfile')
        adapted=json.loads(config)
        # Include imported fragments. Ignore our previous host match only.
        matches=[]
        def visit(obj):
            if isinstance(obj,dict):
                for key,value in obj.items():
                    if key=='host' and isinstance(value,list):matches.extend(value)
                    else:visit(value)
            elif isinstance(obj,list):
                for child in obj:visit(child)
        visit(adapted)
        if own:
            for entry in re.findall(r'^([a-z0-9.-]+) \{',own,re.M):
                if entry in matches:matches.remove(entry)
        conflict(info['hosts'],' '.join(matches))
        conflict(info['hosts'],other)
    return original,other

def replace(info,text):
    path=info['path']
    if info['kind']=='nginx':
        if not text:
            admin('rm','-f','--',path)
        else:
            admin('sh','-ec','tmp=$(mktemp /etc/nginx/conf.d/.lp-XXXXXX); cat > "$tmp"; chmod 644 "$tmp"; mv -T "$tmp" "$1"','sh',path,data=text)
    elif info['container']:
        # A Docker single-file bind mount must retain its inode.
        admin('tee',path,data=text)
    else:
        admin('sh','-ec','tmp=$(mktemp /etc/caddy/.lp-XXXXXX); cp -p "$1" "$tmp"; cat > "$tmp"; caddy validate --config "$tmp" --adapter caddyfile; mv -T "$tmp" "$1"','sh',path,data=text)

def reload(info):
    if info['kind']=='nginx':
        output=admin('nginx','-T')
        need('# configuration file '+info['path']+':' in output or not Path(info['path']).exists(),'Nginx did not include the new routes.')
        admin('systemctl','reload','nginx')
    else:
        caddy_command(info,'validate','--config','/etc/caddy/Caddyfile','--adapter','caddyfile')
        if info['container']:caddy_command(info,'reload','--config','/etc/caddy/Caddyfile','--adapter','caddyfile')
        else:admin('systemctl','reload','caddy')

def verify(urls):
    for url in urls:
        run('curl','-fsS','--max-time','12','--retry','12','--retry-delay','5','--retry-all-errors','-o','/dev/null',url)

def activate(info,name,base,urls):
    original,other=check_routes(info,name)
    upstream=info['upstream']
    if not upstream:
        upstream=run('docker','compose','--env-file',str(base/'.env'),'-p',name,'-f','compose.yaml','-f','stack-override.json','port',info['edge'],'8080').strip()
        need(re.fullmatch(r'127\.0\.0\.1:\d+',upstream),'Gateway must be loopback-only.')
    if info['kind']=='nginx':
        body=nginx_routes(info['hosts'],upstream)
    else:
        body=''.join(host+' {\n  reverse_proxy '+upstream+'\n}\n' for host in info['hosts'])
    candidate=other+('\n' if other and not other.endswith('\n') else '')+'# BEGIN LAUNCHPAD STACK '+name+'\n'+body+'# END LAUNCHPAD STACK '+name+'\n'
    if candidate==original:
        verify(urls)
        return
    need(check_routes(info,name)[0]==original,'Proxy configuration changed during inspection.')
    try:
        replace(info,candidate)
        reload(info)
        verify(urls)
    except BaseException:
        print('Route update failed. Restoring previous proxy configuration.',file=sys.stderr)
        live=admin('sh','-ec','if test -e "$1"; then cat "$1"; fi','sh',info['path'])
        need(live==candidate or live==original,'Proxy was changed externally. Refusing to overwrite newer settings.')
        if live!=original:
            replace(info,original)
            reload(info)
        raise

def main():
    name,mode,*urls=sys.argv[1:]
    need(re.fullmatch(r'[a-z][a-z0-9-]{0,40}',name),'Invalid stack name')
    base=Path.home()/'.vps-launchpad'/'stacks'/name
    kind,c,items=inspect(name,base)
    if mode=='inspect':
        if kind=='docker-caddy':external(c)
        return
    need(Path.cwd().parent==base and Path.cwd().name.startswith('release.'),'Invalid release directory')
    if mode=='plan':
        plan(name,base,kind,c,items)
    state=Path('stack-ingress.json')
    if not state.exists():
        if mode=='apply':verify(urls)
        return
    info=json.loads(state.read_text())
    if kind=='docker-caddy':
        need(info['path']==external(c)[0],'Caddy bind mount changed.')
    elif kind=='caddy':
        need(info['path']=='/etc/caddy/Caddyfile','Unexpected proxy path.')
    elif kind=='nginx':
        need(info['path']=='/etc/nginx/conf.d/launchpad-stack-'+name+'.conf','Unexpected Nginx path.')
    need(info['kind']==kind and info['container']==(c['Id'] if c else None),'Proxy ownership changed. Retry.')
    if mode=='plan':
        check_routes(info,name)
        return
    prefix=[] if os.geteuid()==0 else ['sudo','-n']
    with subprocess.Popen(prefix+['flock','-n','/run/lock/vps-launchpad.lock','sh','-c','echo locked; cat >/dev/null'],stdin=subprocess.PIPE,stdout=subprocess.PIPE) as lock:
        need(lock.stdout.readline()==b'locked\n','Cannot acquire shared Launchpad proxy lock.')
        activate(info,name,base,urls)

if __name__=='__main__':
    try:main()
    except (OSError,ValueError,KeyError,RuntimeError) as error:
        sys.exit('Stack routing stopped: '+str(error))

