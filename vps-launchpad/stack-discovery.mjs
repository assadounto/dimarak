import {lstatSync,readFileSync,readdirSync,existsSync,copyFileSync,mkdirSync} from 'node:fs';
import {join,dirname} from 'node:path';
import ignore from './ignore.cjs';

// Deployment exclusions always win, including over a negated ignore rule.
const blocked=/^(?:\.git|\.svn|\.hg|\.ssh|\.aws|\.npmrc|\.netrc|\.env.*|.*\.env(?:\..*)?|\.venv|\.next|\.cache|\.turbo|node_modules|data|coverage|dist(?:-api)?|build|target|__pycache__|secrets?|credentials(?:\.json)?|id_(?:rsa|ed25519).*|.*\.(?:log(?:\.\d+)?|pem|key|p12|pfx|sqlite3?(?:-.*)?|db(?:-.*)?|dump|bak|tsbuildinfo|local\.json|zip|tgz|tar(?:\.gz)?))$/i;
function local(root,value){
  if(typeof value!=='string'||!value)throw Error('Expected a local source path');
  if(value==='.'||value==='./')return '';
  const path=value.replace(/^\.\//,'').replace(/\/$/,'');
  let current=root;
  for(const part of path.split('/')){
    if(!part||part==='.'||part==='..'||/[\\:\x00-\x1f$]/.test(part)||blocked.test(part))throw Error('Unsafe or excluded source path: '+value);
    current=join(current,part);
    if(lstatSync(current).isSymbolicLink())throw Error('Linked source: '+value);
  }
  return path;
}
const regular=file=>existsSync(file)&&lstatSync(file).isFile();
function rules(base,folder,file){
  const path=join(base,folder,file);
  if(!regular(path))return [];
  const docker=file.endsWith('dockerignore');
  const text=readFileSync(path,'utf8').replace(/^\uFEFF/,'');
  const lines=docker?text.split(/\r?\n/).map(s=>s.trim().replace(/^(!?)(?:\.\/|\/)/,'$1').replace(/\/$/,'').replace(/^(!?)(?!#)(.+)$/,'$1/$2')).filter(s=>s!=='/'):text;
  return [{folder,engine:ignore({ignorecase:process.platform==='win32'}).add(lines)}];
}
function excluded(groups,path){
  let ignored=false;
  for(const {folder,engine} of groups){
    const result=engine.test(folder?path.slice(folder.length+1):path);
    if(result.ignored)ignored=true;
    if(result.unignored)ignored=false;
  }
  return ignored;
}
function parents(folder){
  const result=[''];
  for(const part of folder.split('/').filter(Boolean))result.push([result.at(-1),part].filter(Boolean).join('/'));
  return result;
}
export function stage(root,dir,files,contexts=[]){
  const copied=new Set();
  function put(path){
    if(copied.has(path))return;
    const dest=join(dir,path);
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(join(root,path),dest);
    copied.add(path);
  }
  function tree(folder,git,docker){
    const active=[...git,...rules(root,folder,'.gitignore')];
    for(const item of readdirSync(join(root,folder),{withFileTypes:true})){
      if(blocked.test(item.name)||item.name==='launchpad.stack.json')continue;
      const path=folder?folder+'/'+item.name:item.name;
      const rel=path+(item.isDirectory()?'/':'');
      if(excluded(active,rel)||excluded(docker,rel))continue;
      if(item.isSymbolicLink()||(!item.isDirectory()&&!item.isFile())||/[\\:\x00-\x1f]/.test(item.name))throw Error('Unsupported source: '+path);
      if(item.isDirectory())tree(path,active,docker);
      else put(path);
    }
  }
  for(const {context,dockerfile,inline} of [...contexts,...files.map(context=>({context,extra:true}))]){
    const folder=local(root,context);
    const git=parents(folder).slice(0,-1).flatMap(parent=>rules(root,parent,'.gitignore'));
    const directory=lstatSync(join(root,folder)).isDirectory();
    if(folder!=='compose.yaml'&&excluded(git,folder+(directory?'/':'')))throw Error('Ignored source: '+folder);
    if(!directory){
      if(dockerfile||inline)throw Error('Invalid build folder: '+folder);
      put(folder);continue;
    }
    const specific=dockerfile&&dockerfile+'.dockerignore';
    const rule=specific&&regular(join(root,folder,specific))?specific:'.dockerignore';
    if(dockerfile)local(join(root,folder),dockerfile);
    const docker=rules(root,folder,rule);
    tree(folder,git,docker);
    if(dockerfile){
      const path=[folder,dockerfile.replace(/^\.\//,'')].filter(Boolean).join('/');
      if(!copied.has(path))throw Error('Dockerfile missing or ignored: '+path);
    }
  }
  return copied;
}

export function identify(folder){
  const has=file=>regular(join(folder,file));
  const dockerfile=['Dockerfile','Stack.Dockerfile'].find(has);
  let pkg={};
  if(has('package.json'))pkg=JSON.parse(readFileSync(join(folder,'package.json'),'utf8').replace(/^\uFEFF/,''));
  const deps={...pkg.dependencies,...pkg.devDependencies};
  const kinds=[deps.next&&'Next.js',deps['@nestjs/core']&&'NestJS'].filter(Boolean);
  const entry=['server.mjs','server.js','index.js','index.mjs'].find(has);
  if(!kinds.length&&(entry||has('package.json')))kinds.push('Node.js');
  if(dockerfile)kinds.push('Docker');
  const port=dockerfile?readFileSync(join(folder,dockerfile),'utf8').match(/^EXPOSE\s+(\d+)/im)?.[1]:undefined;
  return {label:kinds.join(' + '),dockerfile,entry,port,pkg,locked:has('package-lock.json')};
}

export function scan(root){
  const filters=rules(root,'','.gitignore');
  return readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()&&!blocked.test(e.name)&&!e.name.startsWith('.')&&!excluded(filters,e.name+'/'))
    .map(e=>({folder:e.name,...identify(join(root,e.name))})).filter(app=>app.label);
}

export function discover(root,name,exec,report=console.log){
  local(root,'compose.yaml');
  const spec=JSON.parse(exec('docker',['compose','-p',name,'-f','compose.yaml','config','--no-interpolate','--no-path-resolution','--no-env-resolution','--format','json'],{cwd:root,stdio:['ignore','pipe','inherit']}).toString());
  const contexts=new Map(), services=Object.keys(spec.services).sort();
  for(const [id,service] of Object.entries(spec.services)){
    if(!service.build)continue;
    const {context='.',dockerfile='Dockerfile',dockerfile_inline:inline}=service.build;
    const folder=local(root,context);
    const key=folder+'|'+dockerfile;
    contexts.set(key,{context,dockerfile:inline?undefined:dockerfile,inline:!!inline});
    const kind=identify(join(root,folder)).label||'Docker';
    report('  '+id+' · '+kind+' · '+context);
  }
  const covered=[...contexts.values()].map(item=>local(root,item.context).split('/')[0]);
  if(!covered.includes(''))for(const app of scan(root)){
    if(!covered.includes(app.folder))report('  Unconfigured folder: '+app.folder+' ('+app.label+') — excluded');
  }
  const domains=new Set();
  const proxy=spec.services.proxy;
  let routes=spec.configs?.routes?.content||'';
  if(proxy?.build){
    const path=join(root,local(root,proxy.build.context||'.'),'Caddyfile');
    if(regular(path))routes=readFileSync(path,'utf8');
  }
  for(const match of routes.matchAll(/^\s*([a-z0-9][a-z0-9.-]+\.[a-z]+)\s*\{/gim))domains.add(match[1].toLowerCase());
  return {contexts:[...contexts.values()],services,serviceConfig:spec.services,domains:[...domains]};
}
