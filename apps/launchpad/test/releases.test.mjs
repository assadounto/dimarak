import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {automation,buildProfile,rollbackCommit} from '../web/releases.mjs';
import {agentControl} from '../web/agent-control.mjs';

const target={name:'production',branch:'vps-preview',hostPort:13000,domain:'xonbay-web.deploy.dimarak.com'};
const plan={app:'xonbay-web',repository:'Dimarak-Limited-HQ/xonbay-web',vps:'187.7.23.201',appPort:3000,environments:[target]};
test('Xonbay watches vps-preview locally, coalesces pushes, retries transient failures and stops on disable',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY, workspace_id TEXT,version INTEGER,config TEXT)");
 db.prepare("INSERT INTO plans VALUES('x','w',1,?)").run(JSON.stringify(plan));
 const row=db.prepare("SELECT * FROM plans").get();
 const agents=agentControl(db,'local-only');
 const {id}=agents.redeem(agents.enroll('w',plan.vps).enrollment);
 let sha='a'.repeat(40),blocked=false;
 const watches=automation(db,{async source(w,name,branch){
   assert.equal(branch,'vps-preview');assert.equal(name,plan.repository);return {repo:{id:21},sha};
 }},async(r,p,e,source,enabled)=>{
   if(blocked)throw new Error('offline');
   if(enabled())agents.queue('w','x',p,'deploy',e.name,'',{}, {installationId:1,repositoryId:21,sha:source.sha,trigger:'Push'});
 });
 await watches.enable(row,target);
 await watches.tick();
 assert.equal(agents.poll({id}),null);
 sha='b'.repeat(40);blocked=true;await watches.tick();
 assert.equal(watches.get('x','production').error,'offline');
 blocked=false;await Promise.all([watches.tick(),watches.tick()]);
 const job=agents.poll({id});
 assert.equal(job.payload.environment.branch,sha);
 assert.equal(job.payload.revision,sha);
 agents.finish({id},job.id,true,'Deployed commit '+sha);
 assert.equal(agents.jobs('w','x')[0].branch,'vps-preview');
 assert.equal(rollbackCommit(agents.jobs('w','x'),job.id,plan,'production'),sha);
 assert.throws(()=>rollbackCommit(agents.jobs('w','x'),job.id,plan,'development'));
 await watches.tick();assert.equal(agents.poll({id}),null);
 watches.disable('x','production');sha='c'.repeat(40);await watches.tick();
 assert.equal(agents.poll({id}),null);db.close();
});
test('build profile follows Dockerfile precedence and detects Next.js and pnpm',()=>{
 const pkg={dependencies:{next:'15'},scripts:{start:'next start',build:'next build'}};
 assert.equal(buildProfile(['Dockerfile','package.json'],pkg).framework,'Docker');
 const info=buildProfile(['package.json','pnpm-lock.yaml'],pkg);
 assert.equal(info.framework,'Next.js');assert.equal(info.build,'pnpm run build');
 assert.throws(()=>buildProfile([]));
});
