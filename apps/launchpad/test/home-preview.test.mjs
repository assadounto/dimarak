import test from 'node:test';
import assert from 'node:assert/strict';
import {homepage,renderPreview} from '../web/home-preview.mjs';

const env={domain:'demo.example.org',name:'production'};
const plan={vps:'8.8.8.8'};
const verified=async()=>({ready:true,addresses:[plan.vps]});
const html={'content-type':'text/html; charset=utf-8'};
const probe=async(domain,ip)=>{
  assert.equal(domain,env.domain);
  assert.equal(ip,plan.vps);
  return {statusCode:200,headers:html,html:'<h1>Homepage</h1>'};
};
test('preview only loads verified public environments',async()=>{
  const forbidden=()=>assert.fail('unexpected external request');
  for(const target of [undefined,{...env,archived:true},{...env,domain:'app.internal.invalid'}])
    assert.equal(await homepage('key','id',plan,target,forbidden,forbidden),null);
  for(const result of [{ready:false,addresses:[plan.vps]},{ready:true,addresses:['127.0.0.1','169.254.169.254']}])
    assert.equal(await homepage('key','id',plan,env,async()=>result,forbidden),null);
  const info=await homepage('key','id',plan,env,verified,probe);
  assert.deepEqual(info,{origin:'https://demo.example.org',frame:true});
  renderPreview({writeHead(status,headers){
    assert.equal(status,200);
    assert.match(headers['Content-Security-Policy'],/frame-src https:\/\/demo.example.org;/);
  },end(body){
    assert.match(body,/sandbox="allow-scripts" credentialless/);
    assert.doesNotMatch(body,/allow-same-origin/);
  }},info);
});
test('framing restrictions use same-site social artwork only and external redirects are declined',async()=>{
  const show=(headers,body,statusCode=200)=>homepage('key','id',plan,env,verified,async()=>({headers:{...html,...headers},html:body,statusCode}));
  const blocked={'x-frame-options':'DENY'};
  assert.deepEqual(await show(blocked,'<meta property="og:image" content="/share.jpg">'),
    {image:'https://demo.example.org/share.jpg',origin:'https://demo.example.org'});
  assert.equal(await show({'content-security-policy':"frame-ancestors 'none'"},'<meta property="og:image" content="https://other.example/x">'),null);
  assert.equal(await show({location:'https://other.example/'},'',302),null);
  assert.equal(await show({'content-type':'application/json'},'{}'),null);
});
