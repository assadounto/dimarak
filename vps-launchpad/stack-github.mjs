import {spawnSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, existsSync, readFileSync, writeFileSync, rmSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {scan,identify} from './stack-discovery.mjs';

// Git and virus scanners can hold handles briefly after fetch on Windows.
// Only the directory created here may be removed. Never mask a fetch error.
export function temporaryWorkspace(prefix,remove=rmSync,wait=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms),warn=console.warn){
  if(!['launchpad-','launchpad-github-'].includes(prefix))throw Error('Invalid workspace prefix');
  const dir=mkdtempSync(join(tmpdir(),prefix));
  return {dir,cleanup(){
    for(let attempt=0;;attempt++){
      try{remove(dir,{recursive:true,force:true});return;}
      catch(error){
        if(error.code==='ENOENT')return;
        if(attempt<6&&['EBUSY','EPERM','EACCES','ENOTEMPTY'].includes(error.code)){
          wait(100*(attempt+1));
          continue;
        }
        warn('Temporary files remain in '+dir+' ('+(error.code||'cleanup error')+'). Close any programs using them and remove this folder later.');
        return;
      }
    }
  }};
}

const folderOK=name=>/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)&&!/[.]$/.test(name);
const repoOK=name=>/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(name)&&!name.endsWith('/..')&&!name.endsWith('/.');
function command(bin,args,cwd){
  const result=spawnSync(bin,args,{cwd,encoding:'utf8',maxBuffer:32*1024*1024,timeout:180000,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_LFS_SKIP_SMUDGE:'1',GH_HOST:'github.com'}});
  if(result.error)throw result.error;
  if(result.status!==0&&/couldn't find remote ref/i.test(result.stderr))throw Error('The selected GitHub branch does not exist yet. Refresh the branch list and retry.');
  if(result.status!==0)throw Error(bin+' '+(args.includes('fetch')?'fetch':args[0])+' failed. Check the branch, access permissions and gh auth status.');
  return result.stdout;
}

// Export a single fetched commit. No token, working tree or Git metadata goes to the VPS.
export function exportBranch({repo,branch},dest,work,run=command){
  if(!repoOK(repo)||typeof branch!=='string'||!branch||/[\0\r\n]/.test(branch))throw Error('Invalid GitHub repository or branch.');
  const git=(...args)=>run('git',args,work);
  git('init','--bare','--quiet');
  git('check-ref-format','refs/heads/'+branch);
  git('-c','credential.helper=','-c','credential.helper=!gh auth git-credential',
    '-c','credential.interactive=false','fetch','--quiet','--no-tags','--no-recurse-submodules','--depth=1',
    'https://github.com/'+repo+'.git','refs/heads/'+branch);
  const sha=git('rev-parse','--verify','FETCH_HEAD^{commit}').trim();
  if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Cannot resolve GitHub commit.');
  for(const entry of git('ls-tree','-rz',sha).split('\0').filter(Boolean)){
    const path=entry.slice(entry.indexOf('\t')+1);
    if(!/^100(644|755) blob /.test(entry)||/[\\:\0-\x1f]/.test(path)||path.split('/').some(p=>!p||p==='.'||p==='..'||p.toLowerCase()==='.git'))
      throw Error('Unsupported link, submodule or filename in '+repo+': '+path);
  }
  const archive=join(work,'source.tar');
  git('archive','--format=tar','--output='+archive,sha);
  mkdirSync(dest);
  run('tar',['-xf',archive,'-C',dest],work);
  return sha;
}

export async function chooseGitHub(ui,project){
  const {pick,ask,yes,githubList,connectGitHub}=ui;
  const old=project?.stack?.source;
  if(old&&await yes('Keep saved GitHub repositories and branches','y',old.repos.map(r=>r.repo+' @ '+r.branch).join(', ')))return old;
  connectGitHub();
  const layouts=['Monorepo','Multiple repositories','Back'];
  const layout=await pick('Repository structure',layouts,layouts[0]);
  if(layout==='Back')return;
  const mono=layout===layouts[0];
  const repos=[];
  const available=githubList('user/repos?per_page=100&sort=updated','.[].full_name').filter(repoOK);
  if(!available.length)throw Error('No GitHub repositories available to this account.');
  const choose=async(folder)=>{
    const prev=old?.repos.find(r=>r.folder===folder);
    const repo=await pick(folder?'Repository for '+folder:'GitHub repository',[...available,'Back'],prev?.repo||available[0],'Select a trusted repository. Its Compose and Docker files will run on the VPS.');
    if(repo==='Back')return false;
    const branches=githubList('repos/'+repo+'/branches?per_page=100','.[].name');
    if(!branches.length)throw Error(repo+' has no branches with commits.');
    const branch=await pick('Branch for '+repo,branches,prev?.repo===repo?prev.branch:branches.includes('main')?'main':branches[0]);
    if(folder===undefined){
      folder=await ask('Service folder',repo.split('/')[1],s=>folderOK(s)&&!repos.some(r=>r.folder.toLowerCase()===s.toLowerCase()),{error:'Use a unique folder name without slashes.'});
    }
    repos.push({repo,branch,folder});
    return true;
  };
  if(mono){
    if(!await choose(''))return;
    return {kind:'github',repos};
  }
  if(project?.stack.file&&ui.buildFolders&&await yes('Use the existing stack layout and match each application to GitHub','y')){
    const file=project.stack.file;
    const directories=ui.buildFolders(file);
    if(!directories.length||directories.some(f=>!folderOK(f)))throw Error('This stack needs a monorepo with its Compose configuration.');
    for(const folder of directories)if(!await choose(folder))return;
    // Keep the trusted deployment layout, never copy local application code.
    const {name,checks}=JSON.parse(readFileSync(file,'utf8'));
    return {kind:'github',repos,layout:{name,checks,compose:readFileSync(join(dirname(file),'compose.yaml'),'utf8')}};
  }
  do{
    if(!await choose(undefined))return;
  }while(await yes('Add another repository',repos.length<2?'y':'n'));
  return {kind:'github',repos};
}

export async function snapshot(source,fn,fetch=exportBranch){
  if(!source?.repos?.length)throw Error('Missing GitHub sources. Reopen setup.');
  const {dir:tmp,cleanup}=temporaryWorkspace('launchpad-github-');
  const root=join(tmp,'stack');
  const commits=[];
  try{
    const solo=source.repos.length===1&&source.repos[0].folder==='';
    if(!solo)mkdirSync(root);
    for(const [i,r] of source.repos.entries()){
      if(!solo&&!folderOK(r.folder))throw Error('Unsafe service folder.');
      const work=join(tmp,'git-'+i);
      mkdirSync(work);
      console.log('  Fetching '+r.repo+' @ '+r.branch);
      const sha=fetch(r,r.folder?join(root,r.folder):root,work);
      console.log('  '+(r.folder||'Monorepo')+' · '+sha.slice(0,12));
      commits.push({...r,sha});
    }
    if(solo&&!existsSync(join(root,'compose.yaml'))){
      const alternative=['compose.yml','docker-compose.yml','docker-compose.yaml'].find(f=>existsSync(join(root,f)));
      if(alternative)renameSync(join(root,alternative),join(root,'compose.yaml'));
      else if(!existsSync(join(root,'launchpad.stack.json'))&&!scan(root).length&&identify(root).label){
        const app=join(tmp,'single');
        renameSync(root,app);mkdirSync(root);renameSync(app,join(root,'app'));
      }
    }
    const file=join(root,'launchpad.stack.json'), compose=join(root,'compose.yaml');
    if(source.layout){
      if(existsSync(file)||source.layout.compose&&existsSync(compose))throw Error('The repository now provides stack settings. Reopen setup and reselect the source.');
      const {name,checks}=source.layout;
      writeFileSync(file,JSON.stringify({name,checks}),{flag:'wx'});
      if(source.layout.compose)writeFileSync(compose,source.layout.compose,{flag:'wx'});
    }
    return await fn({file,compose,commits});
  }finally{cleanup();}
}

export function verifyStack(stack,manifest,services){
  if(stack.name!==manifest.name)throw Error('GitHub stack name differs from '+stack.name+'. Choose the correct source or create a new project.');
  const missing=(stack.services||[]).filter(id=>!services.includes(id));
  if(missing.length)throw Error('Stack is missing services: '+missing.join(', ')+'. Saved setup unchanged.');
}

