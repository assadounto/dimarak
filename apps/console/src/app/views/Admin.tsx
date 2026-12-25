"use client";

import { useEffect, useRef, useState } from "react";
import {NotificationCentre} from "./Alerts";
import {Clients} from "./Clients";
import {PortalSearch} from "./PortalSearch";
import {Directory} from "./Directory";
import {Operations} from "./Operations";
import {Pipeline,Finance,lanes,fmt,projectLink,type Board} from "./Business";
import { Rocket,ChevronDown,ContactRound,ChartColumn,Headphones,ReceiptText,CreditCard,Monitor,Images,IdCard, Settings2,Columns3,Wallet,Activity, ArrowLeft, ArrowUpRight, Building2, ChevronRight, Grid2X2, History, LayoutDashboard,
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
  ["overview","Overview",LayoutDashboard,"Company overview","Account growth, product adoption and recent activity."],
  ["staff","Staff & tasks",ContactRound,"Staff & tasks","Manage staff access, departments and internal to-dos."],
  ["accounts","User accounts",Users,"User accounts","Find accounts and manage their platform access."],
  ["workspaces","Workspaces",Building2,"Workspaces","Review owners, membership, pending invitations and enabled apps."],
  ["applications","Applications",Grid2X2,"Applications","See which products are enabled across workspaces."],
  ["enquiries","Enquiries",Inbox,"Website enquiries","Review messages from dimarak.com and follow up by email."],
  ["clients","Clients",ContactRound,"Clients","Contact details, projects and payments by client email."],
  ["pipeline","Sales pipeline",Columns3,"Sales pipeline","Track sales opportunities and open quotations."],
  ["support","Support",Headphones,"Support","Assign tickets and reply to clients."],
  ["payments","Payment settings",CreditCard,"Payment settings","Configure checkout and manual payment instructions."],
  ["billing","Invoices & plans",ReceiptText,"Invoices & subscriptions","Manage subscription offers and invoices."],
  ["analytics","Analytics",ChartColumn,"Analytics","Review sales and service performance."],
  ["automation","Automation",Settings2,"Automation","Manage automatic updates."],
  ["finance","Finance report",Wallet,"Finance","Review payments, expenses and expected receipts."],
  ["projects","Client projects",Briefcase,"Client projects","Manage quotes, delivery and payment verification."],
  ["portfolio","Portfolio",Images,"Portfolio","Save drafts and publish case studies to dimarak.com."],
  ["team","Public team",IdCard,"Public team profiles","Manage the people shown on Dimarak’s About page."],
  ["admins","Administrators",ShieldCheck,"Administrators","Only the platform owner can grant or revoke admin access."],
  ["sessions","Sessions",Monitor,"Active sessions","View signed-in accounts and end their Dimarak app sessions."],
  ["audit","Audit log",History,"Audit log","Review role changes and session actions across the platform."],
] as const;
type Section = typeof sections[number][0];
const groups:[string,Section[]][] = [
  ["Company",["overview","staff","analytics","automation"]],
  ["Client work",["enquiries","pipeline","clients","projects","support"]],
  ["Billing & finance",["billing","finance","payments"]],
  ["Products",["accounts","workspaces","applications"]],
  ["Website",["portfolio","team"]],
  ["Access & security",["admins","sessions","audit"]]
];
const groupFor=(section:Section)=>groups.find(([,ids])=>ids.includes(section))![0];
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

const railPreference="dimarak-admin-groups-v1";
function savedGroups(){
  try{
    const value:unknown=JSON.parse(sessionStorage.getItem(railPreference)||"null");
    if(Array.isArray(value))return groups.map(([name])=>name).filter(name=>value.includes(name));
  }catch{/* Private browsing can block storage. */}
  return ["Products","Website","Access & security"];
}

export function Admin() {
  const [session,setSession] = useState<Session>();
  const [error,setError] = useState("");
  const [section,setSection] = useState<Section>("overview");
  const [collapsed,collapse]=useState<string[]>(["Products","Website","Access & security"]);
  const toggleRef=useRef<HTMLButtonElement>(null);
  const [open,setOpen] = useState(false);
  const [refresh,setRefresh] = useState(0);
  async function load(){
    setError("");
    try { setSession(await request<Session>("/session")); }
    catch(err){ setError((err as Error).message); }
  }
  useEffect(()=>{
    void load();
    const change=()=>{
      const next=currentSection();
      setSection(next);
      collapse(old=>old.filter(name=>name!==groupFor(next)));
      setOpen(false);
      window.scrollTo(0,0);
      document.title=sections.find(([key])=>key===next)![1]+" · Dimarak Admin";
    };
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"&&!document.querySelector("dialog[open]"))setOpen(false);};
    collapse(savedGroups());
    change();
    window.addEventListener("hashchange",change);
    window.addEventListener("keydown",escape);
    return ()=>{window.removeEventListener("hashchange",change);window.removeEventListener("keydown",escape);};
  },[]);
  useEffect(()=>{
    if(session?.account) document.querySelector('#admin-rail a[aria-current]')?.scrollIntoView({block:"nearest"});
  },[section,open,session]);
  useEffect(()=>{
    if(!open)return;
    const desktop=window.matchMedia("(min-width:801px)");
    const closeOnResize=()=>{if(desktop.matches)setOpen(false)};
    const button=toggleRef.current;
    desktop.addEventListener("change",closeOnResize);
    document.querySelector<HTMLButtonElement>('#admin-rail [aria-label="Close menu"]')?.focus({preventScroll:true});
    return ()=>{
      desktop.removeEventListener("change",closeOnResize);
      button?.focus({preventScroll:true});
    };
  },[open]);
  function toggleGroup(name:string){
    const next=collapsed.includes(name)?collapsed.filter(n=>n!==name):[...collapsed,name];
    collapse(next);
    try{sessionStorage.setItem(railPreference,JSON.stringify(next))}catch{/* Keep in memory. */}
  }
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
  return <div className="console admin-shell company-admin" data-section={section}>
    {open && <button className="platform-ui-backdrop" aria-label="Close navigation" onClick={()=>setOpen(false)}/>}
    <aside id="admin-rail" className={"platform-ui-rail"+(open?" is-open":"")}>
      <div className="platform-ui-brand"><a href="#overview" onClick={()=>setOpen(false)}><Logo small/></a>
        <button className="platform-ui-mobile" aria-label="Close menu" onClick={()=>setOpen(false)}><X/></button></div>
      <nav aria-label="Administration">
        {groups.map(([name,ids],index)=>{
          const expanded=!collapsed.includes(name);
          return <div key={name} className="admin-group">
            <button className="admin-group-title" aria-expanded={expanded} aria-controls={"group-"+index}
              onClick={()=>toggleGroup(name)}>
              {name}<ChevronDown size={14}/>
            </button>
            <div id={"group-"+index} hidden={!expanded}>
              {ids.map(key=>{
                const [id,text,Icon]=sections.find(([route])=>route===key)!;
                return <a key={id} href={"#"+id} aria-current={section===id?"page":undefined} onClick={()=>setOpen(false)}>
                  <Icon size={17}/>{text}
                </a>
              })}
            </div>
          </div>
        })}
      </nav>
      <div className="platform-ui-bottom">
        <a className="crm-cta" href="#pipeline"><Rocket size={32} strokeWidth={1.6}/><b>Sales pipeline</b><small>Track leads and quotes</small><span>Open pipeline</span></a>
        <details className="admin-portals"><summary><Grid2X2 size={16}/> Switch portal <ChevronDown size={14}/></summary>
          <a href="/"><ArrowLeft size={16}/>Dimarak Apps</a>
          <a href="/client">Client portal</a>{account.staff&&<a href="/staff">Staff portal</a>}
        </details>
        <div className="platform-ui-profile"><IdentityCell person={account} subtitle={account.platformRole==="owner"?"Platform owner":"Administrator"}/>
          <button title="Sign out" aria-label="Sign out" onClick={logout}><LogOut size={17}/></button></div>
      </div>
    </aside>
    <main className="platform-ui-main" inert={open}>
      <header className="platform-ui-top"><button ref={toggleRef} aria-label="Open admin navigation" className="platform-ui-mobile" aria-expanded={open}
        aria-controls="admin-rail" onClick={()=>setOpen(true)}><Menu/></button>
        <strong>Admin</strong><span className="admin-crumb"><ChevronRight size={14}/>{groupFor(section)}<ChevronRight size={14}/>{label}</span>
        <div className="platform-ui-tools"><PortalSearch pages={sections} current={section} groupName={id=>groupFor(id as Section)}/><button title="Refresh data" aria-label="Refresh data" onClick={()=>setRefresh(n=>n+1)}>
          <RefreshCw size={17}/></button><NotificationCentre/><ThemeSwitch/><div className="crm-account"><span className="dir-avatar portal-initials">{initials(account.name)}</span><div><b>{account.name}</b><small>{account.platformRole==="owner"?"Platform owner":"Administrator"}</small></div></div></div>
      </header>
      <div className="platform-ui-content">
        {section!=="staff"&&<div className="platform-ui-title"><h1>{title}</h1><p>{description}</p></div>}
        {error && <p className="alert" role="alert">{error}</p>}
        {section==="staff"?<Directory refresh={refresh}/>:(section==="support"||section==="billing"||section==="analytics"||section==="automation")?<Operations key={section} area={section} staff refresh={refresh}/>:section==="clients"?<Clients refresh={refresh}/>:section==="pipeline"?<Pipeline refresh={refresh}/>:section==="finance"?<Finance refresh={refresh}/>:(section==="projects"||section==="payments")?<Projects key={section} staff settingsOnly={section==="payments"} refresh={refresh}/>:section==="team"?<TeamEditor refresh={refresh}/>:section==="portfolio"?<PortfolioEditor refresh={refresh}/>:section==="enquiries"?<Enquiries refresh={refresh}/>:<SectionContent key={section} section={section} account={account} refresh={refresh}/>}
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
      {query&&<button className="admin-reset" onClick={()=>{setQuery("");setPage(1)}}>Clear search</button>}
      <small aria-live="polite">{loading?"Updating…":report&&!("apps" in report)?("users" in report?report.users:report.items).length+" on this page":""}</small>
      {section==="admins"&&account.platformRole==="owner"&&<a className="button secondary" href="#accounts">Manage roles <ArrowUpRight size={15}/></a>}</div>}
    {message&&<p className="platform-ui-message" role="status">{message}</p>}
    {error&&<div className="alert" role="alert">{error}</div>}
    {loading&&!report&&<p role="status">Loading data…</p>}
    {report&&("growth" in report?<Dashboard data={report} refresh={refresh}/>: "apps" in report?<Applications data={report}/>:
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
                <span className="small-note">{person.id===account.id?"You":person.role==="owner"?"Owner":"—"}</span>}</td></tr>)}
        </DataTable>:section==="workspaces"?<DataTable columns={["Workspace","Owner","Members","Pending invites","Enabled apps","Created"]}>
          {(report.items as Workspace[]).map(w=><tr key={w.id}><td><b>{w.name}</b></td><td>{w.owners}</td>
            <td>{w.members}</td><td>{w.pending}</td><td>{w.apps?.join(", ")||"—"}</td><td>{date(w.created_at)}</td></tr>)}
        </DataTable>:<DataTable columns={["Action","Account","Changed by","Time"]}>
          {(report.items as Event[]).map(e=><tr key={e.id}><td>{e.action}</td><td>{e.target}</td><td>{e.actor}</td><td>{stamp(e.created_at)}</td></tr>)}
        </DataTable>}
        {!("users" in report?report.users:report.items).length&&<p className="platform-ui-empty">{query?"No matches. Try a different search.":"No records yet."}</p>}
        {(page>1||report.more)&&<div className="platform-ui-pages"><button className="button compact secondary" disabled={busy||loading||page===1} onClick={()=>setPage(page-1)}>Previous</button>
          <span aria-live="polite">{loading?"Updating…":"Page "+page}</span>
          <button className="button compact secondary" disabled={busy||loading||!report.more} onClick={()=>setPage(page+1)}>Next</button></div>}
      </div>)}
  </>;
}

const metrics:[keyof Overview["totals"],string,LucideIcon,Section][]=[
  ["accounts","Total users",Users,"accounts"],["workspaces","Workspaces",Building2,"workspaces"],
  ["active","Signed-in users",Activity,"sessions"],["admins","Admins & owner",ShieldCheck,"admins"],
];
export function Dashboard({data,refresh=0}:{data:Overview;refresh?:number}){
  const [board,setBoard]=useState<Board>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    let current=true;
    fail(false);
    request<Board>("/pipeline?q=&page=1").then(result=>{if(current)setBoard(result)})
      .catch(()=>{if(current){fail(true);setBoard(undefined)}});
    return ()=>{current=false};
  },[refresh]);
  const [period,setPeriod]=useState(14);
  const days=Array.from({length:period},(_,i)=>{
    const key=new Date(Date.now()-(period-1-i)*86400000).toISOString().slice(0,10);
    return {key,count:data.growth.find(d=>d.day===key)?.count||0};
  });
  const peak=Math.max(1,...days.map(d=>d.count));
  const points=days.map((d,i)=>({x:8+i*584/(period-1),y:146-132*d.count/peak}));
  const line=points.map(p=>p.x+","+p.y).join(" ");
  const latest=[...(board?.items||[])].sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated));
  const followups=latest.filter(c=>c.followup&&c.status!=="Closed"&&c.lane!=="Lost"&&c.lane!=="Won")
    .sort((a,b)=>a.followup.localeCompare(b.followup));
  const empty=failed?"Pipeline unavailable. Refresh to retry.":!board?"Loading pipeline…":"";
  return <>
    <div className="platform-ui-metrics">{metrics.map(([key,label,Icon,id])=>
      <a href={"#"+id} key={key}><span><Icon size={21}/></span>
        <small>{label}</small><b>{data.totals[key].toLocaleString()}</b></a>)}</div>
    <div className="platform-ui-grid crm-grid">
      <Panel title="Sales pipeline" className="crm-pipeline" meta={<a href="#pipeline">View board</a>}>
        <div className="crm-stages">{lanes.map(lane=>
          <div key={lane}><i/><small>{lane}</small><b>{board?(latest.find(c=>c.lane===lane)?.total||0).toLocaleString():"—"}</b></div>
        )}</div>
        {failed&&<p role="alert">{empty}</p>}
        <div className="crm-total"><span>Open quotations</span>
          <strong>{board?.potential.map(v=>fmt(v.amount,v.currency)).join(" · ")||(board?"None":"—")}</strong>
        </div>
      </Panel>
      <Panel title="Deal activity" className="crm-activity" meta={<a href="#pipeline">View all</a>}>
        {latest.slice(0,4).map(c=><a className="crm-row" key={c.id} href={projectLink(c.id)}>
          <span><Briefcase size={16}/></span><div><b>{c.title}</b><small>{c.company||c.name}</small></div><small>{c.lane}</small></a>)}
        {!latest.length&&<p className="platform-ui-empty">{empty||"New enquiries will appear here."}</p>}
      </Panel>
      <Panel title="App adoption" className="crm-apps" meta={<a href="#applications">View apps</a>}>
        <p className="platform-ui-caption">Workspaces with each app enabled</p>
        {data.apps.filter(app=>app.available).map(app=><Adoption key={app.slug} app={app} total={data.totals.workspaces}/>)}
      </Panel>
      <Panel title="New users" className="crm-chart" meta={<select aria-label="Registration period" value={period} onChange={e=>setPeriod(Number(e.target.value))}>
        {[7,14,30].map(n=><option key={n} value={n}>Last {n} days</option>)}</select>}>
        <div className="platform-ui-growth"><strong>{days.reduce((sum,d)=>sum+d.count,0)}</strong> registrations · UTC</div>
        <svg viewBox="0 0 600 158" preserveAspectRatio="none" role="group" aria-label="Daily registrations">
          <defs><linearGradient id="registration-fill" x2="0" y2="1"><stop stopColor="#337cff" stopOpacity=".35"/><stop offset="1" stopColor="#337cff" stopOpacity=".02"/></linearGradient></defs>
          {[14,47,80,113,146].map(y=><path key={y} d={"M8 "+y+"h584"} stroke="var(--line)" strokeDasharray="4 4"/>)}
          <polygon points={"8,146 "+line+" 592,146"} fill="url(#registration-fill)"/>
          <polyline points={line} stroke="var(--blue)" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke"/>
          {points.map(({x,y},i)=>{
            const label=days[i].key+" · "+days[i].count+" new users";
            return <g role="img" key={label} aria-label={label}><title>{label}</title>
              <circle cx={x} cy={y} r="3.5" fill="var(--surface)" stroke="var(--blue)" strokeWidth="2"/>
              <rect x={x-8} width="16" height="158" fill="transparent" data-label={label}/>
            </g>
          })}
        </svg>
        <div className="crm-dates">{[0,Math.floor(period/2),period-1].map(i=><time key={i}>{days[i].key.slice(5).replace("-","/")}</time>)}</div>
      </Panel>
      <Panel title="Latest users" meta={<a href="#accounts">All users</a>}>
        {data.recent.slice(0,5).map(p=><div className="platform-ui-row" key={p.id}><IdentityCell person={p}/><time>{date(p.created_at)}</time></div>)}
        {!data.recent.length&&<p className="platform-ui-empty">No registrations yet.</p>}
      </Panel>
      <Panel title="Follow-ups" meta={<a href="#pipeline">View board</a>}>
        {followups.slice(0,5).map(c=><a className="crm-row" href={projectLink(c.id)} key={c.id}>
          <time dateTime={c.followup}>{new Date(c.followup+"T00:00:00Z").toLocaleDateString("en",{month:"short",day:"numeric",timeZone:"UTC"})}</time>
          <div><b>{c.title}</b><small>{c.manager||c.name}</small></div></a>)}
        {!followups.length&&<p className="platform-ui-empty">{empty||"No follow-ups on recent deals."}</p>}
      </Panel>
      <Panel title="Admin activity" meta={<a href="#audit">Audit log</a>}>
        {data.events.slice(0,5).map(e=><div className="platform-ui-row" key={e.id}><div><b>{e.action}</b><small>{e.target}</small></div><time title={stamp(e.created_at)}>{date(e.created_at)}</time></div>)}
        {!data.events.length&&<p className="platform-ui-empty">No admin activity yet.</p>}
      </Panel>
    </div>
    <nav className="admin-shortcuts" aria-label="Company shortcuts">
      {(["staff","enquiries","projects","support","finance"] as const).map(key=>{
        const [id,label,Icon]=sections.find(([id])=>id===key)!;
        return <a key={id} href={"#"+id}><Icon size={16}/>{label}<ArrowUpRight size={14}/></a>
      })}
    </nav>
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
