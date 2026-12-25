import {BadRequestException, ForbiddenException} from "@nestjs/common";
import {randomUUID} from "node:crypto";
import type {Database,Queryable} from "./database.js";
import type {Account} from "./accounts.js";
import {origin} from "./config.js";
import {seal,open} from "./credentials.js";

export async function alertProject(db:Queryable,id:string,label:string,audience:"staff"|"client"|"both",exclude:string|null=null,key:string=randomUUID()){
  await db.query(`INSERT INTO project_alerts(account,enquiry,internal,label,dedupe,visible,delivery)
    SELECT a.id,e.id,($3='staff' OR e.planner_account IS DISTINCT FROM a.id),$2,$5,coalesce(p.inbox,true),
    CASE WHEN coalesce(p.email,true) AND EXISTS(SELECT FROM project_sender) THEN 'queued' ELSE 'off' END
    FROM website_enquiries e CROSS JOIN accounts a LEFT JOIN project_preferences p ON p.account=a.id
    WHERE e.id=$1 AND a.id IS DISTINCT FROM $4 AND
    (($3<>'client' AND a.platform_role IN ('owner','admin')) OR ($3<>'staff' AND e.planner_account=a.id))
    AND (coalesce(p.inbox,true) OR coalesce(p.email,true))
    ON CONFLICT(account,dedupe) DO NOTHING`,[id,label,audience,exclude,key]);
}
// Internal task alerts stay in the staff portal and disappear when access changes.
export async function alertTask(db:Queryable,account:string,task:string){
  await db.query(`INSERT INTO project_alerts(account,label,internal,dedupe,visible,delivery)
    SELECT s.account,$2,true,$3,true,'off' FROM company_staff s
    LEFT JOIN project_preferences p ON p.account=s.account
    WHERE s.account=$1 AND coalesce(p.inbox,true) ON CONFLICT(account,dedupe) DO NOTHING`,
    [account,"Task assigned","work:"+task+":"+randomUUID()]);
}
const work="(n.internal AND n.enquiry IS NULL AND n.dedupe LIKE 'work:%')";
const allowed=`((${work} AND EXISTS(SELECT 1 FROM company_staff s WHERE s.account=a.id)
   AND (ct.id IS NOT NULL OR pt.id IS NOT NULL))
 OR (n.internal AND n.enquiry IS NOT NULL AND a.platform_role IN ('admin','owner'))
 OR (NOT n.internal AND (n.enquiry IS NULL OR e.planner_account=a.id)))`;
const joins=` FROM project_alerts n JOIN accounts a ON a.id=n.account LEFT JOIN website_enquiries e ON e.id=n.enquiry
 LEFT JOIN company_tasks ct ON ${work} AND ct.assignee=a.id AND ct.id::text=split_part(n.dedupe,':',2) AND ct.state<>'Done'
 LEFT JOIN project_tasks pt ON ${work} AND pt.assignee=a.id AND pt.id::text=split_part(n.dedupe,':',2) AND pt.state<>'Done' `;
export async function unreadAlerts(db:Queryable,id:string){
 const [row]=await db.query(`SELECT count(*)::int AS count ${joins} WHERE n.account=$1 AND n.visible AND NOT n.seen AND ${allowed}`,[id]);
 return Number(row.count);
}
export class Alerts {
  constructor(private db:Database){}
  async list(actor:Account){
    const [prefs]=await this.db.query("SELECT email,inbox FROM project_preferences WHERE account=$1",[actor.id]);
    const items=await this.db.query(`SELECT n.id,n.label,n.enquiry,n.internal,n.seen,n.created,${work} AS task,coalesce(ct.title,pt.title,c.title,e.topic,'Getting started') AS title,
      count(*) FILTER(WHERE NOT n.seen) OVER()::int AS unread ${joins}
      LEFT JOIN client_projects c ON c.enquiry=e.id WHERE n.account=$1 AND n.visible AND ${allowed}
      ORDER BY n.seen,n.created DESC,n.id DESC LIMIT 50`,[actor.id]);
    const [sender]=await this.db.query("SELECT sender FROM project_sender");
    const [stats]=actor.platform_role==="owner"?await this.db.query("SELECT count(*) FILTER (WHERE delivery='failed') AS failed,count(*) FILTER (WHERE delivery='queued') AS pending FROM project_alerts"):[];
    return {items,unread:items[0]?.unread||0,prefs:prefs||{inbox:true,email:true},ready:!!sender,
      setup:stats?{...stats,sender:sender?.sender||""}:undefined};
  }
  async change(actor:Account,b:Record<string,unknown>){
    if(b.action==="read"){
      if(b.id!==undefined&&typeof b.id!=="string")throw new BadRequestException();
      await this.db.query("UPDATE project_alerts SET seen=true WHERE account=$1 AND ($2::text IS NULL OR id::text=$2)",[actor.id,b.id??null]);
    }else if(b.action==="preferences"&&typeof b.email==="boolean"&&typeof b.inbox==="boolean"){
      await this.db.query("INSERT INTO project_preferences VALUES($1,$2,$3) ON CONFLICT(account) DO UPDATE SET inbox=$2,email=$3",[actor.id,b.inbox,b.email]);
      if(!b.email)await this.db.query("UPDATE project_alerts SET delivery='off' WHERE account=$1 AND delivery='queued'",[actor.id]);
    }else{
      if(actor.platform_role!=="owner")throw new ForbiddenException();
      if(b.action==="connect"){
        if(typeof b.sender!=="string"||!/^[-a-zA-Z0-9._+]+@dimarak\.com$/i.test(b.sender)||typeof b.key!=="string"||!/^ep_[\w-]{43}$/.test(b.key))throw new BadRequestException("Use a verified dimarak.com sender and EmailPad API key.");
        await this.db.query("INSERT INTO project_sender(sender,secret) VALUES($1,$2) ON CONFLICT(singleton) DO UPDATE SET sender=$1,secret=$2,updated=now()",[b.sender,seal(b.key,"alerts/emailpad/v1")]);
      }else if(b.action==="disconnect"){
        await this.db.transaction(async db=>{
          await db.query("DELETE FROM project_sender");
          await db.query("UPDATE project_alerts SET delivery='off' WHERE delivery='queued'");
        });
      }else throw new BadRequestException();
    }
    return this.list(actor);
  }
  async reminders(){
    if(!(await this.db.query("SELECT 1 FROM workflow_rules WHERE name='reminders' AND enabled")).length)return;
    await this.db.query(`INSERT INTO project_alerts(account,label,internal,dedupe,visible,delivery)
      SELECT t.assignee,'Task due today',true,'work:'||t.id||':due',true,'off'
      FROM (SELECT id,assignee FROM company_tasks WHERE due=current_date AND state<>'Done'
        UNION ALL SELECT id,assignee FROM project_tasks WHERE due=current_date AND state<>'Done') t
      JOIN company_staff s ON s.account=t.assignee LEFT JOIN project_preferences p ON p.account=t.assignee
      WHERE coalesce(p.inbox,true) ON CONFLICT(account,dedupe) DO NOTHING`);
    const due=await this.db.query(`SELECT enquiry,'Follow-up due' AS label,'staff' AS audience,'follow:'||enquiry||':'||followup AS key
      FROM client_projects JOIN website_enquiries ON enquiry=id WHERE followup<=current_date AND status<>'Closed'
      UNION ALL SELECT enquiry,CASE WHEN due=current_date THEN 'Invoice due today' ELSE 'Invoice overdue' END,'both','invoice:'||id||':'||(current_date-due)
      FROM project_records WHERE state='Due' AND kind='invoice' AND current_date-due IN (0,3,7)
      UNION ALL SELECT enquiry,'Task due','staff','task:'||id FROM project_tasks WHERE due=current_date AND state<>'Done'`);
    for(const d of due)await alertProject(this.db,String(d.enquiry),String(d.label),d.audience==="both"?"both":"staff",null,String(d.key));
  }
  async deliver(){
    const [config]=await this.db.query("SELECT sender,secret FROM project_sender");
    if(!config)return;
    const key=open(String(config.secret),"alerts/emailpad/v1");
    const batch=await this.db.query(`UPDATE project_alerts SET retry=now()+interval '5 minutes',attempts=attempts+1
      WHERE id IN (SELECT n.id ${joins} LEFT JOIN project_preferences p ON p.account=n.account
      WHERE ${allowed} AND coalesce(p.email,true) AND n.delivery='queued' AND n.retry<=now() ORDER BY n.created LIMIT 10 FOR UPDATE OF n SKIP LOCKED)
      RETURNING id,account,label,internal,enquiry,attempts`);
    await Promise.all(batch.map(async n=>{
      const [a]=await this.db.query("SELECT email FROM accounts WHERE id=$1",[n.account]);
      const url=n.label==="Review a subscription in Billing"?origin+"/client#billing":!n.enquiry?origin+"/#overview":origin+(n.internal?"/admin":"/client")+"?project="+n.enquiry+"#projects";
      let delivery=Number(n.attempts)>=4?"failed":"queued";
      try{
        const reply=await fetch("https://emailpad.dimarak.com/v1/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
          headers:{"Content-Type":"application/json",Authorization:"Bearer "+key,"Idempotency-Key":"project-"+n.id},
          body:JSON.stringify({from:config.sender,to:a.email,subject:"Dimarak · "+n.label,text:!n.enquiry?"Welcome to Dimarak! Explore your apps or open the client portal to plan a project.\n\n"+url:n.label+"\n\nOpen the secure project workspace:\n"+url+"\n\nManage alerts in My projects."})});
        if(reply.ok){
          const body=await reply.json().catch(()=>null);
          if(body?.id&&body?.status!=="failed")delivery="submitted";
        }
      }catch{/* Retry with the same EmailPad idempotency key. */}
      await this.db.query("UPDATE project_alerts SET delivery=$2 WHERE id=$1 AND delivery='queued'",[n.id,delivery]);
    }));
  }
}
