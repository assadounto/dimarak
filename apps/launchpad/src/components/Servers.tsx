import { Activity, Boxes, RefreshCw, Server } from "lucide-react";
import { useState, useEffect } from "react";
import { Heading, request } from "../../../../packages/ui/Dashboard";

type Service={id?:string;kind:"Docker"|"System";group?:string;name:string;state:string;detail?:string;ports?:string;managed:boolean};
type Stack = { name:string; release:string; services:{ name:string; state:string; health:string }[] };
type Job = {operation:string;status:string;created_at:string;error:string};
export type Agent = {id:string; address:string; lastSeen:string|null; pending:boolean;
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
const jobLabel=(op:string)=>op==="stack-redeploy"?"Release rebuild":op==="stack-status"?"Service scan":op.replace("service-","Service ");
function ServerCard({agent,owner,refresh}:{agent:Agent;owner:boolean;refresh:()=>Promise<void>}){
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
      {owner&&<div className="vps-controls">
        {agent.lastSeen&&<button className="button secondary" disabled={!enabled} onClick={()=>run()}><RefreshCw size={15}/> Refresh services</button>}
        <button className="button danger" data-action="revoke" data-id={agent.id} disabled={pending}>Revoke</button>
      </div>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {latest&&<p role="status" className="vps-note">{jobLabel(latest.operation)} · {latest.status}
      {latest.error?" · "+latest.error:""}</p>}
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
  </section>;
}
export function Servers({agents,owner,refresh}:{agents:Agent[];owner:boolean;refresh:()=>Promise<void>}){
  return <><Heading title="VPS servers" description="Monitor connected servers and manage approved releases.">
    {owner&&<><button className="button secondary" data-action="import">Import from server</button>
      <button className="button primary" data-action="add-server">＋ Add VPS</button></>}
  </Heading>
  {agents.map(agent=><ServerCard key={agent.id} agent={agent} owner={owner} refresh={refresh}/>)}
  {!agents.length&&<div className="panel empty"><h3>No connected servers</h3><p>Add your VPS and install the agent to connect it.</p></div>}
  </>;
}
