import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
const tmp=mkdtempSync(join(tmpdir(),'lp-owner-'));
const original={HOME:process.env.HOME,USERPROFILE:process.env.USERPROFILE};
process.env.HOME=process.env.USERPROFILE=tmp;
const {stackWizard}=await import('../cli/stack.mjs');
for(const [k,v] of Object.entries(original))if(v===undefined)delete process.env[k];else process.env[k]=v;
test.after(()=>rmSync(tmp,{recursive:true,force:true}));
const name='demo',vps='192.0.2.1',user='alice',port=2200;
const project=()=>({ready:true,id:'example',stack:{host:'root@'+vps,name,port,source:{kind:'github',repos:[{repo:'owner/example',branch:'main',folder:''}]},services:['web']}});
const ui={mode:'deploy',yes:async()=>true,ask:async(label,d,valid)=>{
 const answer=label.includes('username')?user:d;
 assert(valid(answer));return answer;
},pick:async()=> 'Deploy everything',dnsLookup:async records=>records.map(()=>({state:'verified'})),
fetchBranch:(_,dir)=>{
 mkdirSync(dir);
 writeFileSync(join(dir,'compose.yaml'),'services: {web: {image: nginx}}');
 writeFileSync(join(dir,'launchpad.stack.json'),JSON.stringify({name,checks:['https://example.test/']}));
 return 'a'.repeat(40);
}};
function local(cmd,args){
 assert.notEqual(cmd,'ssh');
 return Buffer.from(args.includes('--format')?JSON.stringify({services:{web:{image:'nginx'}}}):'web');
}
test('failed administrator login never saves an owner or continues the deployment',async()=>{
 const p=project();
 await assert.rejects(stackWizard({...ui,ownerSetup:async()=>{throw Error('login failed')}},p,[p],()=>assert.fail(),local),/login failed/);
 assert.equal(p.stack.host,'root@'+vps);
});
test('saved root stack enrolls once, then uses strict owner transport for every operation',async()=>{
 let p=project(),count=0;
 const ops=[];
 const ownerSetup=async(server,ssh,admin,policy)=>{
   count++;
   assert.equal(server,vps);assert.equal(admin,'root');
   assert.deepEqual(ssh,{user,port,team:true});
   assert.equal(policy.pins['compose.yaml'].length,64);
   const keys=join(tmp,'.vps-launchpad','keys');
   mkdirSync(keys,{recursive:true});
   writeFileSync(join(keys,'member-'+createHash('sha256').update(vps+':'+port+':'+user).digest('hex')),'dummy');
 };
 const exec=(cmd,args,opts)=>{
   if(cmd!=='ssh')return local(cmd,args);
   assert.equal(args.at(-1),'launchpad-team');
   for(const item of ['BatchMode=yes','StrictHostKeyChecking=yes',user,String(port)])assert(args.includes(item));
   const msg=JSON.parse(opts.input.toString().split('\n')[0]);
   ops.push(msg.operation);
   assert.equal(msg.name,name);
   return Buffer.from(msg.operation==='stack-login'?'{"verified":true}':'exists');
 };
 for(let i=0;i<2;i++)await stackWizard({...ui,ownerSetup},p,[p],next=>{p=next},exec);
 assert.equal(p.stack.host,user+'@'+vps);assert.equal(count,1);
 const expected=['stack-login','stack-inspect','stack-state','stack-deploy'];
 assert.deepEqual(ops,[...expected,...expected]);
});
