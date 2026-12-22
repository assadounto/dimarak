import test from 'node:test';
import assert from 'node:assert/strict';
import {checkServer,chooseProxy} from '../cli/stack.mjs';
test('Only host Caddy offers a switch. Default reuse never requests an administrator',async()=>{
 const runtime={name:'example',host:'admin@test'};
 const ui={pick:async(_,choices,def)=>{assert.equal(def,choices[0]);return def}};
 for(const report of ['Proxy: reuse host Caddy.','Proxy: check shared Docker Caddy.','Proxy: this stack already owns the web ports.']){
  checkServer(runtime,()=>Buffer.from(report+'\n'));
  assert.equal(runtime.hostCaddy,report.includes('reuse host Caddy'));
  assert(await chooseProxy(ui,runtime,{}));
  assert(!runtime.switchAction);
 }
});
test('Owner switch requires approval for the specific action and does not persist it',async()=>{
 const runtime={hostCaddy:true,owner:true,name:'demo',host:'user@server',port:22};
 const policy={name:'demo'};
 for(const [index,mode] of [[1,'disable'],[2,'remove']]){
  let approvals=0;
  const ui={pick:async(_,choices)=>choices[index],yes:async()=>false,ask:async()=>'root',
   ownerSetup:async(server,ssh,admin,grant)=>{approvals++;assert.equal(server,'server');assert.equal(ssh.user,'user');assert.equal(grant.switchAction,mode);}};
  assert(!await chooseProxy(ui,runtime,policy));assert.equal(approvals,0);
  ui.yes=async()=>true;
  assert(await chooseProxy(ui,runtime,policy));
  assert.equal(approvals,1);assert.equal(runtime.switchAction,mode);assert.equal(policy.switchAction,undefined);
 }
});
test('Refreshed helper detects active imports before upload and requires consent to reuse',async()=>{
 const r={name:'demo',owner:true,host:'user@server',hostCaddy:true,port:22};
 const ui={pick:async(_,choices)=>choices[1],yes:async label=>!label.startsWith('Deploy with'),ask:async()=>'root',ownerSetup:async()=>{}};
 assert.equal(await chooseProxy(ui,r,{},()=>{r.switchBlocked=true}),false);
 assert.equal(r.switchAction,undefined);
 const direct={name:'demo',host:'admin@server'};
 checkServer(direct,()=>Buffer.from('Proxy: host Caddy detected.\nSwitch blocked: custom routes'));
 assert(direct.hostCaddy&&direct.switchBlocked);
 assert.equal(await chooseProxy(ui,direct,{}),false);
});
