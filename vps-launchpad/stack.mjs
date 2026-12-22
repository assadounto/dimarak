import {isIP} from 'node:net';
import {checkDns,dnsRecords,showDns,isHostname} from './dns.mjs';
import {deploymentCheck,status} from './terminal.mjs';

export function stackDomains(file,exec=run){
  const manifest=JSON.parse(readFileSync(file,'utf8'));
  const names=new Set(manifest.checks.map(url=>new URL(url).hostname));
  if(!manifest.files){
    const plan=stackPlan(file,exec);
    for(const domain of plan.domains)names.add(domain);
  }
  if(!names.size||[...names].some(domain=>!isHostname(domain)))throw Error('Check the public hostnames in your manifest and proxy routes.');
  return [...names].sort((a,b)=>a.split('.').length-b.split('.').length||a.localeCompare(b));
}

export async function verifyDomains(domains,host,ui={},deploy=false){
  let vps=host?.split('@').at(-1);
  if(!isIP(vps)&&!isHostname(vps||'')){
    if(!ui.ask)throw Error('An SSH alias needs a public IP for DNS checks. Use the interactive deployment wizard.');
    vps=await ui.ask('Public IP of this VPS','',v=>!!isIP(v));
  }
  const records=dnsRecords({vps,environments:domains.map(domain=>({domain}))});
  showDns(records);
  for(;;){
    const results=await (ui.dnsLookup||checkDns)(records,vps);
    for(const result of results)status(result.state==='verified'?'ok':'warn',result.message);
    const failed=results.filter(result=>result.state!=='verified');
    if(!failed.length){status('ok','All '+records.length+' public hostnames verified.');return true;}
    if(!ui.pick)return false;
    const cancel=deploy?'Cancel deployment':'Back';
    const options=['Retry DNS check',cancel];
    const proxy='Continue with a confirmed DNS proxy or flattened record';
    if(deploy&&failed.every(r=>r.state==='mismatch'&&r.addresses.length))options.splice(1,0,proxy);
    const choice=await ui.pick('DNS verification',options,cancel);
    if(choice===cancel)return false;
    if(choice===proxy&&await ui.yes('I verified that every mismatched hostname routes to '+vps,'n',
      'Verify these origins independently in your DNS or proxy dashboard first.'))return true;
  }
}

export async function dnsCommand(args,projects,fetch,exec=run){
  if(args.length!==2)throw Error('Usage: vps-launchpad dns STACK_NAME');
  const found=projects.filter(p=>p.stack&&(p.stack.name===args[1]||p.id===args[1]));
  if(found.length!==1||!found[0].stack.host)throw Error('Select one saved stack with a VPS by name or project ID.');
  const stack=found[0].stack;
  const inspect=file=>verifyDomains(stackDomains(file,exec),stack.host);
  const ok=stack.source?await snapshot(stack.source,({file})=>inspect(file),fetch):await inspect(stack.file);
  if(!ok)throw Error('Some DNS records are pending or different. Review the records above and retry.');
}

async function verifyForRelease(args,host,exec){
  if(args.includes('--dry-run'))return;
  const file=resolve(args.find(a=>a.startsWith('--stack='))?.slice(8)??'launchpad.stack.json');
  const target=host?.host||host||JSON.parse(readFileSync(file,'utf8')).host;
  if(!target)throw Error('Set a stack SSH destination first.');
  deploymentCheck(1,'Check the public hostnames');
  if(!await verifyDomains(stackDomains(file,exec),target))throw Error('DNS verification failed. Use interactive deploy to review the records.');
  deploymentCheck(2,'Check SSH access and VPS proxy');
  const stack={name:JSON.parse(readFileSync(file,'utf8')).name,host:target,port:host?.port,owner:host?.owner};
  if(process.stdin.isTTY&&process.stdout.isTTY)verifyLogin(stack,exec);
  checkServer(stack,exec);
}
function releaseExec(cmd,args,opts){
  if(process.stdin.isTTY&&process.stdout.isTTY&&cmd==='ssh'&&args.at(-1)!=='launchpad-team')args=args.map(a=>a==='BatchMode=yes'?'BatchMode=no':a);
  return run(cmd,args,opts);
}
export async function localRelease(args,target,exec=releaseExec){
  if(args[0]!=='deploy'||args[1]!=='--all'||new Set(args).size!==args.length||
    args.slice(2).some(a=>a!=='--dry-run'&&!a.startsWith('--stack='))||
    args.filter(a=>a.startsWith('--stack=')).length>1)throw Error('Usage: vps-launchpad deploy --all [--dry-run] [--stack=FILE]');
  await verifyForRelease(args,target,exec);
  return deployStack(args,exec,target);
}

// Give OpenSSH the real terminal for its native fingerprint and login prompts.
// All subsequent SSH requests still require a matching saved host key.
export function terminalSSH(ui,exec){
  if(!ui.withTerminal)return exec;
  return (cmd,args,opts)=>{
    if(cmd!=='ssh'||args.at(-1)==='launchpad-team')return exec(cmd,args,opts);
    return ui.withTerminal(()=>exec(cmd,args.map(a=>a==='BatchMode=yes'?'BatchMode=no':a),opts));
  };
}
export function verifyLogin(stack,exec){
  console.log('  SSH destination: '+stack.host+(stack.port?' · port '+stack.port:''));
  if(stack.owner){
    if(!JSON.parse(ownerRequest(stack,exec,'stack-login','',true)).verified)throw Error('Owner verification failed.');
    return;
  }
  console.log('  On first connection, compare the displayed SHA256 fingerprint with your VPS provider’s console. Accept only if it matches. If the key changed, stop and investigate.');
  const args=connection(stack.host,stack.port).map(a=>a==='StrictHostKeyChecking=yes'?'StrictHostKeyChecking=ask':a);
  exec('ssh',[...args,'true'],{stdio:'inherit'});
}

async function preflight(runtime,ui,exec,proxy=true){
  for(;;){
    try{
      verifyLogin(runtime,exec);
      if(proxy)checkServer(runtime,exec);
      status('ok',proxy?'SSH and proxy inspection completed.':'SSH access verified.');
      return true;
    }catch(error){
      status('warn',error.message+' Check the server address, host fingerprint, login and Docker access.');
      if(!await ui.yes('Retry SSH check','n'))return false;
    }
  }
}


import {chooseGitHub,snapshot,verifyStack,temporaryWorkspace} from './stack-github.mjs';
import {spawnSync} from 'node:child_process';
import {teamArgs,validMember,defaultMemberName} from './team-ssh.mjs';
function ownerRequest(stack,exec,operation,data='',capture=false){
  const [user,vps]=stack.host.split('@');
  const args=teamArgs(vps,{user,port:stack.port,team:true});
  const header=JSON.stringify({operation,name:stack.name,checks:stack.checks,switchAction:stack.switchAction})+'\n';
  return exec('ssh',args,{input:Buffer.concat([Buffer.from(header),Buffer.from(data)]),
    stdio:['pipe',capture?'pipe':'inherit','inherit']});
}
export async function enrollOwner(ui,project,save,policy){
  const {host,port}=project.stack;
  const vps=host.split('@').at(-1);
  const existing=ui.servers?.find(s=>s.vps===vps&&s.ssh?.team&&s.ssh.port===(port||22));
  const user=await ui.ask('Your personal Launchpad username',defaultMemberName(existing?.ssh.user),validMember);
  const admin=await ui.ask('Current VPS administrator',host.includes('@')&&!project.stack.team&&!project.stack.owner&&host.split('@')[0]!==user?host.split('@')[0]:'root',s=>/^[a-z_][a-z0-9_-]{0,31}$/i.test(s)&&s!==user);
  const ssh={user,team:true,port:Number(await ui.ask('SSH port',String(port||22),validPort))};
  console.log('  '+admin+'@'+vps+' → '+user+'@'+vps+' · port '+ssh.port);
  console.log('  This installs the Launchpad helper, prepares Docker if missing and approves the current Compose and proxy configuration for '+policy.name+'. Only approve trusted sources.');
  console.log('  Compare the first SSH fingerprint with the provider console. Type yes only if it matches. Enter your VPS password only in the selected SSH prompt.');
  if(!await ui.yes('Set up this Server Owner and authorize the stack','y'))return false;
  await ui.ownerSetup(vps,ssh,admin,policy);
  const updated={...project.stack,host:user+'@'+vps,port:ssh.port,owner:true};
  const next={...project,stack:updated,answers:{...project.answers,vps:updated.host}};
  save(next);
  Object.assign(project,next);
  return true;
}
import {createHash} from "node:crypto";
import {existsSync,statSync,writeFileSync,readFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';

function run(cmd,args,opts={}) {
  const p=spawnSync(cmd,args,{stdio:'inherit',...opts});
  if(p.error) throw p.error;
  if(p.status!==0) throw Error(cmd+' failed. Check the messages above.');
  return p.stdout;
}

import {stage,discover,scan} from './stack-discovery.mjs';
export {stage};

export function deployStack(args,exec=run,selectedHost,previous=[],port,policy){
  const dry=args.includes('--dry-run');
  if(args[0]!=='deploy'||args[1]!=='--all'||new Set(args).size!==args.length||
     args.slice(2).some(a=>a!=='--dry-run'&&!a.startsWith('--stack='))||
     args.filter(a=>a.startsWith('--stack=')).length>1) throw Error('Usage: vps-launchpad deploy --all [--dry-run] [--stack=FILE]');
  const file=resolve(args.find(a=>a.startsWith('--stack='))?.slice(8)??'launchpad.stack.json');
  const {name,files,checks,host}=JSON.parse(readFileSync(file,'utf8'));
  const target=selectedHost?.host||selectedHost||process.env.LAUNCHPAD_STACK_HOST||host;
  port=selectedHost?.port??port;
  if(typeof name!=='string'||!/^[a-z][a-z0-9-]{0,40}$/.test(name||'')||(files!==undefined&&!Array.isArray(files))||!Array.isArray(checks)||!checks.length||
     checks.some(url=>typeof url!=='string'||!/^https:\/\/[a-z0-9.-]+[a-z0-9./_-]*$/.test(url))) throw Error('Invalid stack manifest');
  if(!dry&&(!target||typeof target!=='string'||!/^([a-zA-Z0-9_][\w.-]*@)?[a-zA-Z0-9][\w.-]*$/.test(target)))
    throw Error('Set LAUNCHPAD_STACK_HOST to a trusted SSH alias or user@host.');
  const {dir,cleanup}=temporaryWorkspace('launchpad-');
  try{
    const root=dirname(file);
    const plan=files===undefined?discover(root,name,exec):null;
    const uploaded=stage(root,dir,files??['compose.yaml'],plan?.contexts);
    console.log('  '+uploaded.size+' files selected');
    if(plan&&previous.length){
      for(const id of plan.services.filter(id=>!previous.includes(id)))console.log('  New service: '+id);
      for(const id of previous.filter(id=>!plan.services.includes(id)))console.log('  Removed from Compose: '+id+' (existing containers are retained)');
    }
    const opts={cwd:dir,stdio:['ignore','pipe','inherit'],maxBuffer:128*1024*1024};
    const services=exec('docker',['compose','-p',name,'-f','compose.yaml','config','--no-interpolate','--services'],opts);
    console.log(name+' → '+(target||'(SSH target unset)')+(port?' · port '+port:'')+'\n'+services.toString().trim()+'\n'+checks.join('\n'));
    for(const reserved of ['stack-ingress.json','stack-override.json','stack-internal.caddy','lp-router.py']){
      if(existsSync(join(dir,reserved)))throw Error('Reserved stack file: '+reserved);
    }
    if(policy){
      const pins={};
      for(const path of uploaded){
        if(path==='compose.yaml'||/(^|\/)(Caddyfile|[^/]*Dockerfile[^/]*)$/i.test(path))
          pins[path]=createHash('sha256').update(readFileSync(join(dir,path))).digest('hex');
      }
      const rules=describeSettings(readFileSync(join(dir,'compose.yaml'),'utf8'),plan?.serviceConfig,JSON.parse(readFileSync(file,'utf8')).settings);
      Object.assign(policy,{name,checks,pins,keys:rules.filter(r=>r.required).map(r=>r.key),optional:rules.filter(r=>!r.required).map(r=>r.key)});
      Object.defineProperty(policy,'rules',{value:rules,configurable:true});
      Object.defineProperty(policy,'domains',{value:[...new Set([...checks.map(url=>new URL(url).hostname),...(plan?.domains||[])])],configurable:true});
    }
    if(!selectedHost?.owner)writeFileSync(join(dir,'lp-router.py'),router(),{flag:'wx'});
    const archive=exec('tar',['-czf','-','.'],opts);
    if(dry){console.log('Dry run: '+archive.length+' bytes staged. No SSH or deployment.');return plan?.services;}
    deploymentCheck(3,'Build and start the selected release');
    const action=selectedHost?.switchAction;
    if(action&&!(['remove','disable'].includes(action)||action==='migrate'&&selectedHost?.owner))throw Error('Invalid proxy action');
    const script=[
      'set -eu','umask 077','base="$HOME/.vps-launchpad/stacks/'+name+'"',
      'mkdir -p "$base"','cd "$base"','exec 9>deploy.lock','flock -n 9 || { echo "Deployment already running"; exit 1; }',
      'test -s .env || { echo "Provision $base/.env first"; exit 1; }',
      'release=$(mktemp -d "$base/release.XXXXXXXX")','cd "$release"','umask 022','tar -xzf -','umask 077',
      action?'python3 lp-router.py '+name+' switch-check '+action+' '+checks.join(' '):'python3 lp-router.py '+name+' plan',
      'overlay=; if test -f stack-override.json; then overlay="-f stack-override.json"; fi',
      'dc() { docker compose --env-file "$base/.env" -p '+name+' -f compose.yaml ${overlay:-} "$@"; }',
      'dc config -q','dc build',...(action?['python3 lp-router.py '+name+' switch '+action+' '+checks.join(' ')]:['dc up -d --no-build --wait --wait-timeout 300',
      'echo "[4/4] Verify public HTTPS and activate proxy routes"',
      'python3 lp-router.py '+name+' apply '+checks.join(' ')]),
      'ln -sfn "$release" "$base/current"','dc ps'
    ].join('\n');
    if(selectedHost?.owner)ownerRequest({...selectedHost,name,checks},exec,action?'stack-switch':'stack-deploy',archive);
    else exec('ssh',[...connection(target,port),script],{input:archive,stdio:['pipe','inherit','inherit']});
    console.log('Stack running. HTTPS checks passed.');
  } finally {cleanup();}
}


// Interactive stack setup uses the same local project store as single apps.
// Only a path and an SSH destination are persisted. Secrets travel on stdin.
const validHost=value=>typeof value==='string' && /^([a-zA-Z0-9_][\w.-]*@)?[a-zA-Z0-9][\w.-]*$/.test(value);
const validName=value=>/^[a-z][a-z0-9-]{0,40}$/.test(value);
const abs=value=>resolve(value.replace(/^["']|["']$/g,''));
const manifestPath=value=>statSync(abs(value)).isDirectory()?join(abs(value),'launchpad.stack.json'):abs(value);
const hasFolder=value=>{try{return statSync(dirname(manifestPath(value))).isDirectory()}catch{return false}};
const sameFile=(a,b)=>process.platform==='win32'?resolve(a).toLowerCase()===resolve(b).toLowerCase():resolve(a)===resolve(b);

export function savedStackConnection(args,projects){
  const path=resolve(args.find(a=>a.startsWith('--stack='))?.slice(8)??'launchpad.stack.json');
  return projects.find(p=>p.stack?.host && p.stack.file && sameFile(p.stack.file,path))?.stack;
}
export function savedStackHost(args,projects){return savedStackConnection(args,projects)?.host;}

async function createStack(file,{ask,yes}){
  const root=dirname(file), compose=join(root,'compose.yaml');
  const name=await ask('Stack name','',validName,{error:'Use lowercase letters, digits and hyphens. Start with a letter.'});
  const checks=[];
  let generated;
  if(existsSync(compose)){
    console.log('  Found compose.yaml. Local build folders are discovered on every deployment.');
    do{
      checks.push(await ask('Public HTTPS health URL','',v=>/^https:\/\/[a-z0-9.-]+[a-z0-9./_-]*$/.test(v)));
    }while(await yes('Add another URL','n'));
  }else{
    const apps=scan(root);
    if(!apps.length)throw Error('No service folders found. Select the parent of your Node.js or Docker apps.');
    console.log('  Detected applications:');
    apps.forEach(a=>console.log('  '+a.folder+' · '+a.label));
    const all=await yes('Include all detected applications','y','Launchpad checks for an existing proxy before binding web ports.');
    const services=Object.create(null),routes=[];
    for(const app of apps){
      if(!all&&!await yes('Include '+app.folder,'n'))continue;
      const fallback=app.folder.toLowerCase().replace(/[^a-z0-9-]/g,'-');
      const id=validName(fallback)&&fallback!=='proxy'&&!services[fallback]?fallback:
        await ask('Service name for '+app.folder,'',s=>validName(s)&&s!=='proxy'&&!services[s]);
      const port=await ask(id+' container port',app.port||'3000',v=>/^[1-9]\d{0,4}$/.test(v)&&Number(v)<=65535);
      const domain=await ask(id+' public hostname','',v=>/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(v)&&!checks.includes('https://'+v+'/'));
      const build={context:'./'+app.folder};
      const service={build,restart:'unless-stopped'};
      if(app.dockerfile)build.dockerfile=app.dockerfile;
      else{
        const scripts=app.pkg.scripts||{};
        if(!scripts.start&&!app.entry)throw Error(app.folder+' needs a start script or a Dockerfile.');
        if(app.pkg.packageManager&&!app.pkg.packageManager.startsWith('npm@'))throw Error('Add a Dockerfile for '+app.folder+' to use '+app.pkg.packageManager);
        const cmd=scripts.start?['npm','start']:['node',app.entry];
        build.dockerfile_inline=['FROM node:24-bookworm-slim','WORKDIR /app','COPY . .',
          app.pkg.name||scripts.start?'RUN npm '+(app.locked?'ci':'install')+' && npm run build --if-present':'',
          'ENV NODE_ENV=production','USER node','CMD '+JSON.stringify(cmd)].filter(Boolean).join('\n');
        service.environment={PORT:port,HOST:'0.0.0.0'};
      }
      services[id]=service;
      checks.push('https://'+domain+'/');
      routes.push(domain+' {\n  reverse_proxy '+id+':'+port+'\n}');
    }
    if(!routes.length)return false;
    services.proxy={image:'caddy:2-alpine',ports:['80:80','443:443'],restart:'unless-stopped',volumes:['certificates:/data'],configs:[{source:'routes',target:'/etc/caddy/Caddyfile'}]};
    generated={services,volumes:{certificates:{}},configs:{routes:{content:routes.join('\n')}}};
  }
  console.log('  Checks: '+checks.join(', '));
  if(!await yes('Create stack files in '+root,'y'))return false;
  if(generated)writeFileSync(compose,JSON.stringify(generated,null,2)+'\n',{flag:'wx'});
  writeFileSync(file,JSON.stringify({name,checks},null,2)+'\n',{flag:'wx'});
  return true;
}

export function serverChoices(projects,servers=[]){
  const records=new Map();
  function add(host,port,team=false){
    if(!validHost(host)||port!=null&&!validPort(String(port)))return;
    const key=host+':'+(port||22);
    const prev=records.get(key);
    records.set(key,{host,port:port||prev?.port,team:team||prev?.team||false});
  }
  for(const p of projects){
    if(p.stack?.host)add(p.stack.host,p.stack.port,p.stack.owner||p.stack.team);
    if(p.plan?.ssh)servers=[...servers,p.plan];
  }
  for(const {vps,ssh} of servers)if(ssh?.user&&vps)add(ssh.user+'@'+vps,ssh.port,!!ssh.team);
  return [...records.values()];
}
const validPort=p=>/^[1-9]\d{0,4}$/.test(p)&&Number(p)<=65535;
async function pickServer(ui,projects,host,port){
  const records=serverChoices(projects,ui.servers);
  if(host&&validHost(host)&&!records.some(r=>r.host===host))records.unshift({host,port});
  const labels=records.map(r=>r.host+' · '+(r.port?'port '+r.port:'SSH config')+(r.team?' · team server':''));
  const choice=await ui.pick('VPS',[...labels,'Add a new VPS','Back'],labels[records.findIndex(r=>r.host===host&&String(r.port||22)===String(port||22))]||'Add a new VPS');
  if(choice==='Back')return;
  const selected=records[labels.indexOf(choice)];
  if(selected){
    if(selected.team)console.log('  Use Server Owner setup to authorize a new stack on this team server.');
    return selected;
  }
  const next=await ui.ask('SSH destination',process.env.LAUNCHPAD_STACK_HOST||(!records.length?host:undefined),validHost,{hint:'Enter user@hostname or a trusted SSH alias. OpenSSH will prompt you to verify a new server.',error:'Enter a destination such as deploy@example.com.'});
  const answer=await ui.ask('SSH port or auto for SSH config','auto',p=>p==='auto'||validPort(p));
  return {host:next,port:answer==='auto'?undefined:Number(answer)};
}
function connection(host,port){
  if(!validHost(host)||port!=null&&!validPort(String(port)))throw Error('Invalid SSH destination or port');
  return ['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ForwardAgent=no','-o','ConnectTimeout=15',...(port?['-p',String(port)]:[]),host];
}
const router=()=>readFileSync(new URL('./stack-router.py',import.meta.url),'utf8').replaceAll('\r\n','\n');
export async function chooseProxy(ui,runtime,policy,recheck){
  delete runtime.switchAction;
  if(!runtime.hostCaddy)return true;
  const migrate='Move all sites to shared Launchpad Caddy and disable host Caddy';
  const choices=['Reuse existing host Caddy'];
  if(!runtime.switchBlocked)choices.push('Switch to Launchpad and disable host Caddy','Switch to Launchpad and remove the host Caddy package');
  if(runtime.owner)choices.push(migrate);
  choices.push('Back');
  const choice=await ui.pick('Web proxy',choices,choices[0],
    'Reusing avoids a handoff. Migration checks existing sites and briefly interrupts ports 80 and 443.');
  if(choice===choices[0])return true;
  const action=choice===migrate?'migrate':!runtime.switchBlocked&&choice===choices[1]?'disable':!runtime.switchBlocked&&choice===choices[2]?'remove':null;
  if(!action)return false;
  if(action==='migrate'){
    if(!await ui.yes('Move all sites on '+runtime.host+' to shared Docker Caddy and disable the host service','n','Uses host networking and a private copy of Caddy configuration and certificates. The original service is kept for rollback.'))return false;
  }else if(!await ui.yes('Switch '+runtime.name+' to the bundled proxy and '+action+' host Caddy on '+runtime.host,'n',
    'Launchpad backs up the Caddyfile and tests HTTPS before retiring host Caddy. Configuration and certificates are retained.'))return false;
  if(runtime.owner){
    const [user,vps]=runtime.host.split('@');
    const admin=await ui.ask('Current VPS administrator','root',s=>/^[a-z_][a-z0-9_-]{0,31}$/i.test(s)&&s!==user);
    console.log('  One-time administrator approval installs the updated helper and authorizes this switch for 15 minutes.');
    await ui.ownerSetup(vps,{user,port:runtime.port,team:true},admin,{...policy,switchAction:action});
    if(recheck){
      recheck();
      if(!runtime.hostCaddy)throw Error('Proxy changed. Recheck the VPS before deploying.');
      if(action!=='migrate'&&runtime.switchBlocked)return await ui.yes('Deploy with the existing Caddy instead','n');
    }
  }
  runtime.switchAction=action;
  return true;
}

export function checkServer(stack,exec=run){
  const {name,host,port}=stack;
  if(!validName(name))throw Error('Invalid stack name');
  const report=stack.owner?ownerRequest(stack,exec,'stack-inspect','',true):
    exec('ssh',[...connection(host,port),'python3 - '+name+' inspect'],{input:router(),stdio:['pipe','pipe','inherit']});
  const text=report?.toString().trim()||'';
  if(text)console.log(text.replace('Switch blocked:', 'Exclusive switch blocked:'));
  stack.hostCaddy=/^Proxy: (?:reuse host Caddy|host Caddy detected)\.$/m.test(text);
  stack.switchBlocked=/^Switch blocked:/m.test(text);
}


import {describeSettings,collectSettings} from './stack-settings.mjs';

async function provision(stack,ui,exec){
  const {name,host,port,rules}=stack;
  const keys=rules.filter(r=>r.required).map(r=>r.key);
  const optional=rules.filter(r=>!r.required).map(r=>r.key);
  function request(body){
    if(stack.owner)return ownerRequest(stack,exec,body?'stack-env':'stack-state',body||'',true).toString().trim();
    const helper=readFileSync(new URL('./stack-settings.py',import.meta.url),'utf8').replaceAll('\r\n','\n');
    const command='set -eu; docker compose version >/dev/null; docker info >/dev/null; python3 -I -c '+ "'"+helper.replaceAll("'","'\\''")+"'";
    const input=JSON.stringify({name,keys,optional,write:!!body})+'\n'+(body||'');
    return exec('ssh',[...connection(host,port),command],{input,stdio:['pipe','pipe','inherit']}).toString().trim();
  }
  function inspect(raw){
    if(raw==='missing')return {exists:false,present:[],legacy:true};
    if(raw==='exists')return {exists:true,present:[],legacy:true};
    let state;
    try{state=JSON.parse(raw);}catch{throw Error('Invalid settings report from the server.');}
    if(typeof state?.exists!=='boolean'||!Array.isArray(state.present))throw Error('Unexpected settings report.');
    return state;
  }
  const state=inspect(request());
  if(state.legacy&&state.exists){
    console.log('  Existing .env preserved. This helper cannot verify individual keys. Choose Set up or refresh Server Owner access to enable checks.');
    return !ui.editSettings;
  }
  if(state.legacy&&optional.length)console.log('  Refresh Server Owner access to import optional keys. Required keys can be saved now.');
  const result=await collectSettings(rules,state,ui,host);
  if(typeof result!=='string')return result;
  const response=request(result);
  if(!state.legacy){
    const updated=inspect(response);
    if(!updated.exists||keys.some(k=>!updated.present.includes(k)))throw Error('Server settings are incomplete. Review the missing names.');
    console.log('  Verified all '+keys.length+' required settings are present on the VPS. Credentials have not been tested.');
  }else console.log('  Server settings created. Refresh Server Owner access for per-key checks.');
  return true;
}

function stackPlan(file,exec){
  const {name}=JSON.parse(readFileSync(file,'utf8'));
  if(typeof name!=='string'||!validName(name))throw Error('Invalid stack name.');
  return discover(dirname(file),name,exec,()=>{});
}
function folders(file,exec){
  return [...new Set(stackPlan(file,exec).contexts.map(c=>c.context.replace(/^\.\//,'').split('/')[0]))];
}
function checkGitHubStack(project,file,exec){
  const manifest=JSON.parse(readFileSync(file,'utf8'));
  const plan=stackPlan(file,exec);
  if(project?.stack){
    const old=project.stack;
    const services=old.services|| (old.file?stackPlan(old.file,exec).services:[]);
    verifyStack({...old,services},manifest,plan.services);
  }
  return plan;
}

export async function githubRelease(args,projects,fetch,exec=releaseExec){
  const projectArg=args.find(a=>a.startsWith('--project='));
  const name=projectArg?.slice(10);
  if(!name||args[0]!=='deploy'||args[1]!=='--all'||args.length!==3+Number(args.includes('--dry-run'))||
    args.slice(2).some(a=>a!==projectArg&&a!=='--dry-run'))throw Error('Usage: vps-launchpad deploy --all --project=NAME [--dry-run]');
  const matches=projects.filter(p=>p.stack?.source?.kind==='github'&&p.ready&&(p.stack.name===name||p.id===name));
  if(matches.length!==1)throw Error('Select one saved GitHub stack by unique name or project ID. Run setup first.');
  const {stack}=matches[0];
  if(!stack.host)throw Error('Missing saved VPS. Reopen setup.');
  return snapshot(stack.source,async({file})=>{
    checkGitHubStack(matches[0],file,exec);
    const targetArgs=args.map(a=>a===projectArg?'--stack='+file:a);
    await verifyForRelease(targetArgs,stack,exec);
    return deployStack(targetArgs,exec,stack,stack.services);
  },fetch);
}

export async function stackWizard(ui,project,projects,save,exec=run){
  let source=project?.stack?.source;
  if(ui.mode==='setup'&&ui.githubList){
    const choices=['GitHub repository','Local project folder','Back'];
    const selected=await ui.pick('Project source',choices,choices[0]);
    if(selected===choices[2])return;
    if(selected===choices[0]){
      source=await chooseGitHub({...ui,buildFolders:file=>folders(file,exec)},project);
      if(!source)return;
    }else source=undefined;
  }
  if(!source)return stackFlow(ui,project,projects,save,exec);
  return snapshot(source,async({file,compose,commits})=>{
    if(!existsSync(file)){
      if(ui.mode!=='setup')throw Error('Stack manifest missing. Reopen setup.');
      const supplied=existsSync(compose);
      if(!await createStack(file,ui))return;
      const {name,checks}=JSON.parse(readFileSync(file,'utf8'));
      source={...source,layout:{name,checks,...(!supplied?{compose:readFileSync(compose,'utf8')}:{})}};
    }
    if(!existsSync(compose))throw Error('Missing compose.yaml in the selected GitHub branch.');
    checkGitHubStack(project,file,exec);
    return stackFlow(ui,project,projects,save,exec,{source,file,commits});
  },ui.fetchBranch);
}


async function stackFlow(ui,project,projects,save,exec,github){
  const {ask,pick,yes,mode,showFiles}=ui;
  let file=github?.file||project?.stack.file, host=project?.stack.host,port=project?.stack.port;
  if(!github&&(!file||mode==='setup')){
    const fallback=file|| (existsSync('launchpad.stack.json')?process.cwd():projects.find(p=>p.stack?.file)?.stack.file);
    const entry=await ask('Stack folder or existing manifest',fallback,hasFolder,{hint:'Use a trusted local project folder. New projects can generate a manifest here.',error:'Enter an existing folder or manifest path.'});
    file=manifestPath(entry);
    if(!existsSync(file)&&!await createStack(file,ui))return;
    project=projects.find(p=>p.stack?.file&&sameFile(p.stack.file,file));
    host=project?.stack.host;port=project?.stack.port;
  }
  const manifest=JSON.parse(readFileSync(file,'utf8'));
  if(project && project.stack.name!==manifest.name && mode!=='setup')throw Error('Stack name changed. Run setup to review it.');
  const args=['deploy','--all','--stack='+file];
  const policy={};
  let team=project?.stack.team;
  const preview=()=>deployStack([...args,'--dry-run'],exec,host,project?.stack.services,port,policy);
  console.log('  Multi-service project · '+(github?'GitHub · '+manifest.name:file));
  if(mode==='info'||showFiles){preview();return;}
  if(!host||mode==='setup'){
    const picked=await pickServer(ui,projects,host||(!github&&manifest.host),port);
    if(!picked)return;
    ({host,port,team}=picked);
    console.log('  A new VPS can use the administrator password once to prepare Docker and your personal SSH account.');
    console.log('  SSH: '+host+(port?' · port '+port:' · SSH config'));
  }
  const services=preview();
  const name=manifest.name;
  console.log('  Server settings: ~/.vps-launchpad/stacks/'+name+'/.env');
  console.log('  Public hostnames · '+policy.domains.join(', '));
  console.log('  Compose settings · '+policy.keys.length+' required · '+policy.optional.length+' optional. Paste a .env, import a file or enter missing values.');
  if(!project?.ready||mode==='setup'){
    if(!await yes('Save this multi-service project locally','y'))return;
    project={...project,stack:{name,host,port,services,...(team?{team:true}:{}),...(project?.stack.owner&&project.stack.host===host&&project.stack.port===port&&project.stack.name===name?{owner:true}:{}),...(github?{source:github.source,commits:github.commits}:{file})},answers:{app:name,vps:host},ready:true};
    save(project);
    console.log('  Saved. Reopen with vps-launchpad setup or vps-launchpad deploy.');
  }
  const runtime={...project.stack,file,rules:policy.rules};
  let direct=false;
  async function account(force=false){
    if(!ui.ownerSetup||(!force&&(runtime.owner||direct)))return true;
    if(!force&&!await yes('Set up a personal Server Owner SSH account','y','Use the current administrator login once, then deploy with your personal key.')){direct=!runtime.team;return direct;}
    if(!await enrollOwner(ui,project,save,policy))return false;
    Object.assign(runtime,project.stack);
    ({host,port}=runtime);
    return true;
  }
  const remote=terminalSSH(ui,exec);
  const domains=()=>stackDomains(file,exec);
  if(mode==='env'){
    if(!await account())return;
    if(await preflight(runtime,ui,remote,false))return await provision(runtime,{...ui,editSettings:true},remote);
    return;
  }
  if(mode==='setup'&&ui.ownerSetup&&!runtime.owner){
    try{await account();}catch(error){status('error',error.message);console.log('  Select Set up or refresh Server Owner access to retry.');}
  }
  if(mode==='setup'&&ui.withTerminal&&await yes('Show and verify DNS records now','y')){
    await verifyDomains(domains(),host,ui);
  }
  for(;;){
    const options=['Deploy everything','Check or fill server settings (.env)','Preview deployment','Exit','Check VPS and proxy (read-only)','Show and verify DNS records','Verify SSH access','Set up or refresh Server Owner access'];
    const choice=await pick('Multi-service project',options,mode==='deploy'?options[0]:options[3]);
    if(choice===options[3])return;
    try{
      if(choice===options[7]){await account(true);continue;}
      if(choice===options[5]){await verifyDomains(domains(),host,ui);continue;}
      if(choice===options[6]){await preflight(runtime,ui,remote,false);continue;}
      if(choice===options[4]){await preflight(runtime,ui,remote);continue;}
      if(choice===options[2]){preview();continue;}
      if(choice===options[1]){
        if(!await account())continue;
        if(await preflight(runtime,ui,remote,false))await provision(runtime,{...ui,editSettings:true},remote);
        continue;
      }
      if(choice!==options[0])throw Error('Unknown stack action');
      deploymentCheck(1,'Check the public hostnames');
      if(!await verifyDomains(domains(),host,ui,true))continue;
      if(!await yes((github?'Deploy the displayed GitHub commits for ':'Upload local sources and deploy ')+name+' to '+host+' now','n'))continue;
      deploymentCheck(2,'Check SSH access and VPS proxy');
      if(!await account())continue;
      if(!await preflight(runtime,ui,remote))continue;
      if(!await provision(runtime,ui,remote))continue;
      if(!await chooseProxy(ui,runtime,policy,()=>checkServer(runtime,remote)))continue;
      deployStack(args,remote,runtime);
      if(services){project.stack.services=services;if(github)project.stack.commits=github.commits;save(project);}
      return;
    }catch(error){
      if(!ui.withTerminal)throw error;
      status('error',error.message);
      console.log('  Your project is saved. Review the check results or retry from this menu.');
    }
  }
}
