const verified=async records=>records.map(r=>({state:'verified',message:r.domain+' verified'}));
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {deployStack,stage} from '../cli/stack.mjs';
test('stack validation, packaging, dry run, failure propagation',()=>{
 const root=mkdtempSync(join(tmpdir(),'stack-test-'));
 try {
  const file=join(root,'plan.json'), args=['deploy','--all','--stack='+file];
  writeFileSync(join(root,'compose.yaml'),'services: {}');
  writeFileSync(join(root,'.env'),'private');
  writeFileSync(file,JSON.stringify({name:'test',host:'user@example.com',files:['compose.yaml'],checks:['https://example.com/']}));
  assert.throws(()=>stage(root,root,['../bad']));
  assert.throws(()=>deployStack([...args,'--bad']));
  const seen=[];
  function mock(cmd,argv,opts){
    seen.push(cmd);
    if(cmd==='ssh'){
      assert.match(argv.at(-1),/dc up -d --no-build --wait/);
      assert.equal(opts.input.toString(),'payload');
      throw Error('remote failure');
    }
    assert.ok(existsSync(join(opts.cwd,'compose.yaml')));
    assert.ok(!existsSync(join(opts.cwd,'.env')));
    return Buffer.from('payload');
  }
  deployStack([...args,'--dry-run'],mock);
  assert.deepEqual(seen,['docker','tar']);
  assert.throws(()=>deployStack(args,mock),/remote failure/);
  assert.deepEqual(seen.slice(2),['docker','tar','ssh']);
 }finally{rmSync(root,{recursive:true,force:true})}
});

import {stackWizard,savedStackHost} from '../cli/stack.mjs';
import {mkdirSync,readFileSync} from 'node:fs';
test('multi-service setup, hidden credentials, saved deployment and cancellation',async()=>{
 const root=mkdtempSync(join(tmpdir(),'stack-flow-'));
 try{
  const file=join(root,'launchpad.stack.json');
  writeFileSync(join(root,'compose.yaml'),'services: {web: {image: nginx, environment: {TOKEN: "${TOKEN:?required}"}}}');
  const answers=[root,'demo','https://demo.example.com/','deploy@server.test','auto'];
  const projects=[],commands=[];
  let state='missing',pick='Exit';
  const ui={dnsLookup:verified,mode:'setup',ask:async(label,def,valid)=>{const v=answers.shift();assert(valid(v),label);return v},
   pick:async()=>pick,yes:async label=>!label.startsWith('Add another'),secret:async()=>'hidden-value'};
  function exec(cmd,argv,opts){
   if(argv.includes('--format'))return Buffer.from(JSON.stringify({services:{web:{image:'nginx'}}}));
   commands.push(cmd);
   if(cmd==='ssh'){
    assert(!argv.join(' ').includes('hidden-value'));
    assert.equal(argv.at(-2),'deploy@server.test');
    if(argv.at(-1).includes('docker info')){
      if(JSON.parse(opts.input.split('\n')[0]).write){assert(opts.input.includes('hidden-value'));state='exists';}
      return Buffer.from(JSON.stringify({exists:state==='exists',present:state==='exists'?['TOKEN']:[]}));
    }
   }
   return Buffer.from('ok');
  }
  const save=p=>projects.push(p);
  await stackWizard(ui,null,projects,save,exec);
  assert.equal(projects.length,1);
  assert.equal(savedStackHost(['--stack='+file],projects),'deploy@server.test');
  assert.deepEqual(commands,['docker','tar']);
  ui.mode='deploy';pick='Deploy everything';
  await stackWizard(ui,projects[0],projects,save,exec);
  assert.equal(state,'exists');assert(!JSON.stringify(projects).includes('hidden-value'));
  assert.deepEqual(commands.slice(-3),['docker','tar','ssh']);
  ui.mode='env';ui.secret=async()=>assert.fail('existing env must stay untouched');
  await stackWizard(ui,projects[0],projects,save,exec);
  commands.length=0;
  ui.mode='deploy';ui.yes=async()=>{pick='Exit';return false};
  await stackWizard(ui,projects[0],projects,save,exec);
  assert.deepEqual(commands,['docker','tar']);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('generate a new two-service project without SSH',async()=>{
 const root=mkdtempSync(join(tmpdir(),'stack-generate-'));
 try{
  for(const name of ['web','api']){
   mkdirSync(join(root,name));writeFileSync(join(root,name,'Dockerfile'),'FROM scratch');
  }
  const answers=[root,'example','8080','api.example.org','3000','www.example.org','user@host','auto'];
  let count=0;
  await stackWizard({mode:'setup',ask:async()=>answers.shift(),yes:async label=>label.startsWith('Add another')?count++===0:true,pick:async()=> 'Exit'},null,[],()=>{},(cmd,args)=>{assert.notEqual(cmd,'ssh');return args.includes('--format')?readFileSync(join(root,'compose.yaml')):Buffer.from('ok')});
  const compose=JSON.parse(readFileSync(join(root,'compose.yaml')));
  assert.deepEqual(Object.keys(compose.services),['api','web','proxy']);
  assert.match(compose.configs.routes.content,/api:8080/);
 }finally{rmSync(root,{recursive:true,force:true})}
});

import {scan,discover} from '../cli/stack-discovery.mjs';
test('live discovery includes new files and respects nested ignore rules and protected files',()=>{
 const root=mkdtempSync(join(tmpdir(),'stack-live-')),dest=mkdtempSync(join(tmpdir(),'stack-stage-'));
 try{
  const write=(path,value='x')=>writeFileSync(join(root,path),value);
  mkdirSync(join(root,'web','src'),{recursive:true});
  write('compose.yaml');write('web/Dockerfile');write('web/package.json','{"dependencies":{"next":"1"}}');
  write('web/.gitignore','*.skip\n');write('web/src/.gitignore','!keep.skip\n');
  write('web/.dockerignore','src/*.txt\n!src/public.txt\n!.env\n');
  for(const f of ['db.sqlite-wal','token.key','hide.skip','keep.skip','public.txt','secret.txt','.env','secrets.env.prod','service.local.json'])write('web/src/'+f);
  const spec={services:{site:{build:{context:'./web'}},db:{image:'postgres'}}};
  const inspect=()=>discover(root,'example',()=>Buffer.from(JSON.stringify(spec)));
  const snapshot=()=>stage(root,dest,['compose.yaml'],inspect().contexts);
  assert.match(scan(root)[0].label,/Next.js/);
  const first=snapshot();
  assert.deepEqual([...first].filter(f=>f.startsWith('web/src/')&&!f.endsWith('.gitignore')).sort(),['web/src/keep.skip','web/src/public.txt']);
  write('web/src/new.js');
  assert(snapshot().has('web/src/new.js'));
  delete spec.services.site;
  assert.deepEqual(inspect().services,['db']);
  assert(!snapshot().has('web/src/new.js'));
  spec.services.bad={build:{context:'../outside'}};
  assert.throws(inspect,/Unsafe/);
 }finally{for(const path of [root,dest])rmSync(path,{recursive:true,force:true})}
});
test('plain Node service gets a generated container recipe',async()=>{
 const root=mkdtempSync(join(tmpdir(),'stack-node-'));
 try{
  mkdirSync(join(root,'frontend'));writeFileSync(join(root,'frontend','server.mjs'),'');
  const answers=[root,'demo','3000','demo.example.com','user@host','auto'];
  await stackWizard({mode:'setup',ask:async()=>answers.shift(),yes:async()=>true,pick:async()=>'Exit'},null,[],()=>{},(cmd,args)=>args.includes('--format')?readFileSync(join(root,'compose.yaml')):Buffer.from('ok'));
  const config=JSON.parse(readFileSync(join(root,'compose.yaml')));
  assert.match(config.services.frontend.build.dockerfile_inline,/server.mjs/);
  assert(!('files' in JSON.parse(readFileSync(join(root,'launchpad.stack.json')))));
 }finally{rmSync(root,{recursive:true,force:true})}
});

import {serverChoices,checkServer,savedStackConnection} from '../cli/stack.mjs';
test('merge saved admin and team connections, preserve custom ports and inspect without writes',()=>{
 const plan={vps:'example.org',ssh:{user:'deploy',port:2222,team:true}};
 const servers=serverChoices([{plan},{plan},{stack:{host:'deploy@example.org',port:2222}}],[plan]);
 assert.equal(servers.length,1);
 assert.equal(servers[0].port,2222);
 assert.equal(servers[0].team,true);
 checkServer({...servers[0],name:'demo'},(cmd,args,opts)=>{
  assert.equal(cmd,'ssh');assert.equal(args[args.indexOf('-p')+1],'2222');
  assert.equal(args.at(-1),'python3 - demo inspect');assert.ok(opts.input.includes('def classify'));
 });
});
test('choose saved server and remember the SSH port for deploy --all',async()=>{
 const file=join(tmpdir(),'launchpad-stack-'+Date.now()+'.json');
 const root=mkdtempSync(join(tmpdir(),'saved-stack-'));
 try{
  const manifest=join(root,'launchpad.stack.json');
  writeFileSync(manifest,JSON.stringify({name:'demo',files:['compose.yaml'],checks:['https://demo.example.org/']}));
  writeFileSync(join(root,'compose.yaml'),'services: {}');
  let saved;
  const ui={dnsLookup:verified,mode:'setup',ask:async()=>manifest,yes:async()=>true,pick:async(label,choices)=>label==='VPS'?choices[0]:'Exit'};
  await stackWizard(ui,null,[{plan:{vps:'example.org',ssh:{user:'deploy',port:2022}}}],p=>saved=p,cmd=>{assert.notEqual(cmd,'ssh');return Buffer.from('ok')});
  assert.equal(saved.stack.host,'deploy@example.org');
  assert.equal(savedStackConnection(['--stack='+manifest],[saved]).port,2022);
  deployStack(['deploy','--all','--stack='+manifest],(cmd,args)=>{
   if(cmd==='ssh'){
    assert.equal(args[args.indexOf('-p')+1],'2022');
    assert(args.at(-1).indexOf('lp-router.py demo plan')<args.at(-1).indexOf('dc build'));
    assert(args.at(-1).includes('lp-router.py demo apply'));
   }
   return Buffer.from('ok');
  },saved.stack);
 }finally{rmSync(root,{recursive:true,force:true})}
});

import {githubRelease} from '../cli/stack.mjs';
import {chooseGitHub,verifyStack,snapshot,exportBranch} from '../cli/stack-github.mjs';
import {dirname} from 'node:path';

const demoRepo={repo:'owner/example',branch:'feature/example',folder:''};
function demoCheckout(ref,dest){
  mkdirSync(dest);
  writeFileSync(join(dest,'compose.yaml'),'services: {web: {image: nginx}}');
  writeFileSync(join(dest,'launchpad.stack.json'),JSON.stringify({name:'example',checks:['https://example.test/']}));
  return 'a'.repeat(40);
}
function ghMock(cmd,args){
  if(args.includes('--format'))return Buffer.from(JSON.stringify({services:{web:{image:'nginx'}}}));
  if(cmd==='ssh')throw Error('Unexpected SSH');
  return Buffer.from('web');
}
test('GitHub-first monorepo setup saves refs, refreshes on deploy and deletes snapshots',async()=>{
 let saved,dir,fetches=0;
 const fetch=(ref,dest)=>{assert.deepEqual(ref,demoRepo);fetches++;dir=dest;return demoCheckout(ref,dest)};
 const ui={dnsLookup:verified,mode:'setup',githubList:path=>path.startsWith('user/')?[demoRepo.repo]:[demoRepo.branch],
  connectGitHub(){},fetchBranch:fetch,yes:async()=>true,ask:async label=>label.startsWith('SSH port')?'2022':'admin@host',
  pick:async(label,choices)=>label==='Multi-service project'?'Exit':choices[0]};
 await stackWizard(ui,undefined,[],p=>saved=p,ghMock);
 assert.equal(saved.stack.file,undefined);assert.equal(saved.stack.port,2022);
 assert.deepEqual(saved.stack.source.repos,[demoRepo]);
 assert.equal(fetches,1);assert(!existsSync(dir));
 await githubRelease(['deploy','--all','--project=example','--dry-run'],[saved],fetch,ghMock);
 assert.equal(fetches,2);assert(!existsSync(dir));
 assert.equal(saved.stack.commits[0].sha,'a'.repeat(40));
 await assert.rejects(githubRelease(['deploy','--all','--project=example','--dry-run','--bad'],[saved],fetch,ghMock));
});
test('multiple repos keep independent branches and unique service folders',async()=>{
 const source=await chooseGitHub({connectGitHub(){},githubList:path=>path.startsWith('user/')?['owner/ui','owner/api']:['main','release/v1'],
  pick:async(label,options)=>label==='Repository structure'?options[1]:label==='GitHub repository'?options.shift():label.endsWith('api')?options[1]:options[0],
  ask:async(label,def)=>def,yes:async()=>false});
 assert.equal(source.repos[0].folder,'ui');
 const githubList=path=>path.startsWith('user/')?['owner/ui','owner/api']:['main','release/v1'];
 let n=0;
 const refs=await chooseGitHub({connectGitHub(){},githubList,
  pick:async(label,options)=>label==='Repository structure'?options[1]:label==='GitHub repository'?options[n++]:label.endsWith('api')?options[1]:options[0],
  ask:async(label,def)=>def,yes:async()=>n<2});
 assert.deepEqual(refs.repos.map(r=>[r.folder,r.branch]),[['ui','main'],['api','release/v1']]);
 let dir;
 await snapshot(refs,({file})=>{
  dir=dirname(file);
  for(const name of ['ui','api'])assert(existsSync(join(dir,name,'compose.yaml')));
 },demoCheckout);
 assert(!existsSync(dir));
});
test('missing or invalid GitHub sources fail closed before deploy',async()=>{
 assert.throws(()=>verifyStack({name:'dimarak',services:['api','console']},{name:'dimarak'},['api']),/missing services/);
 assert.throws(()=>verifyStack({name:'dimarak'},{name:'other'},[]),/differs/);
 await assert.rejects(snapshot({repos:[{...demoRepo,folder:'../bad'}]},()=>assert.fail(),demoCheckout),/Unsafe/);
 let root;
 await assert.rejects(snapshot({repos:[demoRepo]},()=>assert.fail(),(_,dest)=>{root=dirname(dest);throw Error('repository unavailable')}),/unavailable/);
 assert(!existsSync(root));
 assert.throws(()=>exportBranch({...demoRepo,repo:'../other'},'','',()=>assert.fail()),/Invalid/);
});
test('one checkout for preview and confirmed release, with no branch refetch between them',async()=>{
 const project={ready:true,stack:{host:'deploy@host.test',port:2222,name:'example',source:{kind:'github',repos:[demoRepo]},services:['web']}};
 let count=0,uploads=0;
 const ui={dnsLookup:verified,mode:'deploy',yes:async()=>true,pick:async()=> 'Deploy everything',fetchBranch:(r,d)=>{count++;return demoCheckout(r,d)}};
 await stackWizard(ui,project,[project],()=>{},(cmd,args,opts)=>{
  if(cmd!=='ssh')return ghMock(cmd,args);
  if(args.at(-1).includes('docker info'))return Buffer.from('exists');
  if(args.at(-1).includes('dc up'))uploads++;
  return Buffer.from('');
 });
 assert.equal(count,1);assert.equal(uploads,1);
});

import {temporaryWorkspace} from '../cli/stack-github.mjs';
test('Windows locks are retried and cleanup cannot replace a Git error',()=>{
 let attempts=0,delays=[],warnings=[];
 const lock=()=>{throw Object.assign(Error('in use'),{code:'EPERM'})};
 const temp=temporaryWorkspace('launchpad-github-',(dir,opts)=>{
   if(++attempts<3)lock();
   rmSync(dir,opts);
 },ms=>delays.push(ms),msg=>warnings.push(msg));
 temp.cleanup();
 assert.deepEqual(delays,[100,200]);
 assert(!existsSync(temp.dir));
 assert.equal(warnings.length,0);
 const blocked=temporaryWorkspace('launchpad-',lock,()=>{},msg=>warnings.push(msg));
 try{
   assert.throws(()=>{try{throw Error('missing branch')}finally{blocked.cleanup()}},/missing branch/);
   assert.equal(warnings.length,1);
   assert(warnings[0].includes(blocked.dir));
 }finally{rmSync(blocked.dir,{recursive:true,force:true})}
});


import {stackDomains,terminalSSH,verifyLogin,verifyDomains,dnsCommand} from '../cli/stack.mjs';
test('DNS also includes Caddy redirect hosts and does not duplicate checks',()=>{
 const root=mkdtempSync(join(tmpdir(),'stack-dns-'));
 try{
   const file=join(root,'launchpad.stack.json');
   writeFileSync(file,JSON.stringify({name:'demo',checks:['https://example.test/','https://example.test/path','https://api.example.test/health']}));
   writeFileSync(join(root,'compose.yaml'),'services: {}');
   writeFileSync(join(root,'Caddyfile'),'www.example.test {\n redir https://example.test{uri} permanent\n}\n');
   const domains=stackDomains(file,()=>Buffer.from(JSON.stringify({services:{proxy:{build:{context:'.'}}}})));
   assert.deepEqual(domains,['example.test','api.example.test','www.example.test']);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('missing DNS blocks deployment, then retry verifies all records',async()=>{
 let tries=0;
 const ui={pick:async(label,choices)=>{assert(!choices.some(c=>c.includes('proxy')));return choices[0]},
   dnsLookup:async records=>{
    assert.equal(records[0].value,'192.0.2.1');assert.equal(records[0].type,'A');
    return tries++?verified(records):[{state:'missing',addresses:[],message:'missing'}];
   }};
 assert.equal(await verifyDomains(['demo.test'],'root@192.0.2.1',ui,true),true);
 assert.equal(tries,2);
 ui.dnsLookup=async()=>[{state:'mismatch',addresses:['192.0.2.2'],message:'mismatch'}];
 ui.pick=async(_,choices)=>choices.find(c=>c.includes('proxy'));
 ui.yes=async()=>true;
 assert.equal(await verifyDomains(['demo.test'],'root@192.0.2.1',ui,true),true);
});
test('SSH trust uses native ask once, then strict verification for every payload',()=>{
 const calls=[];
 const ui={withTerminal:f=>f()};
 const run=terminalSSH(ui,(cmd,args,options)=>calls.push({cmd,args,options}));
 const stack={name:'example',host:'root@192.0.2.1',port:2222};
 verifyLogin(stack,run);
 checkServer(stack,run);
 assert(calls[0].args.includes('StrictHostKeyChecking=ask'));
 assert.equal(calls[0].args.at(-1),'true');
 assert.equal(calls[0].options.stdio,'inherit');
 assert(calls[0].args.includes('BatchMode=no'));
 assert(calls[1].args.includes('StrictHostKeyChecking=yes'));
 assert(calls[1].args.includes('2222'));
 assert(calls[1].options.input);
});
test('declining an SSH retry returns to menu before sending any payload',async()=>{
 const actions=['Deploy everything','Exit'];
 const project={ready:true,stack:{name:'example',host:'root@192.0.2.1',source:{kind:'github',repos:[demoRepo]},services:['web']}};
 let attempts=0;
 const ui={mode:'deploy',withTerminal:f=>f(),pick:async()=>actions.shift(),yes:async label=>!label.startsWith('Retry'),dnsLookup:verified,fetchBranch:demoCheckout};
 await stackWizard(ui,project,[project],()=>{},(cmd,args,opts)=>{
   if(cmd!=='ssh')return ghMock(cmd,args);
   attempts++;
   assert.equal(args.at(-1),'true');assert(!opts.input);throw Error('verification failed');
 });
 assert.equal(attempts,1);assert.equal(actions.length,0);
});
