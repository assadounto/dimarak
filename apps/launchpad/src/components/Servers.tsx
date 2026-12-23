import { Activity, Boxes, RefreshCw, Server } from "lucide-react";
import { useState, useEffect } from "react";
import { Heading, request } from "../../../../packages/ui/Dashboard";

import type {Project} from "./PlanForm";
type Sample={tick:number;cpu:number;disk:number;memory:number;memoryGiB:number;diskGiB:number;uptime:number;rx:number;tx:number};
type Service={id?:string;kind:"Docker"|"System";group?:string;name:string;state:string;detail?:string;ports?:string;managed:boolean};
type Stack = { name:string; release:string; services:{ name:string; state:string; health:string }[] };
type Job = {operation:string;status:string;created_at:string;error:string};
export type Agent = {id:string; address:string; lastSeen:string|null; pending:boolean;
  samples?:Sample[];host?:{volumes:string[];backups:string[];reboot?:boolean;firewall:string};
  checked?:string;services?:Service[];truncated?:boolean; stacks?:Stack[]; history?:Job[]};

export function serverState(a:Pick<Agent,"lastSeen"|"pending"|"history">){
  if(a.history?.[0]?.status==="running")return "Busy";
  if(a.pending)return "Waiting for enrollment";
  if(!a.lastSeen)return "Enrollment expired";
  return Date.now()-Date.parse(a.lastSeen)<120000?"Online":"Offline";
}
function Inventory({agent,enabled,act}:{agent:Agent;enabled:boolean;act:(service:Service,action:string)=>void}){
  const [search,setSearch]=useState("");
  const [filter,choose]=useState("All");
  const rows=agent.services||[];
  const match=rows.filter(s=>(filter==="All"||s.kind===filter||filter==="Managed"&&s.managed)
    &&[s.name,s.group,s.detail,s.state,s.ports].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="vps-stack inventory">
    <div className="vps-line"><div className="vps-name"><Activity size={20}/><div><h3>Services</h3>
      <small>{rows.filter(s=>s.state==="running").length} running · {rows.filter(s=>s.managed).length} managed · {rows.length} total</small>
    </div></div><small>{agent.checked&&"Updated "+new Date(agent.checked).toLocaleString()}</small></div>
    <div className="inventory-tools">
      <input type="search" aria-label="Search services" placeholder="Search name, port or status" value={search} onChange={e=>setSearch(e.target.value)}/>
      <select aria-label="Service type" value={filter} onChange={e=>choose(e.target.value)}>
        {["All","Docker","System","Managed"].map(k=><option key={k}>{k}</option>)}
      </select>
    </div>
    <p className="vps-note">Only project app containers can be controlled here. Infrastructure and system services are read-only.</p>
    <div className="inventory-list">
      {match.map(s=><div className="inventory-item" key={s.id||s.name}>
        <div><strong>{s.name}</strong><small>{[s.kind,s.group,s.detail,s.ports].filter(Boolean).join(" · ")}</small></div>
        <span className={s.state==="running"&&!s.detail?.includes("unhealthy")?"badge":"chip"}>{s.detail?.includes("unhealthy")?"Unhealthy":s.state}</span>
        {s.managed&&<div className="vps-controls">
          {(s.state==="running"?["Restart","Stop"]:["created","exited"].includes(s.state)?["Start"]:[]).map(action=>
            <button key={action} className={"button "+(action==="Stop"?"danger":"secondary")} disabled={!enabled} onClick={()=>act(s,action)}>{action}</button>)}
        </div>}
      </div>)}
      {!match.length&&<p>No matching services.</p>}
    </div>
    {agent.truncated&&<p>Large inventory. Only the first services fit in this report.</p>}
  </div>
}
const jobLabel=(op:string)=>op==="template-install"?"Template install":op==="stack-redeploy"?"Release rebuild":op==="stack-status"?"Service scan":op.replace("service-","Service ");
function ServerCard({agent,owner,refresh,compact}:{compact?:boolean;agent:Agent;owner:boolean;refresh:()=>Promise<void>}){
  const [sending,setSending]=useState(false);
  const [error,setError]=useState("");
  const latest=agent.history?.[0];
  const pending=sending||latest?.status==="queued"||latest?.status==="running";
  const state=serverState(agent);
  const enabled=state==="Online"&&!pending;
  const [attempted,mark]=useState(false);
  useEffect(()=>{
    if(owner&&enabled&&!attempted&&(!agent.services||Date.now()-Date.parse(agent.checked||"")>60000)){
      mark(true);void run();
    }
  },[owner,enabled,attempted,agent.checked]);
  async function run(stack?:Stack,service?:Service,action=""){
    if(service&&!confirm(action+" "+service.name+" on "+agent.address+"? "+(action==="Stop"?"Traffic may fail until you start it again.":action==="Restart"?"This may briefly interrupt traffic.":"The container will start serving traffic.")))return;
    if(stack&&!confirm("Rebuild "+stack.name+" on "+agent.address+" from "+stack.release+"? This uses the files already on the VPS. Services may restart and briefly interrupt the dashboard."))return;
    setSending(true);setError("");
    try{
      await request("/api/agents/"+agent.id+"/stacks",service?{operation:"service-"+action.toLowerCase(),container:service.id}:stack?
        {operation:"stack-redeploy",name:stack.name,release:stack.release}:{operation:"stack-status"});
      await refresh();
    } catch(e){setError((e as Error).message);}
    finally{setSending(false);}
  }
  return <section className="panel vps-card">
    <div className="vps-line">
      <div className="vps-name"><Server size={22}/><div><h2>{agent.address}</h2>
        <small>{agent.lastSeen?"Last contact "+new Date(agent.lastSeen).toLocaleString():"Awaiting agent installation"}</small></div>
        <span className={state==="Online"?"badge":"chip"}>{state}</span></div>
      {compact&&<a className="button primary" href={"#agents/"+agent.id}>Open server →</a>}
      {owner&&<div className="vps-controls">
        {compact?null:agent.lastSeen&&<button className="button secondary" disabled={!enabled} onClick={()=>run()}><RefreshCw size={15}/> Refresh services</button>}
        <button className="button danger" data-action="revoke" data-id={agent.id} disabled={pending}>Revoke</button>
      </div>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {latest&&<p role="status" className="vps-note">{jobLabel(latest.operation)} · {latest.status}
      {latest.error?" · "+latest.error:""}</p>}
    {!compact&&<>
    {owner&&agent.services&&<Inventory agent={agent} enabled={enabled} act={(service,action)=>run(undefined,service,action)}/>}
    {owner&&agent.lastSeen&&!agent.services&&!pending&&<p className="vps-note">
      {agent.checked?"Inventory unavailable. Check the VPS helper version and Docker access.":"Refresh services to inspect this server."}</p>}
    {agent.stacks?.map(stack=><div className="vps-stack" key={stack.name}>
      <div className="vps-line"><div className="vps-name"><Boxes size={20}/><div><h3>{stack.name}</h3>
        <small>{stack.release} · {stack.services.filter(s=>s.state==="running").length} / {stack.services.length} running</small></div></div>
        {owner&&<button className="button primary" disabled={!enabled} onClick={()=>run(stack)}>Redeploy current release</button>}
      </div>
      <div className="vps-services">{stack.services.map((s,i)=><div key={s.name+i}><Activity size={15}/>
        <strong>{s.name}</strong><span className={s.health==="healthy"||(!s.health&&s.state==="running")?"badge":"chip"}>{s.health||s.state}</span></div>)}</div>
      <p className="vps-note">Last checked {agent.checked&&new Date(agent.checked).toLocaleString()}. Redeploy uses this release on the VPS. Use the CLI to publish a newer GitHub commit.</p>
    </div>)}
    {!!agent.history?.length&&<details><summary>Recent server operations</summary>
      {agent.history.map((j,i)=><div className="vps-line" key={i}><span>{new Date(j.created_at).toLocaleString()} · {jobLabel(j.operation)}</span>
        <span>{j.status} {j.error}</span></div>)}</details>}
    </>}
  </section>;
}
const sections=["Overview","Services","Projects","Databases","Storage","Backups","Logs","Security","Settings"];
function Trends({samples}:{samples:Sample[]}){
  const value=samples.at(-1);
  if(!value)return <p>Waiting for the first two resource samples from the updated agent.</p>;
  return <>
    <p>Uptime {Math.floor(value.uptime/86400)}d {Math.floor(value.uptime/3600)%24}h · Sampled {new Date(value.tick).toLocaleString()} · {samples.length} samples</p>
    <div className="host-charts">{(["cpu","memory","disk","rx","tx"] as const).map((key,i)=>{
      const peak=i<3?100:Math.max(1,...samples.map(s=>s[key]));
      const points=samples.map((s,k)=>[k*280/Math.max(1,samples.length-1),58-s[key]/peak*54].join(",")).join(" ");
      return <div className="px-card" key={key}><small>{["CPU","Memory","Disk","Network in","Network out"][i]}</small>
        <h2>{i<3?value[key]+"%":(value[key]/1024).toFixed(1)+" KiB/s"} {i===1?" of "+value.memoryGiB+" GiB":i===2?" of "+value.diskGiB+" GiB":""}</h2>
        <svg role="img" aria-label={key+" history"} width="100%" viewBox="-2 0 284 62"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>{samples.length===1&&<circle cx="0" cy={58-value[key]/peak*54} r="3" fill="currentColor"/>}</svg>
      </div>
    })}</div>
  </>
}
export function Servers({agents,owner,refresh,id,tab,plans}:{id?:string;tab?:string;plans:Project[];agents:Agent[];owner:boolean;refresh:()=>Promise<void>}){
  const agent=agents.find(a=>a.id===id);
  if(id&&!agent)return <a href="#agents">Return to VPS servers</a>;
  if(agent){
    const path="#agents/"+agent.id,items=plans.filter(p=>p.plan.vps===agent.address);
    const page=sections.find(s=>s.toLowerCase()===tab)||"Overview";
    const databases=agent.services?.filter(s=>/postgres|mysql|mariadb|redis|[-_]db[-_]/i.test(s.name))||[];
    return <article className="project-page px-stack">
      <div className="px-crumb"><a href="#agents">VPS servers</a> / {agent.address}</div>
      <div className="px-head"><h1>{agent.address}</h1><span className="px-tag">{serverState(agent)}</span></div>
      <div className="host-layout">
        <nav aria-label="Server sections">{sections.filter(name=>owner||["Projects","Overview"].includes(name)).map(name=>
          <a key={name} aria-current={page===name?"page":undefined} href={path+"/"+name.toLowerCase()}>{name}</a>)}</nav>
        <div className="px-stack">
          {page==="Overview"&&<><div className="px-card"><h2>Server overview</h2><p>{items.length} projects · {agent.services?.length??"—"} services · Last contact {agent.lastSeen?new Date(agent.lastSeen).toLocaleString():"Pending"}</p>
            {owner&&<Trends samples={agent.samples||[]}/>}</div></>}
          {page==="Services"&&owner&&<ServerCard agent={agent} owner={owner} refresh={refresh}/>}
          {page==="Projects"&&<section className="px-card"><h2>Projects · {items.length}</h2>
            {items.map(p=><a className="px-link" key={p.id} href={"#projects/"+p.id}>{p.plan.app} · {p.plan.repository} →</a>)}</section>}
          {owner&&page==="Databases"&&<section className="px-card"><h2>Database services</h2>
            <p>Detected by service name. Open the project settings to manage dependencies.</p>
            {databases.map(s=><div key={s.name} className="px-bar"><strong>{s.name}</strong><span className="px-tag">{s.state}</span></div>)}
            {items.map(p=><a key={p.id} href={"#projects/"+p.id+"/settings"}>{p.plan.app} settings →</a>)}</section>}
          {owner&&["Storage","Backups"].includes(page)&&<section className="px-card"><h2>{page==="Storage"?"Docker volumes":"Encrypted snapshots"}</h2>
            {(page==="Storage"?agent.host?.volumes:agent.host?.backups)?.map(name=><code key={name}>{name}</code>)}
            {page==="Backups"&&<p>To restore, securely copy the encrypted archive from /opt/dimarak-vps-agent/backups/ to your computer. Run <code>vps-launchpad restore</code> locally with your private age identity.</p>}
            <p>Inventory as of {agent.checked?new Date(agent.checked).toLocaleString():"the next scan"}. <a href={path+"/services"}>Refresh services</a></p>
            {page==="Backups"&&items.map(p=><a key={p.id} href={"#projects/"+p.id+"/settings"}>Back up {p.plan.app} →</a>)}</section>}
          {owner&&page==="Logs"&&<section className="px-card"><h2>Server activity</h2>{agent.history?.map(j=><div key={j.created_at}>{new Date(j.created_at).toLocaleString()} · {jobLabel(j.operation)} · {j.status} {j.error}</div>)}
            {items.map(p=><a key={p.id} href={"#projects/"+p.id+"/logs"}>View {p.plan.app} logs →</a>)}</section>}
          {owner&&page==="Security"&&<section className="px-card"><h2>Security</h2>
            <p>UFW firewall · {agent.host?.firewall||"Unknown"}</p><p>Reboot required · {agent.host?.reboot===undefined?"Unknown":agent.host.reboot?"Yes":"No"}</p>
            <p>Service controls are restricted to workspace owners and signed jobs for managed applications.</p></section>}
          {owner&&page==="Settings"&&<section className="px-card"><h2>Agent settings</h2><p>{agent.address} · {agent.id}</p>
            <a href="/agent.py" download>Download current agent</a><button className="button danger" data-action="revoke" data-id={agent.id}>Revoke connection</button></section>}
        </div>
      </div>
    </article>
  }
  return <><Heading title="VPS servers" description="Monitor connected servers and manage approved releases.">
    {owner&&<><button className="button secondary" data-action="import">Import from server</button>
      <button className="button primary" data-action="add-server">＋ Add VPS</button></>}
  </Heading>
  {agents.map(agent=><ServerCard compact key={agent.id} agent={agent} owner={owner} refresh={refresh}/>)}
  {!agents.length&&<div className="panel empty"><h3>No connected servers</h3><p>Add your VPS and install the agent to connect it.</p></div>}
  </>;
}
