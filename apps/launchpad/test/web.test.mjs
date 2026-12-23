import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeWebPlan } from '../cli/web-plan.mjs';
import { verify } from 'node:crypto';

const plan = { repository: 'example/node-api', app: 'node-api', vps: '203.0.113.10', sshPort: 22, appPort: 3000,
  environments: [{ name: 'production', branch: 'main', domain: 'api.example.com', hostPort: 13000, postgres: true, redis: false, prisma: true, actions: false }] };

test('internal deployments need no public hostname and retain homepage checks when published',()=>{
  const input={...plan,environments:[{...plan.environments[0],internal:true,domain:null}]};
  const internal=normalizeWebPlan(input);
  assert.equal(internal.environments[0].domain,'node-api-production.internal.invalid');
  assert.equal(internal.environments[0].homepageCheck,true);
  assert.deepEqual(normalizeWebPlan(internal),internal);
  internal.environments[0].domain='example.org';
  assert.equal(normalizeWebPlan(internal).environments[0].homepageCheck,true);
});

test('validates a plan using the Launchpad deployment schema', () => {
  const valid = normalizeWebPlan(plan);
  assert.equal(valid.environments[0].appPort, 3000);
  assert.equal(valid.environments[0].postgres, true);
  assert.throws(() => normalizeWebPlan({ ...plan, vps: 'https://example.com' }));
  assert.throws(() => normalizeWebPlan({ ...plan, environments: [{ ...plan.environments[0], hostPort: 22 }] }));
  assert.throws(() => normalizeWebPlan({ ...plan, environments: [...plan.environments, { ...plan.environments[0], name: 'development' }] }));
});

test('workspace access, owner-only edits, one-use plan import, and logout', { timeout: 30000 }, async t => {
  const secret = 'web-test-service-secret-with-32-chars';
  const contexts = { a: { workspaceId: 'A', workspaceName: 'Alpha', name: 'Alice', platformOwner: true, role: 'owner' }, b: { workspaceId: 'B', workspaceName: 'Beta', name: 'Bob', role: 'owner' }, member: { workspaceId: 'A', workspaceName: 'Alpha', name: 'Member', role: 'member' } };
  const grants = new Map();
  const central = createServer(async (req, res) => {
    const input = JSON.parse(await new Promise(resolve => { let data = ''; req.on('data', chunk => data += chunk); req.on('end', () => resolve(data)); }));
    let result = null;
    if (req.headers.authorization === `Bearer ${secret}` && req.url.endsWith('/redeem') && contexts[input.code]) {
      grants.set(input.code, contexts[input.code]); result = { ...contexts[input.code], grant: input.code, expiresAt: new Date(Date.now() + 60000).toISOString() };
    } else if (req.headers.authorization === `Bearer ${secret}` && req.url.endsWith('/access')) result = grants.get(input.grant);
    res.writeHead(result ? 200 : 401, { 'Content-Type': 'application/json' }).end(JSON.stringify(result || {}));
  });
  await new Promise(resolve => central.listen(0, '127.0.0.1', resolve));
  t.after(() => central.close());
  const child = spawn(process.execPath, ['web.mjs'], { env: { ...process.env, HOST: '127.0.0.1', PORT: '0', PUBLIC_ORIGIN: 'https://vps.example.com', DATA_PATH: ':memory:', DIMARAK_API_URL: `http://127.0.0.1:${central.address().port}`, DIMARAK_SERVICE_SECRET: secret }, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => child.kill());
  const base = await new Promise((resolve, reject) => {
    child.stdout.on('data', chunk => { const url = chunk.toString().match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]; if (url) resolve(url); });
    child.once('exit', code => reject(new Error(`Web service exited with ${code}`)));
  });
  async function login(code) {
    const result = await fetch(`${base}/sso/consume?code=${code}`, { redirect: 'manual' });
    assert.equal(result.status, 303);
    return result.headers.get('set-cookie').split(';')[0];
  }
  async function call(path, cookie, method = 'GET', body) {
    return fetch(base + path, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  }
  assert.equal((await call('/api/plans')).status, 401);
  const a = await login('a'), b = await login('b'), member = await login('member');
  assert.equal((await call('/api/plans', a+'invalid')).status,401);
  assert.equal((await call('/api/github/register',member,'POST',{})).status,403);
  assert.equal((await call('/api/github/register',undefined,'POST',{})).status,401);
  assert.equal((await call('/api/github/register',b,'POST',{platformOwner:true})).status,403);
  assert.equal((await (await call('/api/github',b)).json()).canRegister,false);
  const setup=await call('/api/github/register',a,'POST',{});
  assert.equal(setup.status,200);
  const {manifest}=await setup.json();
  assert.equal(manifest.public,true);
  assert.equal(manifest.url,'https://vps.example.com/');
  assert.deepEqual(manifest.hook_attributes,{url:'https://vps.example.com/github/events',active:false});
  assert.match((await call('/',a)).headers.get('content-security-policy'),/form-action 'self' https:\/\/github\.com/);
  assert.equal((await call('/api/agents', member, 'POST', { address: '203.0.113.20' })).status, 403);
  assert.equal((await call('/api/agents', a, 'POST', { address: 'invalid address' })).status, 400);
  const auto=(cookie,origin)=>fetch(base+'/api/agents/setup',{method:'POST',headers:{Cookie:cookie,...(origin?{Origin:origin}:{}),'Content-Type':'application/json'},body:JSON.stringify({action:'inspect',address:'127.0.0.1'})});
  assert.equal((await auto(member,'https://vps.example.com')).status,403);
  assert.equal((await auto(a)).status,403);
  assert.equal((await auto(a,'https://other.example.com')).status,403);
  assert.equal((await auto(a,'https://vps.example.com')).status,400);
  const standalone = await (await call('/api/agents', a, 'POST', { address: '203.0.113.20' })).json();
  assert.ok(standalone.enrollment);
  assert.equal((await call(`/api/agents/${standalone.id}`, a, 'DELETE', {})).status, 200);
  assert.equal((await call('/api/plans', member, 'POST', { plan })).status, 403);
  const created = await call('/api/plans', a, 'POST', { plan });
  assert.equal(created.status, 201);
  const project = await created.json();
  const policyPath='/api/plans/'+project.id+'/policy';
  const policyInput={version:project.version,environment:'production',settings:{cpu:1,memory:512,operation:'off',hour:2,minute:0,privateProject:true}};
  assert.equal((await call(policyPath,member,'POST',policyInput)).status,403);
  assert.equal((await call(policyPath,a,'POST',policyInput)).status,200);
  assert.equal((await (await call('/api/plans',member)).json()).plans.length,0);
  for(const suffix of ['','/export','/jobs'])assert.equal((await call('/api/plans/'+project.id+suffix,member)).status,404);
  policyInput.settings.privateProject=false;
  assert.equal((await call(policyPath,a,'POST',policyInput)).status,200);
  assert.equal((await call('/api/agents', member, 'POST', { planId: project.id })).status, 403);
  const registration = await (await call('/api/agents', a, 'POST', { planId: project.id })).json();
  async function agentCall(path, body, credential) {
    return fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json',
      ...(credential ? { Authorization: 'Bearer ' + credential } : {}) }, body: JSON.stringify(body) });
  }
  const enrolled = await (await agentCall('/agent/enroll', { token: registration.enrollment })).json();
  assert.match(enrolled.scripts.deploy, /source extraction and image build/);
  assert.equal((await call(`/api/agents/${enrolled.id}/discover`, member, 'POST', {})).status, 403);
  assert.equal((await call(`/api/agents/${enrolled.id}/discover`, b, 'POST', {})).status, 400);
  const discovery = await (await call(`/api/agents/${enrolled.id}/discover`, a, 'POST', {})).json();
  const scanJob = (await (await agentCall('/agent/poll', { id: enrolled.id }, enrolled.credential)).json()).job;
  assert.equal(scanJob.operation, 'discover');
  assert.equal(verify(null, Buffer.from(scanJob.envelope.message), enrolled.signingPublicKey,
    Buffer.from(scanJob.envelope.signature, 'base64')), true);
  assert.equal(verify(null, Buffer.from(scanJob.envelope.message + 'x'), enrolled.signingPublicKey,
    Buffer.from(scanJob.envelope.signature, 'base64')), false);
  const signed = JSON.parse(Buffer.from(scanJob.envelope.message, 'base64').toString());
  assert.equal(signed.agentId, enrolled.id);
  assert.equal(signed.id, scanJob.id);
  await agentCall('/agent/finish', { id: enrolled.id, jobId: scanJob.id, success: true,
    result: JSON.stringify([{ app: plan.app, repository: plan.repository, appPort: plan.appPort, environments: plan.environments }]) }, enrolled.credential);
  const scanned = await (await call(`/api/discoveries/${discovery.id}`, a)).json();
  assert.equal(scanned.plans[0].vps, plan.vps);
  assert.equal(scanned.plans[0].environments[0].branch, '');
  assert.equal((await call(`/api/discoveries/${discovery.id}`, b)).status, 404);
  assert.equal((await call('/api/plans', a, 'POST', { plan, discoveryId: discovery.id })).status, 409);
  assert.equal((await agentCall('/agent/enroll', { token: registration.enrollment })).status, 401);
  assert.equal((await agentCall('/agent/poll', { id: enrolled.id }, 'wrong')).status, 401);
  {
  const second=await (await call('/api/agents/'+enrolled.id+'/discover',a,'POST',{})).json();
  const nextScan=(await (await agentCall('/agent/poll',{id:enrolled.id},enrolled.credential)).json()).job;
  await agentCall('/agent/finish',{id:enrolled.id,jobId:nextScan.id,success:true,
    result:JSON.stringify({version:2,projects:[plan],stacks:[{name:'demo',release:'release.a',secret:'never'},{name:'../bad',release:'release.b'}]})},enrolled.credential);
  const found=await (await call('/api/discoveries/'+second.id,a)).json();
  assert.deepEqual(found.stacks,[{name:'demo',release:'release.a'}]);
  assert.equal(found.plans[0].environments[0].branch,plan.environments[0].branch);
  const url='/api/stack-links/'+second.id;
  const linkDemo=async who=>call(url,who,'POST',{name:'demo'});
  assert.equal((await linkDemo(member)).status,403);
  assert.equal((await linkDemo(b)).status,400);
  assert.equal((await call(url,a,'POST',{name:'missing'})).status,400);
  const linked=await (await linkDemo(a)).json();
  assert.ok(linked.id);
  assert.deepEqual(await (await linkDemo(a)).json(),linked);
  assert.equal((await (await call('/api/plans',a)).json()).agents[0].links[0].id,linked.id);
  assert.equal((await call('/api/stack-links/'+linked.id,b,'POST',{unlink:true})).status,404);
  assert.equal((await call('/api/stack-links/'+linked.id,a,'POST',{unlink:true})).status,200);
  }
  const stackPath = '/api/agents/' + enrolled.id + '/stacks';
  const instance={operation:'template-install',template:'postgres',instance:'lab',port:15432};
  assert.equal((await call(stackPath,member,'POST',instance)).status,403);
  for(const change of [{template:'raw'},{instance:'../bad'},{port:22}])
    assert.equal((await call(stackPath,a,'POST',{...instance,...change})).status,400);
  const invalidDb={operation:'database-stop',instance:'postgres'};
  assert.equal((await call(stackPath,member,'POST',invalidDb)).status,403);
  assert.equal((await call(stackPath,a,'POST',invalidDb)).status,400);
  const statusJob = {operation:'stack-status'};
  assert.equal((await call(stackPath,member,'POST',statusJob)).status,403);
  assert.equal((await call(stackPath,b,'POST',statusJob)).status,400);
  assert.equal((await call(stackPath,a,'POST',statusJob)).status,202);
  assert.equal((await call(stackPath,a,'POST',statusJob)).status,400);
  const polling = async () => (await (await agentCall('/agent/poll',{id:enrolled.id},enrolled.credential)).json()).job;
  const check = await polling();
  assert.equal(check.operation,'stack-status');
  const stack = {name:'demo',release:'release.valid',services:[{name:'api',state:'running',health:'healthy',private:'omit-me'}]};
  const complete = j => agentCall('/agent/finish',{id:enrolled.id,jobId:j.id,success:true,result:JSON.stringify([stack])},enrolled.credential);
  const container='a'.repeat(64);
  await agentCall('/agent/finish',{id:enrolled.id,jobId:check.id,success:true,result:JSON.stringify({stacks:[stack],
    services:[{kind:'Docker',id:container,managed:true,name:'shop',state:'running',secret:'omit-me'}]})},enrolled.credential);
  const metricPath='/api/agents/'+enrolled.id+'/metrics';
  assert.equal((await call(metricPath,member,'POST',{hours:24})).status,403);
  assert.equal((await call(metricPath,b,'POST',{hours:24})).status,400);
  assert.equal((await call(metricPath,a,'POST',{hours:48})).status,400);
  await agentCall('/agent/poll',{id:enrolled.id,sample:{cpu:93,memory:21,memoryGiB:4,disk:20,diskGiB:20,uptime:30,rx:1200,tx:700}},enrolled.credential);
  const metrics=await (await call(metricPath,a,'POST',{hours:168})).json();
  assert.equal(metrics.samples[0].peakCpu,93);
  const consolePath='/api/agents/'+enrolled.id+'/console';
  const terminal=(cookie,data)=>fetch(base+consolePath,{method:'POST',headers:{Cookie:cookie,Origin:'https://vps.example.com','Content-Type':'application/json'},body:JSON.stringify(data)});
  assert.equal((await terminal(member,{diagnostic:'disk'})).status,403);
  assert.equal((await terminal(a,{diagnostic:'shell'})).status,400);
  assert.equal((await terminal(a,{container:'b'.repeat(64),command:'pwd'})).status,400);
  const consoleId=(await (await terminal(a,{container,command:'pwd'})).json()).id;
  const shell=await polling();
  assert.equal(shell.payload.value,'pwd');
  await agentCall('/agent/finish',{id:enrolled.id,jobId:consoleId,success:true,result:'private-output'},enrolled.credential);
  assert.equal((await terminal(b,{id:consoleId})).status,400);
  assert.equal((await (await terminal(a,{id:consoleId})).json()).output,'private-output');
  assert.ok(!(await (await call('/api/plans',a)).text()).includes('private-output'));
  const action={operation:'service-restart',container};
  assert.equal((await call(stackPath,member,'POST',action)).status,403);
  assert.equal((await call(stackPath,a,'POST',{...action,container:'b'.repeat(64)})).status,400);
  assert.equal((await call(stackPath,a,'POST',action)).status,202);
  const restart=await polling();
  assert.deepEqual(restart.payload,{container});
  await complete(restart);
  assert.equal((await call('/api/plans/'+project.id+'/jobs',a,'POST',{operation:'routes',environment:'production'})).status,400);
  const visible = await (await call('/api/plans',a)).json();
  assert.equal(visible.agents[0].stacks[0].services[0].health,'healthy');
  assert.ok(!JSON.stringify(visible).includes('omit-me'));
  assert.equal((await (await call('/api/plans',member)).json()).agents[0].stacks,undefined);
  const rebuild = {operation:'stack-redeploy', name:'demo',release:'release.valid'};
  assert.equal((await call(stackPath,a,'POST',{...rebuild,release:'release.stale'})).status,400);
  assert.equal((await call(stackPath,a,'POST',rebuild)).status,202);
  const rebuildJob=await polling();
  assert.deepEqual(rebuildJob.payload,{name:'demo',release:'release.valid'});
  await complete(rebuildJob);
  assert.equal((await call(`/api/plans/${project.id}/jobs`, member, 'POST', { operation: 'deploy', environment: 'production' })).status, 403);
  const internal = await (await call('/api/plans',a,'POST',{plan:{...plan,app:'internal-demo',environments:[{...plan.environments[0],internal:true,hostPort:13999}]}})).json();
  const deploy = () => call('/api/plans/'+internal.id+'/jobs', a, 'POST', { operation:'deploy', environment:'production' });
  assert.equal((await deploy()).status,202);
  assert.equal((await deploy()).status,400);
  const {job:release} = await (await agentCall('/agent/poll',{id:enrolled.id},enrolled.credential)).json();
  assert.equal(release.operation,'deploy');
  const event={id:enrolled.id,jobId:release.id,progress:'Building image'};
  assert.equal((await agentCall('/agent/progress',event,'wrong')).status,401);
  assert.equal((await agentCall('/agent/progress',event,enrolled.credential)).status,200);
  assert.equal((await (await call('/api/plans/'+internal.id+'/jobs',a)).json()).jobs[0].result,'Building image');
  assert.equal(release.payload.repository,plan.repository);
  assert.equal(release.payload.environment.branch,'main');
  assert.equal(release.payload.environment.domain,'');
  assert.equal(release.payload.environment.internal,true);
  assert.equal((await deploy()).status,400);
  await agentCall('/agent/finish',{id:enrolled.id,jobId:release.id,success:true,result:'Test release.'},enrolled.credential);
  const secretDb="c".repeat(64);
  assert.equal((await call(stackPath,a,'POST',{...instance,template:'mongo',credential:secretDb})).status,202);
  const dbJob=await polling();
  assert.equal(dbJob.payload.value,secretDb);
  await agentCall('/agent/finish',{id:enrolled.id,jobId:dbJob.id,success:true,result:JSON.stringify({stacks:[stack],
    databases:[{name:"lab",engine:"mongo",port:15432,state:"running",password:secretDb}]})},enrolled.credential);
  const installed=await (await call('/api/plans',a)).json();
  assert.ok(!JSON.stringify(installed).includes(secretDb));
  assert.equal(installed.agents[0].host.databases[0].name,'lab');
  assert.equal((await call(stackPath,a,'POST',{operation:'database-backup',instance:'lab',recipient:'invalid'})).status,400);
  assert.equal((await call(stackPath,a,'POST',{operation:'database-stop',instance:'lab'})).status,202);
  const stopped=await polling();
  assert.deepEqual(stopped.payload,{instance:"lab"});
  await complete(stopped);
  {
    const existing={app:"shop",environment:"development",repository:"test/shop",id:"d".repeat(64),engine:"redis",volume:"shop-development_redisdata"};
    await call(stackPath,a,'POST',statusJob);
    const probe=await polling();
    await agentCall('/agent/finish',{id:enrolled.id,jobId:probe.id,success:true,result:JSON.stringify({stacks:[stack],ageAvailable:true,
      projectDatabases:[{...existing,health:'healthy',state:'running',password:secretDb,sizeKiB:1100},
        {...existing,id:'b'.repeat(64),volume:'shop-production_redisdata',state:'running',health:'healthy'}]})},enrolled.credential);
    const inventory=await (await call('/api/plans',a)).json();
    assert.ok(!JSON.stringify(inventory).includes(secretDb));
    assert.equal(inventory.agents[0].host.projectDatabases.length,1);
    const action={operation:'project-db-restart',container:existing.id,environment:'production'};
    assert.equal((await call(stackPath,member,'POST',action)).status,403);
    assert.equal((await call(stackPath,b,'POST',action)).status,400);
    assert.equal((await call(stackPath,a,'POST',{...action,container:'b'.repeat(64)})).status,400);
    assert.equal((await call(stackPath,a,'POST',{...action,operation:'project-db-backup',recipient:'bad'})).status,400);
    assert.equal((await call(stackPath,a,'POST',action)).status,202);
    const operation=await polling();
    assert.deepEqual(operation.payload,existing);
    await complete(operation);
  }
  const second=await (await call('/api/agents',a,'POST',{address:'192.0.2.21'})).json();
  const destination=await (await agentCall('/agent/enroll',{token:second.enrollment})).json();
  const migration='/api/agents/'+destination.id+'/infrastructure';
  const copy={action:'migrate',environment:'production',version:1,source:internal.id};
  assert.equal((await call(migration,member,'POST',copy)).status,403);
  assert.equal((await call(migration,b,'POST',copy)).status,400);
  const migrated=await (await call(migration,a,'POST',copy)).json();
  assert.ok(migrated.id);
  assert.equal((await call(migration,a,'POST',copy)).status,400);
  const imported=await (await call('/api/plans/'+migrated.id,a)).json();
  assert.equal(imported.plan.vps,'192.0.2.21');
  assert.match(imported.plan.environments[0].domain,/internal.invalid$/);
  assert.equal((await call('/api/plans/'+migrated.id,member)).status,404);
  assert.equal((await call('/api/plans/'+migrated.id,a,'DELETE',{version:1})).status,200);
  assert.equal((await call('/api/agents/'+destination.id,a,'DELETE',{})).status,200);
  const stages='/api/plans/'+internal.id+'/releases';
  const createStage={action:'stage',version:1,environment:'production'};
  assert.equal((await call(stages,member,'POST',createStage)).status,403);
  const stageId=(await (await call(stages,a,'POST',createStage)).json()).id;
  assert.ok(stageId);
  assert.equal((await call(stages,a,'POST',createStage)).status,400);
  const pipeline=await (await call(stages,a,'POST',{...createStage,action:'pipeline'})).json();
  assert.equal(pipeline.staging,stageId);
  assert.deepEqual(pipeline.candidates,[]);
  assert.equal((await call('/api/plans/'+stageId,a,'DELETE',{version:1})).status,200);
  const pathJobs='/api/plans/'+internal.id+'/jobs';
  const submit=body=>call(pathJobs,a,'POST',{environment:'production',...body});
  const pendingId=(await (await deploy()).json()).id;
  assert.equal((await call(pathJobs,member,'POST',{operation:'cancel',jobId:pendingId})).status,403);
  assert.equal((await submit({operation:'cancel',jobId:pendingId})).status,202);
  assert.equal((await deploy()).status,202);
  const running=await polling();
  assert.equal((await submit({operation:'cancel',jobId:running.id})).status,202);
  assert.equal((await (await agentCall('/agent/progress',{...event,jobId:running.id},enrolled.credential)).json()).cancel,true);
  await agentCall('/agent/finish',{id:enrolled.id,jobId:running.id,success:false,result:'Cancelled before activation.'},enrolled.credential);
  assert.equal((await (await call(pathJobs,a)).json()).jobs.filter(j=>j.status==='cancelled').length,2);
  assert.equal((await submit({operation:'preview-cleanup'})).status,400);
  assert.equal((await submit({operation:'env-bulk',lines:[['PORT','80']]})).status,400);
  const lines=[['DB_USER','private-bulk-value'],['EMPTY','']];
  assert.equal((await submit({operation:'env-bulk',lines})).status,202);
  const bulk=await polling();
  assert.deepEqual(JSON.parse(bulk.payload.value),lines);
  await agentCall('/agent/finish',{id:enrolled.id,jobId:bulk.id,success:true,result:'private-bulk-value'},enrolled.credential);
  assert.ok(!(await (await call(pathJobs,a)).text()).includes('private-bulk-value'));
  assert.equal((await submit({operation:'build-check'})).status,400);
  assert.equal((await submit({operation:'build-check',selectedCommit:'a'.repeat(40),selectedBranch:'main'})).status,400);
  const transfer={operation:'env-copy',sourcePlan:project.id,sourceEnvironment:'production',keys:['TOKEN'],scope:'app.env',revision:'absent',sourceRevision:'1:2:3:4',confirm:true};
  assert.equal((await submit({...transfer,sourcePlan:internal.id})).status,400);
  assert.equal((await submit(transfer)).status,202);
  const copyJob=await polling();
  assert.equal(copyJob.payload.source.app,plan.app);
  assert.deepEqual(copyJob.payload.keys,['TOKEN']);
  assert.equal(copyJob.payload.value,undefined);
  await agentCall('/agent/finish',{id:enrolled.id,jobId:copyJob.id,success:true,result:'private-bulk-value'},enrolled.credential);
  assert.ok(!(await (await call(pathJobs,a)).text()).includes('private-bulk-value'));
  assert.equal((await submit({...transfer,sourcePlan:'unknown'})).status,400);
  assert.equal((await submit({...transfer,operation:'env-restore',snapshot:'../unsafe'})).status,400);
  assert.equal((await submit({operation:'env-replace',lines})).status,400);
  for(const operation of ['env-check','env-restore','build-env-bulk','env-replace','build-env-replace']){
    assert.equal((await call(pathJobs,member,'POST',{operation,environment:'production',lines})).status,403);
    assert.equal((await submit({operation,lines,scope:'app.env',confirm:true,snapshot:'1798053255027056170',revision:'1:2:3:4',confirmReplace:true})).status,202);
    const action=await polling();
    assert.equal(action.operation,operation);
    if(operation==='build-env-bulk')assert.deepEqual(JSON.parse(action.payload.value),lines);
    const result=operation==='env-check'?JSON.stringify({replicas:1,runtime:{KEY:'matched'},build:['BUILD'],empty:{'app.env':[],'build.env':['BUILD']},revision:{'app.env':'1:2:3:4','build.env':'absent'},ignored:'private-bulk-value'}):
      'private-bulk-value';
    await agentCall('/agent/finish',{id:enrolled.id,jobId:action.id,success:true,result},enrolled.credential);
    const recent=(await (await call(pathJobs,a)).json()).jobs.find(j=>j.id===action.id);
    assert.ok(!JSON.stringify(recent).includes('private-bulk-value'));
    if(operation==='env-check')assert.equal(JSON.parse(recent.result).runtime.KEY,'matched');
  }
  const queued = await call(`/api/plans/${project.id}/jobs`, a, 'POST', {
    operation: 'env-set', environment: 'production', name: 'DATABASE_URL', value: 'private-test-value'
  });
  assert.equal(queued.status, 202);
  const { job } = await (await agentCall('/agent/poll', { id: enrolled.id }, enrolled.credential)).json();
  assert.equal(job.payload.value, 'private-test-value');
  assert.equal((await (await agentCall('/agent/poll', { id: enrolled.id }, enrolled.credential)).json()).job, null);
  assert.equal((await call(`/api/agents/${enrolled.id}`, a, 'DELETE', {})).status, 409);
  assert.equal((await agentCall('/agent/finish', { id: enrolled.id, jobId: job.id, success: true, result: 'Saved.' }, enrolled.credential)).status, 200);
  const history = await (await call(`/api/plans/${project.id}/jobs`, a)).json();
  assert.equal(history.jobs[0].branch,'main');
  assert.equal(history.jobs[0].domain,plan.environments[0].domain);
  assert.ok(!('payload' in history.jobs[0]));
  assert.ok(history.agent.lastSeen);
  assert.deepEqual(Object.keys(history.agent).sort(),['lastSeen','pending']);
  assert.equal(history.jobs[0].status, 'succeeded');
  assert.equal(JSON.stringify(history).includes('private-test-value'), false);
  assert.equal((await call(`/api/agents/${enrolled.id}`, b, 'DELETE', {})).status, 404);
  assert.equal((await call(`/api/agents/${enrolled.id}`, a, 'DELETE', {})).status, 200);
  assert.equal((await agentCall('/agent/poll', { id: enrolled.id }, enrolled.credential)).status, 401);
  assert.equal((await (await call('/api/plans', b)).json()).plans.length, 0);
  assert.equal((await call(`/api/plans/${project.id}`, b)).status, 404);
  assert.equal((await call(`/api/plans/${project.id}/export`, b)).status, 404);
  assert.equal((await call(`/api/plans/${project.id}`, b, 'DELETE', { version: 1 })).status, 404);
  assert.equal((await call(`/api/plans/${project.id}`, member, 'DELETE', { version: 1 })).status, 403);
  assert.equal((await call(`/api/plans/${project.id}`, member, 'PATCH', { plan, version: 1 })).status, 403);
  assert.equal((await call(`/api/plans/${project.id}`, a, 'PATCH', { plan, version: 99 })).status, 409);
  const exported = await call(`/api/plans/${project.id}/export`, a);
  assert.equal(exported.status, 200);
  assert.match(exported.headers.get('content-disposition'), /node-api\.dimarak-vps\.json/);
  const file = await exported.text();
  const folder = mkdtempSync(join(tmpdir(), 'launchpad-plan-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const input = join(folder, 'plan.json'), projects = join(folder, 'projects');
  writeFileSync(input, file);
  for (let i = 0; i < 2; i++) {
    const imported = spawnSync(process.execPath, ['launchpad.mjs', 'import-plan', input], { env: { ...process.env, VPS_LAUNCHPAD_PROJECTS_DIR: projects }, encoding: 'utf8' });
    assert.equal(imported.status, 0, imported.stderr);
  }
  const entries = readdirSync(projects);
  assert.equal(entries.length, 1);
  const draft = JSON.parse(readFileSync(join(projects, entries[0]), 'utf8'));
  assert.equal(draft.ready, false);
  assert.equal(draft.defaults.repository, plan.repository);
  assert.equal(draft.defaults['production.domain'], plan.environments[0].domain);
  assert.equal((await call(`/api/plans/${project.id}`, a, 'DELETE', { version: 99 })).status, 409);
  assert.equal((await call(`/api/plans/${project.id}`, a, 'DELETE', { version: 1 })).status, 200);
  grants.delete('a');
  assert.equal((await call('/api/plans', a)).status, 401);
});
