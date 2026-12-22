"""Launchpad stack ingress. The inspection mode never modifies the VPS."""
import json, os, sys, re, subprocess, shutil
from pathlib import Path
from urllib.parse import urlsplit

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

SHARED_NAME='launchpad-shared-caddy'
SHARED_LABEL='io.vps-launchpad.shared-caddy'
CADDYFILE='/etc/caddy/Caddyfile'

def managed_caddy(item):
    return (item.get('Name')=='/'+SHARED_NAME and item['HostConfig'].get('NetworkMode')=='host'
            and (item['Config'].get('Labels') or {}).get(SHARED_LABEL)=='1')

def site_status(host):
    need(re.fullmatch(r'[a-z0-9][a-z0-9.-]*\.[a-z]+',host),'Only explicit DNS hostnames can migrate.')
    code=run('curl','--noproxy','*','--resolve',host+':443:127.0.0.1','-sS','--max-time','8',
             '-o','/dev/null','-w','%{http_code}','--','https://'+host+'/').strip()
    need(re.fullmatch(r'[234]\d\d',code),'Unhealthy HTTPS baseline for '+host+': '+code)
    return code

def site_checks(hosts,baseline=None):
    found={}
    for host in hosts:
        code=site_status(host)
        print('HTTPS '+host+' '+code,flush=True)
        need(baseline is None or baseline[host]==code,'HTTPS response changed for '+host)
        found[host]=code
    return found

def route_signature(config):
    apps=config.get('apps',{})
    need(set(apps)=={'http'} and not set(config)-{'apps','logging'},
         'Custom Caddy modules or global options require manual migration.')
    servers=apps['http']['servers']
    upstreams=[]
    def visit(node):
        if isinstance(node,list):
            for sub in node:visit(sub)
        elif isinstance(node,dict):
            if node.get('handler')=='reverse_proxy':
                for u in node.get('upstreams',[]):
                    dial=u.get('dial','')
                    need(re.fullmatch(r'(?:localhost|127\.0\.0\.1|\[::1\]):[0-9]+',dial),
                         'Only local TCP upstreams can be migrated automatically.')
                    upstreams.append(dial)
            if node.get('handler')=='vars' and 'root' in node:
                need(node['root']=='/usr/share/caddy','Custom web roots need manual migration.')
            if node.get('handler')=='file_server':
                need(node.get('root','/usr/share/caddy')=='/usr/share/caddy','Unsupported static site root.')
            for v in node.values():visit(v)
    for server in servers.values():
        need(set(server.get('listen',[]))<={':80',':443'},'Custom listeners require manual migration.')
        visit(server)
    hosts=configured_hosts(config)
    need(hosts and upstreams,'Missing Caddy hostnames or upstreams.')
    return hosts,sorted(upstreams)

def original_config():
    config=json.loads(admin('caddy','adapt','--config',CADDYFILE,'--adapter','caddyfile'))
    live=json.loads(admin('curl','--noproxy','*','-fsS','--max-time','5','http://localhost:2019/config/'))
    need(config==live,'Live Caddy configuration changed. Leaving host Caddy active.')
    return config

def cutover(cid,hosts,baseline,urls,enabled):
    import time,signal
    def interrupted(*args):
        raise RuntimeError('Proxy handoff interrupted.')
    old=signal.signal(signal.SIGHUP,interrupted)
    try:
        admin('systemctl','stop','caddy')
        run('docker','start',cid)
        for tick in range(12):
            try:
                site_checks(hosts,baseline)
                break
            except RuntimeError:
                if tick==11:raise
                time.sleep(1)
        verify(urls)
        need(run('docker','inspect','-f','{{.State.Running}}',cid).strip()=='true','New Caddy stopped.')
        run('docker','update','--restart','unless-stopped',cid)
        if enabled:admin('systemctl','disable','caddy')
    except BaseException:
        signal.signal(signal.SIGHUP,signal.SIG_IGN)
        try:
            run('docker','rm','-f',cid)
        finally:
            try:
                if enabled:admin('systemctl','enable','caddy')
            finally:
                admin('systemctl','start','caddy')
        raise
    finally:
        signal.signal(signal.SIGHUP,old)

def migrate(info,name,urls,prior):
    import tempfile
    need(os.geteuid()==0 and info['kind']=='caddy','Migration requires the authorized Server Owner helper.')
    need(not any(c.get('Name')=='/'+SHARED_NAME for c in containers()),'Shared proxy name already in use.')
    enabled=subprocess.run(['systemctl','is-enabled','caddy'],capture_output=True,text=True).stdout.strip()
    need(enabled in ('enabled','disabled'),'Unsupported host service state.')
    source=original_config()
    hosts,upstreams=route_signature(source)
    need(set(info['hosts'])<=set(hosts),'Missing stack routes on host Caddy.')
    need(set(prior)==set(hosts)-set(info['hosts']),'Existing sites changed during setup. Host Caddy retained.')
    print('Checking all sites before migration. Host Caddy is still active.',flush=True)
    baseline=site_checks(hosts)
    need(all(baseline[h]==prior[h] for h in prior),'An existing site changed status. Host Caddy retained.')
    for folder in ('/etc/caddy','/var/lib/caddy/.local/share/caddy'):
        path=Path(folder)
        need(path.is_dir() and path.resolve()==path and not any(p.is_symlink() or not (p.is_file() or p.is_dir()) for p in path.rglob('*')),
             'Expected standard Caddy settings and certificate storage without symbolic links.')
    need('/etc/caddy/Caddyfile' in admin('systemctl','show','-p','ExecStart','--value','caddy'),'Nonstandard host Caddy service.')
    root=Path('/var/lib/vps-launchpad')
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    work=Path(tempfile.mkdtemp(prefix='shared-caddy-',dir=root))
    conf=work/'etc'
    data=work/'data'
    data.mkdir(mode=0o700)
    shutil.copytree('/etc/caddy',conf)
    shutil.copytree('/var/lib/caddy/.local/share/caddy',data/'caddy',ignore=shutil.ignore_patterns('locks','*.lock'))
    print('Original configuration and certificates retained on host. New Caddy directory: '+str(work),flush=True)
    image='caddy:2-alpine'
    run('docker','pull',image)
    image_id=run('docker','image','inspect','-f','{{.Id}}',image).strip()
    mounts=['-v',str(conf)+':/etc/caddy:ro','-v',str(data)+':/data']
    if Path('/usr/share/caddy').is_dir():mounts+=['-v','/usr/share/caddy:/usr/share/caddy:ro']
    cmd=['--config',CADDYFILE,'--adapter','caddyfile']
    check=['docker','run','--rm','--network','none',*mounts,'--entrypoint','caddy',image_id]
    candidate=json.loads(run(*check,'adapt',*cmd))
    need(route_signature(candidate)==(hosts,upstreams),'Container routes differ from host Caddy. Migration stopped.')
    run(*check,'validate',*cmd)
    need(original_config()==source,'Host routes changed during preparation. Retry.')
    site_checks(hosts,baseline)
    cid=run('docker','create','--name',SHARED_NAME,'--label',SHARED_LABEL+'=1','--network','host',
            *mounts,'--entrypoint','caddy',image_id,'run',*cmd).strip()
    cutover(cid,hosts,baseline,urls,enabled=='enabled')
    print('All routes verified. Shared Launchpad Caddy is active. Host Caddy is disabled.',flush=True)


def classify(name,base,items,ports,systems):
    owners = []
    for c in items:
        ours = label(c,'project') == name
        if ours:
            wd = Path(label(c,'project.working_dir'))
            need(wd.parent == base and wd.name.startswith('release.'), 'Compose project name is already in use. Choose another stack name.')
        if managed_caddy(c):
            need(c['State']['Running'] and ports,'Shared Caddy is not listening.')
            owners.append(c)
            continue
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
        if managed_caddy(c):return 'docker-caddy',c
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
        'caddy':'host Caddy detected.','nginx':'reuse host Nginx with existing TLS certificates.',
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
    if managed_caddy(c):
        need(re.fullmatch(r'/var/lib/vps-launchpad/shared-caddy-[a-z0-9_]+/etc/Caddyfile',path),'Unexpected shared proxy path.')
        return path,None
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

def probe(label, url, *options, retries='12'):
    print('Checking '+label,flush=True)
    try:
        run('curl','-fsS','--max-time','12','--retry',retries,'--retry-delay','5',
            '--retry-all-errors','-o','/dev/null',*options,'--',url)
    except RuntimeError as error:
        raise RuntimeError(label+' failed. Check the gateway and service logs for this route.') from error

def verify(urls):
    for url in urls:
        probe('public HTTPS '+url,url)

def verify_gateway(upstream,hosts,urls):
    for url in urls:
        parsed=urlsplit(url)
        if parsed.hostname not in hosts:continue
        path=parsed.path or '/'
        probe('private gateway '+parsed.hostname+path,'http://'+upstream+path,
              '--noproxy','*','-H','Host: '+parsed.hostname,retries='5')

def activate(info,name,base,urls):
    original,other=check_routes(info,name)
    upstream=info['upstream']
    if not upstream:
        upstream=run('docker','compose','--env-file',str(base/'.env'),'-p',name,'-f','compose.yaml','-f','stack-override.json','port',info['edge'],'8080').strip()
        need(re.fullmatch(r'127\.0\.0\.1:\d+',upstream),'Gateway must be loopback-only.')
        verify_gateway(upstream,info['hosts'],urls)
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

LAUNCHPAD_IMPORT='import /etc/caddy/launchpad/*.caddy'

def configured_hosts(config):
    names=set()
    def visit(value):
        if isinstance(value,list):
            for item in value:visit(item)
        elif isinstance(value,dict):
            for k,v in value.items():
                if k=='match' and isinstance(v,list):
                    for rule in v:
                        if isinstance(rule,dict) and isinstance(rule.get('host'),list):
                            for domain in rule['host']:
                                if isinstance(domain,str) and re.fullmatch(r'[A-Za-z0-9.*-]{1,253}',domain):
                                    names.add(domain.lower())
                visit(v)
    visit(config.get('apps',{}).get('http',{}).get('servers',{}))
    return sorted(names)

def host_rules(text,name,adapted):
    other,own=marked(text,name)
    domains=configured_hosts(adapted)
    if domains:print('Configured Caddy hostnames: '+', '.join(domains),flush=True)
    lines=[]
    for i,raw in enumerate(other.splitlines(),1):
        line=re.sub(r'\s+#.*$', '',raw).strip()
        if not line or line.startswith('#'):continue
        if ' '.join(line.split())==LAUNCHPAD_IMPORT:
            # Single-app setup may leave an empty wildcard after an app is removed.
            # Validate the directory, entries and effective configuration separately.
            directory='/etc/caddy/launchpad'
            admin('test','!','-L',directory)
            count=len(admin('find',directory,'-mindepth','1','-maxdepth','1','-name','*.caddy','-printf','x'))
            need(not count,'Launchpad import on line '+str(i)+' includes '+str(count)+' site file(s). Choose reuse to keep those sites online.')
            print('Empty Launchpad import on line '+str(i)+'. No site files matched.',flush=True)
            continue
        if line.split()[0]=='import':
            raise RuntimeError('Custom import on line '+str(i)+' of the host configuration. Choose reuse to preserve imported sites.')
        lines.append((i,line))
    return lines,own,domains

def exclusive_caddy(text, name, hosts, live, adapted):
    need(live == adapted, 'Running Caddy differs from the saved Caddyfile. Keep the existing proxy.')
    lines,own,domains=host_rules(text,name,adapted)
    extra=set(domains)-set(hosts)
    need(not extra,'Other Caddy sites are active: '+', '.join(sorted(extra))+'. Choose reuse to keep them online.')
    # Permit only the distribution welcome page and this stack's generated routes.
    plain = ' '.join(line for _,line in lines)
    default = re.fullmatch(r':80\s*\{\s*root\s+(?:\*\s+)?/usr/share/caddy\s+file_server\s*\}',plain)
    if plain and not default:
        unexpected=[str(i) for i,line in lines if not re.fullmatch(r':80\s*\{|root\s+(?:\*\s+)?/usr/share/caddy|file_server|\}',line)]
        raise RuntimeError('Unmanaged Caddy rules at line(s) '+', '.join(unexpected or [str(i) for i,_ in lines])+'. Choose reuse to preserve them.')
    managed=set()
    if own:
        blocks = own.splitlines()[1:-1]
        while blocks:
            match = re.fullmatch(r'([a-z0-9.-]+)\s*\{',blocks.pop(0).strip())
            need(match and match[1] in hosts and len(blocks)>=2 and
                 re.fullmatch(r'reverse_proxy\s+127\.0\.0\.1:\d+',blocks.pop(0).strip()) and
                 blocks.pop(0).strip()=='}','Unrecognized managed routes. Keep the existing proxy.')
            managed.add(match[1])
    need(set(domains)<=managed,'Unmanaged hostname routes detected. Choose reuse to preserve them.')
    return bool(default)


def switch_guard(name,base,action,urls):
    need(action in ('disable','remove'),'Unknown proxy choice.')
    kind,_,_=inspect(name,base)
    need(kind=='caddy','Switch requires an active host Caddy service. No changes made.')
    config='/etc/caddy/Caddyfile'
    need(config in admin('systemctl','show','-p','ExecStart','--value','caddy'),'Custom Caddy service. Use reuse.')
    spec=json.loads(run('docker','compose','--env-file',str(base/'.env'),'-p',name,'-f','compose.yaml','config','--format','json'))
    services=spec['services']
    published=[(key,str(port.get('published'))) for key,s in services.items() for port in s.get('ports',[])
               if str(port.get('published')) in ('80','443') and port.get('protocol','tcp')=='tcp']
    need(sorted(published)==[('proxy','443'),('proxy','80')],'Stack must publish both web ports through its proxy service.')
    proxy=services['proxy']
    need(not any('proxy' in s.get('depends_on',{}) for s in services.values()),'A service requires the proxy during startup. Use reuse.')
    need(proxy.get('restart') in ('always','unless-stopped') and not proxy.get('profiles'),'Bundled proxy must restart automatically.')
    if proxy.get('build'):
        path=(Path(proxy['build']['context'])/'Caddyfile').resolve()
        need(path.is_relative_to(Path.cwd()),'Caddyfile outside release.')
        text=path.read_text()
    else:
        text=spec.get('configs',{}).get('routes',{}).get('content','')
    hosts,_=routes(text)
    need(urls and all(urlsplit(url).hostname in hosts for url in urls),'Expected HTTPS checks for the bundled proxy.')
    admin('test','!','-L',config)
    original=admin('cat',config)
    adapted=json.loads(admin('caddy','adapt','--config',config,'--adapter','caddyfile'))
    live=json.loads(admin('curl','--noproxy','*','-fsS','--max-time','5','http://localhost:2019/config/'))
    if exclusive_caddy(original,name,hosts,live,adapted):
        files=admin('find','/usr/share/caddy','-mindepth','1','-printf','%P\n').splitlines()
        need(files==['index.html'] and '/usr/share/caddy/index.html' in admin('dpkg-query','-L','caddy').splitlines()
             and '/usr/share/caddy/index.html' not in admin('dpkg','--verify','caddy'),
             'Custom web files detected. Keep the existing proxy.')
    if action=='remove':
        need(admin('dpkg-query','-W','--showformat='+'${db:Status-Status}','caddy').strip()=='installed',
             'Package removal requires Debian or Ubuntu package-managed Caddy.')
        admin('dpkg','--no-act','--remove','caddy')
    return original,[s for s in services if s!='proxy' and not services[s].get('profiles')]


def switch_proxy(name,base,action,urls):
    dc=['docker','compose','--env-file',str(base/'.env'),'-p',name,'-f','compose.yaml']
    original,services=switch_guard(name,base,action,urls)
    up=['up','-d','--no-build','--wait','--wait-timeout','300']
    if services:
        run(*dc,*up,*services)
    import fcntl,tempfile
    with open('/run/lock/vps-launchpad.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        need(switch_guard(name,base,action,urls)[0]==original,'Caddy changed during build. Retry.')
        with tempfile.NamedTemporaryFile(mode='w',dir=base,prefix='Caddyfile.backup.',delete=False) as backup:
            backup.write(original)
        print('Private Caddyfile backup:',backup.name,flush=True)
        enabled=subprocess.run(['systemctl','is-enabled','caddy'],capture_output=True,text=True).stdout.strip()
        need(enabled in ('enabled','disabled'),'Unsupported Caddy service state.')
        try:
            admin('systemctl','stop','caddy')
            need(not run('ss','-Hltn','( sport = :80 or sport = :443 )').strip(),'Ports still busy.')
            run(*dc,*up,'--no-deps','proxy')
            need(inspect(name,base)[0]=='own','Stack proxy did not acquire both ports.')
            print('[4/4] Verify public HTTPS before retiring host Caddy',flush=True)
            verify(urls)
            if enabled=='enabled':admin('systemctl','disable','caddy')
        except BaseException:
            print('Switch failed. Restoring host Caddy.',file=sys.stderr)
            try:
                run(*dc,'rm','-s','-f','proxy')
            finally:
                try:
                    if enabled=='enabled':admin('systemctl','enable','caddy')
                finally:
                    admin('systemctl','start','caddy')
            raise
        if action=='remove':
            try:
                admin('dpkg','--remove','caddy')
                print('Removed host Caddy package. Configuration and TLS data retained.')
            except RuntimeError:
                print('Stack HTTPS passed. Host Caddy package removal failed. Check dpkg status.',file=sys.stderr)
        else:
            print('Host Caddy disabled. Its files are retained.')


def main():
    name,mode,*urls=sys.argv[1:]
    need(re.fullmatch(r'[a-z][a-z0-9-]{0,40}',name),'Invalid stack name')
    base=Path.home()/'.vps-launchpad'/'stacks'/name
    kind,c,items=inspect(name,base)
    if mode=='inspect':
        if kind=='docker-caddy':external(c)
        if kind=='caddy':
            try:
                config='/etc/caddy/Caddyfile'
                text=admin('cat',config)
                adapted=json.loads(admin('caddy','adapt','--config',config,'--adapter','caddyfile'))
                live=json.loads(admin('curl','--noproxy','*','-fsS','--max-time','5','http://localhost:2019/config/'))
                own=marked(text,name)[1]
                managed=re.findall(r'^([a-z0-9.-]+) \{',own,re.M)
                exclusive_caddy(text,name,managed,live,adapted)
                print('Host rules recognized. Live configuration and files will be checked before switching.')
            except (RuntimeError,ValueError) as err:
                print('Switch blocked: '+str(err))
        return
    need(Path.cwd().parent==base and Path.cwd().name.startswith('release.'),'Invalid release directory')
    if mode in ('switch-check','switch'):
        action=urls.pop(0)
        if mode=='switch-check':switch_guard(name,base,action,urls)
        else:switch_proxy(name,base,action,urls)
        return
    if mode=='migrate':need(kind=='caddy','Expected the host Caddy service.')
    if mode=='plan':
        plan(name,base,kind,c,items)
    state=Path('stack-ingress.json')
    if not state.exists():
        need(mode!='migrate','Missing shared routing plan.')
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
        if mode=='migrate':
            existing,_=route_signature(original_config())
            prior=site_checks(sorted(set(existing)-set(info['hosts'])))
        activate(info,name,base,urls)
        if mode=='migrate':migrate(info,name,urls,prior)

if __name__=='__main__':
    try:main()
    except (OSError,ValueError,KeyError,RuntimeError) as error:
        sys.exit('Stack routing stopped: '+str(error))
