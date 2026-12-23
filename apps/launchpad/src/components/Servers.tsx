import { Activity, Boxes, RefreshCw, Server } from "lucide-react";
import { useState } from "react";
import { Heading, request } from "../../../../packages/ui/Dashboard";

type Stack = { name:string; release:string; services:{ name:string; state:string; health:string }[] };
type Job = {operation:string;status:string;created_at:string;error:string};
export type Agent = {id:string; address:string; lastSeen:string|null; pending:boolean;
  checked?:string; stacks?:Stack[]; history?:Job[]};

export function serverState(a:Pick<Agent,"lastSeen"|"pending"|"history">){
  if(a.history?.[0]?.status==="running")return "Busy";
  if(a.pending)return "Waiting for enrollment";
  if(!a.lastSeen)return "Enrollment expired";
  return Date.now()-Date.parse(a.lastSeen)<120000?"Online":"Offline";
}
function ServerCard({agent,owner,refresh}:{agent:Agent;owner:boolean;refresh:()=>Promise<void>}){
  const [sending,setSending]=useState(false);
  const [error,setError]=useState("");
  const latest=agent.history?.[0];
  const pending=sending||latest?.status==="queued"||latest?.status==="running";
  const state=serverState(agent);
  const enabled=state==="Online"&&!pending;
  async function run(stack?:Stack){
    if(stack&&!confirm("Rebuild "+stack.name+" on "+agent.address+" from "+stack.release+"? This uses the files already on the VPS. Services may restart and briefly interrupt the dashboard."))return;
    setSending(true);setError("");
    try{
      await request("/api/agents/"+agent.id+"/stacks", stack?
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
        {agent.lastSeen&&<button className="button secondary" disabled={!enabled} onClick={()=>run()}><RefreshCw size={15}/> Check stacks</button>}
        <button className="button danger" data-action="revoke" data-id={agent.id} disabled={pending}>Revoke</button>
      </div>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {latest&&<p role="status" className="vps-note">{latest.operation==="stack-redeploy"?"Release rebuild":"Stack check"} · {latest.status}
      {latest.error?" · "+latest.error:""}</p>}
    {owner&&agent.lastSeen&&!agent.stacks?.length&&!pending&&<p className="vps-note">
      {agent.checked?"No approved multi-service stacks found.":"Check stacks to load approved multi-service releases."} Single-app projects use Import from server.</p>}
    {agent.stacks?.map(stack=><div className="vps-stack" key={stack.name}>
      <div className="vps-line"><div className="vps-name"><Boxes size={20}/><div><h3>{stack.name}</h3>
        <small>{stack.release} · {stack.services.filter(s=>s.state==="running").length} / {stack.services.length} running</small></div></div>
        {owner&&<button className="button primary" disabled={!enabled} onClick={()=>run(stack)}>Redeploy current release</button>}
      </div>
      <div className="vps-services">{stack.services.map((s,i)=><div key={s.name+i}><Activity size={15}/>
        <strong>{s.name}</strong><span className={s.health==="healthy"||(!s.health&&s.state==="running")?"badge":"chip"}>{s.health||s.state}</span></div>)}</div>
      <p className="vps-note">Last checked {agent.checked&&new Date(agent.checked).toLocaleString()}. Redeploy uses this release on the VPS. Use the CLI to publish a newer GitHub commit.</p>
    </div>)}
    {!!agent.history?.length&&<details><summary>Recent stack operations</summary>
      {agent.history.map((j,i)=><div className="vps-line" key={i}><span>{new Date(j.created_at).toLocaleString()} · {j.operation==="stack-redeploy"?"Rebuild":"Check"}</span>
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
