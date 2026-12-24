"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Briefcase, Check, ChevronRight, Copy, Download, FileText, MessageSquare, Plus, Printer, RefreshCw, Search } from "lucide-react";
import { request } from "../request";

type Project={created_at:string;id:string;title:string;topic:string;name:string;email:string;company:string;stage:string;status:string;description:string;connected:boolean;revision:number;updated:string;done:number;total:number;assignee:string;followup:string;overdue:boolean};
type Entry={id:string;kind:string;body:string;state:string;due:string;author:string;created:string;amount:string;currency:string;payment_ref:string;method:string;reported:string;receipt:string;paid_at:string};
type Method={id:string;kind:string;label:string;currency:string;destination:string;recipient:string;enabled:boolean};
type Summary={items:Project[];more:boolean;metrics:{leads:number;won:number;due:number};payments:Entry[];owner:boolean;methods:Method[]};
type Detail={project:Project;records:Entry[];people:{name:string;id:string}[];history:Project[];methods:Method[]};
type Payload=Record<string,unknown>;
type Submit=(fields:Payload)=>Promise<boolean>;
const money=(e:Entry)=>e.currency+" "+(Number(e.amount)/100).toLocaleString("en",{minimumFractionDigits:2,maximumFractionDigits:2});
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
    <summary>Payment settings · {methods.filter(m=>m.enabled).length} enabled</summary>
    <p>Only the platform owner can change payment destinations. Use a separate entry for each account and currency. Disable old entries before replacing them.</p>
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
export function Projects({staff=false,refresh=0}:{staff?:boolean;refresh?:number}){
  const [id,select]=useState(""),[query,search]=useState(""),[filter,filterBy]=useState("All"),[page,go]=useState(1);
  const [list,show]=useState<Summary>(),[detail,open]=useState<Detail>();
  const [version,reload]=useState(0),[error,report]=useState(""),[busy,wait]=useState(false),[loading,load]=useState(true);
  const [invite,code]=useState(""),[notice,notify]=useState("");
  useEffect(()=>{
    if(!staff)return;
    const url=new URL(window.location.href);
    const key=url.searchParams.get("project");
    if(key&&/^[a-f0-9-]{36}$/i.test(key)){
      select(key);url.searchParams.delete("project");window.history.replaceState(window.history.state,"",url.href);
    }
  },[staff]);
  const update=()=>reload(n=>n+1);
  const choose=(key:string)=>{load(true);show(undefined);select(key);open(undefined);code("");report("");notify("");window.scrollTo(0,0)};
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
  const m=list?.metrics;
  return <section className="cp" aria-label={staff?"Project CRM":"My projects"}>
    <div className="cp-heading">
      {id?<button onClick={()=>choose("")} disabled={busy}><ArrowLeft size={16}/>All projects</button>:staff?<h2>Pipeline</h2>:<div><h1>My projects</h1><p>Track your work with Dimarak across all your workspaces.</p></div>}
      <div className="cp-actions">
        <span role="status">{loading?"Loading…":busy?"Saving…":notice}</span>
        <button disabled={busy||loading} onClick={update} aria-label="Refresh projects"><RefreshCw size={16}/></button>
        {!id&&!staff&&<a className="cp-primary" href="https://dimarak.com/plan"><Plus size={16}/>Plan a project</a>}
      </div>
    </div>
    {error&&<p className="cp-error" role="alert">{error}</p>}
    <fieldset disabled={busy||!!id&&loading}>
    {!id&&<>
      {staff&&m&&<div className="cp-stats">
        <div>Enquiries<b>{m.leads}</b></div>
        <div>Approved quotes<b>{m.won} · {m.leads?Math.round(m.won*100/m.leads):0}%</b></div>
        <button onClick={()=>{search("");filterBy("Due");go(1)}}>Follow-ups due<b>{m.due}</b></button>
        <div>Confirmed receipts<b>{list?.payments.map(money).join(" · ")||"None yet"}</b></div>
      </div>}
      {staff&&list?.owner&&<Methods methods={list.methods} save={submit}/>}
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
        {list.items.map(p=><button key={p.id} onClick={()=>choose(p.id)}>
          <div><strong>{p.title}</strong><p>#{short(p.id)} · {staff?(p.company||p.name):date(p.updated)}</p></div>
          <div>{p.total>0?<span>{p.done}/{p.total} milestones</span>:staff&&!p.connected?"Guest enquiry":"Awaiting milestones"}
          {p.overdue&&<b className="cp-due">Follow up · {p.followup}</b>}</div>
          <Tag value={p.stage}/><ChevronRight size={17}/>
        </button>)}
      </div>}
      {(page>1||list?.more)&&<div className="cp-actions"><button disabled={page===1} onClick={()=>go(page-1)}>Previous</button>Page {page}<button disabled={!list?.more} onClick={()=>go(page+1)}>Next</button></div>}
    </>}
    {id&&detail&&<Project key={id} data={detail} staff={staff} submit={submit} choose={choose} invite={invite}/>}
    </fieldset>
  </section>;
}

function Project({data,staff,submit,choose,invite}:{data:Detail;staff:boolean;submit:Submit;choose:(key:string)=>void;invite:string}){
  const {project:p,records}=data;
  const [tab,change]=useState("Overview");
  const steps=records.filter(r=>r.kind==="milestone");
  const done=steps.filter(r=>r.state==="Approved").length;
  const docs=records.filter(r=>["quote","invoice"].includes(r.kind)).reverse();
  const hasInvoice=docs.some(r=>r.kind==="invoice"&&r.state!=="Void");
  const canQuote=!docs.some(r=>r.kind==="quote"&&r.state==="Approved");
  const post=(action:string)=>async(e:FormEvent<HTMLFormElement>)=>{
    const form=e.currentTarget;
    if(await submit({...fields(e),action}))form.reset();
  };
  return <>
    <div className="cp-box cp-title">
      <div className="cp-line"><div><p>Project #{short(p.id)} · {p.topic}</p><h2>{p.title}</h2></div><Tag value={p.stage}/></div>
      {steps.length>0&&<><progress value={done} max={steps.length} aria-label="Approved milestones"/><p>{done} of {steps.length} milestones approved</p></>}
      <nav aria-label="Project sections">{["Overview","Quotes & invoices","Milestones","Discussion","Files"].map(t=>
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
      {staff&&canQuote&&<form className="cp-box" onSubmit={post("quote")}>
        <h3>New proposal</h3><p>Issuing a quotation replaces any pending offer. The client sees it in their portal.</p>
        <label>Scope, deliverables, timeline and terms<textarea name="body" required maxLength={4000} rows={5}/></label>
        <div className="cp-fields"><label>Full price<input name="amount" type="number" min="0.01" step="0.01" required/></label><Currency/>
          <label>Valid through (optional)<input type="date" name="due"/></label></div>
        <button className="cp-primary">Issue quotation</button>
      </form>}
      {!docs.length&&!staff&&<div className="cp-box">No quotations or invoices yet.</div>}
      {docs.map(r=><article className="cp-box cp-doc" key={r.id}>
        <div className="cp-line"><div><small>Dimarak · {p.title}</small><h3><FileText size={17}/> {r.kind==="invoice"?"Invoice":"Quotation"} #{short(r.id)}</h3></div><Tag value={r.state}/></div>
        <strong className="cp-total">{money(r)}</strong>
        <p>Prepared for {p.company||p.name}</p>
        <p>Issued {date(r.created)} {r.due&&" · "+(r.kind==="invoice"?"Due ":"Valid through ")+r.due}</p>
        <p className="cp-body">{r.body}</p>
        {r.payment_ref&&<p>Reference <b>{r.payment_ref}</b></p>}
        {r.paid_at&&<p>Payment confirmed {date(r.paid_at)}{staff&&r.receipt?" · "+r.receipt:""}</p>}
        <button onClick={e=>{
          const card=e.currentTarget.closest("article")!;
          card.classList.add("cp-print");
          window.print();card.classList.remove("cp-print");
        }}><Printer size={16}/> Print / Save PDF</button>
        {!staff&&r.state==="Pending"&&<Decision record={r} submit={submit}/>}
        {staff&&r.kind==="quote"&&r.state==="Approved"&&!hasInvoice&&<form onSubmit={e=>void submit({...fields(e),action:"invoice",record:r.id})}>
          <label>Payment due date<input type="date" name="due" required/></label>
          <button className="cp-primary">Issue invoice for {money(r)}</button>
        </form>}
        {r.kind==="invoice"&&["Due","Checking"].includes(r.state)&&<Payment key={r.state} entry={r} staff={staff} methods={data.methods} submit={submit}/>}
      </article>)}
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

function Payment({entry:r,staff,methods,submit}:{entry:Entry;staff:boolean;methods:Method[];submit:Submit}){
  const options=methods.filter(m=>m.enabled&&m.currency===r.currency);
  const [choice,select]=useState("");
  const method=methods.find(m=>m.id===(r.method||choice)&&m.currency===r.currency&&(m.enabled||r.method===m.id));
  const checking=r.state==="Checking";
  return <div className="cp-payment">
    {checking?<><h3>Awaiting staff verification</h3><p>Reported transaction · {r.reported}</p></>:<>
      <h3>{staff?"Record received funds":"Choose how to pay"}</h3>
      <div className="cp-actions">{options.map(m=><button key={m.id} aria-pressed={choice===m.id} onClick={()=>select(m.id)}>{m.kind} · {m.label}</button>)}</div>
      {!staff&&<p>{[...kinds.filter(k=>!options.some(m=>m.kind===k)),"More options"].join(" · ")} — coming soon</p>}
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
