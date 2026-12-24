import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {openDatabase} from "../dist/database.js";
import {Accounts} from "../dist/accounts.js";
import {ClientProjects} from "../dist/client-projects.js";

test("client work, staff permissions, invoice verification and invitation redemption",async()=>{
 process.env.DATABASE_URL="";process.env.DEMO_DATABASE="memory://";
 const db=await openDatabase(),accounts=new Accounts(db),crm=new ClientProjects(db);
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
 await edit("manage",{title:"Booking app",followup:"2020-01-01",status:"In progress",assignee:owner.id});
 assert.equal((await crm.list(owner,true,"","1","Due")).items.length,1);
 await edit("note",{body:"Only staff"});
 assert.equal(await last("note"),undefined);
 await edit("message",{body:"Can we add reminders?"},client);
 await assert.rejects(edit("quote",{body:"A",amount:"30",currency:"GHS"},client),{status:403});
 await edit("quote",{body:"A booking app",amount:"300.25",currency:"GHS"});
 const quote=await last("quote");
 await assert.rejects(edit("invoice",{record:quote.id,due:"2040-01-01"}),{status:409});
 await edit("changes",{record:quote.id,body:"Add calendar"},client);
 await edit("quote",{body:"Revised booking app",amount:"300.25",currency:"GHS"});
 await edit("approve",{record:(await last("quote")).id},client);
 await edit("invoice",{record:(await last("quote")).id,due:"2040-01-01"});
 const invoice=await last("invoice"),record=invoice.id;
 assert.equal(invoice.amount,"30025");
 assert.match(invoice.payment_ref,/^DMK-/);
 const momo={kind:"MoMo",recipient:"Example",destination:"0000000000",currency:"GHS",enabled:true,label:"Mobile money"};
 await assert.rejects(crm.configure(staff,momo),{status:403});
 await assert.rejects(crm.configure(owner,{...momo,kind:"Paystack",destination:"https://example.test"}),{status:400});
 const method=(await crm.configure(owner,momo)).id;
 await crm.configure(owner,{...momo,kind:"Paystack",destination:"https://paystack.com/pay/example"});
 await crm.configure(owner,{...momo,kind:"Bank transfer"});
 assert.equal((await crm.detail(client,id,false)).methods.length,3);
 await edit("report",{method,record,reference:"claim-1"},client);
 assert.equal((await crm.list(staff,true)).payments.length,0);
 await assert.rejects(edit("paid",{method,record,reference:"fake"},client),{status:403});
 await edit("reject",{record,body:"Please check the transaction ID."});
 await edit("report",{method,record,reference:"claim-2"},client);
 assert.equal((await crm.list(staff,true,invoice.payment_ref,"1","Checking")).items.length,1);
 assert.equal((await crm.list(guest,false,invoice.payment_ref)).items.length,0);
 await edit("paid",{record,reference:"verified"});
 assert.equal((await crm.list(staff,true,"","1","Checking")).items.length,0);
 assert.equal((await crm.list(staff,true)).payments[0].amount,"30025");
 assert.equal((await last("invoice")).receipt,undefined);
 await assert.rejects(edit("paid",{record,reference:"again"}),{status:409});
 await edit("milestone",{body:"Prototype"});
 const milestone=(await last("milestone")).id;
 await edit("review",{record:milestone});await edit("approve",{record:milestone},client);
 assert.equal((await crm.list(client,false)).items[0].done,1);
 await edit("file",{},client,{originalname:"brief.pdf",buffer:Buffer.from("%PDF-example")});
 const file=(await last("file")).id;
 assert.equal((await crm.file(staff,id,file)).body,"brief.pdf");
 await assert.rejects(crm.file(guest,id,file),{status:404});
 const other=randomUUID();
 await accounts.submitEnquiry({...enquiry,id:other,email:guest.email},"two");
 const {code}=await crm.change(staff,other,{action:"invite",staff:true,revision:0});
 await assert.rejects(crm.claim(client,code),{status:400});
 await crm.claim(guest,code);
 await assert.rejects(crm.claim(guest,code),{status:400});
 assert.equal((await crm.list(guest,false)).items[0].id,other);
 }finally{await db.close()}
});
