"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays,Wallet,Inbox,ArrowLeft, ArrowRight, Briefcase, Check, ChevronRight, Copy, Download, FileText, MessageSquare, Plus, Printer, RefreshCw, Search } from "lucide-react";
import {AlertCentre} from "./Alerts";
import {exportDocument} from "./document";
import {Planner} from "./Planner";
import type {Account} from "../types";
import { request } from "../request";

type Project={ticket?:boolean;created_at:string;id:string;title:string;topic:string;name:string;email:string;company:string;stage:string;status:string;description:string;connected:boolean;revision:number;updated:string;done:number;total:number;assignee:string;followup:string;overdue:boolean};
type Entry={subscription?:string;checkout_ref?:string;id:string;kind:string;body:string;state:string;due:string;author:string;created:string;amount:string;currency:string;payment_ref:string;method:string;reported:string;receipt:string;paid_at:string};
type Method={id:string;kind:string;label:string;currency:string;destination:string;recipient:string;enabled:boolean};
type Summary={checkout?:Checkout;items:Project[];more:boolean;metrics:{leads:number;won:number;due:number};payments:Entry[];owner:boolean;methods:Method[]};
type Detail={tasks?:{id:string;title:string;state:string;due:string;manager:string}[];balances?:{currency:string;received:string;remaining:string}[];profile?:{contact:string;notes:string;revision:number};checkout?:Checkout;project:Project;records:Entry[];people:{name:string;id:string}[];history:Project[];methods:Method[]};
type Payload=Record<string,unknown>;
type Submit=(fields:Payload)=>Promise<boolean>;
const money=(e:Pick<Entry,"amount"|"currency">)=>e.currency+" "+(Number(e.amount)/100).toLocaleString("en",{minimumFractionDigits:2,maximumFractionDigits:2});
const date=(v:string)=>new Date(v).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"});
const short=(id:string)=>id.slice(0,8).toUpperCase();
const kinds=["MoMo","Bank transfer","Paystack"];
const currencies=["GHS","USD","EUR","GBP"];
function fields(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
}
function Currency(){return <label>Currency<select name="currency">{currencies.map(c=><option key={c}>{c}</option>)}</select></label>}
function Tag({value}:{value:string}){
  return <span className="cp-tag" data-state={value}>{value}</span>;
}
function Methods({methods,save}:{methods:Method[];save:Submit}){
  const [type,choose]=useState("MoMo");
  return <details className="cp-box">
    <summary>Manual payment methods · {methods.filter(m=>m.enabled).length} enabled</summary>
    <p>Only the platform owner can change manual payment destinations. Use a separate entry for each account and currency. Disable old entries before replacing them.</p>
    {methods.map(m=><div className="cp-line" key={m.id}>
      <div><b>{m.label} · {m.currency}</b><p>{m.kind} · {m.recipient} · {m.destination}</p></div>
      <button onClick={()=>{if(window.confirm((m.enabled?"Disable ":"Enable ")+m.label+" for client invoices?"))void save({...m,enabled:!m.enabled})}}>{m.enabled?"Disable":"Enable"}</button>
    </div>)}
    <form onSubmit={async e=>{
      const form=e.currentTarget,b=fields(e);
      if(await save({...b,enabled:false})){form.reset();choose("MoMo")}
    }}>
      <h3>Add a payment destination</h3>
      <div className="cp-fields">
        <label>Method<select name="kind" value={type} onChange={e=>choose(e.target.value)}>{[...kinds,"Other"].map(k=><option key={k}>{k}</option>)}</select></label>
        <Currency/>
        <label>Bank, network or provider<input name="label" maxLength={64} required/></label>
        <label>Registered recipient<input name="recipient" maxLength={80} required/></label>
      </div>
      <label>{type==="Paystack"?"Paystack payment page":type==="MoMo"?"MoMo number":"Account number"}
        <input key={type} type={type==="Paystack"?"url":"text"} name="destination" placeholder={type==="Paystack"?"https://paystack.com/pay/…":undefined} maxLength={200} required/>
      </label>
      <p>Save first, verify the details, then enable. Never enter a secret key or PIN.</p>
      <button><Plus size={15}/> Save disabled method</button>
    </form>
  </details>;
}
type Checkout={enabled:boolean;version:string;name:string;updated:string;currency:string};
function PaystackSettings({config,refresh}:{config?:Checkout;refresh:()=>void}){
  const [busy,wait]=useState(false),[error,report]=useState("");
  async function save(enabled:boolean,key="",currency=config?.currency||"GHS"){
    if(busy||!window.confirm(enabled?"Enable live Paystack payments for "+currency+" with this merchant key?":"Stop new Paystack checkouts? Existing payments will still be checked."))return;
    wait(true);report("");
    try{
      await request("/checkout/settings","POST",{enabled,key,currency,version:config?.version||""});
      refresh();
    }catch(e){report((e as Error).message)}finally{wait(false)}
  }
  return <details className="cp-box">
    <summary>Paystack · {config?.enabled?"Live · "+config.currency:"Connect automatic payments"}</summary>
    <p>Clients pay the exact invoice amount in Paystack checkout. Dimarak verifies successful transactions automatically. Bank transfers and MoMo numbers shown separately still require staff confirmation.</p>
    {config&&<p>Last changed by {config.name} · {new Date(config.updated).toLocaleString()}</p>}
    <form autoComplete="off" onSubmit={e=>{
      const data=fields(e);e.currentTarget.reset();void save(true,String(data.key),String(data.currency));
    }}>
      <div className="cp-fields">
        <label>Live secret key<input required autoComplete="new-password" type="password" name="key" placeholder="sk_live_…" maxLength={200}/></label>
        <label>Merchant currency<select name="currency" defaultValue={config?.currency||"GHS"}>{currencies.map(c=><option key={c}>{c}</option>)}</select></label>
      </div>
      <small>Use your merchant’s supported currency. The encrypted key cannot be viewed here. Leave the previous key valid until outstanding payments settle.</small>
      {error&&<p className="cp-error" role="alert">{error}</p>}
      <div className="cp-actions"><button disabled={busy} className="cp-primary">{busy?"Checking…":config?.enabled?"Replace live key":"Verify & enable"}</button>
        {config?.enabled&&<button type="button" disabled={busy} onClick={()=>save(false)}>Disable checkout</button>}</div>
    </form>
  </details>
}
type Verified={state:string;paid:boolean;id:string};
function CheckoutButton({entry,refresh}:{entry:Entry;refresh:()=>void}){
  const [busy,wait]=useState(false),[note,say]=useState("");
  async function run(check:boolean){
    wait(true);say("");
    try{
      if(check){
        const result=await request<Verified>("/checkout/verify/"+entry.checkout_ref,"POST",{});
        say(checkoutMessage(result));refresh();
      }else{
        const result=await request<{url?:string;paid?:boolean}>("/checkout/start/"+entry.id,"POST",{});
        if(result.url){window.location.assign(result.url);return}
        refresh();
      }
    }catch(e){say((e as Error).message)}
    finally{wait(false)}
  }
  return <div className="cp-box">
    <h3>Paystack checkout</h3>
    <p>{entry.checkout_ref?"Payment pending. Check the status before trying again.":"Pay securely on Paystack. Your invoice updates automatically once verified."}</p>
    <div className="cp-actions">
      {entry.checkout_ref&&<button disabled={busy} onClick={()=>run(true)}>Check payment</button>}
      <button className="cp-primary" disabled={busy} onClick={()=>run(false)}>{busy?"Checking…":entry.checkout_ref?"Resume checkout":"Pay "+money(entry)+" with Paystack"} <ArrowRight size={16}/></button>
    </div>
    {note&&<p role="status">{note}</p>}
  </div>
}
function checkoutMessage(result:Verified){
  return result.paid?"Payment confirmed":result.state==="failed"?"Payment was unsuccessful. You can try again.":result.state==="review"?"Payment received. Staff will review it.":"Awaiting confirmation. We’ll check again automatically.";
}
export function Projects({account,staff=false,refresh=0,settingsOnly=false}:{settingsOnly?:boolean;account?:Account;staff?:boolean;refresh?:number}){
  const [invoiceView,setInvoiceView]=useState(false);
  const [planning,plan]=useState(false),[payment,receipt]=useState("");
  const [id,select]=useState(""),[query,search]=useState(""),[filter,filterBy]=useState("All"),[page,go]=useState(1);
  const [list,show]=useState<Summary>(),[detail,open]=useState<Detail>();
  const [version,reload]=useState(0),[error,report]=useState(""),[busy,wait]=useState(false),[loading,load]=useState(true);
  const [invite,code]=useState(""),[notice,notify]=useState("");
  useEffect(()=>{
    if(settingsOnly)return;
    const url=new URL(window.location.href);
    const project=url.searchParams.get("project");
    if(project&&url.searchParams.has("billing")){setInvoiceView(true);url.searchParams.delete("billing")}
    if(!staff&&project&&/^[a-f0-9-]{36}$/i.test(project)){select(project);url.searchParams.delete("project")}
    if(!staff){
      if(url.searchParams.has("plan")){plan(true);url.searchParams.delete("plan")}
      const ref=url.searchParams.get("checkout");
      if(ref&&/^DMK-[0-9a-f]{32}$/.test(ref)){
        url.searchParams.delete("checkout");url.searchParams.delete("trxref");url.searchParams.delete("reference");url.hash="projects";receipt("Checking payment…");
        request<Verified>("/checkout/verify/"+ref,"POST",{}).then(result=>{
          receipt(checkoutMessage(result));select(result.id);reload(n=>n+1);
        }).catch(()=>receipt("Payment status unavailable. Open your invoice to check again."));
      }
      window.history.replaceState(window.history.state,"",url.href);return;
    }
    const key=url.searchParams.get("project");
    if(key&&/^[a-f0-9-]{36}$/i.test(key)){
      select(key);url.searchParams.delete("project");window.history.replaceState(window.history.state,"",url.href);
    }
  },[staff,settingsOnly]);
  const update=()=>reload(n=>n+1);
  const choose=(key:string)=>{setInvoiceView(false);receipt("");load(true);show(undefined);select(key);open(undefined);code("");report("");notify("");window.scrollTo(0,0)};
  useEffect(()=>{
    let active=true;
    load(true);report("");
    const timer=setTimeout(async()=>{
      try{
        const args=new URLSearchParams({staff:staff?"1":"0",q:query,filter,page:String(page)});
        if(id){
          const data=await request<Detail>("/projects/"+id+"?"+args);
          if(active)open(data);
        }else{
          const data=await request<Summary>("/projects?"+args);
          if(active)show(data);
        }
      }catch(e){if(active){report((e as Error).message);show(undefined);open(undefined)}}
      finally{if(active)load(false)}
    },query&&!id?200:0);
    return ()=>{active=false;clearTimeout(timer)};
  },[id,query,page,filter,refresh,version,staff]);
  const submit:Submit=async b=>{
    if(busy||loading)return false;
    wait(true);report("");notify("");
    try{
      if(!id&&staff)await request("/payment-methods","POST",b);
      else if(!id){
        const result=await request<{id:string}>("/projects/claim","POST",b);
        choose(result.id);
      }else if(b.file instanceof File){
        const form=new FormData();
        form.set("file",b.file);form.set("staff",staff?"1":"0");form.set("revision",String(detail?.project.revision));
        const res=await fetch("/api/projects/"+id+"/files",{method:"POST",body:form});
        if(!res.ok)throw Error((await res.json().catch(()=>null))?.message||"Upload failed. Check the file size.");
      }else{
        const result=await request<{code?:string}>("/projects/"+id,"POST",{...b,staff,revision:detail?.project.revision});
        if(result.code)code(result.code);
      }
      update();notify("Saved");return true;
    }catch(e){report((e as Error).message);return false}
    finally{wait(false)}
  };
  if(settingsOnly&&staff)return <section className="cp">
    {error&&<p className="cp-error" role="alert">{error}</p>}
    {loading&&<p role="status">Loading payment settings…</p>}
    {notice&&<p role="status">{notice}</p>}
    {list&&<fieldset disabled={busy||loading}>
      <PaystackSettings config={list.checkout} refresh={update}/>
      {list.owner?<Methods methods={list.methods} save={submit}/>:<p>Only the owner can edit bank and mobile money instructions.</p>}
      <a className="cp-link" href="#billing">View invoices and subscriptions →</a>
    </fieldset>}
  </section>;
  if(planning&&account)return <Planner account={account} close={key=>{plan(false);if(key)choose(key);else update()}}/>;
  const m=list?.metrics;
  return <section className="cp" aria-label={staff?"Project CRM":"My projects"}>
    <div className="cp-heading">
      {detail?.project.ticket?<a className="cp-link" href={(staff?"/admin":"/client")+"#support"}>← All tickets</a>:id?<button onClick={()=>choose("")} disabled={busy}><ArrowLeft size={16}/>All projects</button>:staff?<a className="cp-link" href="#pipeline">Sales pipeline <ArrowRight size={15}/></a>:<div><h1>My projects</h1><p>Follow your projects, review quotes and share files with Dimarak.</p></div>}
      <div className="cp-actions">
        <span role="status">{loading?"Loading…":busy?"Saving…":notice}</span>
        <button disabled={busy||loading} onClick={update} aria-label="Refresh projects"><RefreshCw size={16}/></button>
        {!id&&!staff&&<button className="cp-primary" onClick={()=>plan(true)}><Plus size={16}/>Plan a project</button>}
      </div>
    </div>
    {payment&&<p role="status">{payment}</p>}
    {error&&<p className="cp-error" role="alert">{error}</p>}
    <fieldset disabled={busy||!!id&&loading}>
    {!id&&<>
      <AlertCentre/>
      {staff&&m&&<div className="cp-stats">
        <div><Inbox size={20}/>Enquiries<b>{m.leads}</b></div>
        <div><FileText size={20}/>Approved quotes<b>{m.won} · {m.leads?Math.round(m.won*100/m.leads):0}%</b></div>
        <button onClick={()=>{search("");filterBy("Due");go(1)}}><CalendarDays size={20}/>Follow-ups due<b>{m.due}</b></button>
        <div><Wallet size={20}/>Confirmed receipts<b>{list?.payments.map(money).join(" · ")||"None yet"}</b></div>
      </div>}

      {!staff&&<details className="cp-box"><summary>Have a guest enquiry code?</summary>
        <form onSubmit={e=>void submit(fields(e))}><p>Sign in with the address you used on your enquiry. A Dimarak team member can provide a single-use invitation code.</p>
          <label>Invitation code<input required name="code" autoComplete="off" maxLength={100}/></label><button>Connect enquiry</button>
        </form></details>}
      <div className="cp-actions cp-filter">
        <label><Search size={17}/><input aria-label="Search projects" type="search" maxLength={120} placeholder={staff?"Search projects, clients or references":"Search projects or references"} value={query} onChange={e=>{search(e.target.value);go(1)}}/></label>
        <select aria-label="Filter projects" value={filter} onChange={e=>{filterBy(e.target.value);go(1)}}>
        {["All","New","In progress","Quoted","Approved","Closed",...(staff?["Mine","Due","Checking"]:[])].map(v=><option key={v} value={v}>{v==="Due"?"Follow-ups due":v==="Checking"?"Payments to verify":v==="All"?"All stages":v}</option>)}
        </select>
      </div>
      {list&&<div className="cp-box cp-list">
        {!list.items.length&&<div className="cp-empty"><Briefcase size={26}/><h3>{query||filter!=="All"?"No matching projects":"No projects yet"}</h3>
          <p>{query||filter!=="All"?"Try a different filter.":staff?"Website enquiries will appear here.":"Connect your account in the project planner before sending your brief, or enter a guest code above."}</p></div>}
        {staff&&list.items.length>0&&<div className="project-columns"><span>Project &amp; client</span><span>Delivery</span><span>Stage</span></div>}
        {list.items.map(p=><button key={p.id} onClick={()=>choose(p.id)}>
          <div><strong>{p.title}</strong><p>#{short(p.id)} · {staff?(p.company||p.name):date(p.updated)}</p></div>
          <div>{p.total>0?<span>{p.done}/{p.total} milestones</span>:staff&&!p.connected?"Guest enquiry":"Awaiting milestones"}
          {p.overdue&&<b className="cp-due">Follow up · {p.followup}</b>}</div>
          <Tag value={p.stage}/><ChevronRight size={17}/>
        </button>)}
      </div>}
      {(page>1||list?.more)&&<div className="cp-actions"><button disabled={page===1} onClick={()=>go(page-1)}>Previous</button>Page {page}<button disabled={!list?.more} onClick={()=>go(page+1)}>Next</button></div>}
    </>}
    {id&&detail&&<Project billing={!!payment||invoiceView} refresh={update} key={id} data={detail} staff={staff} submit={submit} choose={choose} invite={invite}/>}
    </fieldset>
  </section>;
}
function Project({data,staff,submit,choose,invite,billing,refresh}:{billing:boolean;refresh:()=>void;data:Detail;staff:boolean;submit:Submit;choose:(key:string)=>void;invite:string}){
  const {project:p,records}=data;
  const [tab,change]=useState(p.ticket?"Discussion":billing?"Quotes & invoices":"Overview");
  const tasks=data.tasks||[],complete=tasks.filter(t=>t.state==="Done").length;
  const steps=records.filter(r=>r.kind==="milestone");
  const done=steps.filter(r=>r.state==="Approved").length;
  const docs=records.filter(r=>["quote","invoice"].includes(r.kind)).reverse().sort((a,b)=>{
    const rank=(r:Entry)=>r.kind==="invoice"?(r.state==="Void"?3:r.state==="Paid"?2:0):1;
    return rank(a)-rank(b)||(rank(a)===0?a.due.localeCompare(b.due):0);
  });
  const invoices=docs.filter(r=>!r.subscription&&r.kind==="invoice"&&r.state!=="Void");
  const billed=invoices.reduce((n,r)=>n+Number(r.amount),0);
  const paid=invoices.reduce((n,r)=>n+(r.state==="Paid"?Number(r.amount):0),0);
  const download=(r:Entry,kind:string)=>exportDocument({kind,number:short(r.id),recipient:p.company||p.name,project:p.title,
    date:date(r.created),due:r.due&&kind!=="Receipt"?(r.kind==="invoice"?"Due ":"Valid through ")+r.due:"",
    amount:money(r),body:r.body,ref:r.payment_ref,status:r.state,paid:r.paid_at?date(r.paid_at):""});
  const canQuote=!docs.some(r=>r.kind==="quote"&&r.state==="Approved");
  const post=(action:string)=>async(e:FormEvent<HTMLFormElement>)=>{
    const form=e.currentTarget;
    if(await submit({...fields(e),action}))form.reset();
  };
  return <>
    <div className="cp-box cp-title">
      <div className="cp-line"><div><p>{p.ticket?"Ticket":"Project"} #{short(p.id)} · {p.topic}</p><h2>{p.title}</h2></div><Tag value={p.ticket?p.status:p.stage}/></div>

      {steps.length>0&&<><progress value={done} max={steps.length} aria-label="Approved milestones"/><p>{done} of {steps.length} milestones approved</p></>}
      <nav aria-label="Project sections">{(p.ticket?["Discussion","Files"]:["Overview","Quotes & invoices","Tasks & timeline","Milestones","Discussion","Files"]).map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>change(t)}>{t}</button>)}</nav>
    </div>
    {tab==="Overview"&&<div className="cp-columns">
      <div>
      <article className="cp-box"><h3>Original brief</h3><p className="cp-body">{p.description}</p>
        {staff&&<p>{p.name} · {p.company} <a href={"mailto:"+p.email}>{p.email}</a></p>}
        {staff&&!p.connected&&<div className="cp-invite">
          <p>Guest enquiry. Send this code privately to the address above. It expires after seven days. Generating a new code replaces the old one.</p>
          <button onClick={()=>void submit({action:"invite"})}>Generate invitation code</button>
          {invite&&<p><code>{invite}</code> · Use in My projects</p>}
        </div>}
      </article>
      {staff&&<details className="cp-box"><summary>Client profile · {p.company||p.name}</summary>
        <p>Private staff details shared across projects for {p.email}. Confirm the contact before discussing prior enquiries.</p>
        {data.balances?.map(b=><p key={b.currency}>Paid {money({currency:b.currency,amount:b.received})} · Outstanding {money({currency:b.currency,amount:b.remaining})}</p>)}
        <form key={data.profile?.revision||0} onSubmit={e=>void submit({...fields(e),action:"profile",profileRevision:data.profile?.revision||0})}>
          <label>Contact details<input name="contact" maxLength={160} defaultValue={data.profile?.contact}/></label>
          <label>Client notes<textarea name="notes" maxLength={2000} defaultValue={data.profile?.notes}/></label>
          <button>Save client profile</button>
        </form>
      </details>}
      {staff&&data.history.length>0&&<article className="cp-box"><h3>Related enquiries</h3>
        {data.history.map(h=><button className="cp-related" key={h.id} onClick={()=>choose(h.id)}>{h.topic} · {date(h.created_at)} <ArrowRight size={16}/></button>)}
      </article>}
      <article className="cp-box"><h3>Project history</h3>
        {!records.length&&<p>Enquiry received. Updates will appear here.</p>}
        {records.slice().reverse().map(r=><div key={r.id} className="cp-history">
          <small>{r.author} · {new Date(r.created).toLocaleString()}</small>
          <div>{r.kind==="event"?r.body:r.kind==="note"?"Private note · "+r.body:r.kind+" · "+r.body.slice(0,130)}</div>
        </div>)}
      </article></div>
      <div>
      {staff?<><form key={p.revision} className="cp-box" onSubmit={e=>void submit({...fields(e),action:"manage"})}>
        <h3>Manage project</h3>
        <label>Project title<input required name="title" maxLength={100} defaultValue={p.title}/></label>
        <label>Stage<select name="status" defaultValue={p.status}>{["New","In progress","Closed"].map(x=><option key={x}>{x}</option>)}</select></label>
        <label>Assigned staff<select name="assignee" defaultValue={p.assignee||""}><option value="">Unassigned</option>{data.people.map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
        <label>Follow up on<input type="date" name="followup" defaultValue={p.followup||""}/></label>
        <button className="cp-primary">Save changes</button>
      </form>
      <form className="cp-box" onSubmit={post("note")}><label>Private staff note<textarea required name="body" maxLength={3000}/></label><button>Add note</button></form></>:
      <article className="cp-box"><h3>Next steps</h3>
        {docs.some(r=>r.state==="Pending")&&<button onClick={()=>change("Quotes & invoices")}>Review quotation <ArrowRight size={16}/></button>}
        {docs.some(r=>r.state==="Due"||r.state==="Checking")&&<button onClick={()=>change("Quotes & invoices")}>View invoice <ArrowRight size={16}/></button>}
        {steps.some(r=>r.state==="Review")&&<button onClick={()=>change("Milestones")}>Review work <ArrowRight size={16}/></button>}
        <button onClick={()=>change("Discussion")}><MessageSquare size={16}/>Message Dimarak</button></article>}
      </div>
    </div>}
    {tab==="Quotes & invoices"&&<>
      {staff&&p.connected&&<a className="cp-link" href={"/admin?offer="+p.id+"#billing"}>Propose a subscription →</a>}
      {staff&&canQuote&&<form className="cp-box" onSubmit={post("quote")}>
        <h3>New proposal</h3><p>Issuing a quotation replaces any pending offer. The client sees it in their portal.</p>
        <label>Scope, deliverables, timeline and terms<textarea name="body" required maxLength={4000} rows={5}/></label>
        <div className="cp-fields"><label>Full price<input name="amount" type="number" min="0.01" step="0.01" required/></label><Currency/>
          <label>Valid through (optional)<input type="date" name="due"/></label></div>
        <button className="cp-primary">Issue quotation</button>
      </form>}
      {!!invoices.length&&<div className="cp-box cp-line"><strong>Quote invoiced {money({...invoices[0],amount:String(billed)})}</strong><span>Paid {money({...invoices[0],amount:String(paid)})}</span><b>Outstanding {money({...invoices[0],amount:String(billed-paid)})}</b></div>}
      {!docs.length&&!staff&&<div className="cp-box">No quotations or invoices yet.</div>}
      {docs.map(r=><article className="cp-box cp-doc" key={r.id}>
        <div className="cp-line"><div><small>Dimarak · {p.title}</small><h3><FileText size={17}/> {r.kind==="invoice"?"Invoice":"Quotation"} #{short(r.id)}</h3></div><Tag value={r.state}/></div>
        <strong className="cp-total">{money(r)}</strong>
        <p>Prepared for {p.company||p.name}</p>
        <p>Issued {date(r.created)} {r.due&&" · "+(r.kind==="invoice"?"Due ":"Valid through ")+r.due}</p>
        <p className="cp-body">{r.body}</p>
        {r.payment_ref&&<p>Reference <b>{r.payment_ref}</b></p>}
        {r.paid_at&&<p>Payment confirmed{r.method==="paystack:auto"?" via Paystack":""} {date(r.paid_at)}{staff&&r.receipt?" · "+r.receipt:""}</p>}
        <div className="cp-actions doc-tools"><button onClick={()=>download(r,r.kind==="quote"?"Quotation":"Invoice")}><Download size={16}/>Download {r.kind==="quote"?"quotation":"invoice"} PDF</button>
        {r.state==="Paid"&&<button onClick={()=>download(r,"Receipt")}><Download size={16}/>Download receipt</button>}
        <button onClick={e=>{
          const card=e.currentTarget.closest("article")!;
          card.classList.add("cp-print");
          window.print();card.classList.remove("cp-print");
        }}><Printer size={16}/> Print / Save PDF</button></div>
        {!staff&&r.state==="Pending"&&<Decision record={r} submit={submit}/>}
        {staff&&r.kind==="quote"&&r.state==="Approved"&&Number(r.amount)>billed&&<form onSubmit={e=>{const values=fields(e);if(window.confirm("Issue this payment schedule for "+money({...r,amount:String(Number(r.amount)-billed)})+"? It will be visible to the client."))void submit({...values,action:"invoice",record:r.id})}}>
          <h3>Invoice the remaining {money({...r,amount:String(Number(r.amount)-billed)})}</h3>
          <div className="cp-fields"><label>First payment due<input type="date" name="due" required/></label>
          <label>Deposit (optional)<input type="number" min="0" step="0.01" placeholder="0.00" name="deposit"/></label>
          <label>Monthly instalments<input type="number" min="1" max="12" defaultValue={1} required name="parts"/></label></div>
          <p>A deposit is due first, followed by monthly instalments. Leave the deposit blank and choose one instalment for a single invoice. Each payment has its own reference.</p>
          <button className="cp-primary">Issue invoices</button>
        </form>}
        {r.kind==="invoice"&&r.state==="Due"&&!staff&&(data.checkout?.currency===r.currency||r.checkout_ref)&&<CheckoutButton entry={r} refresh={refresh}/>}
        {r.checkout_ref&&staff&&<p>Paystack verification pending · {r.checkout_ref}. Refresh to check for updates.</p>}
        {r.kind==="invoice"&&!r.checkout_ref&&["Due","Checking"].includes(r.state)&&(staff||data.checkout?.currency!==r.currency||data.methods.some(m=>m.enabled&&m.kind!=="Paystack"&&m.currency===r.currency))&&<Payment automatic={data.checkout?.currency===r.currency} key={r.state} entry={r} staff={staff} methods={data.methods} submit={submit}/>}
      </article>)}
    </>}
    {tab==="Tasks & timeline"&&<>
      {staff&&<form className="cp-box" onSubmit={post("task")}>
        <h3>New task</h3>
        <label>Deliverable<input name="title" required maxLength={200} placeholder="Review the first prototype"/></label>
        <div className="cp-fields"><label>Responsible person<select name="assignee"><option value="">Unassigned</option>{data.people.map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select></label>
        <label>Deadline<input type="date" name="due" required/></label></div>
        <small>Clients see the task, deadline, assignee and progress.</small>
        <button className="cp-primary">Add task</button>
      </form>}
      <article className="cp-box">
        <h3>Delivery timeline</h3>
        {tasks.length>0&&<><progress max={tasks.length} value={complete} aria-label="Completed tasks"/><p>{complete} of {tasks.length} tasks complete</p></>}
        {!(tasks.length+steps.length)&&<p>Tasks and milestones will appear here in deadline order.</p>}
        {[...tasks,...steps.map(r=>({id:r.id,due:r.due,title:r.body,state:r.state,manager:"",milestone:true}))].sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999")).map(t=>
          <div key={t.id} className="cp-line cp-history">
            <div><small className={t.due&&t.due<new Date().toISOString().slice(0,10)&&!["Done","Approved"].includes(t.state)?"cp-due":""}>{t.due||"No deadline"} · {"milestone" in t?"Milestone":t.manager||"Unassigned"}</small><h3>{t.title}</h3></div>
            {"milestone" in t?<button onClick={()=>change("Milestones")}>{t.state} →</button>:staff?<label>Status<select value={t.state} aria-label={"Status of "+t.title} onChange={e=>submit({action:"progress",record:t.id,state:e.target.value})}>{["Planned","In progress","Done"].map(s=><option key={s}>{s}</option>)}</select></label>:<Tag value={t.state}/>}
          </div>)}
      </article>
    </>}
    {tab==="Milestones"&&<>
      {staff&&<form className="cp-box" onSubmit={post("milestone")}><div className="cp-fields">
        <label>Deliverable<input name="body" required maxLength={300}/></label>
        <label>Target date<input type="date" name="due"/></label></div><button>Add milestone</button></form>}
      {!steps.length&&<p>No milestones yet.</p>}
      {steps.map((r,i)=><article className="cp-box" key={r.id}>
        <div className="cp-line"><h3>{i+1}. {r.body}</h3><Tag value={r.state}/></div>
        <p>#{short(r.id)} {r.due&&" · Target "+r.due}</p>
        {staff&&["Planned","Changes requested"].includes(r.state)&&<button onClick={()=>void submit({action:"review",record:r.id})}>Request approval</button>}
        {!staff&&r.state==="Review"&&<Decision record={r} submit={submit}/>}
      </article>)}
    </>}
    {tab==="Discussion"&&<><form className="cp-box" onSubmit={post("message")}>
      <label>Project message<textarea name="body" required maxLength={3000} placeholder="Share an update or ask a question"/></label>
      <button className="cp-primary">Post message</button>
    </form>{records.filter(r=>r.kind==="event"||r.kind==="message").reverse().map(r=><article key={r.id} className="cp-box">
      <b>{r.author} · {new Date(r.created).toLocaleString()}</b><p className="cp-body">{r.body}</p>
    </article>)}</>}
    {tab==="Files"&&<><form className="cp-box" onSubmit={post("file")}>
      <label>Share a file with this project<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png" required/></label>
      <p>PDF, JPG or PNG. Up to 5 MB each and 50 MB per project. Leave out passwords and payment credentials.</p>
      <button>Upload file</button>
    </form>
    {records.filter(r=>r.kind==="file").reverse().map(r=><div className="cp-box cp-line" key={r.id}>
      <div><b>{r.body}</b><p>{r.author} · {date(r.created)}</p></div>
      <a className="cp-link" href={"/api/projects/"+p.id+"/files/"+r.id} download><Download size={16}/>Download</a>
    </div>)}</>}
  </>;
}

function Decision({record:r,submit}:{record:Entry;submit:Submit}){
  return <div className="cp-decision">
    <button className="cp-primary" onClick={()=>{if(window.confirm(r.kind==="quote"?"Approve this quotation for "+money(r)+" and its terms?":"Approve this milestone?"))void submit({action:"approve",record:r.id})}}><Check size={16}/> Approve {r.kind==="quote"?"quotation":"milestone"}</button>
    <details><summary>Request changes</summary><form onSubmit={e=>void submit({...fields(e),action:"changes",record:r.id})}>
      <label>What should change?<textarea required name="body" maxLength={1500}/></label><button>Send feedback</button>
    </form></details>
  </div>
}

function CopyValue({label,value}:{label:string;value:string}){
  const [feedback,set]=useState("");
  return <div className="cp-line"><div>{label}<br/><b>{value}</b></div>
    <button type="button" onClick={async()=>{
      try{await navigator.clipboard.writeText(value);set("Copied")}catch{set("Select the text to copy")}
    }} aria-label={"Copy "+label}><Copy size={15}/>{feedback||"Copy"}</button>
  </div>;
}

function Payment({entry:r,staff,methods,submit,automatic}:{automatic:boolean;entry:Entry;staff:boolean;methods:Method[];submit:Submit}){
  const options=methods.filter(m=>m.enabled&&m.currency===r.currency&&(!automatic||m.kind!=="Paystack"));
  const [choice,select]=useState("");
  const method=methods.find(m=>m.id===(r.method||choice)&&m.currency===r.currency&&(m.enabled||r.method===m.id));
  const checking=r.state==="Checking";
  return <div className="cp-payment">
    {checking?<><h3>Awaiting staff verification</h3><p>Reported transaction · {r.reported}</p></>:<>
      <h3>{staff?"Record received funds":automatic?"Or pay manually":"Choose how to pay"}</h3>
      <div className="cp-actions">{options.map(m=><button key={m.id} aria-pressed={choice===m.id} onClick={()=>select(m.id)}>{m.kind} · {m.label}</button>)}</div>
      {!staff&&<p>{[...kinds.filter(k=>(!automatic||k!=="Paystack")&&!options.some(m=>m.kind===k)),"More options"].join(" · ")} — coming soon</p>}
      {!options.length&&<p>{staff?"The owner can enable a destination in Payment settings for "+r.currency+".":"No payment method available for this invoice yet. Contact us in Discussion."}</p>}
    </>}
    {method&&<div className="cp-box">
      <h3>{method.kind} · {method.label}</h3>
      <p>{method.recipient} · {money(r)}</p>
      {method.kind!=="Paystack"&&<CopyValue label={method.kind==="MoMo"?"MoMo number":"Account number"} value={method.destination}/>}
      <CopyValue label="Invoice reference" value={r.payment_ref}/>
      {!staff&&!checking&&<>
        <p>Check the recipient, amount and currency. Use the invoice reference in the payment note where available.</p>
        {method.kind==="Paystack"&&<a className="cp-primary" href={method.destination} target="_blank" rel="noopener noreferrer">Pay with Paystack ↗</a>}
      </>}
      {(staff||!checking)&&<form onSubmit={e=>{
        const values=fields(e);
        if(staff&&!window.confirm("Have you independently verified receipt of "+money(r)+" for "+r.payment_ref+"? This will mark it paid."))return;
        void submit({...values,action:staff?"paid":"report",method:method.id,record:r.id});
      }}>
        <label>{staff?"Verified transaction ID":"Transaction ID after payment"}<input name="reference" minLength={3} maxLength={120} required autoComplete="off"/></label>
        <small>{staff?"Verify funds in the receiving account first.":"Staff will check the payment. Never enter a PIN, card number or password."}</small>
        <button className="cp-primary">{staff?"Confirm receipt":"Report payment"}</button>
      </form>}
    </div>}
    {staff&&(checking?<details><summary>Request a correction</summary><form onSubmit={e=>void submit({...fields(e),action:"reject",record:r.id})}>
      <label>Reason for the client<textarea name="body" required maxLength={500}/></label><button>Return to due</button>
    </form></details>:<button onClick={()=>{if(window.confirm("Void invoice "+r.payment_ref+"?"))void submit({action:"void",record:r.id})}}>Void invoice</button>)}
  </div>;
}
