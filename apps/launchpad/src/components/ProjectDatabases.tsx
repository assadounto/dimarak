import {ServiceAccess} from "./ServiceAccess";
import {DatabaseReader} from "./DatabaseReader";
import {useEffect,useRef,useState} from "react";
import {Database,HardDrive,RefreshCw,Archive,RotateCw,Play,Square} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent} from "./Servers";
import type {Project} from "./PlanForm";

export type ProjectDatabase={endpoint?:import("./Databases").DatabaseInfo["endpoint"];id:string;app:string;environment:string;repository:string;engine:"postgres"|"redis";volume:string;sizeKiB?:number;health:string;state:string};
type Props={agent:Agent;project?:Project;environment?:string;refresh:()=>Promise<void>};
const labels={postgres:"PostgreSQL",redis:"Redis"};
export function ProjectDatabases({agent,project,environment,refresh}:Props){
  const [busy,wait]=useState(false),[error,fail]=useState("");
  const scanned=useRef(false);
  const job=agent.history?.[0],pending=["running","queued"].includes(job?.status||"");
  const online=!!agent.lastSeen&&Date.now()-Date.parse(agent.lastSeen)<120000;
  const disabled=busy||pending||!online;
  const stale=!agent.checked||Date.now()-Date.parse(agent.checked)>300000;
  const rows=agent.host?.projectDatabases?.filter(d=>!project||(
    d.app===project.plan.app&&d.repository.toLowerCase()===project.plan.repository.toLowerCase()&&d.environment===environment
  ));
  async function gateway(operation:string,input:Record<string,unknown>){
    if(disabled||stale)return;
    wait(true);fail("");
    try{
      await request("/api/agents/"+agent.id+"/stacks",{operation,...input});
      await refresh();
    }catch(error){fail((error as Error).message)}finally{wait(false)}
  }
  async function run(action:string,d?:ProjectDatabase,recipient?:string){
    if(disabled)return;
    if(d&&!confirm(action+" "+labels[d.engine]+" for "+d.app+" · "+d.environment+" on "+agent.address+"? "+
      (action==="Backup"?"An encrypted dump will be written on the VPS.":action==="Start"?"This starts the existing container.":"This can interrupt the application. The volume will remain in place.")))return;
    wait(true);fail("");
    try{
      await request("/api/agents/"+agent.id+"/stacks",d?{operation:"project-db-"+action.toLowerCase(),container:d.id,recipient}:{operation:"stack-status"});
      await refresh();
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  useEffect(()=>{
    if(!disabled&&!scanned.current){
      scanned.current=true;
      if(!rows||!agent.checked||Date.now()-Date.parse(agent.checked)>60000)void run("Scan");
    }
  },[disabled,agent.checked]);
  return <section className="px-card px-stack">
    <div className="px-bar"><h2><Database size={18}/>Project databases {rows&&"· "+rows.length}</h2>
      <button className="button secondary" disabled={disabled} onClick={()=>run("Scan")}><RefreshCw size={15}/>Refresh databases</button></div>
    <small>Existing Docker services · {agent.checked?"Last scan "+new Date(agent.checked).toLocaleString():"Waiting for scan"}</small>
    {error&&<p role="alert">{error}</p>}
    {pending||busy?<p role="status">Checking server job…</p>:job?.operation.startsWith("project-db-")&&<p role="status">Last server action · {job.operation.slice(11)} · {job.status} {job.error}</p>}
    {!online&&<p>Server offline. Showing the last available snapshot.</p>}
    {agent.truncated&&<p>The server returned a partial inventory.</p>}
    {!rows&&!pending&&!busy&&<p>{agent.host?.databaseScanFailed?"Inventory unavailable. Check Docker and rescan.":"Scan with the updated VPS Pad agent to verify project volumes."}</p>}
    {rows?.length===0&&<p>No verified project databases in this view. Other detected services remain read-only.</p>}
    {rows?.map(d=><div className="project-db" key={d.id}>
      <div className="px-bar"><strong>{d.app} · {d.environment}</strong>
        <span className="px-tag">{d.state}{d.state==="running"?" · "+d.health:""}</span></div>
      <div className="px-row"><Database size={16}/><strong>{labels[d.engine]}</strong>
        <code>{d.engine==="redis"?"redis:6379/0":"db:5432/app"}</code></div>
      <small>Internal Compose endpoint · {d.engine==="redis"?"REDIS_URL":"DATABASE_URL"} · credentials hidden</small>
      <div className="px-row"><HardDrive size={15}/><code>{d.volume}</code><small>{d.sizeKiB===undefined?"Size unavailable":(d.sizeKiB/1024).toLocaleString(undefined,{maximumFractionDigits:1})+" MiB"}</small></div>
      <div className="px-row">
        {d.state==="running"?<>
          <DatabaseReader key={d.id} agent={agent.id} engine={d.engine} container={d.id} label={d.app+" · "+d.environment} disabled={disabled||stale}/>
          <button disabled={disabled||stale} className="button secondary" onClick={()=>run("Restart",d)}><RotateCw size={14}/>Restart</button>
          <button disabled={disabled||stale} className="button secondary" onClick={()=>run("Stop",d)}><Square size={14}/>Stop</button>
        </>:<button disabled={disabled||stale||!["created","exited"].includes(d.state)} className="button secondary" onClick={()=>run("Start",d)}><Play size={14}/>Start</button>}
        <a href={"#agents/"+agent.id+"/backups"}>View backups →</a>
      </div>
      {stale&&<small>Refresh the inventory to enable controls.</small>}
      <details><summary>Connection URLs and external access {d.endpoint?"· TLS configured":"· Private"}</summary>
        <ServiceAccess container={d.id} service={{name:[d.app,d.environment,d.engine].join("-"),port:d.engine==="redis"?16379:15432,engine:d.engine,state:d.state,endpoint:d.endpoint}}
          agent={agent} disabled={disabled||stale} run={gateway}/>
      </details>
      <details><summary>Encrypted backup</summary>
        {agent.host?.ageAvailable?<form onSubmit={e=>{e.preventDefault();void run("Backup",d,String(new FormData(e.currentTarget).get("recipient")).trim())}}>
          <label>Public age recipient<input required name="recipient" placeholder="age1…" autoComplete="off"/></label>
          <button className="button secondary" disabled={disabled||stale||d.state!=="running"}><Archive size={15}/>Back up {labels[d.engine]}</button>
        </form>:<p>Install age on this VPS and refresh before creating encrypted backups.</p>}
      </details>
    </div>)}
  </section>
}
