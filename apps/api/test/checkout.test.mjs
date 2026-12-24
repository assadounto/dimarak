import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {openDatabase} from "../dist/database.js";
import {Accounts} from "../dist/accounts.js";
import {ClientProjects} from "../dist/client-projects.js";

test("Paystack isolation, checkout integrity, retries and draft editing",async()=>{
 const original=globalThis.fetch;
 process.env.NODE_ENV="test";process.env.PAYSTACK_WRAPPING_KEY=randomUUID();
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

 const checkout=crm.paystack;
 const key="sk_live_"+randomUUID().replaceAll("-","");
 const body={enabled:true,key,version:"",currency:"GHS"};
 const result={domain:"live",status:"success",amount:30025,currency:"GHS",customer:{email:client.email}};
 let calls=0,ref="";
 globalThis.fetch=async(url,options)=>{
   assert.equal(options.headers.Authorization,"Bearer "+key);
   if(url.endsWith("balance"))return Response.json({status:true,data:[]});
   if(url.endsWith("/initialize")){
     calls++;
     const fields=JSON.parse(options.body);
     assert.equal(fields.email,client.email);
     assert.equal(fields.amount,"30025");
     ref=fields.reference;
     return Response.json({status:true,data:{reference:ref,authorization_url:"https://checkout.paystack.com/test"}});
   }
   assert.equal(url,"https://api.paystack.co/transaction/verify/"+ref);
   return Response.json({status:true,data:{reference:ref,...result}});
 };
 await assert.rejects(checkout.configure(client,body),{status:403});
 await assert.rejects(checkout.configure(owner,{...body,key:"sk_test_example"}),{status:400});
 await checkout.configure(staff,body);
 const settings=await checkout.configuration(true);
 assert.equal(settings.secret,undefined);
 assert.equal((await db.query("select secret from checkout_keys"))[0].secret.includes(key),false);
 await assert.rejects(checkout.configure(owner,body),{status:409});
 await assert.rejects(checkout.start(guest,record),{status:404});
 await checkout.start(client,record);
 await assert.rejects(checkout.verify(ref,guest),{status:404});
 await assert.rejects(edit("void",{record}),{status:409});
 for(const [field,bad] of [["domain","test"],["currency","USD"],["amount",100],["reference","wrong"],["customer",{email:guest.email}]]){
   const saved=result[field];result[field]=bad;
   await assert.rejects(checkout.verify(ref,client),{status:503});
   if(saved===undefined)delete result[field];else result[field]=saved;
 }
 result.status="pending";await checkout.start(client,record);assert.equal(calls,1);
 assert.equal((await last("invoice")).state,"Due");
 result.status="success";
 await checkout.reconcile();
 assert.equal((await last("invoice")).state,"Paid");
 assert.equal((await checkout.verify(ref,client)).paid,true);
 assert.equal((await crm.list(owner,true)).payments[0].amount,"30025");
 assert.equal((await crm.detail(client,id,false)).records.filter(x=>x.author==="Paystack").length,1);
 await checkout.configure(owner,{version:settings.version,currency:"GHS",enabled:false});
 assert.equal(await checkout.configuration(false),null);
 const d={action:"save",id:randomUUID(),account:client.id,draft:{step:0,goal:-1,name:"One",stage:"",audience:"",details:"",features:[],when:"",budget:"",note:"",override:null}};
 await accounts.planner(client,d,"local");
 d.revision=1;d.draft.name="Two";
 await accounts.planner(client,d,"local");
 await assert.rejects(accounts.planner(client,d,"local"),{status:409});
 assert.equal((await accounts.planner(client,{action:"list"},"local")).drafts[0].content.name,"Two");
 }finally{globalThis.fetch=original;await db.close()}
});
