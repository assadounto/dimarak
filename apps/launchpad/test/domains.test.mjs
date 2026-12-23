import { test } from 'node:test';
import assert from 'node:assert/strict';
import { routeChange, validateDomains, domainInfo, checkDomain, sharedAddress } from '../web/domains.mjs';

const plan = (domain, vps=sharedAddress)=>({vps,environments:[{name:'production',domain}]});
const host='store.deploy.dimarak.com';
test('managed names require a shared server, platform authorization and an available label',()=>{
  validateDomains(plan(host),true,[]);
  for (const invalid of ['dimarak.com','apps.dimarak.com','deploy.dimarak.com','a.b.deploy.dimarak.com','-bad.deploy.dimarak.com'])
    assert.throws(()=>validateDomains(plan(invalid),true,[]));
  assert.throws(()=>validateDomains(plan(host),false,[]));
  assert.throws(()=>validateDomains(plan(host,'203.0.113.42'),true,[]));
  assert.throws(()=>validateDomains(plan(host),true,[plan(host)]));
  validateDomains(plan('store.example.com'),false,[]);
});
test('custom hostname proof is scoped to the project and all destination records must match',async()=>{
  const env=plan('store.example.com').environments[0];
  const info=domainInfo('secret','p',env,sharedAddress);
  const resolver={resolve4:async()=>[sharedAddress],resolve6:async()=>[],resolveTxt:async()=>[[info.records[1].value]]};
  const check=target=>checkDomain(target,sharedAddress,false,resolver).then(v=>v.ready);
  assert.equal(await check(info),true);
  assert.equal(await check(domainInfo('secret','other',env,sharedAddress)),false);
  resolver.resolve6=async()=>['2001:db8::1'];
  assert.equal(await check(info),false);
  resolver.resolve6=async()=>[];
  resolver.resolveTxt=async()=>[];
  assert.equal(await check(info),false);
  const managed=domainInfo('secret','p',plan(host).environments[0],sharedAddress);
  assert.equal(await check(managed),true);
  resolver.resolve4=async()=>[];
  assert.equal(await check(managed),false);
});

test('add, promote and remove hostnames without altering the original plan',()=>{
  const original=plan(host);
  const added=routeChange(original,'production','add','shop.example.com');
  validateDomains(added,true,[]);
  assert.throws(()=>validateDomains(added,false,[]));
  assert.throws(()=>validateDomains(added,true,[plan('shop.example.com')]));
  assert.throws(()=>validateDomains(routeChange(added,'production','add',host),true,[]));
  assert.throws(()=>routeChange(added,'production','remove',host));
  const promoted=routeChange(added,'production','primary','shop.example.com');
  assert.deepEqual(promoted.environments[0].aliases,[host]);
  assert.equal(promoted.environments[0].domain,'shop.example.com');
  assert.equal(original.environments[0].aliases,undefined);
  assert.deepEqual(routeChange(promoted,'production','remove',host).environments[0].aliases,[]);
  assert.equal(routeChange(plan('shop-production.internal.invalid'),'production','add',host).environments[0].domain,host);
});

test('live routing commits only after a successful agent receipt and survives subsequent deployments',async()=>{
  const {DatabaseSync}=await import('node:sqlite');
  const {agentControl}=await import('../web/agent-control.mjs');
  const db=new DatabaseSync(':memory:');
  const control=agentControl(db,'test-only');
  db.exec('CREATE TABLE plans(id TEXT,workspace_id TEXT,version INTEGER,config TEXT,updated_at TEXT)');
  const saved={...plan(host),app:'store',repository:'test/store',appPort:3000};
  db.prepare("INSERT INTO plans VALUES('p','w',1,?,'')").run(JSON.stringify(saved));
  const {id}=control.redeem(control.enroll('w',sharedAddress).enrollment);
  const next=routeChange(saved,'production','add','store.example.org');
  const read=()=>JSON.parse(db.prepare('SELECT config FROM plans').get().config);
  for(const success of [false,true]){
    const job=control.queue('w','p',next,'routes','production','',{version:1});
    assert.deepEqual(read(),saved);
    assert.equal(control.poll({id}).id,job);
    assert.equal(control.finish({id},job,success,'done'),true);
    assert.equal(control.finish({id},job,success,'duplicate'),false);
  }
  control.queue('w','p',read(),'deploy','production','');
  assert.deepEqual(control.poll({id}).payload.environment.aliases,['store.example.org']);
  db.close();
});
