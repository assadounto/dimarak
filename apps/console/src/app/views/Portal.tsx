"use client";
import {useEffect,useRef,useState} from "react";
import {Inbox,ClipboardCheck,LayoutDashboard,ClipboardList,Headphones,BriefcaseBusiness,Wallet,ShieldCheck,Menu,X,LogOut,RefreshCw,ArrowLeft,ChevronRight} from "lucide-react";
import {ThemeSwitch} from "../../../../../packages/ui/ThemeSwitch";
import {PortalSearch} from "./PortalSearch";
import {Logo,initials} from "../components/ui";
import {request} from "../request";
import type {Account} from "../types";
import {Auth} from "./Auth";
import {Projects} from "./Projects";
import {Operations} from "./Operations";
import {NotificationCentre,AlertsPanel,useAlerts} from "./Alerts";

type Session={account:Account|null;mode:"oidc"|"demo";socialProviders:string[]};
type Item={stage?:string;id:string;title:string;status:string;topic:string;priority:string;updated:string;description:string};
type Work={staff:{department:string;job:string;support:boolean};items:Item[];queue:Item[];tasks:{id:string;title:string;details:string;source:string;due:string;state:string}[]};
type Thread={project:Item;messages:{kind:string;id:string;author:string;body:string;created:string}[]};
type Summary={items:Item[];counts:{active:number;review:number;due:number;tickets:number}};
const date=(s:string)=>new Date(s).toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"});
const clientIcons={active:BriefcaseBusiness,review:ClipboardCheck,due:Wallet,tickets:Headphones};
const staffIcons=[ClipboardList,BriefcaseBusiness,Headphones,Inbox];
const links=[
 ["overview","Dashboard",LayoutDashboard],
 ["projects","Projects",BriefcaseBusiness],
 ["tasks","My tasks",ClipboardList],
 ["billing","Billing",Wallet],
 ["support","Support",Headphones],
 ["security","Security",ShieldCheck]
] as const;
export function Portal({staff}:{staff:boolean}){
 const [session,set]=useState<Session>(),[error,report]=useState(""),[open,menu]=useState(false),[view,show]=useState("overview"),[version,reload]=useState(0);
 const trigger=useRef<HTMLButtonElement>(null);
 const dismiss=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
   if(!open)return;
   const desktop=matchMedia("(min-width:801px)");
   const resize=()=>{if(desktop.matches)menu(false)};
   const button=trigger.current;
   desktop.addEventListener("change",resize);
   dismiss.current?.focus({preventScroll:true});
   return ()=>{
     desktop.removeEventListener("change",resize);
     button?.focus({preventScroll:true});
   };
 },[open]);
 const base=staff?"/staff":"/client",title=staff?"Staff portal":"Client portal";
 const nav=links.filter(([id])=>staff?id!=="billing":id!=="tasks");
 async function load(){
   try{set(await request<Session>("/session"));report("")}catch(e){report((e as Error).message)}
 }
 useEffect(()=>{
   const change=()=>{
     const q=new URLSearchParams(location.search);
     const target=!staff&&["checkout","project","alerts","plan"].some(k=>q.has(k))?"projects":location.hash.slice(1);
     if(q.has("alerts")){q.delete("alerts");history.replaceState(history.state,"",location.pathname+(q.size?"?"+q:"")+"#projects")}
     show(nav.some(([id])=>id===target)?target:"overview");menu(false);scrollTo(0,0);
   };
   const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")menu(false)};
   change();void load();
   addEventListener("hashchange",change);addEventListener("keydown",escape);
   return ()=>{removeEventListener("hashchange",change);removeEventListener("keydown",escape)};
 },[staff]);
 async function logout(){
   try{const r=await request<{redirect:string|null}>("/auth/logout","POST",{});location.assign(r.redirect||base)}
   catch(e){report((e as Error).message)}
 }
 if(!session)return <div className="loading-screen"><Logo/>{error?<><p>{error}</p><button onClick={load}>Retry</button></>:<p>Loading {title}…</p>}</div>;
 const a=session.account;
 if(!a)return <Auth mode={session.mode} onSuccess={load} invite="" socialProviders={session.socialProviders}/>;
 if(staff&&!a.staff)return <div className="loading-screen"><Logo/><h1>Staff access required</h1><p>Ask a company administrator to add {a.email} to Staff &amp; tasks.</p>
  <a className="button secondary" href="/">Back to Apps</a><button onClick={logout}>Sign out</button>{error}</div>;
 return <div className="console admin-shell dedicated-portal" data-section={view}>
  {open&&<button className="platform-ui-backdrop" tabIndex={-1} onClick={()=>menu(false)} aria-label="Close navigation"/>}
  <aside id="portal-rail" className={"platform-ui-rail"+(open?" is-open":"")}>
   <div className="platform-ui-brand"><a href={base}><Logo small/></a><button ref={dismiss} className="platform-ui-mobile" onClick={()=>menu(false)} aria-label="Close menu"><X/></button></div>
   <nav aria-label={title}><p className="platform-ui-label">{title}</p>
    {nav.map(([id,label,Icon])=><a key={id} href={base+"#"+id} aria-current={view===id?"page":undefined} onClick={()=>menu(false)}><Icon size={17}/>{staff&&id==="support"?"Support desk":label}</a>)}
   </nav>
   <div className="platform-ui-bottom">
    {a.platformRole!=="user"&&<a href="/admin">Company admin</a>}
    <a href="/"><ArrowLeft size={16}/>Dimarak Apps</a>
    <div className="platform-ui-profile"><div className="platform-ui-identity"><div><b>{a.name}</b><small>{a.email}</small></div></div><button aria-label="Sign out" onClick={logout}><LogOut size={17}/></button></div>
   </div>
  </aside>
  <main className="platform-ui-main" inert={open}>
   <header className="platform-ui-top">
    <button ref={trigger} className="platform-ui-mobile" aria-label="Open menu" aria-controls="portal-rail" aria-expanded={open} onClick={()=>menu(true)}><Menu/></button>
    <strong>{title}</strong><ChevronRight size={14}/><span>{nav.find(([id])=>id===view)?.[1]}</span>
    <div className="platform-ui-tools"><PortalSearch pages={nav} current={view} base={base}/><button aria-label="Refresh" onClick={()=>reload(n=>n+1)}><RefreshCw size={17}/></button><NotificationCentre/><ThemeSwitch/><div className="crm-account"><span className="dir-avatar portal-initials">{initials(a.name)}</span><div><b>{a.name}</b><small>{title}</small></div></div></div>
   </header>
   <div className="platform-ui-content">
    {error&&<p role="alert">{error}</p>}
    {view==="security"?<Operations area="security" refresh={version}/>:staff?<Desk key={view} view={view} refresh={version}/>:
     view==="projects"?<Projects account={a} refresh={version}/>:view==="billing"||view==="support"?<Operations key={view} area={view} refresh={version}/>:<Home name={a.name} refresh={version}/>}
   </div>
  </main>
 </div>
}
function Home({name,refresh}:{name:string;refresh:number}){
 const [data,set]=useState<Summary>(),[error,report]=useState("");
 const alerts=useAlerts();
 useEffect(()=>{let active=true;request<Summary>("/company/clients").then(d=>{if(active){set(d);report("")}}).catch(e=>{if(active)report(e.message)});return ()=>{active=false}},[refresh]);
 return <section className="cp">
   <div className="cp-heading"><div><h1>Welcome, {name.split(" ")[0]}</h1><p>Manage the work you’ve commissioned from Dimarak.</p></div><a className="cp-primary" href="/client?plan=1#projects">Plan a project →</a></div>
   {error&&<p role="alert">{error}</p>}
   {data&&<fieldset className="portal-overview">
     <div className="cp-stats">{([["active","Active projects","projects"],["review","Awaiting review","projects"],["due","Invoices due","billing"],["tickets","Open tickets","support"]] as const).map(([k,label,target])=>{const Icon=clientIcons[k];return <a key={k} href={"#"+target}><Icon size={20}/>{label}<b>{data.counts[k]}</b></a>})}</div>
     <article className="cp-box"><div className="cp-line"><h3>Recent projects</h3><a href="#projects">View all →</a></div>
      {!data.items.length&&<p>Plan a project or open Projects to connect an existing enquiry.</p>}
      {data.items.map(p=><div key={p.id} className="cp-line"><a className="project-jump" href={"/client?project="+p.id+"#projects"}><BriefcaseBusiness size={16}/>{p.title}</a><small>{p.stage||p.status} · {date(p.updated)}</small></div>)}
     </article>
     <article className="cp-box"><h3>Latest updates</h3><AlertsPanel feed={alerts} compact/></article>
   </fieldset>}
 </section>
}
function Desk({view,refresh}:{view:string;refresh:number}){
 const [status,filter]=useState("");
 const [data,set]=useState<Work>(),[thread,read]=useState<Thread>(),[id,select]=useState(""),[error,report]=useState(""),[busy,wait]=useState(false),[version,reload]=useState(0);
 useEffect(()=>{
   let active=true;
   report("");
   Promise.all([request<Work>("/company/work"),id?request<Thread>("/company/thread?q="+encodeURIComponent(id)):undefined]).then(([d,t])=>{
     if(active){set(d);read(t)}
   }).catch(e=>{if(active){set(undefined);read(undefined);report(e.message)}});
   return ()=>{active=false};
 },[refresh,version,id]);
 async function save(action:string,key:string,extra:object={}){
   wait(true);report("");
   try{await request("/company/work","POST",{action,id:key,...extra});if(action==="claim")select(key);reload(n=>n+1);return true}
   catch(e){report((e as Error).message);return false}finally{wait(false)}
 }
 if(!data)return <section className="cp"><p role="status">{error||"Loading assignments…"}</p>{id&&<button onClick={()=>select("")}>Back</button>}</section>;
 const {staff,tasks,items,queue}=data;
 const projects=items.filter(i=>!i.priority),tickets=items.filter(i=>i.priority);
 const list=view==="support"?tickets:projects;
 const pending=tasks.filter(t=>t.state!=="Done");
 const p=thread?.project,home=view==="overview";
 const visibleTasks=home?pending.slice(0,5):tasks.filter(t=>!status||t.state===status);
 return <section className="cp">
   <div className="cp-heading"><div><h1>{home?"My work":view==="tasks"?"My tasks":view==="support"?"Support desk":"Assigned projects"}</h1><p>{staff.department} · {staff.job}</p></div></div>
   {error&&<p role="alert" className="cp-error">{error}</p>}
   <fieldset className={home&&!id?"portal-overview":undefined} disabled={busy}>
   {id?<><button onClick={()=>{select("");read(undefined)}}>← Back to assignments</button>
    {p&&thread&&p.id===id&&<>
      <article className="cp-box"><div className="cp-line"><h3>{p.title}</h3><small>{p.status} · {p.topic}</small></div>
       {!p.priority&&<p className="cp-body">{p.description}</p>}
       {p.priority&&<button onClick={()=>save(p.status==="Closed"?"reopen":"close",id)}>{p.status==="Closed"?"Reopen ticket":"Close ticket"}</button>}
      </article>
      <article className="cp-box"><h3>Client conversation</h3>
       {!thread.messages.length&&<p>No messages yet.</p>}
       {thread.messages.map(m=><div key={m.id} className="cp-history"><strong>{m.author}</strong> <small>{new Date(m.created).toLocaleString()}</small>{m.kind==="file"?<p><a download href={"/api/projects/"+p.id+"/files/"+m.id}>Download {m.body}</a></p>:<p className="cp-body">{m.body}</p>}</div>)}
      </article>
      {p.status!=="Closed"&&<form className="cp-box" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;if(await save("reply",id,{body:new FormData(form).get("body")}))form.reset()}}>
       <label>Message to client<textarea name="body" rows={4} maxLength={3000} required/></label><button className="cp-primary">Send reply</button>
      </form>}
    </>}
   </>:<>
    {home&&<div className="cp-stats">{[[pending.length,"Open tasks","tasks"],[projects.length,"Projects","projects"],[tickets.filter(t=>t.status!=="Closed").length,"Active tickets","support"],[queue.length,"Available tickets","support"]].map(([n,label,target],i)=>{const Icon=staffIcons[i];return <a key={label} href={"#"+target}><Icon size={20}/>{label}<b>{n}</b></a>})}</div>}
    {(home||view==="tasks")&&<article className="cp-box"><div className="cp-line"><h3>{home?"Next deadlines":"All assignments"}</h3>{home?<a href="#tasks">All tasks →</a>:
       <select aria-label="Filter tasks by status" value={status} onChange={e=>filter(e.target.value)}>
        <option value="">All statuses</option><option>Planned</option><option>In progress</option><option>Done</option>
       </select>}</div>
     {!visibleTasks.length&&(status?<p>No tasks match. <button type="button" onClick={()=>filter("")}>Clear filter</button></p>:<p>No tasks here yet.</p>)}
     {visibleTasks.map(t=><div className="cp-history" key={t.id}>
      <div className="cp-line"><div><small>{t.source} · Due {t.due}</small><h3>{t.title}</h3></div>
       <label>Status<select aria-label={"Status for "+t.title} value={t.state} onChange={e=>save(t.source==="Project"?"progress":"internal",t.id,{state:e.target.value})}>
        <option>Planned</option><option>In progress</option><option>Done</option>
       </select></label></div><p className="cp-body">{t.details}</p></div>)}
    </article>}
    {view==="support"&&<article className="cp-box"><h3>Unassigned tickets</h3>
     {!staff.support?<p>Support access is disabled for your account.</p>:!queue.length&&<p>No tickets waiting.</p>}
     {queue.map(t=><div className="cp-line" key={t.id}><div><strong>{t.topic} · {t.priority}</strong><p>#{t.id.slice(0,8)}</p></div><button onClick={()=>save("claim",t.id)}>Take ticket</button></div>)}
    </article>}
    {view!=="tasks"&&<article className="cp-box"><h3>{view==="support"?"My tickets":"My projects"}</h3>
     {!list.length&&<p>No assignments yet.</p>}
     {(home?list.slice(0,5):list).map(i=><div className="cp-line" key={i.id}><div><strong>{i.title}</strong><p>{i.status} · Updated {date(i.updated)}</p></div><button onClick={()=>select(i.id)}>Open conversation →</button></div>)}
    </article>}
   </>}
   </fieldset>
 </section>
}
