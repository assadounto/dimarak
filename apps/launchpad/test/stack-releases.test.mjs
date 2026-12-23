import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {agentControl} from '../web/agent-control.mjs';
import {stackReleases} from '../web/stack-releases.mjs';
import {githubApp} from '../web/github-app.mjs';

test('existing CLI import: scoped link, branch updates, stale and forged jobs, rollback and revocation',async()=>{
 const db=new DatabaseSync(':memory:');
 const agents=agentControl(db,'test');
 const {id}=agents.redeem(agents.enroll('w','187.7.23.201').enrollment);
 db.prepare("UPDATE agents SET last_seen=?").run(new Date().toISOString());
 db.prepare("INSERT INTO stack_links VALUES('project',?,'shop','release.old','2026')").run(id);
 const row={name:'app',state:'running',health:'healthy',eligible:true,container:'a'.repeat(64),rollback:'sha256:'+'b'.repeat(64)};
 const snapshot=JSON.stringify({stacks:[{name:'shop',release:'release.ok',services:[row]}]});
 const stack={name:'shop',release:'release.ok'};
 const scan=agents.stackJob('w',id,{operation:'stack-status'});
 agents.poll({id});
 agents.finish({id},scan,true,snapshot);
 let sha='1'.repeat(40);
 const git={status:()=>({}),stackSource:async(w,repository,branch)=>({source:{kind:'workspace',repository,branch},token:'short-lived',commits:[{sha}]})};
 const releases=stackReleases(db,agents,git);
 const input={service:'app',repository:'chris/shop',branch:'main',container:row.container,release:stack.release,version:''};
 const act=(action,extra={})=>releases.action('w','project',{...input,action,...extra});
 await assert.rejects(releases.action('other','project',{...input,action:'status'}));
 assert.throws(()=>agents.stackJob('w',id,{...stack,operation:'stack-release'}));
 await assert.rejects(act('link',{container:'x'}));
 input.version=(await act('link')).version;
 await assert.rejects(act('deploy',{sha:'2'.repeat(40)}));
 await act('deploy',{sha,latest:true});
 const job=agents.poll({id});
 assert.equal(job.payload.githubToken,undefined);
 await releases.prepare('w',job);
 assert.equal(job.payload.githubToken,'short-lived');
 assert.ok(!JSON.stringify(db.prepare('SELECT payload FROM agent_jobs').all()).includes('short-lived'));
 agents.finish({id},job.id,true,snapshot);
 input.version=(await act('enable')).version;
 await releases.tick();assert.equal(agents.poll({id}),null);
 await assert.rejects(act('rollback',{rollback:row.rollback}));
 sha='3'.repeat(40);await releases.tick();
 const auto=agents.poll({id});assert.equal(auto.payload.sha,sha);
 agents.finish({id},auto.id,true,snapshot);
 await releases.tick();assert.equal(agents.poll({id}),null);
 input.version=(await act('disable')).version;
 await act('rollback',{rollback:row.rollback});
 const restore=agents.poll({id});
 assert.equal(restore.payload.rollback,row.rollback);
 agents.finish({id},restore.id,true,snapshot);
 await act('disconnect');
 await assert.rejects(releases.prepare('w',job));
 assert.equal((await act('status')).version,'');
});
test('public stack uses anonymous GitHub, pins repository identity and validates branch head',async()=>{
 const db=new DatabaseSync(':memory:');
 const sha='c'.repeat(40);
 let id=12;
 const github=githubApp(db,'test','https://example.com',{configuration:null,fetcher:async(url,opts)=>{
   assert.equal(opts.headers.Authorization,undefined);
   return Response.json(url.includes('/branches/')?{name:'main',commit:{sha}}:url.includes('/commits?')?[{sha,commit:{message:'hello'}}]:
      {id,full_name:'chris/shop',private:false,default_branch:'main'});
 }});
 const {source,commits}=await github.stackSource('w','chris/shop');
 assert.equal(commits[0].sha,sha);
 id++;
 await assert.rejects(github.stackSource('w','chris/shop','main',source));
});

import {projectAccess} from '../web/project-access.mjs';
import {automation} from '../web/releases.mjs';
test('CLI plans share repository authorization across production and development, revoke before dispatch',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE plans(id TEXT PRIMARY KEY,workspace_id TEXT,config TEXT,version INTEGER)');
 const plan={repository:'chris/shop',app:'shop',appPort:3000,vps:'187.7.23.201',environments:['production','development'].map((name,i)=>({name,branch:i?'dev':'main',domain:'shop.example.com',hostPort:12340+i}))};
 db.prepare("INSERT INTO plans VALUES('p','w',?,1)").run(JSON.stringify(plan));
 const row=db.prepare('SELECT * FROM plans').get();
 const agents=agentControl(db,'test'),{id}=agents.redeem(agents.enroll('w',plan.vps).enrollment);
 const git={status:()=>({}),stackSource:async(w,repository,branch)=>({source:{kind:'public',id:5,repository},commits:[{sha:(branch==='dev'?'a':'b').repeat(40)}]})};
 const access=projectAccess(db,git);
 const watches=automation(db,git,()=>{},access);
 const [prod,dev]=plan.environments;
 await access.action(row,prod,'link-source');
 await watches.enable(row,dev);
 assert.equal(watches.get('p','development').sha,'a'.repeat(40));
 const {sha,repo}=await access.inspect(row,prod.branch);
 assert.equal(sha,'b'.repeat(40));
 agents.queue('w','p',plan,'deploy',prod.name,'',{}, {...repo,sha,trigger:'Manual'});
 const job=agents.poll({id});
 await access.prepare({id,workspace_id:'w'},job);
 assert.equal(job.payload.publicSource,true);
 await access.action(row,dev,'unlink-source');
 assert.equal(watches.get('p','development'),undefined);
 await assert.rejects(access.prepare({id,workspace_id:'w'},job));
});

import {allows,assignedAction,assignedProjects} from '../web/assigned.mjs';
test('repository contributor can authorize only Griotiq and revocation interrupts OAuth', async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY,workspace_id TEXT,version INTEGER,config TEXT);CREATE TABLE watches(plan TEXT)");
 const plan={app:'griotiq',repository:'chris/griotiq',environments:[{name:'production',branch:'main'}]};
 const row={id:'g',workspace_id:'w',version:1,config:JSON.stringify(plan)};
 db.prepare("INSERT INTO plans VALUES('g','w',1,?)").run(row.config);
 const ws={role:'contributor',projects:['g'],permissions:['view','authorize'],workspaceId:'w'};
 assert.deepEqual(assignedProjects(ws,[{id:'g',plan},{id:'other',plan}],[{links:[{id:'secret'}]}],()=>false).map(p=>p.id),['g']);
 let revoke=true;
 const github={start:()=> 'https://github.com/login/oauth/authorize?state=one',status:()=>({}),
   grantStack:async(w,s,state,code,repo)=>{assert.equal(repo,'chris/griotiq');if(revoke)ws.projects=[];return {kind:'grant',repository:repo,id:1}},
   stackSource:async(w,r,b,source)=>({source})};
 const projectGit=projectAccess(db,github);
 const invoke=(id,action)=>assignedAction(ws,{action,id,target:'production',version:1,repository:'fake/project'},'session',
    {projectGit,getPlan:()=>row,restricted:()=>false,agents:{jobs:()=>[]}});
 const check=id=>{if(!allows(ws,id,'authorize'))throw Error('Access revoked')};
 await assert.rejects(invoke('other','authorize'));
 await assert.rejects(invoke('g','deploy'));
 await invoke('g','authorize');
 await assert.rejects(projectGit.authorize('w','session','one','code',check),/Access revoked/);
 assert.equal(projectGit.get(row),undefined);
 revoke=false;ws.projects=['g'];
 await invoke('g','authorize');
 assert.equal(await projectGit.authorize('w','session','one','code',check),'/#projects/g/deployments');
 assert.equal(projectGit.get(row).source.repository,plan.repository);
});
