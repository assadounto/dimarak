import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseProxy} from '../cli/stack.mjs';
test('Shared-site migration is explicit and scoped to this release',async()=>{
 const runtime={name:'demo',owner:true,hostCaddy:true,switchBlocked:true,host:'user@server',port:22};
 let grants=0;
 const ui={pick:async(label,choices,def)=>{
   assert.equal(choices[0],def);
   assert.match(choices[1],/Move all sites/);
   return choices[1];
 },ask:async()=>'root',yes:async()=>false,ownerSetup:async(_,ssh,admin,policy)=>{
   grants++;assert.equal(ssh.user,'user');assert.equal(policy.switchAction,'migrate');
 }};
 assert.equal(await chooseProxy(ui,runtime,{}),false);
 assert.equal(grants,0);
 ui.yes=async()=>true;
 assert(await chooseProxy(ui,runtime,{},()=>{}));
 assert.equal(grants,1);
 assert.equal(runtime.switchAction,'migrate');
 ui.pick=async(_,c)=>c[0];
 assert(await chooseProxy(ui,runtime,{}));
 assert.equal(runtime.switchAction,undefined);
});
