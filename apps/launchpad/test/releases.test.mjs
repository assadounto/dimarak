import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {automation,buildProfile,rollbackCommit,promotionCandidates} from '../web/releases.mjs';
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

test('host charts reject malformed samples and only expose metrics to owners',()=>{
 const db=new DatabaseSync(':memory:');
 const control=agentControl(db,'local');
 const agent=control.redeem(control.enroll('w','server.example.org').enrollment);
 const sample={tick:1,cpu:20,memory:50,disk:60,uptime:100,rx:10,tx:20,memoryGiB:4,diskGiB:80,secret:'private'};
 control.sample(agent,{...sample,cpu:999});
 assert.deepEqual(control.list('w',true)[0].samples,[]);
 control.sample(agent,sample);
 assert.equal(control.list('w',true)[0].samples[0].cpu,20);
 assert.equal(control.list('w',true)[0].samples[0].secret,undefined);
 assert.equal(control.list('w')[0].samples,undefined);
 assert.deepEqual(control.list('other',true),[]);db.close();
});

test('schedules enforce UTC slots, scope and per-replica resource limits',async()=>{
 const {policies}=await import('../web/policy.mjs');
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY, workspace_id TEXT,version INTEGER,config TEXT)");
 db.prepare("INSERT INTO plans VALUES('x','w',1,?)").run(JSON.stringify(plan));
 const agents=agentControl(db,'local'),policy=policies(db,agents);
 const {id}=agents.redeem(agents.enroll('w',plan.vps).enrollment);
 const settings={cpu:1,memory:512,hour:2,minute:10,operation:'doctor',privateProject:true};
 for(const change of [{hour:25},{memory:-1},{cpu:77},{operation:'shell'},{operation:'backup'}])
   assert.throws(()=>policy.save('x','production',{...settings,...change}));
 policy.save('x','production',settings);
 assert.ok(policy.restricted('x'));
 const date=new Date('2026-05-02T02:10:00Z');
 policy.tick(date);
 const job=agents.poll({id});assert.equal(job.operation,'doctor');
 agents.finish({id},job.id,true,'healthy');
 policy.tick(date);assert.equal(agents.poll({id}),null);
 agents.queue('w','x',plan,'deploy','production','');
 assert.deepEqual(agents.poll({id}).payload.limits,{cpu:1,memory:512});
 db.close();
});

test('monitor deduplicates simulated outages, scopes dashboard reports and sends recovery once',async()=>{
 const {monitor}=await import('../web/monitor.mjs');
 const {policies}=await import('../web/policy.mjs');
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY, workspace_id TEXT,version INTEGER,config TEXT)");
 db.prepare("INSERT INTO plans VALUES('x','w',1,?)").run(JSON.stringify(plan));
 const agents=agentControl(db,'local'),policy=policies(db,agents);
 const agent=agents.redeem(agents.enroll('w',plan.vps).enrollment);
 agents.sample(agent,{cpu:10,memory:40,disk:50,uptime:1,rx:2,tx:3,memoryGiB:4,diskGiB:80});
 let health='HTTP 503';const mail=[];
 const healthCheck=monitor(db,'secret',async()=>health,{VPS_RESEND_KEY:'fake',VPS_ALERT_FROM:'test@example.org'},
   async(url,options)=>{mail.push(JSON.parse(options.body));return {ok:true}});
 const settings={cpu:0,memory:0,hour:2,minute:10,operation:'off',monitor:true,email:'owner@example.org'};
 policy.save('x','production',settings);
 await healthCheck.tick();await healthCheck.tick();
 assert.equal(mail.length,1);assert.equal(healthCheck.list('w')[0].summary,'HTTP 503');
 assert.deepEqual(healthCheck.list('other'),[]);
 health='Healthy';await healthCheck.tick();
 assert.equal(mail.length,2);assert.equal(mail[1].text,'Healthy');
 policy.save('x','production',{...settings,monitor:false});
 assert.deepEqual(healthCheck.list('w'),[]);db.close();
});

test('promotion is scoped to matching development and staging successes',()=>{
 const app={...plan,environments:[target,{...target,name:'development'}]};
 const stage={...plan,app:app.app+'-staging'};
 const projects=[{id:'a',plan:app},{id:'b',plan:stage}];
 const job={operation:'deploy',status:'succeeded',result:'Deployed commit '+'b'.repeat(40),repository:app.repository};
 const history=id=>[{...job,id,app:id==='a'?app.app:stage.app,environment:id==='a'?'development':'production'}];
 assert.deepEqual(promotionCandidates(projects,'a',app,'production',history).map(c=>c.stage),['Development','Staging']);
 assert.deepEqual(promotionCandidates(projects,'b',stage,'production',history).map(c=>c.stage),['Development']);
 assert.deepEqual(promotionCandidates(projects,'a',app,'development',history),[]);
 assert.deepEqual(promotionCandidates(projects,'a',{...app,repository:'elsewhere/repo'},'production',history),[]);
 assert.deepEqual(promotionCandidates(projects,'a',app,'production',id=>[{...history(id)[0],status:'failed'}]),[]);
});

test('private networks are scoped and capacity decisions require fresh verified routing',async()=>{
 const {policies}=await import('../web/policy.mjs');
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY, workspace_id TEXT,version INTEGER,config TEXT)");
 db.prepare("INSERT INTO plans VALUES('x','w',1,?)").run(JSON.stringify(plan));
 const agents=agentControl(db,'local'),policy=policies(db,agents);
 const {id}=agents.redeem(agents.enroll('w',plan.vps).enrollment);
 const settings={cpu:1,memory:512,hour:2,minute:10,operation:'off',network:'shop'};
 for(const change of [{minimum:0},{maximum:9},{threshold:100},{network:'host:other'},{minimum:5,maximum:4}])
   assert.throws(()=>policy.save('x','production',{...settings,...change}));
 policy.save('x','production',settings);
 await policy.autoscale(async()=>{});assert.equal(agents.poll({id}),null);
 policy.save('x','production',{...settings,autoscale:true});
 await policy.autoscale(async()=>{throw Error("DNS")});assert.equal(agents.poll({id}),null);
 await policy.autoscale(async()=>{});
 const job=agents.poll({id});assert.equal(job.operation,'autoscale');
 assert.deepEqual(job.payload.capacity,{minimum:1,maximum:3,threshold:75});
 agents.finish({id},job.id,true,'Stable');
 await policy.autoscale(async()=>{});assert.equal(agents.poll({id}),null);
 agents.queue('w','x',plan,'deploy','production','');
 assert.match(agents.poll({id}).payload.network,/^pad-private-[0-9a-f]{16}-shop$/);
 db.close();
});

test('restricted access grants require managed state and exact source IPs',()=>{
 const db=new DatabaseSync(':memory:');
 const agents=agentControl(db,'local'),agent=agents.redeem(agents.enroll('w',plan.vps).enrollment);
 const submit=fields=>agents.stackJob('w',agent.id,{operation:'access-change',kind:'rule',source:'192.0.2.5',port:8080,...fields});
 assert.throws(()=>submit({}));
 agents.stackJob('w',agent.id,{operation:'stack-status'});
 agents.finish(agent,agents.poll(agent).id,true,JSON.stringify({firewall:'Active',maintenance:{grants:[]}}));
 for(const change of [{source:'0.0.0.0/0'},{port:22},{port:3306},{kind:'key',publicKey:'private'},{remove:'123'}])
   assert.throws(()=>submit(change));
 submit({});const job=agents.poll(agent);
 assert.deepEqual(job.payload,{kind:'rule',source:'192.0.2.5',port:8080});
 assert.equal(agents.list('w')[0].host,undefined);
 db.close();
});
