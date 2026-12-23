import {ServiceAccess} from "./ServiceAccess";
import {DatabaseReader} from "./DatabaseReader";
import {ProjectDatabases} from "./ProjectDatabases";
import {useEffect,useState} from "react";
import {Database,Plus,Copy,Archive,RefreshCw,ShieldCheck,Play,Square,RotateCw} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent} from "./Servers";
import type {Project} from "./PlanForm";

const engines={
  postgres:["PostgreSQL",15432,"postgresql"],
  mysql:["MySQL",13306,"mysql"],
  redis:["Redis",16379,"redis"],
  mongo:["MongoDB",27018,"mongodb"]
} as const;
type Engine=keyof typeof engines;
export type DatabaseInfo={endpoint?:{hostname:string;port:number;sources:string[];active:boolean;expires:number};name:string;engine:Engine;port:number;state:string};
type Props={serviceName?:string;agent:Agent;projects:Project[];detected:{id?:string;name:string;state:string;group?:string}[];online:boolean;refresh:()=>Promise<void>};

export function Databases({agent,projects,detected,online,refresh,serviceName}:Props){
  const [creating,create]=useState(false),[engine,select]=useState<Engine>("postgres");
  const [busy,wait]=useState(false),[message,note]=useState(""),[uri,save]=useState("");
  const rows=agent.host?.databases,job=agent.history?.[0];
  const pending=["queued","running"].includes(job?.status||"");
  const disabled=busy||pending||!online;
  const others=detected.filter(s=>!agent.host?.projectDatabases?.some(d=>d.id===s.id)&&!rows?.some(d=>s.group==="pad-market-"+d.name));
  useEffect(()=>{
    if(!pending)return;
    const timer=setInterval(()=>void refresh().catch(()=>note("Refresh the inventory to check progress.")),4000);
    return ()=>clearInterval(timer);
  },[pending,refresh]);
  async function run(operation:string,data:Record<string,unknown>={},url=""){
    if(disabled)return;
    if(!["stack-status","database-publish","database-unpublish","database-rotate"].includes(operation)&&!confirm(operation==="template-install"?
      "Provision "+engines[engine][0]+" on "+agent.address+" at 127.0.0.1:"+data.port+" with persistent storage?":
      operation.slice(9)+" "+data.instance+" on "+agent.address+"? "+(operation==="database-backup"?"An encrypted dump will be saved on this VPS.":"Connected applications may lose access.")))return;
    wait(true);note("");
    try{
      await request("/api/agents/"+agent.id+"/stacks",{operation,...data});
      if(url){save(url);create(false)}
      note("");
      await refresh();
    }catch(error){note((error as Error).message)}finally{wait(false)}
  }
  function submit(form:FormData){
    const credential=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
    const port=Number(form.get("port")),instance=String(form.get("instance"));
    const url=engines[engine][2]+"://"+(engine==="redis"?"":"app")+":"+credential+"@127.0.0.1:"+port+(engine==="redis"?"/0":"/app");
    void run("template-install",{template:engine,port,instance,credential},url);
  }
  return <div className="px-stack">
    <section className="px-card">
      {serviceName&&<a className="px-link" href={"#agents/"+agent.id+"/databases"}>← All managed services</a>}
      <div className="px-bar"><h2><Database size={18}/>{serviceName||"Managed services"}</h2>
        <div className="px-row">
          <button className="button secondary" disabled={disabled} onClick={()=>run("stack-status")}><RefreshCw size={15}/>Scan VPS</button>
          {!serviceName&&<button className="button primary" disabled={disabled||!!uri||rows===undefined} onClick={()=>create(!creating)}><Plus size={15}/>{creating?"Cancel":"New database"}</button>}
        </div>
      </div>
      <p><ShieldCheck size={15}/> Private by default. Connect projects in Settings, use SSH forwarding or configure a dedicated TLS endpoint.</p>
      {rows===undefined&&<p>Scan this VPS with the updated agent to load managed databases.</p>}
      {rows?.length===0&&!creating&&<p>No standalone Marketplace instances. Existing project databases appear separately.</p>}
      {creating&&<form onSubmit={e=>{e.preventDefault();submit(new FormData(e.currentTarget))}}>
        <label>Engine<select value={engine} onChange={e=>select(e.target.value as Engine)}>
          {Object.entries(engines).map(([key,[label]])=><option key={key} value={key}>{label}</option>)}
        </select></label>
        <div className="field-pair"><label>Instance name<input required name="instance" pattern="[a-z][a-z0-9\-]{0,23}" placeholder="shop-data"/></label>
        <label>Local port<input key={engine} required type="number" min="1024" max="65535" name="port" defaultValue={engines[engine][1]}/></label></div>
        <button className="button primary" disabled={disabled}>Create {engines[engine][0]}</button>
      </form>}
      {uri&&<div className="px-stack"><strong>Save your connection URL now</strong>
        <p>Available here once. Use it after installation succeeds. Keep it in your password manager.</p>
        <input aria-label="One-time connection URL" type="password" value={uri} readOnly onFocus={e=>e.currentTarget.select()}/>
        <div className="px-row"><button className="button secondary" onClick={()=>navigator.clipboard.writeText(uri).then(()=>note("Connection URL copied."),()=>note("Select and copy the field manually."))}><Copy size={14}/>Copy URL</button>
        <button className="button secondary" onClick={()=>save("")}>Dismiss</button></div></div>}
      {message&&<p role="status">{message}</p>}
      {job&&<small>Latest server job · {job.operation} · {job.status} {job.error}</small>}
    </section>
    {!serviceName&&<ProjectDatabases agent={agent} refresh={refresh}/>}
    {serviceName&&rows&&!rows.some(d=>d.name===serviceName)&&<p>Service not found. Scan the VPS to update the list.</p>}
    {rows?.filter(d=>!serviceName||serviceName===d.name).map(d=><section className="px-card" key={d.name}>
      <div className="px-bar"><h2><Database size={18}/>{d.name}</h2><span className={"px-tag "+(d.state==="running"?"positive":"")}>{d.state}</span></div>
      <p>{engines[d.engine][0]} · 127.0.0.1:{d.port} · {d.engine==="redis"?"REDIS_URL":"DATABASE_URL"}</p>
      {!serviceName&&<div className="px-bar"><span className="px-tag">{d.endpoint?(d.endpoint.active?"External TLS":"Endpoint offline"):"Private"}</span>
        <a className="button primary" href={"#agents/"+agent.id+"/databases:"+d.name}>Manage service →</a></div>}
      {serviceName&&<ServiceAccess service={d} agent={agent} disabled={disabled} run={run}/>}
      <div className="px-row">
        {d.state==="running"&&<DatabaseReader agent={agent.id} engine={d.engine} instance={d.name} label={d.name+" · "+agent.address} disabled={disabled}/>}
        {([["start",Play],["restart",RotateCw],["stop",Square]] as const).map(([action,Icon])=>
          (action==="start"?["exited","created"].includes(d.state):d.state==="running")&&
          <button key={action} className={"button "+(action==="stop"?"danger":"secondary")} disabled={disabled} onClick={()=>run("database-"+action,{instance:d.name})}><Icon size={14}/>{action[0].toUpperCase()+action.slice(1)}</button>)}
      </div>
      <details><summary>Connection and backup</summary>
        <p>Forward this port with your SSH account. The application credential is stored in the root-only instance directory on this server.</p>
        <code>ssh -N -L {d.port}:127.0.0.1:{d.port} user@{agent.address}</code>
        <form onSubmit={e=>{e.preventDefault();void run("database-backup",{instance:d.name,recipient:new FormData(e.currentTarget).get("recipient")})}}>
          <label>Public age recipient<input name="recipient" placeholder="age1…" required/></label>
          <button className="button secondary" disabled={disabled||d.state!=="running"}><Archive size={15}/>Encrypt backup</button>
          <small>Requires age on the VPS. Save your private identity separately. Find the dump under Backups.</small>
        </form>
      </details>
    </section>)}
    {!!projects.length&&<section className="px-card"><h2>Project settings</h2><p>Built-in services stay attached. Open settings to view each environment.</p>
      {projects.map(p=><a className="px-link" key={p.id} href={"#projects/"+p.id+"/settings"}>{p.plan.app} settings →</a>)}</section>}
    {!serviceName&&!!others.length&&<section className="px-card"><h2>Other detected services</h2><p>Read-only · detected by service name</p>
      {others.map(s=><div className="px-bar" key={s.name}><strong>{s.name}</strong><span className="px-tag">{s.state}</span></div>)}</section>}
  </div>
}
