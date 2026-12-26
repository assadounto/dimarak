import {AgentSync} from "./AgentSync";
import {Terminal} from "./Terminal";
import {Infrastructure,Security,type Grant} from "./Infrastructure";
import {VpsCare} from "./VpsCare";
import {Recovery} from "./Recovery";
import {Files} from "./Files";
import {Brush,SquareTerminal,FolderOpen} from "lucide-react";
import {Databases,type DatabaseInfo} from "./Databases";
import { Activity, Boxes, RefreshCw, Server, ServerCog, Cpu, MemoryStick, HardDrive, Network, ArrowDownLeft, ArrowUpRight, ChevronRight, Clock3, Layers3, Database, Box, Archive, ScrollText, ShieldCheck, Settings2, LayoutDashboard, FolderGit2, Container, Info, RotateCcw, Play, Square, Download, Plus, Search } from "lucide-react";
import { useState, useEffect, useId } from "react";
import { Heading, request } from "../../../../packages/ui/Dashboard";

import type {Project} from "./PlanForm";
type Sample={tick:number;cpu:number;disk:number;memory:number;memoryGiB:number;diskGiB:number;uptime:number;rx:number;tx:number};
type Service={id?:string;kind:"Docker"|"System";group?:string;name:string;state:string;detail?:string;ports?:string;managed:boolean};
export type StackService={name:string;state:string;health:string;eligible?:boolean;suggestion?:boolean;container?:string;repository?:string;branch?:string;sha?:string;rollback?:string};
type Stack = { name:string; release:string; services:StackService[] };
type Job = {instance?:string;operation:string;status:string;created_at:string;error:string};
export type StackLink={id:string; name:string; release:string; linked:string};
export type Agent = {links?:StackLink[];id:string; address:string; lastSeen:string|null; pending:boolean;
  samples?:Sample[];host?:{projectDatabases?:import("./ProjectDatabases").ProjectDatabase[];databaseScanFailed?:boolean;ageAvailable?:boolean;grants?:Grant[];updates?:number;security?:number;databases?:DatabaseInfo[];volumes:string[];backups:string[];reboot?:boolean;firewall:string};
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
    <div className="inventory-tools"><div className="host-search"><Search size={16}/>
      <input type="search" aria-label="Search services" placeholder="Search name, port or status" value={search} onChange={e=>setSearch(e.target.value)}/></div>
      <select aria-label="Service type" value={filter} onChange={e=>choose(e.target.value)}>
        {["All","Docker","System","Managed"].map(k=><option key={k}>{k}</option>)}
      </select>
    </div>
    <p className="vps-note host-info"><Info size={16}/>Only managed app containers have controls. Infrastructure and system services are read-only.</p>
    <div className="inventory-list">
      {match.map(s=><div className="inventory-item" key={s.id||s.name}>
        <div className="service-name"><span className="host-glyph">{s.kind==="Docker"?<Container size={18}/>:<ServerCog size={18}/>}</span><div><strong>{s.name}</strong><small>{[s.kind,s.group,s.detail,s.ports].filter(Boolean).join(" · ")}</small></div></div>
        <span className={s.state==="running"&&!s.detail?.includes("unhealthy")?"badge":"chip"}>{s.detail?.includes("unhealthy")?"Unhealthy":s.state}</span>
        {s.managed&&<div className="vps-controls">
          {(s.state==="running"?["Restart","Stop"]:["created","exited"].includes(s.state)?["Start"]:[]).map(action=>
            <button key={action} className={"button "+(action==="Stop"?"danger":"secondary")} disabled={!enabled} onClick={()=>act(s,action)}>{action==="Restart"?<RotateCcw size={14}/>:action==="Stop"?<Square size={14}/>:<Play size={14}/>}{action}</button>)}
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
  const latestSample=agent.samples?.at(-1);
  if(compact)return <section className="px-card host-summary">
    <div className="px-bar"><div className="px-row"><span className="px-mark"><Server size={24}/></span>
      <div><h2><a href={"#agents/"+agent.id}>{agent.address}</a></h2><small>{agent.lastSeen?"Last contact "+stamp(agent.lastSeen):"Awaiting agent installation"}</small></div>
      <State agent={agent}/></div>
      <a className="button secondary" href={"#agents/"+agent.id}>Open server <ChevronRight size={16}/></a>
    </div>
    {owner&&latestSample&&<div className="host-strips">{metrics.map(([key,label,Icon,tint])=>
      <div key={key} style={{"--hue":tint} as React.CSSProperties}><div className="px-row"><Icon size={16}/>{label}<b>{Number(latestSample[key].toFixed(1))}%</b></div>
        <div className="host-track"><i style={{width:latestSample[key]+"%"}}/></div></div>)}</div>}
    {owner&&<div className="px-bar"><a className="px-link" href={"#agents/"+agent.id+"/services"}><Boxes size={16}/>{agent.services?.filter(s=>s.state==="running").length??"—"} services running</a>
    <small>{latestSample?uptime(latestSample.uptime)+" uptime":"Waiting for measurements"}</small></div>}
    {error&&<p role="alert">{error}</p>}
  </section>;
  return <section className="px-card vps-card">
    <div className="px-bar"><h2><Boxes size={19}/>Service inventory</h2>
      {owner&&agent.lastSeen&&<button className="button secondary" disabled={!enabled} onClick={()=>run()}><RefreshCw size={15}/>Refresh services</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {latest&&<p role="status" className="vps-note">{jobLabel(latest.operation)} · {latest.status}
      {latest.error?" · "+latest.error:""}</p>}
    <>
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
    </>
  </section>;
}
const navigation={Overview:LayoutDashboard,Monitoring:Activity,Infrastructure:Network,Services:Boxes,Terminal:SquareTerminal,Files:FolderOpen,Projects:FolderGit2,Databases:Database,Storage:HardDrive,Backups:Archive,Cleanup:Brush,Logs:ScrollText,Security:ShieldCheck,Settings:Settings2};
const sections=Object.keys(navigation) as (keyof typeof navigation)[];
const metrics=[["cpu","CPU",Cpu,"#7561e4"],["memory","Memory",MemoryStick,"#2584cf"],["disk","Disk",HardDrive,"#119986"]] as const;
const stamp=(v:string|number)=>new Date(v).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"});
const uptime=(v:number)=>[Math.floor(v/86400)+"d",Math.floor(v/3600)%24+"h",Math.floor(v/60)%60+"m"].join(" ");
function State({agent}:{agent:Agent}){
 const state=serverState(agent);
 return <span className={"px-tag "+(state==="Online"?"positive":state==="Offline"?"negative":"")}><i/>{state}</span>
}
function Plot({samples,keys}:{samples:Sample[];keys:("cpu"|"memory"|"disk"|"rx"|"tx")[]}){
 const id=useId().replaceAll(":","");
 const net=keys.length===2;
 const peak=net?Math.max(1,...samples.flatMap(s=>[s.rx,s.tx])):100;
 const start=samples[0].tick, period=Math.max(1,samples.at(-1)!.tick-start);
 return <svg className="host-plot" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label={keys.join(" and ")+" history"}>
  {[12,42,72].map(y=><path key={y} d={"M0 "+y+"H300"} stroke="var(--line)" strokeDasharray="3 4"/>)}
  {keys.map((k,i)=>{
    const color=net?(i?"#159c8a":"#7460df"):"var(--hue)";
    const coords=samples.map(s=>[(s.tick-start)/period*298+1,76-s[k]/peak*70]);
    const line=coords.map(c=>c.join(",")).join(" ");
    return <g key={k}><defs><linearGradient id={id+k} x1="0" y1="0" x2="0" y2="1"><stop stopColor={color} stopOpacity=".22"/><stop offset="1" stopColor={color} stopOpacity=".015"/></linearGradient></defs>
      <polygon points={"1,80 "+line+" "+coords.at(-1)![0]+",80"} fill={"url(#"+id+k+")"}/>
      <polyline points={line} fill="none" stroke={color} strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
      {coords.length===1&&<circle cx="2" cy={coords[0][1]} r="3" fill={color}/>}
    </g>
  })}
 </svg>
}
function Trends({samples}:{samples:Sample[]}){
 const s=samples.at(-1);
 if(!s)return <p className="host-info"><Info size={16}/>Waiting for the first two resource samples from the agent.</p>;
 const rate=(v:number)=>v>=1048576?(v/1048576).toFixed(2)+" MiB/s":(v/1024).toFixed(1)+" KiB/s";
 return <>
  <div className="host-metrics">{metrics.map(([key,label,Icon,tint])=>
   <section className="px-card host-metric" key={key} style={{"--hue":tint} as React.CSSProperties}>
    <h2><span className="host-glyph"><Icon size={18}/></span>{label}</h2>
    <div className="host-number">{Number(s[key].toFixed(1))}% <small>{key==="cpu"?"utilization":"of "+(key==="memory"?s.memoryGiB:s.diskGiB)+" GiB"}</small></div>
    <Plot samples={samples} keys={[key]}/>
   </section>)}</div>
   <section className="px-card host-traffic"><div className="px-bar"><h2><Network size={19}/>Network traffic</h2>
    <div className="px-row"><span><ArrowDownLeft size={16}/>In <b>{rate(s.rx)}</b></span><span><ArrowUpRight size={16}/>Out <b>{rate(s.tx)}</b></span></div></div>
    <Plot samples={samples} keys={["rx","tx"]}/>
    <div className="px-bar"><small>{stamp(samples[0].tick)}</small><small>{samples.length} samples</small><small>{stamp(s.tick)}</small></div>
   </section>
 </>
}
type Bucket=Sample&{n:number;peakCpu:number;peakDisk:number;peakMemory:number};
function Monitoring({agent}:{agent:Agent}){
 const [hours,range]=useState(1),[error,fail]=useState(""),[data,set]=useState<{samples:Bucket[];step:number}>();
 useEffect(()=>{
   let active=true;
   set(undefined);fail("");
   async function load(){
     try{
       const result=await request<{samples:Bucket[];step:number}>("/api/agents/"+agent.id+"/metrics",{hours});
       if(active){set(result);fail("")}
     }catch(e){if(active)fail((e as Error).message)}
   }
   void load();const timer=setInterval(load,60000);
   return ()=>{active=false;clearInterval(timer)}
 },[hours,agent.id]);
 const rows=data?.samples||[];
 const volume=(k:"rx"|"tx")=>(rows.reduce((sum,row)=>sum+row[k]*row.n*15,0)/1048576).toFixed(1);
 const peak=(k:"peakCpu"|"peakMemory"|"peakDisk")=>Math.max(0,...rows.map(row=>row[k]));
 const health=agent.services?.filter(s=>s.kind==="Docker"&&(s.state!=="running"||s.detail?.includes("unhealthy")))||[];
 return <><section className="px-card">
   <div className="px-bar"><h2><Activity size={18}/>Resource history</h2><div className="px-row">{[[1,"1 hour"],[24,"24 hours"],[168,"7 days"]].map(([num,label])=>
     <button key={num} aria-pressed={hours===num} className={"button "+(hours===num?"primary":"secondary")} onClick={()=>range(Number(num))}>{label}</button>)}</div></div>
   {error&&<p role="alert">{error}</p>}
   {data&&rows.length>0?<><p>Chart values are {data.step/60000}-minute averages. Estimated traffic covers recorded samples only.</p>
     <div className="px-checks">{[["Peak CPU",peak("peakCpu")],["Peak memory",peak("peakMemory")],["Peak disk",peak("peakDisk")]].map(([label,value])=>
       <div key={label}><span>{label}</span><strong className={Number(value)>=90?"px-tag negative":""}>{Number(value).toFixed(1)}%</strong></div>)}
       <div><span>Received / sent</span><strong>{volume("rx")} / {volume("tx")} MiB</strong></div>
       <div><span>Sample coverage</span><strong>{Math.min(100,rows.reduce((n,s)=>n+s.n,0)/(hours*240)*100).toFixed(1)}%</strong></div>
     </div>
     {Math.max(peak("peakCpu"),peak("peakMemory"),peak("peakDisk"))>=90&&<p role="alert">Resource use crossed 90% during this period. Check container usage in Terminal.</p>}</>:!error&&<p>{data?"No samples in this period.":"Loading history…"}</p>}
   </section>
   {!!rows.length&&<Trends samples={rows}/>}
   <section className="px-card"><h2>Container health</h2><a className="px-link" href={"#agents/"+agent.id+"/services"}>View service scan →</a>
     <p>{agent.checked?"Last scan "+stamp(agent.checked):"Scan services to check container health."}</p>
     {agent.services&&<p>{health.length} stopped or unhealthy containers in the last scan.</p>}
     {health.map(s=><div key={s.name} className="px-bar"><strong>{s.name}</strong><small>{s.detail||s.state}</small></div>)}
   </section></>
}
export function Servers({agents,owner,refresh,id,tab,plans,canSync}:{canSync?:boolean;id?:string;tab?:string;plans:Project[];agents:Agent[];owner:boolean;refresh:()=>Promise<void>}){
  const agent=agents.find(a=>a.id===id);
  if(id&&!agent)return <a href="#agents">Return to VPS servers</a>;
  if(agent){
    const path="#agents/"+agent.id,items=plans.filter(p=>p.plan.vps===agent.address);
    const serviceName=tab?.startsWith("databases:")?tab.slice(10):undefined;
    const page=sections.find(s=>s.toLowerCase()===(serviceName?"databases":tab))||"Overview";
    const databases=agent.services?.filter(s=>/postgres|mysql|mariadb|redis|mongo|[-_]db[-_]/i.test(s.name))||[];
    return <article className="project-page px-stack">
      <div className="px-crumb"><a href="#agents">VPS servers</a><ChevronRight size={15}/>{page}</div>
      <div className="px-head"><div className="px-row"><span className="px-mark"><Server size={25}/></span><div><h1>{agent.address}</h1><small>Last contact {agent.lastSeen?stamp(agent.lastSeen):"pending"}</small></div><State agent={agent}/></div>
        <button className="button secondary" onClick={()=>void refresh()}><RefreshCw size={15}/>Refresh</button></div>
      <div className="host-layout">
        <nav className="host-nav" aria-label="Server sections">{sections.filter(name=>name==="Cleanup"?owner&&canSync:owner||["Projects","Overview"].includes(name)).map(name=>{const Icon=navigation[name];return <a key={name} aria-current={page===name?"page":undefined} href={path+"/"+name.toLowerCase()}><Icon size={17}/>{name}</a>})}</nav>
        <div className="px-stack">
          {page==="Overview"&&<>
            <section className="px-card host-facts">
              <a href={path+"/projects"}><Layers3/><div><small>Projects</small><strong>{items.length+(agent.links?.length||0)}</strong></div><ChevronRight/></a>
              {owner&&<><a href={path+"/services"}><Activity/><div><small>Services running</small><strong>{agent.services?.filter(s=>s.state==="running").length??"—"} / {agent.services?.length??"—"}</strong></div><ChevronRight/></a>
              <div><Clock3/><div><small>Uptime at last sample</small><strong>{agent.samples?.length?uptime(agent.samples.at(-1)!.uptime):"—"}</strong></div></div></>}
            </section>
            {owner&&<Trends samples={agent.samples||[]}/>}
          </>}
          {page==="Services"&&owner&&<ServerCard agent={agent} owner={owner} refresh={refresh}/>}
          {page==="Monitoring"&&owner&&<Monitoring agent={agent}/>}
          {page==="Files"&&owner&&<Files key={agent.id} agent={agent} online={serverState(agent)==="Online"}/>}
          {page==="Terminal"&&owner&&<Terminal key={agent.id} agent={agent} online={serverState(agent)==="Online"}/>}
          {page==="Projects"&&<section className="px-card"><h2><FolderGit2 size={19}/>Projects · {items.length+(agent.links?.length||0)}</h2>
            {owner&&<button className="button secondary" data-action="import" data-id={agent.id}>Import from this VPS</button>}
            {agent.links?.map(s=><a className="px-link" key={s.id} href={"#projects/"+s.id}>{s.name} · CLI stack →</a>)}
            {items.map(p=><a className="px-link" key={p.id} href={"#projects/"+p.id}>{p.plan.app} · {p.plan.repository} →</a>)}</section>}
          {owner&&page==="Databases"&&<Databases serviceName={serviceName} key={agent.id+tab} agent={agent} projects={items} detected={databases} refresh={refresh} online={serverState(agent)==="Online"}/>}
          {owner&&canSync&&["Backups","Security","Cleanup"].includes(page)&&<VpsCare key={agent.id+page} {...{agent,page,refresh}}/>}
          {owner&&page==="Backups"&&<Recovery agent={agent} items={items} refresh={refresh} online={serverState(agent)==="Online"}/>}
          {owner&&page==="Storage"&&<section className="px-card"><h2><Box size={19}/>Docker volumes</h2>
            {agent.host?.volumes.map(name=><code key={name}>{name}</code>)}
            <p>Inventory as of {agent.checked?new Date(agent.checked).toLocaleString():"the next scan"}. <a href={path+"/services"}>Refresh services</a></p></section>}
          {owner&&page==="Logs"&&<section className="px-card"><h2><ScrollText size={19}/>Server activity</h2>{agent.history?.map(j=><div className="host-event" key={j.created_at}><Activity size={16}/><div>{jobLabel(j.operation)}<small>{stamp(j.created_at)}</small></div><span className="px-tag">{j.status}</span>{j.error&&<p>{j.error}</p>}</div>)}
            {items.map(p=><a key={p.id} href={"#projects/"+p.id+"/logs"}>View {p.plan.app} logs →</a>)}</section>}
          {owner&&page==="Infrastructure"&&<Infrastructure key={agent.id} {...{agent,items,agents,refresh}}/>}
          {owner&&page==="Security"&&<Security key={agent.id} {...{agent,refresh}}/>}
          {owner&&page==="Settings"&&<section className="px-card"><h2><Settings2 size={19}/>Agent settings</h2><p>{agent.address} · {agent.id}</p>
            <a className="px-link" href="/agent.py" download><Download size={16}/>Download current agent</a><button className="button danger" data-action="revoke" data-id={agent.id}>Revoke connection</button></section>}
        </div>
      </div>
    </article>
  }
  return <><Heading title="VPS servers" description="Monitor connected servers and manage approved releases.">
    {owner&&<><button className="button secondary" data-action="import">Import from server</button>
      <button className="button primary" data-action="add-server"><Plus size={16}/> Add VPS</button></>}
  </Heading>
  {canSync&&agents.length>0&&<AgentSync/>}
  <div className="project-page host-list">{agents.map(agent=><ServerCard compact key={agent.id} agent={agent} owner={owner} refresh={refresh}/>)}</div>
  {!agents.length&&<div className="panel empty"><h3>No connected servers</h3><p>Add your VPS and install the agent to connect it.</p></div>}
  </>;
}
