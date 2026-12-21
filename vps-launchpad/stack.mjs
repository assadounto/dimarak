import {chooseGitHub,snapshot,verifyStack} from './stack-github.mjs';
import {spawnSync} from 'node:child_process';
import {randomBytes} from "node:crypto";
import {existsSync,statSync,writeFileSync,readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';

function run(cmd,args,opts={}) {
  const p=spawnSync(cmd,args,{stdio:'inherit',...opts});
  if(p.error) throw p.error;
  if(p.status!==0) throw Error(cmd+' failed. Check the messages above.');
  return p.stdout;
}

import {stage,discover,scan} from './stack-discovery.mjs';
export {stage};

export function deployStack(args,exec=run,selectedHost,previous=[],port){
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
  const dir=mkdtempSync(join(tmpdir(),'launchpad-'));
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
    writeFileSync(join(dir,'lp-router.py'),router(),{flag:'wx'});
    const archive=exec('tar',['-czf','-','.'],opts);
    if(dry){console.log('Dry run: '+archive.length+' bytes staged. No SSH or deployment.');return plan?.services;}
    const script=[
      'set -eu','umask 077','base="$HOME/.vps-launchpad/stacks/'+name+'"',
      'mkdir -p "$base"','cd "$base"','exec 9>deploy.lock','flock -n 9 || { echo "Deployment already running"; exit 1; }',
      'test -s .env || { echo "Provision $base/.env first"; exit 1; }',
      'release=$(mktemp -d "$base/release.XXXXXXXX")','cd "$release"','umask 022','tar -xzf -','umask 077',
      'python3 lp-router.py '+name+' plan',
      'overlay=; if test -f stack-override.json; then overlay="-f stack-override.json"; fi',
      'dc() { docker compose --env-file "$base/.env" -p '+name+' -f compose.yaml ${overlay:-} "$@"; }',
      'dc config -q','dc build','dc up -d --no-build --wait --wait-timeout 300',
      'python3 lp-router.py '+name+' apply '+checks.join(' '),
      'ln -sfn "$release" "$base/current"','dc ps'
    ].join('\n');
    exec('ssh',[...connection(target,port),script],{input:archive,stdio:['pipe','inherit','inherit']});
    console.log('Stack running. HTTPS checks passed.');
  } finally {rmSync(dir,{recursive:true,force:true});}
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
    if(p.stack?.host)add(p.stack.host,p.stack.port);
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
    if(selected.team)console.log('  Uses the saved address and username. Stack deployment requires normal SSH key access, Docker and permission to manage shared routes. A restricted team key alone cannot do this.');
    return selected;
  }
  const next=await ui.ask('SSH destination',process.env.LAUNCHPAD_STACK_HOST||(!records.length?host:undefined),validHost,{hint:'Enter user@hostname or a trusted SSH alias. Verify the SSH host key first.',error:'Enter a destination such as deploy@example.com.'});
  const answer=await ui.ask('SSH port or auto for SSH config','auto',p=>p==='auto'||validPort(p));
  return {host:next,port:answer==='auto'?undefined:Number(answer)};
}
function connection(host,port){
  if(!validHost(host)||port!=null&&!validPort(String(port)))throw Error('Invalid SSH destination or port');
  return ['-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ForwardAgent=no','-o','ConnectTimeout=15',...(port?['-p',String(port)]:[]),host];
}
const router=()=>readFileSync(new URL('./stack-router.py',import.meta.url),'utf8').replaceAll('\r\n','\n');
export function checkServer({name,host,port},exec=run){
  if(!validName(name))throw Error('Invalid stack name');
  exec('ssh',[...connection(host,port),'python3 - '+name+' inspect'],{input:router(),stdio:['pipe','inherit','inherit']});
}


async function provision({name,host,file,port},{yes,secret},exec){
  const vars=[...new Set(Array.from(readFileSync(join(dirname(file),'compose.yaml'),'utf8').matchAll(/\$\{([A-Z][A-Z0-9_]*):?\?/g),m=>m[1]))];
  const base='set -eu; umask 077; dir="$HOME/.vps-launchpad/stacks/'+name+'"; ';
  const ssh=connection(host,port);
  const state=exec('ssh',[...ssh,base+'docker compose version >/dev/null; docker info >/dev/null; if test -s "$dir/.env"; then echo exists; else echo missing; fi'],{stdio:['ignore','pipe','inherit']}).toString().trim();
  if(state==='exists'){console.log('  Server environment already exists. No values changed.');return true;}
  if(state!=='missing')throw Error('Unexpected SSH response. Check your SSH configuration.');
  const lines=['# Launchpad server settings'];
  for(const key of vars){
    const auto=name==='dimarak'&&['DB_PASSWORD','KC_DB_PASSWORD','EMAILPAD_SECRET','VPSPAD_SECRET'].includes(key);
    let value=auto?randomBytes(32).toString('hex'):'';
    if(auto)console.log('  Generated '+key);
    while(!value||/[\r\n\0']/.test(value)){
      value=await secret(key+' (hidden, required)');
      if(!value||/[\r\n\0']/.test(value))console.log('  Enter a nonempty single line without apostrophes.');
    }
    lines.push(key+"='"+value+"'");
  }
  if(!await yes('Create the private .env on '+host,'n'))return false;
  exec('ssh',[...ssh,base+'mkdir -p "$dir"; tmp=$(mktemp "$dir/.env.XXXXXXXX"); trap \'rm -f "$tmp"\' EXIT; cat > "$tmp"; ln -T "$tmp" "$dir/.env"'],{input:lines.join('\n')+'\n',stdio:['pipe','inherit','inherit']});
  console.log('  Server settings created. Back up the private .env on your VPS.');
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

export async function githubRelease(args,projects,fetch,exec=run){
  const projectArg=args.find(a=>a.startsWith('--project='));
  const name=projectArg?.slice(10);
  if(!name||args[0]!=='deploy'||args[1]!=='--all'||args.length!==3+Number(args.includes('--dry-run'))||
    args.slice(2).some(a=>a!==projectArg&&a!=='--dry-run'))throw Error('Usage: vps-launchpad deploy --all --project=NAME [--dry-run]');
  const matches=projects.filter(p=>p.stack?.source?.kind==='github'&&p.ready&&(p.stack.name===name||p.id===name));
  if(matches.length!==1)throw Error('Select one saved GitHub stack by unique name or project ID. Run setup first.');
  const {stack}=matches[0];
  if(!stack.host)throw Error('Missing saved VPS. Reopen setup.');
  return snapshot(stack.source,({file})=>{
    checkGitHubStack(matches[0],file,exec);
    return deployStack(args.map(a=>a===projectArg?'--stack='+file:a),exec,stack,stack.services);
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
  const preview=()=>deployStack([...args,'--dry-run'],exec,host,project?.stack.services,port);
  console.log('  Multi-service project · '+(github?'GitHub · '+manifest.name:file));
  if(mode==='info'||showFiles){preview();return;}
  if(!host||mode==='setup'){
    const picked=await pickServer(ui,projects,host||(!github&&manifest.host),port);
    if(!picked)return;
    ({host,port}=picked);
    console.log('  New VPS requirements: verified SSH key access, Python 3.9+, Docker Compose, curl, flock and ss. Shared proxies also need admin permissions.');
    console.log('  SSH: '+host+(port?' · port '+port:' · SSH config'));
  }
  const services=preview();
  const name=manifest.name;
  console.log('  Server settings: ~/.vps-launchpad/stacks/'+name+'/.env');
  if(name==='dimarak')console.log('  Point dimarak.com, www, apps, accounts, emailpad and vps to this VPS. Existing proxy routes will be checked before deployment. Have SMTP and AWS settings ready.');
  if(!project?.ready||mode==='setup'){
    if(!await yes('Save this multi-service project locally','y'))return;
    project={...project,stack:{name,host,port,services,...(github?{source:github.source,commits:github.commits}:{file})},answers:{app:name,vps:host},ready:true};
    save(project);
    console.log('  Saved. Reopen with vps-launchpad setup or vps-launchpad deploy.');
  }
  const runtime={...project.stack,file};
  if(mode==='env')return await provision(runtime,ui,exec);
  for(;;){
    const options=['Deploy everything','Check or create server settings','Preview deployment','Exit','Check VPS and proxy (read-only)'];
    const choice=await pick('Multi-service project',options,mode==='deploy'?options[0]:options[3]);
    if(choice===options[3])return;
    if(choice===options[4]){try{checkServer(project.stack,exec);}catch(error){console.error('  '+error.message+' Check normal SSH access and Docker permissions.');}continue;}
    if(choice===options[2]){preview();continue;}
    if(choice===options[1]){await provision(runtime,ui,exec);continue;}
    if(!await yes((github?'Deploy the displayed GitHub commits for ':'Upload local sources and deploy ')+name+' to '+host+' now','n'))continue;
    checkServer(project.stack,exec);
    if(!await provision(runtime,ui,exec))continue;
    deployStack(args,exec,host,[],port);
    if(services){project.stack.services=services;if(github)project.stack.commits=github.commits;save(project);}
    return;
  }
}
