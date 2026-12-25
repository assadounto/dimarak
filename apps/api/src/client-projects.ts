import {lanes} from "./business.js";
import {alertProject,alertTask} from "./alerts.js";
import {Paystack} from "./paystack.js";
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import type { Account } from "./accounts.js";
import type { Database,Queryable } from "./database.js";

const staffRole=(actor:Account)=>["admin","owner"].includes(actor.platform_role);
const digest=(code:string)=>createHash("sha256").update(code).digest("hex");
const valid=(id:unknown)=>typeof id==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
function text(value:unknown,max:number,min=1){
  if(typeof value!=="string"||value.trim().length<min||value.length>max||value.includes("\0"))
    throw new BadRequestException("Check the required fields and length.");
  return value.trim();
}
function date(value:unknown){
  if(!value)return null;
  const day=text(value,10);
  if(!/^\d{4}-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day)
    throw new BadRequestException("Choose a valid date.");
  return day;
}
function requireStaff(actor:Account){
  if(!staffRole(actor))throw new ForbiddenException("Administrator access required.");
}
const base=` FROM website_enquiries e LEFT JOIN client_projects p ON p.enquiry=e.id `;
const fields=`EXISTS(SELECT FROM tickets WHERE enquiry=e.id) AS ticket,e.id,e.name,e.company,e.topic,e.status,e.created_at,coalesce(p.title,e.topic) AS title,
  coalesce(p.revision,0) AS revision,coalesce(p.updated,e.created_at) AS updated,
  (e.planner_account IS NOT NULL) AS connected`;
const privateFields=`,e.planner_account AS client_id,e.email,p.assignee,p.followup::text AS followup,
  (p.followup<=current_date AND e.status<>'Closed') AS overdue`;
const stage=`CASE WHEN e.status='Closed' THEN 'Closed'
  WHEN EXISTS(SELECT 1 FROM project_records r WHERE r.enquiry=e.id AND r.kind='quote' AND state='Approved') THEN 'Approved'
  WHEN EXISTS(SELECT 1 FROM project_records r WHERE r.enquiry=e.id AND r.kind='quote' AND state='Pending') THEN 'Quoted'
  ELSE e.status END`;
async function access(db:Queryable,actor:Account,id:string,staff:boolean,lock=false){
  if(staff)requireStaff(actor);
  if(!valid(id))throw new NotFoundException();
  const [row]=await db.query("SELECT "+fields+",e.description,"+stage+" AS stage"+(staff?privateFields:"")+base+
    " WHERE e.id=$1 AND ($2::boolean OR e.planner_account=$3)"+(lock?" FOR UPDATE OF e":""),[id,staff,actor.id]);
  if(!row)throw new NotFoundException("Project unavailable.");
  return row;
}
export class ClientProjects {
  readonly paystack:Paystack;
  constructor(private readonly db:Database){this.paystack=new Paystack(db)}
  async configure(actor:Account,b:Record<string,unknown>){
    if(actor.platform_role!=="owner")throw new ForbiddenException("Only the platform owner can change payment methods.");
    const kind=text(b.kind,30),label=text(b.label,64),recipient=text(b.recipient,80),destination=text(b.destination,200),currency=text(b.currency,3);
    if(!["Paystack","Bank transfer","MoMo","Other"].includes(kind)||!["GHS","USD","EUR","GBP"].includes(currency)||typeof b.enabled!=="boolean")throw new BadRequestException();
    if(b.enabled&&(!recipient||!destination))throw new BadRequestException("Enter the registered recipient and destination before enabling.");
    if(destination&&kind==="Paystack"&&!/^https:\/\/paystack\.com\/pay\/[a-zA-Z0-9_-]+\/?$/.test(destination))
      throw new BadRequestException("Use a Paystack payment page starting with https://paystack.com/pay/.");
    if(destination&&kind!=="Paystack"&&!/^[+a-zA-Z0-9 -]{5,64}$/.test(destination))throw new BadRequestException("Enter an account or mobile number.");
    if(b.id&&!valid(b.id))throw new BadRequestException();
    const id=b.id||randomUUID();
    if(b.id){
      const rows=await this.db.query("UPDATE client_payment_methods SET enabled=$2,updated_by=$3,updated=now() WHERE id=$1 RETURNING id",[id,b.enabled,actor.id]);
      if(!rows.length)throw new NotFoundException();
    }else{
      await this.db.query("INSERT INTO client_payment_methods(id,kind,label,recipient,destination,currency,enabled,updated_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[id,kind,label,recipient,destination,currency,b.enabled,actor.id]);
    }
    return {id};
  }
  async list(actor:Account,staff:boolean,q="",page="1",filter="All"){
    if(staff)requireStaff(actor);
    if(typeof q!=="string"||q.length>120||typeof page!=="string"||!/^[1-9]\d{0,5}$/.test(page)||
      !["All","New","In progress","Quoted","Approved","Closed",...(staff?["Due","Mine","Checking"]:[])].includes(filter))
      throw new BadRequestException("Invalid project filters.");
    const items=await this.db.query(`SELECT ${fields},${stage} AS stage ${staff?privateFields:""},
      (SELECT count(*)::int FROM project_records WHERE enquiry=e.id AND kind='milestone') AS total,
      (SELECT count(*)::int FROM project_records WHERE enquiry=e.id AND kind='milestone' AND state='Approved') AS done
      ${base} WHERE NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id) AND ($1::boolean OR e.planner_account=$2)
      AND (position(lower($3) in lower(concat_ws(' ',e.topic,p.title,e.id::text${staff?",e.name,e.company,e.email":""}))) > 0 OR EXISTS (SELECT 1 FROM project_records x WHERE x.enquiry=e.id AND x.kind='invoice' AND lower(x.payment_ref)=lower($3)))
      AND ($4='All' OR $4=(${stage}) OR ($4='Due' AND p.followup<=current_date AND e.status<>'Closed') OR ($4='Mine' AND p.assignee=$2) OR ($4='Checking' AND EXISTS(SELECT 1 FROM project_records rr WHERE rr.enquiry=e.id AND rr.kind='invoice' AND rr.state='Checking')))
      ORDER BY updated DESC,e.id LIMIT 21 OFFSET $5`,[staff,actor.id,q.trim(),filter,(Number(page)-1)*20]);
    if(!staff)return {items:items.slice(0,20),more:items.length>20};
    const [metrics]=await this.db.query(`SELECT count(*)::int AS leads,
      count(*) FILTER(WHERE EXISTS(SELECT 1 FROM project_records r WHERE r.enquiry=e.id AND kind='quote' AND state='Approved'))::int AS won,
      count(*) FILTER(WHERE p.followup<=current_date AND e.status<>'Closed')::int AS due ${base} WHERE NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id)`);
    const payments=await this.db.query("SELECT currency,sum(amount)::text AS amount FROM project_records WHERE kind='invoice' AND state='Paid' GROUP BY currency ORDER BY currency");
    const methods=actor.platform_role==="owner"?await this.db.query("SELECT id,kind,label,recipient,destination,currency,enabled FROM client_payment_methods ORDER BY updated DESC"):[];
    return {items:items.slice(0,20),more:items.length>20,metrics,payments,methods,checkout:await this.paystack.configuration(true),owner:actor.platform_role==="owner"};
  }

  async detail(actor:Account,id:string,staff:boolean){
    const project=await access(this.db,actor,id,staff);
    const records=await this.db.query(`SELECT subscription,id,kind,body,state,author,created,due::text AS due,amount::text AS amount,currency,
      (SELECT ref FROM checkout_attempts a WHERE a.invoice=project_records.id AND a.state='open') AS checkout_ref,payment_ref,method,reported,paid_at ${staff?",receipt":""}
      FROM project_records WHERE enquiry=$1 AND ($2::boolean OR kind<>'note') ORDER BY created,id`,[id,staff]);
    const methods=await this.db.query("SELECT id,kind,label,recipient,destination,currency,enabled FROM client_payment_methods WHERE (enabled AND currency IN (SELECT currency FROM project_records WHERE enquiry=$1 AND kind='invoice' AND state='Due')) OR id::text IN (SELECT method FROM project_records WHERE enquiry=$1) ORDER BY kind,label",[id]);
    const tasks=await this.db.query(`SELECT t.id,t.title,t.due::text AS due,t.state,a.name AS manager ${staff?",t.assignee":""}
      FROM project_tasks t LEFT JOIN accounts a ON a.id=t.assignee WHERE t.enquiry=$1 ORDER BY t.due,t.created`,[id]);
    if(!staff)return {project,records,methods,tasks,checkout:await this.paystack.configuration(false)};
    const people=await this.db.query("SELECT id,name FROM accounts WHERE platform_role IN ('admin','owner') OR EXISTS(SELECT FROM company_staff WHERE account=accounts.id) ORDER BY name");
    const history=await this.db.query(`SELECT id,topic,status,created_at FROM website_enquiries WHERE id<>$1 AND
      (lower(email)=lower($2) OR planner_account=(SELECT planner_account FROM website_enquiries WHERE id=$1)) ORDER BY created_at DESC LIMIT 15`,[id,project.email]);
    const [profile]=await this.db.query("SELECT contact,notes,revision FROM client_profiles WHERE email=lower($1)",[project.email]);
    const balances=await this.db.query(`SELECT currency,coalesce(sum(amount) FILTER(WHERE state='Paid'),0)::text AS received,
      coalesce(sum(amount) FILTER(WHERE state IN ('Due','Checking')),0)::text AS remaining FROM project_records r JOIN website_enquiries e ON r.enquiry=e.id
      WHERE lower(e.email)=lower($1) AND kind='invoice' AND state<>'Void' GROUP BY currency`,[project.email]);
    return {project,records,people,history,methods,tasks,profile,balances};
  }

  async claim(actor:Account,code:unknown){
    return this.db.transaction(async db=>{
    const [row]=await db.query(`UPDATE website_enquiries e SET planner_account=$1 FROM client_projects p
      WHERE p.enquiry=e.id AND e.planner_account IS NULL AND lower(e.email)=lower($2)
      AND p.invitation=$3 AND p.expires>now() RETURNING e.id`,[actor.id,actor.email,digest(text(code,100))]);
    if(!row)throw new BadRequestException("Check the code and sign in with the email on your enquiry.");
    await db.query("UPDATE client_projects SET invitation=NULL,expires=NULL,revision=revision+1,updated=now() WHERE enquiry=$1",[row.id]);
    return row;
    });
  }

  async file(actor:Account,id:string,file:string){
    if(!valid(file)||!valid(id))throw new NotFoundException();
    const [row]=await this.db.query<{body:string;content:Uint8Array}>(`SELECT r.body,f.content FROM project_records r JOIN project_files f ON f.record=r.id
      JOIN website_enquiries e ON e.id=r.enquiry JOIN client_projects p ON p.enquiry=e.id
      LEFT JOIN company_staff s ON s.account=$3 LEFT JOIN tickets t ON t.enquiry=e.id
      WHERE r.id=$1 AND r.enquiry=$2 AND r.kind='file' AND
        ($4 OR e.planner_account=$3 OR (p.assignee=s.account AND (t.enquiry IS NULL OR s.support)))`,[file,id,actor.id,staffRole(actor)]);
    if(!row)throw new NotFoundException();
    return row;
  }

  async change(actor:Account,id:string,b:Record<string,unknown>,upload?:{originalname:string;buffer:Buffer}){
    const staff=b.staff===true;
    return this.db.transaction(async db=>{
      const p=await access(db,actor,id,staff,true);
      const mismatch=()=>new ConflictException("The project changed. Refresh and check the latest version.");
      if(p.revision!==b.revision)throw mismatch();
      await db.query("INSERT INTO client_projects(enquiry,title) VALUES($1,$2) ON CONFLICT DO NOTHING",[id,p.title]);
      const [lock]=await db.query("UPDATE client_projects SET revision=revision+1,updated=now() WHERE enquiry=$1 AND revision=$2 RETURNING revision",[id,b.revision]);
      if(!lock)throw mismatch();
      const record=async(kind:string,body:string,state="",due:string|null=null,amount:number|null=null,currency:string|null=null,paymentRef:string|null=null)=>{
        const key=randomUUID();
        await db.query(`INSERT INTO project_records(id,enquiry,kind,body,state,due,amount,currency,payment_ref,creator,author)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,[key,id,kind,body,state,due,amount,currency,paymentRef,actor.id,staff?"Dimarak · "+actor.name:"Client · "+actor.name]);
        return key;
      };
      const action=b.action;
      if(p.ticket&&!["message","file","note"].includes(String(action)))throw new BadRequestException("Use Support to update this ticket.");
      if(!staff&&!["message","file","approve","changes","report"].includes(String(action)))throw new ForbiddenException();
      if(staff&&["approve","changes","report"].includes(String(action)))throw new ForbiddenException();
      if(action==="move"){
        if(typeof b.lane!=="string"||!lanes.includes(b.lane))throw new BadRequestException();
        await db.query("UPDATE client_projects SET pipeline=$2 WHERE enquiry=$1",[id,b.lane]);
        await record("note","Sales stage changed to "+b.lane);
      }else if(action==="profile"){
        const contact=text(b.contact,160,0),notes=text(b.notes,2000,0);
        const [saved]=b.profileRevision===0?
          await db.query("INSERT INTO client_profiles(email,contact,notes,updated_by) VALUES(lower($1),$2,$3,$4) ON CONFLICT DO NOTHING RETURNING email",[p.email,contact,notes,actor.id]):
          await db.query("UPDATE client_profiles SET contact=$2,notes=$3,updated_by=$4,updated=now(),revision=revision+1 WHERE email=lower($1) AND revision=$5 RETURNING email",[p.email,contact,notes,actor.id,b.profileRevision]);
        if(!saved)throw mismatch();
        await record("note","Client profile updated.");
      }else if(action==="task"){
        const title=text(b.title,200),due=date(b.due),manager=b.assignee?text(b.assignee,100):null;
        if(!due||manager&&!(await db.query("SELECT id FROM accounts WHERE id=$1 AND (platform_role IN ('owner','admin') OR EXISTS(SELECT FROM company_staff WHERE account=accounts.id))",[manager])).length)throw new BadRequestException("Check the deadline and assignee.");
        const taskId=randomUUID();
        await db.query("INSERT INTO project_tasks(id,enquiry,title,due,state,assignee) VALUES($1,$2,$3,$4,'Planned',$5)",[taskId,id,title,due,manager]);
        if(manager)await alertTask(db,manager,taskId);
        await record("event","Task added · "+title+" · Due "+due);
      }else if(action==="progress"){
        if(!valid(b.record)||typeof b.state!=="string"||!["Planned","In progress","Done"].includes(b.state))throw new BadRequestException();
        const [task]=await db.query("UPDATE project_tasks SET state=$3 WHERE id=$1 AND enquiry=$2 RETURNING title",[b.record,id,b.state]);
        if(!task)throw new NotFoundException();
        await record("event",task.title+" · "+b.state);
      }else if(action==="manage"){
        const title=text(b.title,100),followup=date(b.followup),assignee=b.assignee?text(b.assignee,100):null;
        if(assignee&&!(await db.query("SELECT id FROM accounts WHERE id=$1 AND (platform_role IN ('owner','admin') OR EXISTS(SELECT FROM company_staff WHERE account=accounts.id))",[assignee])).length)throw new BadRequestException("Select an active staff member.");
        if(!["New","In progress","Closed"].includes(String(b.status))||typeof b.status!=="string")throw new BadRequestException();
        await db.query("UPDATE client_projects SET title=$2,assignee=$3,followup=$4 WHERE enquiry=$1",[id,title,assignee,followup]);
        await db.query("UPDATE website_enquiries SET status=$2 WHERE id=$1",[id,b.status]);
        if(p.status!==b.status)await record("event","Status changed to "+b.status);
        if(p.assignee!==assignee||p.followup!==followup)await record("note","Assignment or follow-up updated.");
      }else if(action==="invite"&&!p.connected){
        const code=randomBytes(18).toString("base64url");
        await db.query("UPDATE client_projects SET invitation=$2,expires=now()+interval '7 days' WHERE enquiry=$1",[id,digest(code)]);
        return {code};
      }else if(action==="message"||action==="note"){
        await record(action,text(b.body,3000));
      }else if(action==="file"&&upload){
        const data=upload.buffer;
        const filename=upload.originalname.replace(/[^a-zA-Z0-9._ -]/g,"_").slice(-100);
        const ext=filename.split(".").at(-1)?.toLowerCase();
        if(!data.length||data.length>5242880||!((ext==="pdf"&&data.subarray(0,5).toString()==="%PDF-")||
           (ext==="png"&&data.subarray(0,8).toString("hex")==="89504e470d0a1a0a")||
           (["jpg","jpeg"].includes(ext||"")&&data.subarray(0,3).toString("hex")==="ffd8ff")))
          throw new BadRequestException("Choose a PDF, JPG or PNG up to 5 MB.");
        const [space]=await db.query("SELECT coalesce(sum(octet_length(content)),0) AS used FROM project_files JOIN project_records ON record=id WHERE enquiry=$1",[id]);
        if(Number(space.used)+data.length>52428800)throw new BadRequestException("This project has reached 50 MB.");
        const key=await record("file",filename);
        await db.query("INSERT INTO project_files(record,content) VALUES($1,$2)",[key,data]);
      }else if(action==="milestone"){
        await record("milestone",text(b.body,300),"Planned",date(b.due));
      }else if(action==="quote"){
        const raw=text(b.amount,13);
        const amount=Math.round(Number(raw)*100);
        if(!/^\d{1,10}(\.\d{1,2})?$/.test(raw)||!amount||typeof b.currency!=="string"||!["GHS","USD","GBP","EUR"].includes(b.currency))
          throw new BadRequestException("Choose a currency and a positive amount with at most two decimals.");
        const due=date(b.due);
        if(due&&due<new Date().toISOString().slice(0,10))throw new BadRequestException("Choose a future expiry date.");
        if((await db.query("SELECT id FROM project_records WHERE enquiry=$1 AND kind='quote' AND state='Approved'",[id])).length)throw mismatch();
        await db.query("UPDATE project_records SET state='Superseded' WHERE enquiry=$1 AND kind='quote' AND state='Pending'",[id]);
        await db.query("UPDATE client_projects SET pipeline=\'Proposal\' WHERE enquiry=$1",[id]);
        await record("quote",text(b.body,4000),"Pending",due,amount,b.currency);
        await db.query("UPDATE website_enquiries SET status='In progress' WHERE id=$1",[id]);
      }else{
        if(!valid(b.record))throw new BadRequestException("Select a valid project item.");
        const [item]=await db.query("SELECT *,due::text AS deadline FROM project_records WHERE id=$1 AND enquiry=$2 FOR UPDATE",[b.record,id]);
        if(!item)throw new NotFoundException();
        if(item.kind==="invoice"&&["report","paid","void"].includes(String(action))&&(await db.query("SELECT 1 FROM checkout_attempts WHERE invoice=$1 AND state='open'",[item.id])).length)
          throw new ConflictException("A Paystack checkout is pending. Check its status before changing this invoice.");
        const ref=String(item.id).slice(0,8);
        if((action==="approve"||action==="changes")&&
           ((item.kind==="quote"&&item.state==="Pending")||(item.kind==="milestone"&&item.state==="Review"))){
          if(actor.id===item.creator)throw new ForbiddenException("A different account must review this item.");
          if(item.kind==="quote"&&action==="approve"&&item.deadline&&String(item.deadline)<new Date().toISOString().slice(0,10))
            throw new BadRequestException("Ask for an updated quote before approving.");
          await db.query("UPDATE project_records SET state=$2 WHERE id=$1",[item.id,action==="approve"?"Approved":"Changes requested"]);
          if(action==="approve"&&item.kind==="quote"){
            await db.query("UPDATE client_projects SET pipeline='Won' WHERE enquiry=$1",[id]);
            await db.query("INSERT INTO project_tasks(id,enquiry,title,due,state,assignee) SELECT gen_random_uuid(),enquiry,'Schedule project kickoff',current_date+2,'Planned',assignee FROM client_projects WHERE enquiry=$1 AND EXISTS(SELECT FROM workflow_rules WHERE name='kickoff' AND enabled)",[id]);
          }
          await record("event",(action==="approve"?"Approved ":"Requested changes to ")+item.kind+" #"+ref+(action==="changes"?" · "+text(b.body,1500):""));
        }else if(action==="review"&&item.kind==="milestone"&&["Planned","Changes requested"].includes(String(item.state))){
          await db.query("UPDATE project_records SET state='Review' WHERE id=$1",[item.id]);
          await record("event","Ready for review · "+item.body);
        }else if(action==="invoice"&&item.kind==="quote"&&item.state==="Approved"){
          const [used]=await db.query("SELECT coalesce(sum(amount),0)::text AS value FROM project_records WHERE enquiry=$1 AND kind='invoice' AND subscription IS NULL AND state<>'Void'",[id]);
          const remaining=Number(item.amount)-Number(used.value);
          if(remaining<=0)throw mismatch();
          const due=date(b.due);
          if(!due||due<new Date().toISOString().slice(0,10))throw new BadRequestException("Choose a valid payment due date.");
          const depositText=b.deposit||"0",count=Number(b.parts??1);
          if(typeof depositText!=="string"||!/^\d{1,10}(\.\d{1,2})?$/.test(depositText)||!Number.isInteger(count)||count<1||count>12)
            throw new BadRequestException("Choose 1–12 instalments and a valid deposit.");
          const deposit=Math.round(Number(depositText)*100),rest=remaining-deposit;
          if(rest<count)throw new BadRequestException("Leave at least one cent per instalment.");
          const amounts=Array.from({length:count},(_,i)=>Math.floor(rest/count)+(i<rest%count?1:0));
          if(deposit)amounts.unshift(deposit);
          for(const [i,value] of amounts.entries()){
            const day=new Date(due+"T00:00:00Z");
            day.setUTCMonth(day.getUTCMonth()+i,1);
            const end=new Date(Date.UTC(day.getUTCFullYear(),day.getUTCMonth()+1,0)).getUTCDate();
            day.setUTCDate(Math.min(Number(due.slice(-2)),end));
            const label=deposit&&i===0?"Deposit":amounts.length===1?"Invoice":"Instalment "+(i+(deposit?0:1))+" of "+count;
            await record("invoice",label+" · Quote #"+ref+" · "+item.body,"Due",day.toISOString().slice(0,10),value,String(item.currency),"DMK-"+randomBytes(6).toString("hex").toUpperCase());
          }
        }else if(action==="report"&&item.kind==="invoice"&&item.state==="Due"){
          if(!valid(b.method)||!(await db.query("SELECT id FROM client_payment_methods WHERE id=$1 AND enabled AND currency=$2",[b.method,item.currency])).length)
            throw new BadRequestException("Refresh the available payment methods.");
          await db.query("UPDATE project_records SET state='Checking',method=$2,reported=$3 WHERE id=$1",[item.id,b.method,text(b.reference,120,3)]);
          await record("event","Payment reported for "+item.payment_ref+". Awaiting staff verification.");
        }else if(action==="reject"&&item.kind==="invoice"&&item.state==="Checking"){
          await db.query("UPDATE project_records SET state='Due',method=NULL,reported=NULL WHERE id=$1",[item.id]);
          await record("event","Payment not verified for "+item.payment_ref+" · "+text(b.body,500));
        }else if(action==="paid"&&item.kind==="invoice"&&["Checking","Due"].includes(String(item.state))){
          const method=item.method||b.method, receipt=text(b.reference,120,3);
          if(!valid(method)||!(await db.query("SELECT id FROM client_payment_methods WHERE id=$1 AND currency=$2 AND (enabled OR id::text=$3)",[method,item.currency,item.method])).length)
            throw new BadRequestException("Select a valid payment method.");
          if(actor.id===p.client_id)throw new ForbiddenException();
          if((await db.query("SELECT id FROM project_records WHERE method=$1 AND lower(receipt)=lower($2) AND state='Paid'",[method,receipt])).length)
            throw new ConflictException("This receipt has already been recorded.");
          await db.query("UPDATE project_records SET state='Paid',method=$2,receipt=$3,paid_at=now() WHERE id=$1",[item.id,method,receipt]);
          await record("event","Payment confirmed for "+item.payment_ref);
        }else if(action==="void"&&item.kind==="invoice"&&item.state==="Due"){
          await db.query("UPDATE project_records SET state='Void' WHERE id=$1",[item.id]);
          await record("event","Invoice #"+ref+" voided");
        }else throw mismatch();
      }
      const labels:Record<string,string>={manage:"Project updated",message:"New project message",file:"New shared file",milestone:"New milestone",quote:"Quotation ready",approve:"Client approval received",changes:"Changes requested",review:"Milestone ready for review",invoice:"New invoice available",report:"Payment awaiting review",paid:"Payment confirmed",reject:"Payment needs attention",void:"Invoice cancelled",task:"New project task",progress:"Task progress updated"};
      if(labels[String(action)])await alertProject(db,id,labels[String(action)],staff?["manage","task","progress"].includes(String(action))?"both":"client":"staff",actor.id);
      return {revision:lock.revision};
    });
  }
}
