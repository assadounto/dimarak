"use client";
import {useState,useEffect,type FormEvent} from "react";
import {request} from "../request";
type Person={id:string;name:string;email:string;issuer:string};
type Member=Person&{account:string;department:string;job:string;support:boolean};
type Data={members:Member[];matches:Person[];tasks:{id:string;name:string;title:string;due:string;assignee:string;state:string}[]};
function values(e:FormEvent<HTMLFormElement>){e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget))}

export function Directory({refresh}:{refresh:number}){
 const [data,set]=useState<Data>(),[q,search]=useState(""),[version,reload]=useState(0);
 const [busy,wait]=useState(false),[error,report]=useState(""),[saved,say]=useState("");
 useEffect(()=>{
   let active=true;
   request<Data>("/company/directory?q="+encodeURIComponent(q)).then(d=>{if(active){set(d);report("")}}).catch(e=>{if(active)report(e.message)});
   return ()=>{active=false};
 },[refresh,q,version]);
 async function save(body:object,form?:HTMLFormElement){
   wait(true);say("");report("");
   try{
     await request("/company/directory","POST",body);
     say("Saved to the staff portal.");form?.reset();search("");reload(v=>v+1);
   }catch(e){report((e as Error).message)}finally{wait(false)}
 }
 function member(id:string,m?:Member){
   return <form onSubmit={e=>{const b=values(e);void save({...b,id,action:"member",support:b.access==="yes"})}}>
    <div className="cp-fields">
     <label>Department<input name="department" placeholder="Engineering" required maxLength={70} defaultValue={m?.department}/></label>
     <label>Job title<input name="job" placeholder="Developer" required maxLength={80} defaultValue={m?.job}/></label>
     <label>Support access<select name="access" defaultValue={m?.support?"yes":"no"}><option value="no">Assigned work only</option><option value="yes">Can claim and answer tickets</option></select></label>
    </div>
    <div className="cp-actions"><button className="cp-primary">{m?"Save changes":"Grant staff access"}</button>
     {m&&<button type="button" onClick={()=>{if(confirm("Remove "+m.name+" from staff? This unassigns projects, project tasks and tickets. Internal to-dos remain available for reassignment. Other account roles stay unchanged."))void save({action:"remove",id})}}>Remove staff access</button>}</div>
   </form>
 }
 const people=data?.members.map(m=><option key={m.account} value={m.account}>{m.name} · {m.email}</option>);
 return <section className="cp">
  {error&&<p role="alert" className="cp-error">{error}</p>}{saved&&<p role="status">{saved}</p>}
  <fieldset disabled={busy}>
   <article className="cp-box"><h3>Add an existing Dimarak account</h3>
    <form onSubmit={e=>{const b=values(e);set(undefined);say("");search(String(b.email));reload(v=>v+1)}}>
     <div className="cp-actions ops-search"><input aria-label="Account email" type="email" name="email" required placeholder="Staff email address"/><button>Find account</button></div>
    </form>
    {q&&data&&!data.matches.length&&<p>No account matches that address.</p>}
    {data?.matches.map(p=><div key={p.id}><strong>{p.name} · {p.email}</strong><p>{p.issuer} · {p.id}</p>
     {data.members.some(m=>m.account===p.id)?<p>Already on staff.</p>:member(p.id)}</div>)}
   </article>
   {data&&<>
    <article className="cp-box"><h3>Staff directory · {data.members.length}</h3>
     <p>Staff sign in at <a href="/staff">/staff</a>. Manage project assignments in <a href="#projects">Project CRM</a> and ticket assignments in <a href="#support">Support</a>.</p>
     {data.members.map(m=><details key={m.account+m.job+m.department+m.support} className="cp-history">
      <summary>{m.name} · {m.department} · {m.job}</summary><p>{m.email} · {m.support?"Support enabled":"Assigned work only"}</p>
      {member(m.account,m)}</details>)}
    </article>
    {!!data.members.length&&<form className="cp-box" onSubmit={e=>save({...values(e),action:"task"},e.currentTarget)}>
     <h3>Assign an internal to-do</h3><p>Visible to the assigned employee and company admins.</p>
     <div className="cp-fields"><label>Assign to<select name="id" required><option value="">Choose a person</option>{people}</select></label>
      <label>Due date<input type="date" name="due" required/></label></div>
     <label>Task<input name="title" maxLength={180} required/></label>
     <label>Instructions<textarea name="details" maxLength={2000} rows={3}/></label><button className="cp-primary">Assign task</button>
    </form>}
    <article className="cp-box"><h3>Internal tasks</h3><p>Open work and completions from the past 30 days</p>
     {data.tasks.map(t=><details key={t.id} className="cp-history"><summary>{t.title} · {t.name} · {t.state}</summary>
      <form onSubmit={e=>save({...values(e),action:"reassign",task:t.id})}><label>Due {t.due} · Reassign to<select name="id" required defaultValue={t.assignee}><option value="">Choose a person</option>{people}</select></label><button>Reassign</button></form>
     </details>)}
    </article>
   </>}
  </fieldset>
 </section>
}
