"use client";

import { useEffect, useState } from "react";
import {PortalSearch} from "./PortalSearch";
import {Directory} from "./Directory";
import {Operations} from "./Operations";
import {Pipeline,Finance} from "./Business";
import { Settings2,Columns3,Wallet,Activity, ArrowLeft, ArrowUpRight, Building2, ChevronRight, Grid2X2, History, LayoutDashboard,
  Briefcase, Inbox, LogOut, Menu, RefreshCw, Search, ShieldCheck, Users, X, type LucideIcon } from "lucide-react";
import { DataTable, Panel } from "../../../../../packages/ui/Panel";
import { ThemeSwitch } from "../../../../../packages/ui/ThemeSwitch";
import { Logo, Status, date, initials, iconMap } from "../components/ui";
import { request } from "../request";
import type { Account } from "../types";
import { Projects } from "./Projects";
import { TeamEditor } from "./TeamEditor";
import { PortfolioEditor } from "./PortfolioEditor";
import { Enquiries } from "./Enquiries";
import { Auth } from "./Auth";

const sections = [
  ["overview","Dashboard",LayoutDashboard,"Platform overview","Monitor account growth, workspace activity and access."],
  ["staff","Staff & tasks",Users,"Staff & tasks","Manage staff access, departments and internal to-dos."],
  ["accounts","Users",Users,"Users","Find accounts and manage their platform access."],
  ["workspaces","Workspaces",Building2,"Workspaces","Review owners, membership, pending invitations and enabled apps."],
  ["applications","Applications",Grid2X2,"Applications","See which products are enabled across workspaces."],
  ["enquiries","Enquiries",Inbox,"Website enquiries","Review messages from dimarak.com and follow up by email."],
  ["pipeline","Sales pipeline",Columns3,"Sales pipeline","Track sales opportunities and open quotations."],
  ["support","Support",Inbox,"Support","Assign tickets and reply to clients."],
  ["billing","Billing",Wallet,"Billing","Manage subscription offers and invoices."],
  ["analytics","Analytics",Activity,"Analytics","Review sales and service performance."],
  ["automation","Automation",Settings2,"Automation","Manage automatic updates."],
  ["finance","Finance",Wallet,"Finance","Review payments, expenses and expected receipts."],
  ["projects","Project CRM",Briefcase,"Client projects","Manage quotes, delivery and payment verification."],
  ["portfolio","Portfolio",Briefcase,"Portfolio","Save drafts and publish case studies to dimarak.com."],
  ["team","Team",Users,"Team profiles","Manage the people shown on Dimarak’s About page."],
  ["admins","Administrators",ShieldCheck,"Administrators","Only the platform owner can grant or revoke admin access."],
  ["sessions","Sessions",Activity,"Active sessions","View signed-in accounts and end their Dimarak app sessions."],
  ["audit","Audit log",History,"Audit log","Review role changes and session actions across the platform."],
] as const;
type Section = typeof sections[number][0];
type Session = { mode:"oidc"|"demo"; account:Account|null; socialProviders:string[] };
type Identity = Pick<Account,"id"|"name"|"email"|"created_at">;
type Person = Identity & { role: Account["platformRole"]; eligible:boolean; workspaces:number; sessions:number; latest:string; expires:string };
type Workspace = { id:string; name:string; owners:string; created_at:string; pending:number; members:number; apps:string[]|null };
type App = {slug:string; name:string; category:string; icon:string; available:boolean; connected:boolean; stage:string; count:number; latest:string|null};
type Event = {id:string; actor:string; target:string; action:string; created_at:string};
type Summary = { totals:Record<"accounts"|"admins"|"workspaces"|"active",number>; apps:App[] };
type Overview = Summary & { growth:{day:string;count:number}[]; recent:Identity[]; events:Event[] };
type Page<T> = {items:T[]; more:boolean};
type Report = Overview | Summary | Page<Event> | Page<Workspace> | {users:Person[];more:boolean};
const actions = { grant:"Grant admin access", revoke:"Revoke admin access", signout:"End app sessions" };
const stamp = (value:string)=>new Date(value).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
function currentSection() {
  return sections.find(([id])=>id===location.hash.slice(1))?.[0] ?? "overview";
}

export function Admin() {
  const [session,setSession] = useState<Session>();
  const [error,setError] = useState("");
  const [section,setSection] = useState<Section>("overview");
  const [open,setOpen] = useState(false);
  const [refresh,setRefresh] = useState(0);
  async function load(){
    setError("");
    try { setSession(await request<Session>("/session")); }
    catch(err){ setError((err as Error).message); }
  }
  useEffect(()=>{
    void load();
    const change=()=>{setSection(currentSection());setOpen(false);window.scrollTo(0,0);};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false);};
    change();
    window.addEventListener("hashchange",change);
    window.addEventListener("keydown",escape);
    return ()=>{window.removeEventListener("hashchange",change);window.removeEventListener("keydown",escape);};
  },[]);
  async function logout(){
    try {
      const result=await request<{redirect:string|null}>("/auth/logout","POST",{});
      localStorage.removeItem("dimarak-workspace");
      window.location.assign(result.redirect || "/");
    } catch(err){setError((err as Error).message);}
  }
  if(!session) return <div className="loading-screen"><Logo/>{error?<><p role="alert">{error}</p>
    <button className="button secondary" onClick={load}>Try again</button></>:<p>Loading admin…</p>}</div>;
  if(!session.account) return <Auth mode={session.mode} socialProviders={session.socialProviders} invite="" onSuccess={load}/>;
  const account=session.account;
  if(account.platformRole!=="owner" && account.platformRole!=="admin") return <div className="loading-screen">
    <Logo/><h1>Admin access required</h1><p>Ask the platform owner to grant access to {account.email}.</p>
    <a className="button secondary" href="/">Back to dashboard</a><button onClick={logout}>Sign out</button>{error}</div>;
  const [,label,,title,description]=sections.find(([id])=>id===section)!;
  return <div className="console admin-shell">
    {open && <button className="platform-ui-backdrop" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}
    <aside id="admin-rail" className={"platform-ui-rail"+(open?" is-open":"")}>
      <div className="platform-ui-brand"><a href="#overview" onClick={()=>setOpen(false)}><Logo small/></a>
        <button className="platform-ui-mobile" aria-label="Close menu" onClick={()=>setOpen(false)}><X/></button></div>
      <nav aria-label="Administration">
        {sections.map(([id,text,Icon],i)=><div key={id}>
          {(i===0||id==="admins")&&<p className="platform-ui-label">{i===0?"Platform":"Access & security"}</p>}
          <a href={"#"+id} aria-current={section===id?"page":undefined} onClick={()=>setOpen(false)}>
            <Icon size={18}/>{text}{section===id&&<ChevronRight size={15}/>}</a>
        </div>)}
      </nav>
      <div className="platform-ui-bottom"><a href="/client">Client portal</a>{account.staff&&<a href="/staff">Staff portal</a>}<a href="/"><ArrowLeft size={17}/>Back to apps</a>
        <div className="platform-ui-profile"><IdentityCell person={account} subtitle={account.platformRole==="owner"?"Platform owner":"Administrator"}/>
          <button title="Sign out" aria-label="Sign out" onClick={logout}><LogOut size={17}/></button></div>
      </div>
    </aside>
    <main className="platform-ui-main">
      <header className="platform-ui-top"><button aria-label="Open admin navigation" className="platform-ui-mobile" aria-expanded={open}
        aria-controls="admin-rail" onClick={()=>setOpen(true)}><Menu/></button>
        <ShieldCheck size={18}/><strong>Company</strong><ChevronRight size={14}/><span>{label}</span>
        <div className="platform-ui-tools"><PortalSearch pages={sections}/><button title="Refresh data" aria-label="Refresh data" onClick={()=>setRefresh(n=>n+1)}>
          <RefreshCw size={17}/></button><ThemeSwitch/><span className="dir-avatar portal-initials" title={account.name}>{initials(account.name)}</span></div>
      </header>
      <div className="platform-ui-content">
        {section!=="staff"&&<div className="platform-ui-title"><h1>{title}</h1><p>{description}</p></div>}
        {error && <p className="alert" role="alert">{error}</p>}
        {section==="staff"?<Directory refresh={refresh}/>:(section==="support"||section==="billing"||section==="analytics"||section==="automation")?<Operations key={section} area={section} staff refresh={refresh}/>:section==="pipeline"?<Pipeline refresh={refresh}/>:section==="finance"?<Finance refresh={refresh}/>:section==="projects"?<Projects staff refresh={refresh}/>:section==="team"?<TeamEditor refresh={refresh}/>:section==="portfolio"?<PortfolioEditor refresh={refresh}/>:section==="enquiries"?<Enquiries refresh={refresh}/>:<SectionContent key={section} section={section} account={account} refresh={refresh}/>}
      </div>
    </main>
  </div>;
}

function IdentityCell({person,subtitle}:{person:Pick<Identity,"name"|"email">;subtitle?:string}){
  return <div className="platform-ui-identity"><span>{initials(person.name)}</span><div><b>{person.name}</b>
    <small>{subtitle||person.email}</small></div></div>;
}
function SectionContent({section,account,refresh}:{section:Section;account:Account;refresh:number}){
  const [query,setQuery]=useState("");
  const [page,setPage]=useState(1);
  const [version,setVersion]=useState(0);
  const [report,setReport]=useState<Report>();
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const directory=section!=="overview"&&section!=="applications";
  useEffect(()=>{
    let active=true;
    setLoading(true);setError("");
    const timer=setTimeout(async()=>{
      try {
        const result=await request<Report>("/admin?"+new URLSearchParams({view:section,q:query,page:String(page)}));
        if(active){
          if(page>1 && (("users" in result&&!result.users.length)||("items" in result&&!result.items.length)))setPage(page-1);
          else setReport(result);
        }
      } catch(err){if(active){setReport(undefined);setError((err as Error).message);}}
      finally{if(active)setLoading(false);}
    },query?250:0);
    return ()=>{active=false;clearTimeout(timer);};
  },[section,query,page,refresh,version]);

  async function change(person:Person,action:keyof typeof actions){
    const detail=action==="grant"?"Admins can view platform records and end ordinary users’ app sessions.":
      action==="revoke"?"Workspace memberships will stay unchanged.":"Their identity provider session may remain active.";
    if(!window.confirm(actions[action]+" for "+person.email+"?\n\n"+detail))return;
    setBusy(true);setError("");setMessage("");
    try{
      const result=await request<{message:string}>("/admin/accounts/"+person.id,"POST",{action});
      setMessage(result.message+" · "+person.email);
      setVersion(n=>n+1);
    }catch(err){setError((err as Error).message);}
    finally{setBusy(false);}
  }
  const placeholder=section==="workspaces"?"Search workspace or owner email":section==="audit"?"Search action or email":"Search name or email";
  const sessions=section==="sessions";
  return <>
    {directory&&<div className="platform-ui-filter"><label><Search size={17}/><input aria-label={placeholder} placeholder={placeholder} type="search"
      maxLength={254} value={query} onChange={e=>{setPage(1);setQuery(e.target.value);}}/></label>
      {section==="admins"&&account.platformRole==="owner"&&<a className="button secondary" href="#accounts">Manage roles <ArrowUpRight size={15}/></a>}</div>}
    {message&&<p className="platform-ui-message" role="status">{message}</p>}
    {error&&<div className="alert" role="alert">{error}</div>}
    {loading&&!report&&<p role="status">Loading data…</p>}
    {report&&("growth" in report?<Dashboard data={report}/>: "apps" in report?<Applications data={report}/>:
      <div className="panel platform-ui-table" aria-busy={loading}>
        {"users" in report?<DataTable columns={sessions?["Account","Sessions","Latest sign-in","Last expiry","Actions"]:["Account","Platform role","Workspaces","Joined","Actions"]}>
          {report.users.map(person=><tr key={person.id}><td><IdentityCell person={person}/></td>
            {sessions?<><td>{person.sessions}</td><td>{stamp(person.latest)}</td><td>{stamp(person.expires)}</td></>:
              <><td><Status tone={person.role==="owner"?"blue":person.role==="admin"?"green":"neutral"}>{person.role}</Status></td>
              <td>{person.workspaces}</td><td>{date(person.created_at)}</td></>}
            <td>{person.eligible&&person.id!==account.id&&person.role!=="owner"&&
                (sessions?person.role==="user":account.platformRole==="owner")?
                <button className="button compact secondary" disabled={busy||loading}
                  onClick={()=>change(person,sessions?"signout":person.role==="admin"?"revoke":"grant")}>
                  {sessions?"End sessions":person.role==="admin"?"Revoke admin":"Make admin"}</button>:
                <span className="small-note">{person.id===account.id?"You":"—"}</span>}</td></tr>)}
        </DataTable>:section==="workspaces"?<DataTable columns={["Workspace","Owner","Members","Pending invites","Enabled apps","Created"]}>
          {(report.items as Workspace[]).map(w=><tr key={w.id}><td><b>{w.name}</b></td><td>{w.owners}</td>
            <td>{w.members}</td><td>{w.pending}</td><td>{w.apps?.join(", ")||"—"}</td><td>{date(w.created_at)}</td></tr>)}
        </DataTable>:<DataTable columns={["Action","Account","Changed by","Time"]}>
          {(report.items as Event[]).map(e=><tr key={e.id}><td>{e.action}</td><td>{e.target}</td><td>{e.actor}</td><td>{stamp(e.created_at)}</td></tr>)}
        </DataTable>}
        {!("users" in report?report.users:report.items).length&&<p className="platform-ui-empty">{query?"No matches. Try a different search.":"No records yet."}</p>}
        <div className="platform-ui-pages"><button className="button compact secondary" disabled={busy||loading||page===1} onClick={()=>setPage(page-1)}>Previous</button>
          <span aria-live="polite">{loading?"Updating…":"Page "+page}</span>
          <button className="button compact secondary" disabled={busy||loading||!report.more} onClick={()=>setPage(page+1)}>Next</button></div>
      </div>)}
  </>;
}

const metrics:[keyof Overview["totals"],string,LucideIcon,Section][]=[
  ["accounts","Total users",Users,"accounts"],["workspaces","Workspaces",Building2,"workspaces"],
  ["active","Signed-in users",Activity,"sessions"],["admins","Admins & owner",ShieldCheck,"admins"],
];
export function Dashboard({data}:{data:Overview}){
  const [period,setPeriod]=useState(14);
  const days=Array.from({length:period},(_,i)=>{
    const key=new Date(Date.now()-(period-1-i)*86400000).toISOString().slice(0,10);
    return {key,count:data.growth.find(d=>d.day===key)?.count||0};
  });
  const peak=Math.max(1,...days.map(d=>d.count));
  return <>
    <div className="platform-ui-metrics">{metrics.map(([key,label,Icon,id])=>
      <a href={"#"+id} key={key}><span><Icon size={18}/></span><ArrowUpRight size={16}/>
        <b>{data.totals[key].toLocaleString()}</b><small>{label}</small></a>)}</div>
    <div className="platform-ui-grid">
      <Panel title="New users" meta={<select aria-label="Registration period" value={period} onChange={e=>setPeriod(Number(e.target.value))}>
        {[7,14,30].map(n=><option key={n} value={n}>Last {n} days</option>)}</select>}>
        <div className="platform-ui-growth"><strong>{days.reduce((sum,d)=>sum+d.count,0)}</strong> registrations · UTC</div>
        <div className="platform-ui-bars" aria-label="Daily registrations">{days.map(({key,count},i)=>
          <div key={key} title={key+" · "+count+" new users"} aria-label={key+" · "+count+" new users"}>
            <div style={{height:(count/peak*100)+"%"}}>{count>0&&period!==30&&<small>{count}</small>}</div>
            {(i===0||i===period-1||i===Math.floor(period/2))&&<time>{key.slice(5).replace("-","/")}</time>}
          </div>)}</div>
      </Panel>
      <Panel title="App adoption" meta={<a href="#applications">View apps</a>}>
        <p className="platform-ui-caption">Workspaces with each app enabled</p>
        {data.apps.filter(app=>app.available).map(app=><Adoption key={app.slug} app={app} total={data.totals.workspaces}/>)}
      </Panel>
      <Panel title="Latest users" meta={<a href="#accounts">All users</a>}>
        {data.recent.map(p=><div className="platform-ui-row" key={p.id}><IdentityCell person={p}/><time>{date(p.created_at)}</time></div>)}
        {!data.recent.length&&<p className="platform-ui-empty">No registrations yet.</p>}
      </Panel>
      <Panel title="Recent admin activity" meta={<a href="#audit">Audit log</a>}>
        {data.events.map(e=><div className="platform-ui-row" key={e.id}><div><b>{e.action}</b><small>{e.target}</small></div><time title={stamp(e.created_at)}>{date(e.created_at)}</time></div>)}
        {!data.events.length&&<p className="platform-ui-empty">No admin activity yet.</p>}
      </Panel>
    </div>
  </>;
}

function Adoption({app,total}:{app:App;total:number}){
  const Icon=iconMap[app.icon]||Grid2X2;
  return <div className="platform-ui-app"><div><Icon size={18}/><b>{app.name}</b><span>{app.count} / {total}</span></div>
    <progress value={app.count} max={total||1} aria-label={app.name+" adoption"}/></div>;
}
function Applications({data}:{data:Summary}){
  return <div className="platform-ui-grid platform-ui-catalog">{data.apps.map(app=><section className="panel" key={app.slug}>
    <div className="platform-ui-row"><span>{app.category}</span><Status tone={app.connected?"green":"neutral"}>{app.connected?"Connected":app.available?"Not configured":app.stage}</Status></div>
    <Adoption app={app} total={data.totals.workspaces}/>
    <p className="platform-ui-caption">{app.latest?"Last enabled "+date(app.latest):"No workspaces have enabled this app."}</p>
  </section>)}</div>;
}
