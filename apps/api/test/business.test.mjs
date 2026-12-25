import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {openDatabase} from "../dist/database.js";
import {Accounts} from "../dist/accounts.js";
import {ClientProjects} from "../dist/client-projects.js";

test("notification delivery, pipeline, tasks, split billing and financial reports",async()=>{
 process.env.DATABASE_URL="";process.env.DEMO_DATABASE="memory://";
 const db=await openDatabase(),accounts=new Accounts(db),crm=new ClientProjects(db);
 const original=globalThis.fetch;
 try{
 const users=[];
 for(const name of ["Owner","Staff","Client","Guest"]){
   const [user]=await db.query("INSERT INTO accounts(id,issuer,subject,name,email,platform_role) VALUES($1,'local',$2,$2,$3,$4) RETURNING *",[randomUUID(),name,name.toLowerCase()+"@example.test",name==="Owner"?"owner":name==="Staff"?"admin":"user"]);
   users.push(user)
 }
 const [owner,staff,client,guest]=users;
 const id=randomUUID(),enquiry={id,name:"Example",email:client.email,company:"",topic:"Custom software",description:"Build a booking system."};
 await accounts.submitEnquiry(enquiry,"one",client.id);
 assert.equal((await crm.list(guest,false)).items.length,0);
 assert.equal((await crm.list(staff,true)).metrics.leads,1);
 await assert.rejects(crm.detail(guest,id,false),{status:404});
 await assert.rejects(crm.detail(client,id,true),{status:403});
 let revision=0;
 const edit=async (action,b={},who=staff,file)=>{
   const result=await crm.change(who,id,{action,revision,staff:who!==client,...b},file);
   revision++;
   return result;
 };
 const last=async kind=>(await crm.detail(client,id,false)).records.filter(r=>r.kind===kind).at(-1);

 const {alerts,business}=accounts;
 const month=new Date().toISOString().slice(0,7);
 const day=new Date().toISOString().slice(0,10);
 assert.equal((await alerts.list(staff)).unread,1);
 await assert.rejects(business.finance(client,month,"GHS"),{status:403});
 await assert.rejects(business.board(client,"","1"),{status:403});
 await assert.rejects(alerts.change(staff,{action:"connect"}),{status:403});
 process.env.PAYSTACK_WRAPPING_KEY=randomUUID();
 const key="ep_"+"a".repeat(43);
 await alerts.change(owner,{action:"connect",key,sender:"test@dimarak.com"});
 await edit("note",{body:"Internal only"});
 await edit("profile",{profileRevision:0,notes:"Staff only",contact:"Accounts"});
 await edit("move",{lane:"Contacted"});
 assert.equal((await business.board(staff,"Example","1")).items[0].lane,"Contacted");
 const detail=await crm.detail(client,id,false);
 assert(!detail.profile);
 assert.equal((await alerts.list(client)).unread,0);
 await edit("message",{body:"Hello client"});
 const deliveries=[];
 globalThis.fetch=async(url,opts)=>{
   assert.equal(url,"https://emailpad.dimarak.com/v1/emails");
   assert.equal(opts.headers.Authorization,"Bearer "+key);
   deliveries.push(JSON.parse(opts.body));
   return Response.json({id:"mock",status:"accepted"});
 };
 await alerts.deliver();await alerts.deliver();
 assert.equal(deliveries.length,1);assert.equal(deliveries[0].to,client.email);
 assert.equal((await alerts.change(client,{action:"read"})).unread,0);
 await alerts.change(client,{action:"preferences",email:false,inbox:true});
 await edit("task",{title:"Prototype",assignee:owner.id,due:day});
 const task=(await crm.detail(client,id,false)).tasks[0];
 assert.equal(task.manager,owner.name);
 await assert.rejects(edit("progress",{record:task.id,state:"Done"},client),{status:403});
 await alerts.reminders();const pending=(await alerts.list(staff)).unread;
 await alerts.reminders();assert.equal((await alerts.list(staff)).unread,pending);
 await edit("progress",{record:task.id,state:"Done"});
 await edit("quote",{amount:"101.01",currency:"GHS",body:"Scope"});
 assert.equal((await business.board(owner,"","1")).potential[0].amount,"10101");
 const record=(await last("quote")).id;
 await edit("approve",{record},client);
 await assert.rejects(edit("invoice",{record,due:"2040-01-31",deposit:"101.01",parts:"2"}),{status:400});
 await edit("invoice",{record,due:"2040-01-31",deposit:"20",parts:"2"});
 const invoices=(await crm.detail(client,id,false)).records.filter(r=>r.kind==="invoice").sort((a,b)=>a.due.localeCompare(b.due));
 assert.deepEqual(invoices.map(x=>x.amount),["2000","4051","4050"]);
 assert.equal(invoices[1].due,"2040-02-29");
 assert.equal(new Set(invoices.map(x=>x.payment_ref)).size,3);
 const method=(await crm.configure(owner,{kind:"MoMo",recipient:"Example",destination:"0000000000",currency:"GHS",enabled:true,label:"Mobile money"})).id;
 await edit("paid",{record:invoices[0].id,method,reference:"receipt"});
 await edit("void",{record:invoices[2].id});
 await edit("invoice",{record,due:"2040-03-31"});
 assert.equal((await business.finance(owner,"2040-02","GHS")).totals.scheduled,"4051");
 const expense={action:"add",id:randomUUID(),amount:"1.65",currency:"GHS",category:"Tools",description:"Example cost",day};
 await assert.rejects(business.expense(client,expense),{status:403});
 await business.expense(staff,expense);await business.expense(staff,expense);
 const report=await business.finance(owner,month,"GHS");
 assert.equal(report.entries.length,2);
 assert.equal(report.totals.outstanding,"8101");
 assert.equal((await business.finance(staff,month,"USD")).entries.length,0);
 await business.expense(owner,{id:expense.id,action:"void"});
 assert.equal((await business.finance(staff,month,"GHS")).entries.length,1);
 await alerts.deliver();
 assert.equal(deliveries.filter(d=>d.to===client.email).length,1);
 }finally{globalThis.fetch=original;await db.close()}
});
