"use client";
import {useState,useEffect,type FormEvent} from "react";
import {CircleCheck,Plus,Users,Clock3,CalendarDays,Search,Ellipsis,X,TriangleAlert,Layers,ChevronRight} from "lucide-react";
import {initials} from "../components/ui";
import {request} from "../request";
type Person={id:string;name:string;email:string;issuer:string};
type Member=Person&{account:string;department:string;job:string;support:boolean};
type Data={members:Member[];matches:Person[];tasks:{id:string;name:string;title:string;due:string;assignee:string;state:string}[]};
function values(e:FormEvent<HTMLFormElement>){e.preventDefault();return Object.fromEntries(new FormData(e.currentTarget))}

export function Directory({refresh}:{refresh:number}){
 const [panel,toggle]=useState(""),[filter,find]=useState(""),[department,choose]=useState(""),[scope,limit]=useState(""),[history,show]=useState(false);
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
     say("Saved to the staff portal.");form?.reset();search("");toggle("");reload(v=>v+1);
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
 const members=data?.members||[],tasks=data?.tasks||[];
 const pending=tasks.filter(t=>t.state!=="Done");
 const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
 const counts=new Map<string,number>();
 for(const t of pending)counts.set(t.assignee,1+(counts.get(t.assignee)||0));
 const visible=members.filter(m=>(!department||m.department===department)&&(!scope||m.support===(scope==="support"))&&
   [m.name,m.email,m.job,m.department].some(v=>v.toLowerCase().includes(filter.toLowerCase().trim())));
 const selected=members.find(m=>panel==="staff-"+m.account);
 const current=tasks.find(t=>panel==="todo-"+t.id);
 function open(next:string){
   toggle(next);say("");report("");if(q)search("");
 }
 const summary=[
   {label:"Staff",amount:members.length,Icon:Users},
   {label:"Open tasks",amount:pending.length,Icon:Clock3},
   {label:"Overdue",amount:pending.filter(t=>t.due<today).length,Icon:TriangleAlert}
 ];
 return <section className="cp directory">
  <div className="cp-heading"><h1>Staff &amp; tasks</h1>
   <div className="cp-actions">
    <button onClick={()=>open("add")}><Plus size={17}/>Add staff</button>
    <button className="cp-primary" disabled={!members.length} title={members.length?"Assign an internal task":"Add staff before assigning tasks"} onClick={()=>open("task")}><CircleCheck size={17}/>Assign task</button>
   </div>
  </div>
  {saved&&<p role="status">{saved}</p>}
  {error&&!panel&&<p role="alert" className="cp-error">{error}</p>}
  {panel&&<dialog className="directory-dialog" aria-label="Staff and task details" ref={node=>{if(node&&!node.open)node.showModal()}} onCancel={e=>{e.preventDefault();if(!busy)open("")}}>
   <fieldset disabled={busy}>
    <div className="cp-line"><h2>{panel==="add"?"Add staff":panel==="task"?"Assign task":selected?.name||current?.title}</h2><button aria-label="Close" onClick={()=>open("")}><X size={17}/></button></div>
    {error&&<p role="alert" className="cp-error">{error}</p>}
    {panel==="add"&&<>
     <p>Find a person using their existing Dimarak account email.</p>
    <form onSubmit={e=>{const b=values(e);say("");search(String(b.email));reload(v=>v+1)}}>
     <div className="cp-actions ops-search"><input aria-label="Account email" type="email" name="email" required placeholder="Staff email address"/><button>Find account</button></div>
    </form>
    {q&&data&&!data.matches.length&&<p>No account matches that address.</p>}
    {data?.matches.map(p=><div key={p.id}><strong>{p.name} · {p.email}</strong><p>{p.issuer} · {p.id}</p>
     {data.members.some(m=>m.account===p.id)?<p>Already on staff.</p>:member(p.id)}</div>)}

    </>}
    {selected&&<><p>{selected.email}</p>{member(selected.account,selected)}</>}
    {panel==="task"&&data&&<form className="dir-form" onSubmit={e=>save({...values(e),action:"task"},e.currentTarget)}>
     <h3>Assign an internal to-do</h3><p>Visible to the assigned employee and company admins.</p>
     <div className="cp-fields"><label>Assign to<select name="id" required><option value="">Choose a person</option>{people}</select></label>
      <label>Due date<input type="date" name="due" required/></label></div>
     <label>Task<input name="title" maxLength={180} required/></label>
     <label>Instructions<textarea name="details" maxLength={2000} rows={3}/></label><button className="cp-primary">Assign task</button>
    </form>}

    {current&&<form onSubmit={e=>save({...values(e),action:"reassign",task:current.id})}>
     <p>{current.name} · {current.state} · Due {current.due}</p>
     <label>Reassign to<select name="id" required defaultValue={current.assignee}><option value="">Choose a person</option>{people}</select></label>
     <button className="cp-primary">Reassign</button>
    </form>}
   </fieldset>
  </dialog>}
  <div className="directory-metrics">
   {summary.map(({label,amount,Icon})=><div key={label}><div><b>{data?amount:"—"}</b><small>{label}</small></div><Icon size={22}/></div>)}
  </div>
  <div className="directory-grid">
   <article className="cp-box">
    <div className="cp-line"><h3>Staff directory</h3><a href="/staff">Staff portal →</a></div>
    <div className="directory-filters">
      <label><Search size={16}/><input aria-label="Search staff" type="search" placeholder="Search staff" value={filter} onChange={e=>find(e.target.value)}/></label>
      <select aria-label="Department filter" value={department} onChange={e=>choose(e.target.value)}><option value="">All departments</option>{[...new Set(members.map(m=>m.department))].map(v=><option key={v}>{v}</option>)}</select>
      <select aria-label="Access filter" value={scope} onChange={e=>limit(e.target.value)}><option value="">All access</option><option value="support">Support</option><option value="work">Assigned only</option></select>
    </div>
    {data&&(filter||department||scope)&&<div className="cp-line directory-reset">
      <small role="status">Showing {visible.length} of {members.length}</small>
      <button type="button" className="dir-switch" onClick={()=>{find("");choose("");limit("")}}>Clear filters</button>
    </div>}
    <div className="dir-labels"><span>Staff</span><span>Department</span><span>Open tasks</span><span>Access</span></div>
    {!data?(!error&&<p role="status">Loading staff…</p>):!members.length?<div className="dir-empty"><Users size={28}/><h3>Build your team</h3><p>Add an existing account to assign work and manage access.</p><button onClick={()=>open("add")}>Add your first staff member</button></div>:!visible.length?<p>No staff match your filters.</p>:null}
    {visible.map(m=><button className="dir-person" key={m.account} onClick={()=>open("staff-"+m.account)}>
      <span className="dir-name"><span className="dir-avatar">{initials(m.name)}</span><span><b>{m.name}</b><small>{m.job}</small></span></span>
      <span className="dir-dept"><Layers size={15}/>{m.department}</span>
      <span className="dir-count">{counts.get(m.account)||0}<span>{counts.get(m.account)===1?" open task":" open tasks"}</span></span>
      <span className="dir-access" data-support={m.support}>{m.support?"Support":"Assigned"}</span><Ellipsis size={17}/>
    </button>)}
   </article>
   <article className="cp-box">
    <div className="cp-line"><h3>{history?"Internal tasks":"Due soon"}</h3><button className="dir-switch" onClick={()=>show(!history)}>{history?"Open only":"View all"}</button></div>
    {!data?(!error&&<p>Loading tasks…</p>):!(history?tasks:pending).length?<div className="dir-empty"><CircleCheck size={27}/><p>No {history?"recent":"open"} internal tasks.</p></div>:null}
    {(history?tasks:pending.slice(0,6)).map(t=><button className="dir-task" key={t.id} onClick={()=>open("todo-"+t.id)}>
      <span><b>{t.title}</b><small>{t.name} · {t.state}</small><small data-overdue={t.state!=="Done"&&t.due<today}><CalendarDays size={14}/> Due {new Date(t.due+"T00:00:00").toLocaleDateString("en",{day:"numeric",month:"short",year:"numeric"})}</small></span>
      <span className="dir-avatar">{initials(t.name)}</span><ChevronRight size={15}/>
    </button>)}
    {history&&<p>Includes tasks completed in the past 30 days.</p>}
   </article>
  </div>
  <p>Manage project assignments in <a href="#projects">Project CRM</a> and ticket assignments in <a href="#support">Support</a>.</p>
 </section>
}
