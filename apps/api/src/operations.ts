import {BadRequestException,ForbiddenException,ConflictException} from "@nestjs/common";
import {randomUUID,randomBytes} from "node:crypto";
import type {Database,Queryable} from "./database.js";
import type {Account} from "./accounts.js";
import {alertProject} from "./alerts.js";
import {mode} from "./config.js";

function admin(a:Account){
 if(!["owner","admin"].includes(a.platform_role))throw new ForbiddenException();
}
function check(value:unknown):asserts value{
 if(!value)throw new BadRequestException("Check the details and try again.");
}
function entry(v:unknown,max=100){
 check(typeof v==="string"&&v.trim()&&v.length<=max&&!v.includes("\0"));
 return v.trim();
}
function key(v:unknown){
 const id=entry(v);
 check(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id));
 return id;
}
export async function welcome(db:Queryable,id:string){
 await db.query(`INSERT INTO project_alerts(account,label,internal,dedupe,visible,delivery)
 SELECT $1,'Welcome to Dimarak',false,'welcome',true,CASE WHEN EXISTS(SELECT FROM project_sender) THEN 'queued' ELSE 'off' END
 FROM workflow_rules WHERE name='welcome' AND enabled ON CONFLICT DO NOTHING`,[id]);
}

export class Operations{
 constructor(private db:Database){}
 async read(a:Account,area:string,staff:boolean,digest:string,page=1,q=""){
   if(staff)admin(a);
   check(Number.isInteger(page)&&page>0&&page<=100000&&typeof q==="string"&&q.length<=120);
   const args=[staff,a.id,q.trim(),(page-1)*20];
   if(area==="support"){
     const items=await this.db.query(`SELECT e.id,p.title,e.topic,e.status,t.priority,p.revision,p.updated,e.name,
       CASE WHEN $1 THEN p.assignee END AS assignee
       FROM tickets t JOIN website_enquiries e ON e.id=t.enquiry JOIN client_projects p ON p.enquiry=e.id
       WHERE ($1 OR e.planner_account=$2) AND position(lower($3) in lower(concat_ws(' ',e.name,e.topic,p.title,t.priority,e.status,e.id)))>0
       ORDER BY e.status='Closed',t.priority='High' DESC,p.updated DESC,e.id LIMIT 21 OFFSET $4`,args);
     const people=staff?await this.db.query("SELECT id,name FROM accounts WHERE platform_role IN ('owner','admin') OR EXISTS(SELECT FROM company_staff WHERE account=accounts.id AND support) ORDER BY name"):[];
     return {items:items.slice(0,20),more:items.length>20,people};
   }
   if(area==="billing"){
     const plans=await this.db.query(`SELECT s.id,s.enquiry,p.title,e.name,s.state,s.amount::text,s.currency,s.label,s.months,s.next_due::text
       FROM subscriptions s JOIN website_enquiries e ON e.id=s.enquiry JOIN client_projects p ON p.enquiry=e.id
       WHERE ($1 OR (s.client=$2 AND e.planner_account=$2)) AND position(lower($3) in lower(concat_ws(' ',p.title,e.name,s.label,s.state)))>0
       ORDER BY s.state='Cancelled',s.next_due,s.id LIMIT 21 OFFSET $4`,args);
     const items=await this.db.query(`SELECT r.id,r.enquiry,r.amount::text,r.currency,r.state,r.due::text,r.payment_ref,r.paid_at,p.title,e.name
       FROM project_records r JOIN website_enquiries e ON e.id=r.enquiry JOIN client_projects p ON p.enquiry=e.id
       WHERE r.kind='invoice' AND ($1 OR e.planner_account=$2) AND position(lower($3) in lower(concat_ws(' ',p.title,e.name,r.payment_ref,r.state)))>0
       ORDER BY r.state IN ('Due','Checking') DESC,r.created DESC,r.id LIMIT 21 OFFSET $4`,args);
     return {plans:plans.slice(0,20),items:items.slice(0,20),more:items.length>20||plans.length>20};
   }
   if(area==="security"){
     const items=await this.db.query("SELECT public_id AS id,device,created_at AS created,expires_at,digest=$2 AS current_session FROM sessions WHERE account_id=$1 AND expires_at>now() ORDER BY created_at DESC",[a.id,digest]);
     const history=await this.db.query("SELECT created,device FROM signins WHERE account=$1 ORDER BY created DESC LIMIT 20",[a.id]);
     const issuer=process.env.OIDC_ISSUER;
     return {items,history,url:mode==="oidc"&&issuer?.startsWith("https://")?issuer.replace(/\/$/,"")+"/account/":null};
   }
   admin(a);
   if(area==="automation")return {rules:await this.db.query("SELECT name,enabled FROM workflow_rules ORDER BY name")};
   check(area==="analytics");
   const months=await this.db.query(`SELECT to_char(m,'YYYY-MM') AS month,
     (SELECT count(*)::int FROM accounts WHERE created_at>=m AND created_at<m+interval '1 month') AS accounts,
     (SELECT sum(amount)::text FROM project_records WHERE kind='invoice' AND state='Paid' AND currency=$1 AND paid_at>=m AND paid_at<m+interval '1 month') AS paid
     FROM generate_series(date_trunc('month',now())-interval '11 months',date_trunc('month',now()),interval '1 month') m ORDER BY m DESC`,[q||'GHS']);
   const services=await this.db.query(`SELECT e.topic,count(*)::int AS leads,
     count(*) FILTER(WHERE EXISTS(SELECT FROM project_records r WHERE r.enquiry=e.id AND r.kind='quote'))::int AS quotes,
     count(*) FILTER(WHERE EXISTS(SELECT FROM project_records r WHERE r.enquiry=e.id AND r.kind='quote' AND r.state='Approved'))::int AS wins,
     count(*) FILTER(WHERE EXISTS(SELECT FROM project_records r WHERE r.enquiry=e.id AND r.kind='invoice' AND r.state='Paid'))::int AS customers
     FROM website_enquiries e WHERE NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id) GROUP BY e.topic ORDER BY leads DESC`);
   const tickets=await this.db.query(`SELECT topic,count(*)::int AS total,count(*) FILTER(WHERE status='Closed')::int AS closed
     FROM website_enquiries JOIN tickets ON enquiry=id GROUP BY topic ORDER BY total DESC`);
   return {months,services,tickets};
 }
 async write(a:Account,area:string,b:Record<string,unknown>,digest:string){
   return this.db.transaction(async db=>{
    if(area==="security"){
      const target=b.id==="others"?null:key(b.id);
      await db.query("DELETE FROM sessions WHERE account_id=$1 AND digest<>$2 AND ($3::uuid IS NULL OR public_id=$3)",[a.id,digest,target]);
    }else if(area==="automation"){
      admin(a);
      check(typeof b.enabled==="boolean"&&typeof b.name==="string"&&["welcome","kickoff","reminders"].includes(b.name));
      await db.query("UPDATE workflow_rules SET enabled=$2 WHERE name=$1",[b.name,b.enabled]);
    }else if(area==="support"){
      const priority=entry(b.priority);
      check(["Normal","High","Low"].includes(priority));
      if(!b.id){
        await db.query("SELECT id FROM accounts WHERE id=$1 FOR UPDATE",[a.id]);
        if((await db.query("SELECT 1 FROM tickets JOIN website_enquiries ON id=enquiry WHERE planner_account=$1 AND created_at>now()-interval '1 hour' LIMIT 1 OFFSET 9",[a.id])).length)throw new BadRequestException("Please reply to an existing ticket or try again in an hour.");
        const id=randomUUID(),topic=entry(b.topic),body=entry(b.body,3000);
        check(["EmailPad","VPS Launchpad","Billing","Apps","Project","Other"].includes(topic));
        await db.query("INSERT INTO website_enquiries(id,name,email,company,topic,description,planner_account) VALUES($1,$2,$3,'',$4,$5,$6)",[id,a.name,a.email,topic,body,a.id]);
        await db.query("INSERT INTO client_projects(enquiry,title) VALUES($1,$2)",[id,entry(b.title)]);
        await db.query("INSERT INTO tickets VALUES($1,$2)",[id,priority]);
        await db.query("INSERT INTO project_records(id,enquiry,kind,body,creator,author) VALUES(gen_random_uuid(),$1,'message',$2,$3,$4)",[id,body,a.id,a.name]);
        await alertProject(db,id,"New support ticket","staff",a.id);
        return {id};
      }
      admin(a);
      const id=key(b.id),status=entry(b.status),owner=b.assignee?entry(b.assignee):null;
      check(["New","In progress","Closed"].includes(status)&&Number.isInteger(b.revision));
      if(owner)check((await db.query("SELECT id FROM accounts WHERE id=$1 AND (platform_role IN ('admin','owner') OR EXISTS(SELECT FROM company_staff WHERE account=accounts.id AND support))",[owner])).length);
      check((await db.query("UPDATE website_enquiries SET status=$2 WHERE id=$1 AND EXISTS(SELECT FROM tickets WHERE enquiry=$1) RETURNING id",[id,status])).length);
      if(!(await db.query("UPDATE client_projects SET assignee=$2,revision=revision+1,updated=now() WHERE enquiry=$1 AND revision=$3 RETURNING enquiry",[id,owner,b.revision])).length)throw new ConflictException("Ticket changed. Refresh and try again.");
      await db.query("UPDATE tickets SET priority=$2 WHERE enquiry=$1",[id,priority]);
      await alertProject(db,id,"Support update · "+status,"client",a.id);
    }else if(area==="billing"){
      if(b.action==="propose"){
        admin(a);
        const id=key(b.enquiry),months=Number(b.months),currency=entry(b.currency),amount=entry(b.amount,13),date=entry(b.date,10);
        check([1,12].includes(months)&&["GHS","USD","EUR","GBP"].includes(currency)&&/^\d{1,10}(\.\d{1,2})?$/.test(amount)&&Math.round(Number(amount)*100)>0);
        check(/^\d{4}-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().startsWith(date)&&date>=new Date().toISOString().slice(0,10));
        await db.query("INSERT INTO client_projects(enquiry,title) SELECT id,topic FROM website_enquiries WHERE id=$1 ON CONFLICT DO NOTHING",[id]);
        check((await db.query(`INSERT INTO subscriptions(enquiry,client,creator,label,amount,currency,months,start_day,next_due)
           SELECT id,planner_account,$2,$3,$4,$5,$6,$7,$7 FROM website_enquiries WHERE id=$1 AND planner_account IS NOT NULL AND planner_account<>$2 AND NOT EXISTS(SELECT FROM tickets WHERE enquiry=$1) AND EXISTS(SELECT FROM client_projects WHERE enquiry=$1) RETURNING id`,[id,a.id,entry(b.label),Math.round(Number(amount)*100),currency,months,date])).length);
        await alertProject(db,id,"Review a subscription in Billing","client");
      }else{
        const id=key(b.id),accept=b.action==="accept";
        check(accept||b.action==="cancel");
        const [plan]=await db.query(`UPDATE subscriptions s SET state=CASE WHEN $3 THEN 'Active' ELSE 'Cancelled' END,
          accepted=CASE WHEN $3 THEN now() ELSE accepted END,cancelled=CASE WHEN $3 THEN NULL ELSE now() END
          FROM website_enquiries e WHERE e.id=s.enquiry AND s.id=$1 AND
          ((s.client=$2 AND e.planner_account=$2) OR ($4 AND NOT $3)) AND
          (CASE WHEN $3 THEN s.state='Proposed' AND next_due>=current_date ELSE s.state<>'Cancelled' END) RETURNING s.enquiry`,[id,a.id,accept,["owner","admin"].includes(a.platform_role)]);
        if(!plan)throw new ConflictException("Subscription unavailable or expired. Request an updated offer.");
        await alertProject(db,String(plan.enquiry),accept?"Subscription accepted":"Subscription cancelled","both",a.id);
        if(accept)await issue(db,id);
      }
    }else throw new BadRequestException();
    return {ok:true};
   });
 }
 async renew(){
   const plans=await this.db.query("SELECT s.id FROM subscriptions s JOIN website_enquiries e ON e.id=s.enquiry AND e.planner_account=s.client WHERE s.state='Active' AND next_due<=current_date+7 ORDER BY next_due LIMIT 500");
   for(const plan of plans)await this.db.transaction(db=>issue(db,String(plan.id)));
 }
}

async function issue(db:Queryable,id:string){
 const [due]=await db.query(`SELECT s.enquiry FROM subscriptions s JOIN website_enquiries e ON e.id=s.enquiry
   WHERE s.id=$1 AND s.client=e.planner_account AND s.state='Active' AND s.next_due<=current_date+7 FOR UPDATE OF s`,[id]);
 if(!due)return;
 await db.query(`INSERT INTO project_records(id,enquiry,kind,body,state,due,amount,currency,payment_ref,creator,author,subscription)
   SELECT gen_random_uuid(),enquiry,'invoice',label||' · '||next_due::text,'Due',next_due,amount,currency,$2,creator,'Dimarak',id FROM subscriptions WHERE id=$1`,[id,"DMK-"+randomBytes(6).toString("hex").toUpperCase()]);
 await db.query(`UPDATE subscriptions SET next_due=least(
   date_trunc('month',next_due)+make_interval(months=>months)+(extract(day from start_day)::int-1)*interval '1 day',
   date_trunc('month',next_due)+make_interval(months=>months+1)-interval '1 day')::date WHERE id=$1`,[id]);
 await db.query("UPDATE client_projects SET revision=revision+1,updated=now() WHERE enquiry=$1",[due.enquiry]);
 await alertProject(db,String(due.enquiry),"Subscription invoice ready","client");
}
