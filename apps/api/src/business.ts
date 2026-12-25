import {BadRequestException,ForbiddenException,NotFoundException} from "@nestjs/common";
import type {Account} from "./accounts.js";
import type {Database} from "./database.js";

const currencies=["GHS","USD","GBP","EUR"];
export const lanes=["New","Contacted","Proposal","Won","Lost"];
const requireStaff=(a:Account)=>{if(!["admin","owner"].includes(a.platform_role))throw new ForbiddenException()};
export class Business{
  constructor(private db:Database){}
  async finance(actor:Account,period:string,currency:string){
    requireStaff(actor);
    if(typeof period!=="string"||!/^20\d\d-(0[1-9]|1[0-2])$/.test(period)||!currencies.includes(currency))throw new BadRequestException();
    const args=[currency,period+"-01"];
    const entries=await this.db.query(`SELECT 'Receipt' AS kind,r.id,r.enquiry,r.paid_at::date::text AS day,p.title AS description,r.payment_ref AS category,r.amount::text AS amount
      FROM project_records r JOIN client_projects p ON p.enquiry=r.enquiry
      WHERE r.kind='invoice' AND state='Paid' AND currency=$1 AND paid_at::date>=$2::date AND paid_at::date<$2::date+interval '1 month'
      UNION ALL SELECT 'Expense',id,NULL,booked::text,description,category,amount::text FROM project_expenses
      WHERE voided IS NULL AND currency=$1 AND booked>=$2::date AND booked<$2::date+interval '1 month' ORDER BY day DESC,id`,args);
    const [totals]=await this.db.query(`SELECT
      coalesce(sum(amount) FILTER(WHERE state IN ('Due','Checking')),0)::text AS outstanding,
      coalesce(sum(amount) FILTER(WHERE state IN ('Due','Checking') AND due<current_date),0)::text AS overdue,
      coalesce(sum(amount) FILTER(WHERE state IN ('Due','Checking') AND due>=$2::date AND due<$2::date+interval '1 month'),0)::text AS scheduled
      FROM project_records WHERE kind='invoice' AND currency=$1`,args);
    const pending=await this.db.query(`SELECT r.id,r.enquiry,r.due::text,r.state,r.amount::text,r.payment_ref,p.title FROM project_records r JOIN client_projects p ON p.enquiry=r.enquiry WHERE r.kind='invoice' AND r.state IN ('Due','Checking') AND currency=$1 ORDER BY r.due,r.id`,[currency]);
    return {entries,totals,pending};
  }
  async expense(actor:Account,b:Record<string,unknown>){
    requireStaff(actor);
    if(typeof b.id!=="string"||!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.id))throw new BadRequestException();
    if(b.action==="void"){
      const [row]=await this.db.query("UPDATE project_expenses SET voided=now(),voided_by=$1 WHERE id=$2 AND voided IS NULL RETURNING id",[actor.id,b.id]);
      if(!row)throw new NotFoundException();
      return row;
    }
    const {day,amount,description,currency,category}=b;
    if(b.action!=="add"||typeof amount!=="string"||!/^\d{1,10}(\.\d\d?)?$/.test(amount)||Number(amount)<=0||
      typeof category!=="string"||!category.trim()||category.length>48||typeof description!=="string"||!description.trim()||description.length>240||
      typeof currency!=="string"||!currencies.includes(currency)||typeof day!=="string"||!/^20\d\d-\d\d-\d\d$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||day>new Date().toISOString().slice(0,10))
      throw new BadRequestException("Check the amount, date, currency and expense details.");
    await this.db.query("INSERT INTO project_expenses(id,booked,category,description,amount,currency,creator) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING",[b.id,day,category.trim(),description.trim(),Math.round(Number(amount)*100),currency,actor.id]);
    return {id:b.id};
  }
  async board(actor:Account,q:string,page:string){
    requireStaff(actor);
    if(typeof q!=="string"||q.length>120||typeof page!=="string"||!/^\d{1,6}$/.test(page)||Number(page)<1)throw new BadRequestException();
    const items=await this.db.query(`WITH cards AS (
        SELECT e.id,coalesce(p.title,e.topic) AS title,e.name,e.email,e.company,e.status,
        p.followup::text AS followup,coalesce(p.revision,0) AS revision,a.name AS manager,
        coalesce(p.pipeline,CASE WHEN r.state='Approved' THEN 'Won' WHEN e.status='Closed' THEN 'Lost' WHEN r.state='Pending' THEN 'Proposal' WHEN e.status='New' THEN 'New' ELSE 'Contacted' END) AS lane,
        r.currency,r.amount::text,r.state,coalesce(p.updated,e.created_at) AS updated
        FROM website_enquiries e LEFT JOIN client_projects p ON p.enquiry=e.id
        LEFT JOIN accounts a ON a.id=p.assignee LEFT JOIN project_records r ON r.enquiry=e.id AND r.kind='quote' AND r.state IN ('Approved','Pending') AND (r.state='Approved' OR r.due IS NULL OR r.due>=current_date)
        WHERE NOT EXISTS(SELECT FROM tickets WHERE enquiry=e.id) AND position(lower($1) in lower(concat_ws(' ',e.email,e.name,e.company,p.title,e.topic,e.id::text)))>0),
        ranked AS (SELECT *,row_number() OVER(PARTITION BY lane ORDER BY updated DESC,id) AS pos,count(*) OVER(PARTITION BY lane)::int AS total FROM cards)
        SELECT * FROM ranked WHERE pos>$2::int AND pos<=$2::int+15 ORDER BY pos`,[q.trim(),(Number(page)-1)*15]);
    const potential=await this.db.query(`SELECT r.currency,sum(r.amount)::text AS amount FROM project_records r JOIN website_enquiries e ON e.id=r.enquiry LEFT JOIN client_projects p ON p.enquiry=r.enquiry
      WHERE r.kind='quote' AND r.state='Pending' AND (r.due IS NULL OR r.due>=current_date) AND e.status<>'Closed' AND coalesce(p.pipeline,'') NOT IN ('Lost','Won') GROUP BY r.currency`);
    return {items,potential};
  }
}
