import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDomains, domainInfo, checkDomain, sharedAddress } from '../web/domains.mjs';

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
