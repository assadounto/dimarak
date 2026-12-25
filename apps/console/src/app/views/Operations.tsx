"use client";
import {useEffect,useState,type FormEvent} from "react";
import {ShieldCheck,Monitor,History,RefreshCw,Workflow} from "lucide-react";
import {DataTable} from "../../../../../packages/ui/Panel";
import {request} from "../request";


const titles={support:"Support centre",billing:"Billing",automation:"Automation",analytics:"Business analytics",security:"Security"};
type Area=keyof typeof titles;
type Row={id:string;title:string;name:string;enquiry:string;label:string;state:string;amount:string;currency:string;payment_ref:string;paid_at:string;due:string;next_due:string;months:number;priority:string;topic:string;status:string;revision:number;assignee:string;updated:string;device:string;created:string;expires_at:string;current_session:boolean};
type Data={items:Row[];plans:Row[];people:Row[];url:string;history:Row[];rules:{name:keyof typeof rules;enabled:boolean}[];more:boolean;
 months:{month:string;accounts:number;paid:string}[];services:{topic:string;leads:number;quotes:number;wins:number;customers:number}[];tickets:{topic:string;total:number;closed:number}[]};
const rules={
 welcome:["Welcome new accounts","Send a getting started alert at registration. Email requires the owner’s EmailPad sender."],
 reminders:["Reminders","Notify staff of tasks and follow-ups. Send invoice reminders to staff and clients according to their preferences."],
 kickoff:["Project kickoff","Create a task due in two days when a client approves a quote. Assign it to the project manager."]
};
const currencies=["GHS","USD","GBP","EUR"];
const priorities=["Normal","High","Low"];
const options=(values:string[])=>values.map(v=><option key={v}>{v}</option>);
const date=(s:string)=>new Date(s).toLocaleString();
const money=(n:string,c:string)=>c+" "+(Number(n)/100).toLocaleString("en",{minimumFractionDigits:2,maximumFractionDigits:2});
const fields=(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget))};

export function Operations({area,staff=false,refresh=0}:{area:Area;staff?:boolean;refresh?:number}){
 const [data,set]=useState<Data>(),[error,report]=useState(""),[busy,wait]=useState(false),[saved,say]=useState("");
 const [q,search]=useState(area==="analytics"?"GHS":""),[page,go]=useState(1),[version,reload]=useState(0),[offer,propose]=useState("");
 const [ticket,edit]=useState("");
 const endpoint="/operations/"+area;
 const project=(id:string,billing=false)=>(staff?"/admin":"/client")+"?project="+id+(billing?"&billing=1":"")+"#projects";
 useEffect(()=>{
   if(area==="billing"&&staff){
     const url=new URL(location.href);
     propose(url.searchParams.get("offer")||"");
     if(url.searchParams.has("offer")){url.searchParams.delete("offer");history.replaceState(history.state,"",url.href)}
   }
 },[area,staff]);
 useEffect(()=>{
   let active=true;
   report("");set(undefined);edit("");
   request<Data>(endpoint+"?staff="+Number(staff)+"&page="+page+"&q="+encodeURIComponent(q)).then(d=>{if(active)set(d)}).catch(e=>{if(active)report(e.message)});
   return ()=>{active=false};
 },[endpoint,staff,page,q,version,refresh]);
 async function save(body:Record<string,unknown>){
   if(busy)return;
   report("");say("");wait(true);
   try{
     const result=await request<{id?:string}>(endpoint,"POST",body);
     if(result.id){location.assign(project(result.id));return}
     if(body.action==="propose"){propose("");history.replaceState(history.state,"","/admin#billing")}
     say(body.action==="propose"?"Offer sent for client approval.":"Changes saved.");
     reload(v=>v+1);
   }catch(e){report((e as Error).message)}finally{wait(false)}
 }
 return <section className="cp" data-area={area}>
  {!staff&&<div className="cp-heading"><div><h1>{titles[area]}</h1>
      <p>{area==="security"?"Manage sign-in protection and review your devices.":area==="billing"?"Review subscriptions, invoices and payment history.":"Open a request or follow up on a conversation."}</p></div>
    <button disabled={busy} onClick={()=>reload(v=>v+1)}><RefreshCw size={15}/>Refresh</button></div>}
  {error&&!ticket&&<p role="alert" className="cp-error">{error}</p>}
  {saved&&<p role="status">{saved}</p>}
  {!data&&!error&&<p role="status">Loading…</p>}
  <fieldset disabled={busy}>
   {area==="support"&&!staff&&<details className="cp-box"><summary>Open a ticket</summary>
    <form onSubmit={e=>save(fields(e))}>
     <div className="cp-fields"><label>Product<select name="topic">{options(["Apps","EmailPad","VPS Launchpad","Billing","Project","Other"])}</select></label>
      <label>Priority<select name="priority">{options(priorities)}</select></label></div>
     <label>Subject<input name="title" maxLength={100} required/></label>
     <label>What happened?<textarea rows={4} name="body" required maxLength={3000}/></label>
     <p>Leave out passwords and keys. You can attach files after opening the ticket.</p>
     <button className="cp-primary">Create ticket</button>
    </form></details>}
   {area==="billing"&&<>
    <p>Subscriptions generate invoices up to seven days before each renewal. You pay each invoice separately. Cancellation stops future invoices.</p>
    {staff&&<a className="cp-link" href="#payments">Payment settings →</a>}
    {staff&&(offer?<form className="cp-box" onSubmit={e=>save({...fields(e),enquiry:offer,action:"propose"})}>
     <h3>Subscription offer · Project #{offer.slice(0,8)}</h3>
     <label>Service<input name="label" required maxLength={100}/></label>
     <div className="cp-fields">
      <label>Amount<input name="amount" type="number" min="0.01" step="0.01" required/></label>
      <label>Currency<select name="currency">{options(currencies)}</select></label>
      <label>Frequency<select name="months"><option value="1">Monthly</option><option value="12">Yearly</option></select></label>
      <label>First payment due<input name="date" type="date" required min={new Date().toISOString().slice(0,10)}/></label>
     </div><button className="cp-primary">Send for approval</button>
    </form>:<p>To propose a subscription, open a connected project in <a href="/admin#projects">Client projects</a> and choose Quotes &amp; invoices.</p>)}
   </>}
   {(area==="support"||area==="billing")&&<form onSubmit={e=>{const values=fields(e);go(1);search(String(values.q))}}>
    <div className="cp-actions ops-search"><input aria-label="Search" name="q" type="search" maxLength={120} placeholder={area==="billing"?"Project, status or reference":"Ticket, product or status"}/><button>Search</button></div>
   </form>}
   {data&&area==="support"&&<>
    {!data.items.length&&<p>No matching support tickets.</p>}
    {staff&&data.items.length>0&&<div className="panel platform-ui-table">
      <DataTable columns={["Ticket","Client","Priority","Status","Assigned to","Actions"]}>
       {data.items.map(t=><tr key={t.id}>
        <td><a href={project(t.id)}>{t.title}</a><small>{t.topic} · #{t.id.slice(0,8)}</small></td><td>{t.name}</td>
        <td><span className="cp-tag" data-state={t.priority}>{t.priority}</span></td><td><span className="cp-tag" data-state={t.status}>{t.status}</span></td>
        <td>{data.people.find(p=>p.id===t.assignee)?.name||"Unassigned"}</td>
        <td><button aria-expanded={ticket===t.id} onClick={()=>edit(ticket===t.id?"":t.id)}>{ticket===t.id?"Close":"Manage"}</button></td>
       </tr>)}
      </DataTable>
    </div>}
    {data.items.filter(t=>!staff||t.id===ticket).map(t=>{
     const content=<>
      <div className="cp-line"><div><small>{t.topic} · #{t.id.slice(0,8)} · {date(t.updated)}</small>
       <h3>{t.title}</h3><p>{staff?t.name+" · ":""}{t.priority} priority · {t.status}</p></div>
       <a className="cp-link" href={project(t.id)}>Discussion &amp; files →</a></div>
      {staff&&<form onSubmit={e=>save({...fields(e),id:t.id,revision:t.revision})}><div className="cp-fields">
       <label>Assigned to<select name="assignee" defaultValue={t.assignee||""}><option value="">Unassigned</option>{data.people.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
       <label>Priority<select name="priority" defaultValue={t.priority}>{options(priorities)}</select></label>
       <label>Status<select name="status" defaultValue={t.status}>{options(["New","In progress","Closed"])}</select></label>
       </div><div className="cp-actions"><button className="cp-primary">Update ticket</button><button type="button" onClick={()=>edit("")}>Cancel</button></div></form>}
     </>;
     return staff?<dialog key={t.id} aria-label="Manage ticket" ref={node=>{if(node&&!node.open)node.showModal()}} className="directory-dialog ticket-dialog" onCancel={e=>{e.preventDefault();if(!busy)edit("")}}>
       {error&&<p role="alert" className="cp-error">{error}</p>}{content}
     </dialog>:<article className="cp-box" key={t.id}>{content}</article>
    })}
   </>}
   {data&&area==="billing"&&<>
     <article className="cp-box"><h3>Subscriptions</h3>
      {!data.plans.length&&<p>No subscriptions on this page.</p>}
      {staff&&data.plans.length>0&&<DataTable columns={["Service","Client","Amount","Next due","Status","Actions"]}>
       {data.plans.map(p=><tr key={p.id}>
        <td><a href={project(p.enquiry,true)}>{p.label}</a><small>{p.title}</small></td><td>{p.name}</td>
        <td>{money(p.amount,p.currency)}<small>{p.months===1?"Monthly":"Yearly"}</small></td><td>{p.state==="Cancelled"?"—":p.next_due}</td>
        <td><span className="cp-tag" data-state={p.state}>{p.state}</span></td>
        <td>{p.state!=="Cancelled"&&<button onClick={()=>{if(confirm("Cancel this subscription? Issued invoices remain payable."))void save({action:"cancel",id:p.id})}}>Cancel</button>}</td>
       </tr>)}
      </DataTable>}
      {!staff&&data.plans.map(p=><div className="cp-line" key={p.id}>
       <div><strong>{p.label} · {money(p.amount,p.currency)} {p.months===1?"monthly":"yearly"}</strong>
       <p>{p.name} · {p.title} · {p.state}{p.state!=="Cancelled"&&" · Next due "+p.next_due}</p></div>
       {p.state!=="Cancelled"&&<div className="cp-actions">
        {!staff&&p.state==="Proposed"&&<button className="cp-primary" onClick={()=>{if(confirm("Accept recurring invoices for "+p.label+" starting "+p.next_due+"?"))void save({action:"accept",id:p.id})}}>Accept</button>}
        <button onClick={()=>{if(confirm("Cancel this subscription? Issued invoices remain payable."))void save({action:"cancel",id:p.id})}}>Cancel</button></div>}
      </div>)}
     </article>
     <article className="cp-box"><h3>Invoices &amp; payment history</h3>
      {!data.items.length&&<p>No invoices on this page.</p>}
      {staff&&data.items.length>0&&<DataTable columns={["Project","Client","Amount","Status","Due or paid","Invoice"]}>
       {data.items.map(r=><tr key={r.id}><td>{r.title}</td><td>{r.name}</td><td><strong>{money(r.amount,r.currency)}</strong></td>
       <td><span className="cp-tag" data-state={r.state}>{r.state}</span></td><td>{r.paid_at?date(r.paid_at):r.due}</td><td><a href={project(r.enquiry,true)}>{r.payment_ref||"View invoices"} →</a></td></tr>)}
      </DataTable>}
      {!staff&&data.items.map(r=><div key={r.id} className="cp-line"><div>
       <strong>{money(r.amount,r.currency)} · {r.state}</strong><p>{r.name} · {r.title} · {r.payment_ref}</p>
       <small>{r.paid_at?"Paid "+date(r.paid_at):"Due "+r.due}</small></div>
       <a className="cp-link" href={project(r.enquiry,true)}>{!staff&&r.state==="Due"?"View & pay":"View invoices"} →</a></div>)}
     </article>
   </>}
   {data&&(page>1||data.more)&&<div className="cp-actions"><button disabled={page===1} onClick={()=>go(page-1)}>Previous</button>Page {page}<button disabled={!data.more} onClick={()=>go(page+1)}>Next</button></div>}
   {data&&area==="security"&&<>
    <article className="cp-box"><h3><ShieldCheck size={18}/> Two-factor authentication</h3>
    {data.url?<><p>Open Account security, then Signing in to add an authenticator.</p><a className="cp-link" href={data.url}>Manage Dimarak Accounts →</a></>:<p>Requires Dimarak Accounts sign-in.</p>}</article>
    <article className="cp-box"><h3><Monitor size={18}/> Active app sessions</h3>
     <p>Browser names are approximate. Ending an app session leaves your separate Dimarak Accounts sign-in active.</p>
     {data.items.map(d=><div className="cp-line" key={d.id}><div><strong>{d.device}</strong><p>Signed in {date(d.created)} · Expires {date(d.expires_at)}</p></div>
      {d.current_session?<small>This session</small>:<button onClick={()=>save({id:d.id})}>End session</button>}</div>)}
     {data.items.length>1&&<button onClick={()=>{if(confirm("End all other app sessions?"))void save({id:"others"})}}>End other sessions</button>}
    </article>
    <article className="cp-box"><h3><History size={18}/> Recent sign-ins</h3>{!data.history.length&&<p>No recent sign-ins.</p>}{data.history.map((h,i)=><div className="cp-line" key={i}>{h.device}<small>{date(h.created)}</small></div>)}</article>
   </>}
   {data&&area==="automation"&&data.rules.map(r=><article className="cp-box" key={r.name}>
    <div className="cp-line"><h3><Workflow size={18}/> {rules[r.name][0]}</h3>
    <span className="cp-tag" data-state={r.enabled?"Active":"Off"}>{r.enabled?"On":"Off"}</span>
    <button onClick={()=>save({name:r.name,enabled:!r.enabled})}>{r.enabled?"Disable":"Enable"}</button></div><p>{rules[r.name][1]}</p></article>)}
   {data&&area==="analytics"&&<>
    <article className="cp-box"><div className="cp-line"><h3>Confirmed payments &amp; new accounts</h3>
    <label>Currency<select value={q} onChange={e=>search(e.target.value)}>{options(currencies)}</select></label></div>
    <DataTable columns={["Month","Payment volume","Confirmed","New accounts"]}>
    {data.months.map(m=><tr key={m.month}><td>{m.month}</td><td>
      <meter aria-label={m.month+" payments"} min={0} max={Math.max(1,...data.months.map(v=>Number(v.paid)))} value={Number(m.paid)}/>
      </td><td><strong>{money(m.paid,q)}</strong></td><td>{m.accounts}</td></tr>)}</DataTable></article>
    <article className="cp-box"><h3>Sales by service · All time</h3><p>Each enquiry counts once at each stage it reaches. Conversion measures approved quotes as a share of enquiries.</p>
    {!data.services.length&&<p>No enquiries yet.</p>}
    {!!data.services.length&&<DataTable columns={["Service","Enquiries","Quoted","Approved","Paid","Conversion"]}>{data.services.map(s=><tr key={s.topic}><td>{s.topic}</td><td>{s.leads}</td><td>{s.quotes}</td><td>{s.wins}</td><td>{s.customers}</td><td>{Math.round(100*s.wins/s.leads)}%</td></tr>)}</DataTable>}</article>
    <article className="cp-box"><h3>Support by product · All time</h3>{!data.tickets.length&&<p>No tickets yet.</p>}
    {data.tickets.map(t=><div className="cp-line" key={t.topic}>{t.topic}<span>{t.closed} of {t.total} closed</span></div>)}</article>
   </>}
  </fieldset>
 </section>
}
