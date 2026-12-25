import {digest} from "../dist/accounts.js";
import {welcome} from "../dist/operations.js";
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {openDatabase} from "../dist/database.js";
import {Accounts} from "../dist/accounts.js";
import {ClientProjects} from "../dist/client-projects.js";

test("Support, recurring invoices, session boundaries, automation and analytics",async()=>{
 process.env.DATABASE_URL="";process.env.DEMO_DATABASE="memory://";
 const db=await openDatabase(),accounts=new Accounts(db),crm=new ClientProjects(db);
 const original=globalThis.fetch;
 try{
 const users=[];
 for(const name of ["Owner","Staff","Client","Guest"]){
   const [user]=await db.query("INSERT INTO accounts(id,issuer,subject,name,email,platform_role) VALUES($1,'local',$2,$2,$3,$4) RETURNING *",[randomUUID(),name,name.toLowerCase()+"@example.test",name==="Owner"?"owner":name==="Staff"?"admin":"user"]);

   users.push(user)
 }
 const [owner,staff,client,guest]=users,o=accounts.operations;
 for(const area of ["analytics","automation"])await assert.rejects(o.read(client,area,false,""));
 await assert.rejects(o.read(guest,"billing",true,""));
 const {id}=await o.write(client,"support",{topic:"Apps",title:"Access",priority:"High",body:"Where is the launch button?"});
 assert.equal((await o.read(guest,"support",false,"")).items.length,0);
 assert.equal((await o.read(owner,"support",true,"")).items.length,1);
 assert.equal((await crm.detail(client,id,false)).project.ticket,true);
 await assert.rejects(crm.detail(guest,id,false));
 await o.write(staff,"support",{id,priority:"Normal",status:"In progress",assignee:owner.id,revision:0});
 await assert.rejects(o.write(client,"support",{id,priority:"Normal",status:"Closed",revision:1}));
 const project=randomUUID();
 await db.query("INSERT INTO website_enquiries(id,planner_account,name,email,company,topic,description) VALUES($1,$2,'Client','a@example.test','','Web','Test')",[project,client.id]);
 await db.query("INSERT INTO client_projects(enquiry,title) VALUES($1,'Test')",[project]);
 const offer={action:"propose",enquiry:project,label:"Hosting",currency:"GHS",amount:"45.15",months:"1",date:new Date().toISOString().slice(0,10)};
 await assert.rejects(o.write(client,"billing",offer));
 await o.write(staff,"billing",offer);
 const bill=()=>o.read(client,"billing",false,"");
 const [plan]=(await bill()).plans;
 assert.equal((await bill()).items.length,0);
 await assert.rejects(o.write(guest,"billing",{id:plan.id,action:"accept"}));
 await o.write(client,"billing",{id:plan.id,action:"accept"});
 await assert.rejects(o.write(client,"billing",{id:plan.id,action:"accept"}));
 await o.renew();
 assert.equal((await bill()).items.length,1);
 assert.equal((await bill()).items[0].amount,"4515");
 await db.query("UPDATE subscriptions SET next_due='2024-01-31',start_day='2024-01-31'");
 await o.renew();
 assert.equal((await bill()).plans[0].next_due,"2024-02-29");
 await o.renew();
 assert.equal((await bill()).plans[0].next_due,"2024-03-31");
 await o.write(client,"billing",{action:"cancel",id:plan.id});
 await o.renew();
 assert.equal((await bill()).items.length,3);
 assert.equal((await o.read(guest,"billing",false,"")).items.length,0);
 await o.write(staff,"automation",{name:"kickoff",enabled:true});
 const update=async(actor,action,values)=>{
   const {project:p}=await crm.detail(actor,project,actor===staff);
   await crm.change(actor,project,{revision:p.revision,action,staff:actor===staff,...values});
 };
 await update(staff,"quote",{amount:"10",currency:"USD",body:"Design"});
 const record=(await crm.detail(client,project,false)).records.find(r=>r.kind==="quote").id;
 await update(client,"approve",{record});
 assert.equal((await crm.detail(client,project,false)).tasks.length,1);
 await update(staff,"invoice",{record,due:offer.date});
 assert.equal((await bill()).items.find(r=>r.currency==="USD").amount,"1000");
 assert.equal((await accounts.enquiries(staff)).items.length,1);
 const first=await accounts.createSession(client,"Chrome Windows"),second=await accounts.createSession(client),third=await accounts.createSession(guest);
 const devices=await o.read(client,"security",false,digest(first));
 assert.equal(devices.history.length,2);
 assert.equal(devices.items.filter(i=>i.current_session).length,1);
 await o.write(client,"security",{id:"others"},digest(first));
 assert.equal(await accounts.session(second),null);
 assert.ok(await accounts.session(first)&&await accounts.session(third));
 await o.write(owner,"automation",{name:"welcome",enabled:true});
 await welcome(db,guest.id);await welcome(db,guest.id);
 assert.equal((await accounts.alerts.list(guest)).items.length,1);
 const report=await o.read(staff,"analytics",true,"");
 assert.equal(report.months.length,12);
 assert.equal(report.services.length,1);
 assert.equal(report.tickets.length,1);
 }finally{globalThis.fetch=original;await db.close()}
});
