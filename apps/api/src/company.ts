import {BadRequestException,ForbiddenException,ConflictException} from "@nestjs/common";
import type {Database} from "./database.js";
import type {Account} from "./accounts.js";
import {alertProject,alertTask} from "./alerts.js";

function check(test:unknown):asserts test{
  if(!test)throw new BadRequestException("Check the details and try again.");
}
function value(v:unknown,max=100){
  check(typeof v==="string"&&v.trim()&&v.length<=max&&!v.includes("\0"));
  return v.trim();
}
function admin(a:Account){
  if(!["owner","admin"].includes(a.platform_role))throw new ForbiddenException();
}
function changed(rows:unknown[]){
  if(!rows.length)throw new ConflictException("That assignment changed. Refresh and try again.");
}
function taskState(v:unknown){
  const state=value(v);
  check(["Planned","In progress","Done"].includes(state));
  return state;
}
const projects=` FROM client_projects p JOIN website_enquiries e ON e.id=p.enquiry LEFT JOIN tickets t ON t.enquiry=p.enquiry `;
const visible=`(p.assignee=$1 AND (t.enquiry IS NULL OR $2::boolean))`;

export class Company{
 constructor(private db:Database){}
 async read(a:Account,area:string,q="",page="1",id="",tab="projects"){
   check(typeof q==="string"&&q.length<=254);
   if(area==="crm"){
     admin(a);
     check(typeof page==="string"&&/^[1-9]\d{0,5}$/.test(page)&&typeof id==="string"&&typeof tab==="string");
     const offset=(Number(page)-1)*20;
     const source=` FROM website_enquiries e LEFT JOIN client_projects p ON p.enquiry=e.id
       LEFT JOIN client_profiles f ON f.email=lower(e.email)
       WHERE e.email<>'' AND NOT EXISTS(SELECT 1 FROM tickets t WHERE t.enquiry=e.id)`;
     if(!id){
       const items=await this.db.query(`WITH contacts AS (
         SELECT e.id,e.name,e.company,lower(e.email) AS email,f.contact,coalesce(p.updated,e.created_at) AS updated,
          count(*) OVER w AS projects,count(*) FILTER(WHERE e.status<>'Closed') OVER w AS active,
          bool_or(position(lower($1) in lower(concat_ws(' ',e.name,e.email,e.company,f.contact,p.title,e.topic)))>0) OVER w AS matches,
          row_number() OVER(PARTITION BY lower(e.email) ORDER BY coalesce(p.updated,e.created_at) DESC,e.id) AS pos
          ${source} WINDOW w AS (PARTITION BY lower(e.email)))
         SELECT * FROM contacts WHERE pos=1 AND matches ORDER BY updated DESC,id LIMIT 21 OFFSET $2`,[q.trim(),offset]);
       return {items:items.slice(0,20),more:items.length>20};
     }
     check(/^[a-f0-9-]{36}$/i.test(id)&&["projects","payments","messages"].includes(tab));
     const [profile]=await this.db.query(`SELECT e.id,e.name,e.company,e.email,f.contact,f.notes,coalesce(f.revision,0) AS version,
       coalesce(p.revision,0) AS revision ${source} AND e.id::text=$1`,[id]);
     check(profile);
     const related=" FROM website_enquiries e LEFT JOIN client_projects p ON p.enquiry=e.id WHERE lower(e.email)=lower($1)";
     const records=" FROM project_records r JOIN website_enquiries e ON e.id=r.enquiry LEFT JOIN client_projects p ON p.enquiry=e.id WHERE lower(e.email)=lower($1)";
     const balances=await this.db.query(`SELECT r.currency,
       coalesce(sum(r.amount) FILTER(WHERE r.state='Paid'),0)::text AS paid,
       coalesce(sum(r.amount) FILTER(WHERE r.state IN ('Due','Checking')),0)::text AS due
       ${records} AND r.kind='invoice' AND r.state<>'Void' GROUP BY r.currency ORDER BY r.currency`,[profile.email]);
     const items=await this.db.query((tab==="projects"?
       `SELECT e.id,e.id AS enquiry,coalesce(p.title,e.topic) AS title,e.status AS state,coalesce(p.updated,e.created_at) AS stamp
        ${related} AND NOT EXISTS(SELECT 1 FROM tickets t WHERE t.enquiry=e.id)`:
       `SELECT r.id,r.enquiry,coalesce(p.title,e.topic) AS title,r.created AS stamp,r.author,r.body,r.state,r.payment_ref,r.amount::text AS amount,r.currency
        ${records} AND r.kind='${tab==="payments"?"invoice":"message"}'`)+
       " ORDER BY stamp DESC,id LIMIT 21 OFFSET $2",[profile.email,offset]);
     return {profile,balances,items:items.slice(0,20),more:items.length>20};
   }
   if(area==="clients"){
     const items=await this.db.query(`SELECT e.id,coalesce(p.title,e.topic) AS title,e.status,coalesce(p.updated,e.created_at) AS updated
      FROM website_enquiries e LEFT JOIN client_projects p ON p.enquiry=e.id WHERE e.planner_account=$1
      AND NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id) ORDER BY updated DESC LIMIT 5`,[a.id]);
     const [counts]=await this.db.query(`SELECT
       count(*) FILTER(WHERE status<>'Closed' AND NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id))::int AS active,
       count(*) FILTER(WHERE status<>'Closed' AND EXISTS(SELECT FROM tickets WHERE enquiry=e.id))::int AS tickets,
       (SELECT count(*)::int FROM project_records r JOIN website_enquiries c ON c.id=r.enquiry WHERE c.planner_account=$1 AND r.kind='invoice' AND r.state='Due') AS due,
       (SELECT count(*)::int FROM project_records r JOIN website_enquiries c ON c.id=r.enquiry WHERE c.planner_account=$1 AND ((r.kind='quote' AND r.state='Pending' AND (r.due IS NULL OR r.due>=current_date)) OR (r.kind='milestone' AND r.state='Review'))) AS review
      FROM website_enquiries e WHERE planner_account=$1`,[a.id]);
     return {items,counts};
   }
   if(area==="directory"){
     admin(a);
     const members=await this.db.query("SELECT s.*,a.name,a.email FROM company_staff s JOIN accounts a ON a.id=s.account ORDER BY s.department,a.name");
     const matches=q.trim()?await this.db.query("SELECT id,name,email,issuer FROM accounts WHERE lower(email)=lower($1) ORDER BY created_at",[q.trim()]):[];
     const tasks=await this.db.query(`SELECT t.id,t.title,t.due::text,t.state,t.assignee,a.name FROM company_tasks t JOIN accounts a ON a.id=t.assignee
       WHERE t.state<>'Done' OR t.updated>now()-interval '30 days' ORDER BY t.state='Done',t.due`);
     return {members,matches,tasks};
   }
   const [staff]=await this.db.query("SELECT department,job,support FROM company_staff WHERE account=$1",[a.id]);
   if(!staff)throw new ForbiddenException("Staff access required. Ask a Dimarak administrator to add your account.");
   const args=[a.id,staff.support];
   if(area==="thread"){
     const [project]=await this.db.query("SELECT e.id,e.status,p.title,e.topic,e.description,t.priority"+projects+" WHERE "+visible+" AND e.id::text=$3",[...args,q]);
     if(!project)throw new ForbiddenException();
     const messages=await this.db.query("SELECT r.id,r.author,r.body,r.created,r.kind FROM project_records r JOIN client_projects p ON p.enquiry=r.enquiry LEFT JOIN tickets t ON t.enquiry=p.enquiry WHERE "+visible+" AND r.enquiry=$3 AND r.kind IN ('message','file') ORDER BY r.created",[...args,q]);
     return {project,messages};
   }
   check(area==="work");
   const tasks=await this.db.query(`SELECT id,title,details,due::text,state,'Internal' AS source FROM company_tasks WHERE assignee=$1
     UNION ALL SELECT t.id,t.title,p.title,t.due::text,t.state,'Project' FROM project_tasks t JOIN client_projects p ON t.enquiry=p.enquiry WHERE t.assignee=$1 ORDER BY due`,[a.id]);
   const items=await this.db.query("SELECT e.id,e.status,p.title,e.topic,p.updated,t.priority"+projects+" WHERE "+visible+" ORDER BY p.updated DESC",args);
   const queue=staff.support?await this.db.query(`SELECT e.id,e.topic,t.priority,e.created_at FROM tickets t JOIN website_enquiries e ON e.id=t.enquiry JOIN client_projects p ON p.enquiry=e.id
      WHERE p.assignee IS NULL AND e.status<>'Closed' AND e.planner_account IS DISTINCT FROM $1 ORDER BY t.priority='High' DESC,e.created_at LIMIT 100`,[a.id]):[];
   return {staff,tasks,items,queue};
 }
 async change(a:Account,area:string,b:Record<string,unknown>){
  return this.db.transaction(async db=>{
   const action=value(b.action),id=value(b.id);
   if(area==="directory"){
     admin(a);
     check((await db.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE",[id])).length);
     const [previous]=await db.query("SELECT support FROM company_staff WHERE account=$1 FOR UPDATE",[id]);
     if(action==="member"||action==="remove"){
       if(action==="member"){
         check(typeof b.support==="boolean");
         await db.query(`INSERT INTO company_staff(account,department,job,support) VALUES($1,$2,$3,$4)
           ON CONFLICT(account) DO UPDATE SET department=excluded.department,job=excluded.job,support=excluded.support`,[id,value(b.department,70),value(b.job,80),b.support]);
       }else{
         check(previous);
         await db.query("DELETE FROM company_staff WHERE account=$1",[id]);
         await db.query("UPDATE project_tasks SET assignee=NULL WHERE assignee=$1",[id]);
       }
       if(action==="remove"||previous?.support&&!b.support)
         await db.query("UPDATE client_projects p SET assignee=NULL,revision=revision+1,updated=now() WHERE assignee=$1 AND ($2 OR EXISTS(SELECT FROM tickets t WHERE t.enquiry=p.enquiry))",[id,action==="remove"]);
       await db.query("INSERT INTO platform_audit(actor_id,target_id,action) VALUES($1,$2,$3)",[a.id,id,action==="remove"?"Staff access removed":b.support?"Staff access with support":"Staff access without support"]);
     }else if(action==="task"){
       check(previous);
       const due=value(b.due,10);
       check(/^\d{4}-\d\d-\d\d$/.test(due)&&Number.isFinite(Date.parse(due))&&new Date(due).toISOString().startsWith(due));
       const [newTask]=await db.query("INSERT INTO company_tasks(assignee,creator,title,details,due) VALUES($1,$2,$3,$4,$5) RETURNING id",[id,a.id,value(b.title,180),b.details?value(b.details,2000):"",due]);
       await alertTask(db,id,String(newTask.id));
     }else if(action==="reassign"){
       check(previous);
       changed(await db.query("UPDATE company_tasks SET assignee=$1,updated=now() WHERE id::text=$2 RETURNING id",[id,value(b.task)]));
       await alertTask(db,id,value(b.task));
     }else throw new BadRequestException();
     return {ok:true};
   }
   check(area==="work");
   const [staff]=await db.query("SELECT support FROM company_staff WHERE account=$1 FOR SHARE",[a.id]);
   if(!staff)throw new ForbiddenException();
   if(action==="internal"){
     changed(await db.query("UPDATE company_tasks SET state=$3,updated=now() WHERE id::text=$1 AND assignee=$2 RETURNING id",[id,a.id,taskState(b.state)]));
     return {ok:true};
   }
   const [item]=await db.query("SELECT e.id,e.status,p.assignee,t.priority,e.planner_account"+projects+
     (action==="progress"?" JOIN project_tasks x ON x.enquiry=e.id WHERE x.id::text=$1 AND x.assignee=$2":" WHERE e.id::text=$1 AND $2::text IS NOT NULL")+" FOR UPDATE OF e,p",[id,a.id]);
   if(!item)throw new ForbiddenException();
   const project=String(item.id);
   if(action==="progress"){
     changed(await db.query("UPDATE project_tasks SET state=$3 WHERE id::text=$1 AND assignee=$2 RETURNING id",[id,a.id,taskState(b.state)]));
     await alertProject(db,project,"Task progress updated","both",a.id);
   }else if(action==="claim"){
     if(!item.priority||!staff.support||item.planner_account===a.id)throw new ForbiddenException();
     if(item.assignee||item.status==="Closed")throw new ConflictException("Ticket already taken or closed.");
     await db.query("UPDATE client_projects SET assignee=$1 WHERE enquiry=$2",[a.id,project]);
     await db.query("UPDATE website_enquiries SET status='In progress' WHERE id=$1",[project]);
   }else{
     if(item.assignee!==a.id||item.priority&&!staff.support)throw new ForbiddenException();
     if(action==="reply"){
       await db.query("INSERT INTO project_records(id,enquiry,kind,body,creator,author) VALUES(gen_random_uuid(),$1,'message',$2,$3,$4)",[project,value(b.body,3000),a.id,"Dimarak · "+a.name]);
       await alertProject(db,project,item.priority?"New support reply":"New project message","client",a.id);
     }else{
       check(item.priority&&(action==="close"||action==="reopen"));
       await db.query("UPDATE website_enquiries SET status=$2 WHERE id=$1",[project,action==="close"?"Closed":"In progress"]);
       await alertProject(db,project,action==="close"?"Support ticket closed":"Support ticket reopened","client",a.id);
     }
   }
   await db.query("UPDATE client_projects SET updated=now(),revision=revision+1 WHERE enquiry=$1",[project]);
   return {ok:true};
  });
 }
}
