"use client";
import {useEffect,useState} from "react";
import {ArrowLeft,ArrowRight,Mail,Search} from "lucide-react";
import {DataTable} from "../../../../../packages/ui/Panel";
import {request} from "../request";
import {date,initials} from "../components/ui";
import {fmt,projectLink} from "./Business";

type Person={id:string;name:string;company:string;email:string;contact:string;notes:string;version:number;revision:number;active:number;projects:number;updated:string};
type RecordItem={id:string;enquiry:string;title:string;author:string;body:string;state:string;stamp:string;currency:string;amount:string;payment_ref:string};
type Result={profile?:Person;balances?:{currency:string;paid:string;due:string}[];items:(Person&RecordItem)[];more:boolean};
const tabs={projects:"Projects",payments:"Invoices & payments",messages:"Conversations"};
type Tab=keyof typeof tabs;

export function Clients({refresh}:{refresh:number}){
 const [id,open]=useState(""),[q,search]=useState(""),[page,go]=useState(1),[directoryPage,remember]=useState(1);
 const [tab,select]=useState<Tab>("projects"),[data,set]=useState<Result>(),[error,report]=useState("");
 const [version,reload]=useState(0),[busy,wait]=useState(false),[notice,say]=useState("");
 const [pending,loading]=useState(true);
 useEffect(()=>{
   let current=true;
   loading(true);report("");
   const timer=setTimeout(()=>{
     const args=new URLSearchParams({id,page:String(page),tab,q:id?"":q});
     request<Result>("/company/crm?"+args).then(result=>{
       if(current)set(result);
     }).catch(e=>{if(current)report(e.message)}).finally(()=>{if(current)loading(false)});
   },!id&&q?220:0);
   return ()=>{current=false;clearTimeout(timer)};
 },[id,q,page,tab,refresh,version]);
 const profile=data?.profile;
 function choose(key:string){
   if(!id)remember(page);
   set(undefined);open(key);select("projects");go(key?1:directoryPage);say("");window.scrollTo(0,0);
 }
 function switchTab(t:Tab){
   if(t===tab)return;
   select(t);go(1);set(d=>d&&{...d,items:[],more:false});
 }
 return <section className="cp client-book" aria-busy={pending}>
  {id?<button disabled={busy} onClick={()=>choose("")}><ArrowLeft size={16}/>All clients</button>:
   <div className="platform-ui-filter">
    <label><Search size={16}/><input type="search" maxLength={160} placeholder="Name, email, company or project" aria-label="Search clients" value={q} onChange={e=>{search(e.target.value);go(1)}}/></label>
    {q&&<button onClick={()=>{search("");go(1)}}>Clear search</button>}
   </div>}
  {error&&<p className="cp-error" role="alert">{error} <button onClick={()=>reload(v=>v+1)}>Refresh</button></p>}
  {pending&&<small role="status">Loading clients…</small>}
  {!id&&data&&!pending&&<div className="panel platform-ui-table">
   {data.items.length?<DataTable columns={["Client","Company","Projects","Open","Last updated","Actions"]}>
    {data.items.map(p=><tr key={p.id}>
     <td><div className="platform-ui-identity"><span>{initials(p.name)}</span><div><b>{p.name}</b><small>{p.email}</small></div></div></td>
     <td>{p.company||"—"}</td><td>{p.projects}</td><td>{p.active}</td><td>{date(p.updated)}</td>
     <td><button onClick={()=>choose(p.id)}>View profile <ArrowRight size={15}/></button></td>
    </tr>)}
   </DataTable>:<p className="notice-empty">{q?"No clients match your search.":"Clients will appear when you receive project enquiries."}</p>}
  </div>}
  {profile&&<div className="client-layout">
   <article className="cp-box">
    <div><h2>{profile.name}</h2>{profile.company&&<p>{profile.company}</p>}</div>
    <a className="project-jump" href={"mailto:"+profile.email}><Mail size={15}/>{profile.email}</a>
    <form key={profile.id+":"+profile.version} onSubmit={async e=>{
      e.preventDefault();wait(true);report("");say("");
      const values=Object.fromEntries(new FormData(e.currentTarget));
      try{
        await request("/projects/"+id,"POST",{...values,staff:true,action:"profile",revision:profile.revision,profileRevision:profile.version});
        say("Profile saved.");reload(v=>v+1)
      }catch(err){report((err as Error).message)}finally{wait(false)}
    }}>
     <label>Contact details<input name="contact" defaultValue={profile.contact||""} maxLength={160}/></label>
     <label>Internal notes<textarea name="notes" defaultValue={profile.notes||""} maxLength={2000} rows={5}/></label>
     <small>Visible to the platform owner and admins.</small>
     <button className="cp-primary" disabled={busy||pending}>{busy?"Saving…":"Save profile"}</button>
     <span role="status">{notice}</span>
    </form>
   </article>
   <div>
    {data.balances?.map(b=><article key={b.currency} className="cp-box cp-line">
     <div><small>Paid</small><h3>{fmt(b.paid,b.currency)}</h3></div>
     <div><small>Outstanding</small><h3>{fmt(b.due,b.currency)}</h3></div></article>)}
    <article className="cp-box cp-title">
     <nav aria-label="Client history">{(Object.keys(tabs) as Tab[]).map(t=>
      <button key={t} aria-pressed={tab===t} onClick={()=>switchTab(t)}>{tabs[t]}</button>)}</nav>
     {!pending&&!error&&!data.items.length&&<p className="notice-empty">No {tabs[tab].toLowerCase()} yet.</p>}
     {data.items.map(r=><div key={r.id} className="client-record">
       <div className="cp-line"><a href={projectLink(r.enquiry)}>{r.title} ↗</a><small>{date(r.stamp)}</small></div>
       {tab==="messages"?<><strong>{r.author}</strong><p className="cp-body">{r.body}</p></>:<div className="cp-line">
         {tab==="payments"&&<strong>{fmt(r.amount,r.currency)} · {r.payment_ref}</strong>}
         <span className="cp-tag" data-state={r.state}>{r.state}</span></div>}
     </div>)}
    </article>
   </div>
  </div>}
  {(page>1||data?.more)&&<div className="cp-actions">
   <button disabled={pending||page===1} onClick={()=>go(page-1)}>Previous</button> Page {page}
   <button disabled={pending||!data?.more} onClick={()=>go(page+1)}>Next</button>
  </div>}
 </section>;
}
