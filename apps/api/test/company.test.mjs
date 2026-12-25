import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {openDatabase} from "../dist/database.js";
import {Accounts} from "../dist/accounts.js";
import {ClientProjects} from "../dist/client-projects.js";

test("Staff directory, private duties, support and client boundaries",async()=>{
 process.env.DATABASE_URL="";process.env.DEMO_DATABASE="memory://";
 const db=await openDatabase(),accounts=new Accounts(db),crm=new ClientProjects(db);
 const original=globalThis.fetch;
 try{
 const users=[];
 for(const name of ["Owner","Staff","Client","Guest"]){
   const [user]=await db.query("INSERT INTO accounts(id,issuer,subject,name,email,platform_role) VALUES($1,'local',$2,$2,$3,$4) RETURNING *",[randomUUID(),name,name.toLowerCase()+"@example.test",name==="Owner"?"owner":name==="Staff"?"admin":"user"]);

   users.push(user)
 }
 const [owner,admin,worker,client]=users,c=accounts.company;
 const directory=(action,id,fields={})=>c.change(admin,"directory",{id,action,...fields});
 const work=(action,id,fields={})=>c.change(worker,"work",{action,id,...fields});
 const member={department:"Delivery",job:"Designer",support:false};
 await assert.rejects(c.read(worker,"directory"));
 await assert.rejects(c.change(client,"directory",{action:"member",id:client.id,...member}));
 await assert.rejects(directory("member","missing",member));
 assert.equal((await c.read(admin,"directory",worker.email)).matches[0].id,worker.id);
 await directory("member",worker.id,member);
 assert.equal((await accounts.profile(worker)).staff,true);
 await assert.rejects(accounts.operations.read(worker,"analytics",true,""));
 await directory("task",worker.id,{title:"Design",due:"2028-01-02"});
 const [task]=(await c.read(worker,"work")).tasks;
 await work("internal",task.id,{state:"Done"});
 assert.equal((await c.read(admin,"directory")).tasks[0].state,"Done");
 const {id}=await accounts.operations.write(client,"support",{topic:"EmailPad",priority:"Normal",body:"Please help",title:"Question"});
 await assert.rejects(work("claim",id));
 await directory("member",worker.id,{...member,support:true});
 await assert.rejects(c.read(worker,"thread",id));
 assert.equal((await c.read(worker,"work")).queue.length,1);
 await work("claim",id);
 await assert.rejects(work("claim",id));
 await work("reply",id,{body:"Here to help"});
 assert.equal((await c.read(worker,"thread",id)).messages.length,2);
 await work("close",id);
 assert.equal((await c.read(client,"clients")).counts.tickets,0);
 await directory("member",worker.id,member);
 await assert.rejects(c.read(worker,"thread",id));
 const project=randomUUID();
 await accounts.submitEnquiry({id:project,name:"Client",email:client.email,company:"",topic:"Custom software",description:"Build a new store for us."},"test",client.id);
 const edit=async(action,fields)=>{
  const detail=await crm.detail(admin,project,true);
  await crm.change(admin,project,{action,staff:true,revision:detail.project.revision,...fields});
 };
 await edit("manage",{title:"Store",assignee:worker.id,status:"In progress"});
 await edit("note",{body:"Private admin note"});
 await edit("task",{title:"Mockups",due:"2028-01-02",assignee:worker.id});
 assert.equal((await c.read(client,"clients")).items.length,1);
 assert.equal((await c.read(worker,"clients")).items.length,0);
 assert.equal((await c.read(worker,"thread",project)).messages.length,0);
 await assert.rejects(crm.detail(worker,project,true));
 const file=randomUUID();
 await db.query("INSERT INTO project_records(id,enquiry,kind,body,creator,author) VALUES($1,$2,'file','sample.pdf',$3,'Client')",[file,project,client.id]);
 await db.query("INSERT INTO project_files(record,content) VALUES($1,$2)",[file,Buffer.from("example")]);
 assert.equal((await crm.file(worker,project,file)).body,"sample.pdf");
 await work("reply",project,{body:"Ready to review"});
 const delivery=(await c.read(worker,"work")).tasks.find(t=>t.source==="Project");
 await work("progress",delivery.id,{state:"Done"});
 assert.equal((await crm.detail(client,project,false)).tasks[0].state,"Done");
 await directory("remove",worker.id);
 await assert.rejects(c.read(worker,"work"));
 await assert.rejects(crm.file(worker,project,file));
 await assert.rejects(work("reply",project,{body:"Blocked"}));
 assert.equal((await crm.detail(admin,project,true)).project.assignee,null);
 }finally{await db.close()}
});
