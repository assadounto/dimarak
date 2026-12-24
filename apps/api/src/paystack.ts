import {BadRequestException,ConflictException,ForbiddenException,NotFoundException,ServiceUnavailableException} from "@nestjs/common";
import {createCipheriv,createDecipheriv,randomBytes,hkdfSync} from "node:crypto";
import type {Database} from "./database.js";
import type {Account} from "./accounts.js";
import {mode,origin} from "./config.js";

const unavailable=()=>new ServiceUnavailableException("Paystack could not be reached. Check again shortly before making another payment.");
function wrappingKey(){
  // Domain-separated server-only key material. Reconnect after rotating the deployment secrets.
  const {PAYSTACK_WRAPPING_KEY,EMAILPAD_SERVICE_SECRET,VPSPAD_SERVICE_SECRET}=process.env;
  const material=PAYSTACK_WRAPPING_KEY||(EMAILPAD_SERVICE_SECRET&&VPSPAD_SERVICE_SECRET?JSON.stringify([EMAILPAD_SERVICE_SECRET,VPSPAD_SERVICE_SECRET]):"");
  if(material.length<32)throw new ServiceUnavailableException("Server encryption is not configured.");
  return Buffer.from(hkdfSync("sha256",material,"dimarak.apps","payments/paystack/v1",32));
}
function seal(secret:string){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",wrappingKey(),iv);
  return Buffer.concat([iv,cipher.update(secret,"utf8"),cipher.final(),cipher.getAuthTag()]).toString("base64");
}
function open(value:string){
  try{
    const bytes=Buffer.from(value,"base64"),cipher=createDecipheriv("aes-256-gcm",wrappingKey(),bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString("utf8");
  }catch{throw new ServiceUnavailableException("Reconnect Paystack in payment settings.");}
}
async function api(secret:string,path:string,body?:object){
  let response;
  try{
    response=await fetch("https://api.paystack.co/"+path,{
      method:body?"POST":"GET",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8500),redirect:"error"
    });
  }catch{throw unavailable()}
  if(response.status===401||response.status===403)throw new BadRequestException("Paystack declined this key. Check its mode and permissions.");
  if(response.status===400 && body)throw new BadRequestException("Paystack declined checkout. Check your email and the merchant’s supported currencies.");
  if(!response.ok)throw unavailable();
  const result=await response.json().catch(()=>null);
  if(result?.status!==true||!result.data)throw unavailable();
  return result.data;
}
type Config={version:string;secret:string;enabled:boolean;currency:string;updated:string;name:string};
type Attempt={ref:string;invoice:string;enquiry:string;amount:string;currency:string;email:string;account:string;state:string;url:string;secret:string;version:string};
const refPattern=/^DMK-[0-9a-f]{32}$/;

export class Paystack{
  constructor(private db:Database){}
  async configuration(staff:boolean){
    const [c]=await this.db.query<Config>("SELECT v.version,v.enabled,v.currency,v.updated,a.name FROM checkout_keys v JOIN accounts a ON a.id=v.actor ORDER BY v.updated DESC LIMIT 1");
    if(staff)return c||null;
    return c?.enabled?{currency:c.currency}:null;
  }
  async configure(actor:Account,b:Record<string,unknown>){
    if(!["owner","admin"].includes(actor.platform_role))throw new ForbiddenException();
    const enabled=b.enabled===true;
    const key=typeof b.key==="string"?b.key.trim():"";
    if(typeof b.enabled!=="boolean"||!["GHS","USD","EUR","GBP"].includes(String(b.currency))||typeof b.currency!=="string")throw new BadRequestException();
    if(enabled){
      if(!/^sk_live_[a-zA-Z0-9_-]{20,180}$/.test(key)||mode!=="oidc"&&process.env.NODE_ENV!=="test")
        throw new BadRequestException("Enter a live Paystack secret key in the secure console.");
      await api(key,"balance");
    }
    const version=randomBytes(16).toString("hex");
    await this.db.transaction(async db=>{
      await db.query("LOCK TABLE checkout_keys IN SHARE ROW EXCLUSIVE MODE");
      const [old]=await db.query("SELECT version FROM checkout_keys ORDER BY updated DESC LIMIT 1");
      if((old?.version||"")!==b.version)throw new ConflictException("Refresh payment settings before making changes.");
      await db.query("INSERT INTO checkout_keys(version,secret,enabled,actor,currency) VALUES($1,$2,$3,$4,$5)",[version,enabled?seal(key):null,enabled,actor.id,b.currency]);
    });
    return {enabled};
  }
  async start(actor:Account,invoice:string){
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(invoice))throw new NotFoundException();
    const [existing]=await this.db.query("SELECT ref FROM checkout_attempts WHERE invoice=$1 AND account=$2 AND state='open'",[invoice,actor.id]);
    if(existing){
      const result=await this.verify(String(existing.ref),actor);
      if(result.paid)return result;
    }
    return this.db.transaction(async db=>{
      const [item]=await db.query("SELECT r.id,r.enquiry,r.currency,r.amount::text,r.state FROM project_records r JOIN website_enquiries e ON e.id=r.enquiry WHERE r.id=$1 AND e.planner_account=$2 AND r.kind='invoice' FOR UPDATE OF r",[invoice,actor.id]);
      if(!item)throw new NotFoundException();
      if(item.state!=="Due")throw new ConflictException("Refresh this invoice before paying.");
      const [config]=await db.query<Config>("SELECT * FROM checkout_keys ORDER BY updated DESC LIMIT 1 FOR SHARE");
      if(!config?.enabled||config.currency!==item.currency)throw new ConflictException("Paystack is unavailable for this invoice.");
      const [prior]=await db.query("SELECT url,version FROM checkout_attempts WHERE invoice=$1 AND state='open'",[invoice]);
      if(prior){
        if(prior.version!==config.version)throw new ConflictException("Your previous checkout is pending. Contact Dimarak before paying again.");
        return {url:prior.url};
      }
      const ref="DMK-"+randomBytes(16).toString("hex");
      const data=await api(open(config.secret),"transaction/initialize",{email:actor.email,amount:item.amount,currency:item.currency,reference:ref,callback_url:origin+"/?checkout="+ref});
      if(data.reference!==ref||typeof data.authorization_url!=="string"||!/^https:\/\/checkout\.paystack\.com\/[a-zA-Z0-9_-]+$/.test(data.authorization_url))throw unavailable();
      await db.query("INSERT INTO checkout_attempts(ref,invoice,enquiry,version,account,email,amount,currency,url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[ref,invoice,item.enquiry,config.version,actor.id,actor.email,item.amount,item.currency,data.authorization_url]);
      return {url:data.authorization_url};
    });
  }
  async verify(ref:string,actor?:Account){
    if(!refPattern.test(ref))throw new NotFoundException();
    const [a]=await this.db.query<Attempt>("SELECT t.*,v.secret FROM checkout_attempts t JOIN checkout_keys v ON v.version=t.version JOIN website_enquiries e ON e.id=t.enquiry WHERE ref=$1 AND ($2::text IS NULL OR (t.account=$2 AND e.planner_account=$2))",[ref,actor?.id||null]);
    if(!a)throw new NotFoundException();
    const result=(state:string)=>({id:a.enquiry,paid:state==="paid",state});
    if(a.state!=="open")return result(a.state);
    const data=await api(open(a.secret),"transaction/verify/"+ref);
    if(data.reference!==ref||data.domain!=="live")throw unavailable();
    if(data.status!=="success"){
      if(data.status==="failed"||data.status==="abandoned"){
        await this.db.query("UPDATE checkout_attempts SET state='failed' WHERE ref=$1 AND state='open'",[ref]);
        return result("failed");
      }
      return result("open");
    }
    if(data.currency!==a.currency||!Number.isSafeInteger(data.amount)||String(data.amount)!==String(a.amount)||data.customer?.email?.toLowerCase()!==a.email.toLowerCase())throw unavailable();
    return this.db.transaction(async db=>{
      await db.query("SELECT id FROM website_enquiries WHERE id=$1 FOR UPDATE",[a.enquiry]);
      const [row]=await db.query("SELECT state,payment_ref,amount::text,currency FROM project_records WHERE id=$1 AND enquiry=$2 FOR UPDATE",[a.invoice,a.enquiry]);
      const [current]=await db.query("SELECT state FROM checkout_attempts WHERE ref=$1 FOR UPDATE",[ref]);
      if(current.state==="paid"||current.state==="review")return result(String(current.state));
      const ok=row.state==="Due"&&row.currency===a.currency&&row.amount===String(a.amount);
      if(ok)await db.query("UPDATE project_records SET state='Paid',paid_at=now(),receipt=$2,method='paystack:auto' WHERE id=$1",[a.invoice,ref]);
      await db.query("UPDATE checkout_attempts SET state=$2 WHERE ref=$1",[ref,ok?"paid":"review"]);
      await db.query("UPDATE client_projects SET revision=revision+1,updated=now() WHERE enquiry=$1",[a.enquiry]);
      await db.query("INSERT INTO project_records(id,enquiry,kind,body,creator,author) VALUES(gen_random_uuid(),$1,$2,$3,$4,'Paystack')",[a.enquiry,ok?"event":"note",(ok?"Payment confirmed for ":"Payment needs reconciliation for ")+row.payment_ref+" · "+ref,a.account]);
      return result(ok?"paid":"review");
    });
  }
  async reconcile(){
    const pending=await this.db.query("UPDATE checkout_attempts SET checked=now() WHERE ref IN (SELECT ref FROM checkout_attempts WHERE state='open' AND (checked IS NULL OR checked<now()-CASE WHEN created>now()-interval '1 hour' THEN interval '1 minute' WHEN created>now()-interval '1 day' THEN interval '15 minutes' ELSE interval '6 hours' END) ORDER BY checked NULLS FIRST LIMIT 12 FOR UPDATE SKIP LOCKED) RETURNING ref");
    await Promise.allSettled(pending.map(x=>this.verify(String(x.ref))));
    await this.db.query("UPDATE checkout_keys SET secret=NULL WHERE secret IS NOT NULL AND version<>(SELECT version FROM checkout_keys ORDER BY updated DESC LIMIT 1) AND NOT EXISTS(SELECT 1 FROM checkout_attempts t WHERE t.version=checkout_keys.version AND t.state='open')");
  }
}
