import { Bell, CalendarClock, Cpu, ShieldCheck } from "lucide-react";
import {useState,useEffect} from "react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Project} from "./PlanForm";
type Policy={network?:string;autoscale?:boolean;minimum?:number;maximum?:number;threshold?:number;cache?:string;database?:string;databases?:{name:string;engine:string;state:string}[];root?:string;script?:string;monitor?:boolean;mailReady?:boolean;email?:string;cpu?:number;memory?:number;operation?:string;hour?:number;minute?:number;recipient?:string;privateProject:boolean;last?:string};
export function Runtime({project,environment}:{project:Project;environment:string}){
 const [data,set]=useState<Policy>(),[message,note]=useState(""),[op,choose]=useState("off"),[busy,wait]=useState(false);
 const endpoint="/api/plans/"+project.id+"/policy";
 async function submit(form?:FormData){
  wait(true);note("");
  try{
    const settings=form?{network:form.get("network"),autoscale:form.has("autoscale"),minimum:Number(form.get("minimum")),maximum:Number(form.get("maximum")),threshold:Number(form.get("threshold")),database:form.get("database"),cache:form.get("cache"),root:form.get('root'),script:form.get('script'),monitor:form.has('monitor'),email:form.has('email'),operation:op,privateProject:form.has("privateProject"),recipient:form.get("recipient"),
      cpu:Number(form.get("cpu")),memory:Number(form.get("memory")),hour:Number(form.get("hour")),minute:Number(form.get("minute"))}:undefined;
    if(settings?.autoscale&&!data?.autoscale&&!confirm("Allow VPS Pad to start and stop replicas for "+project.plan.app+" in "+environment+" automatically? This takes effect after saving."))return;
    const result=await request<Policy>(endpoint,{environment,settings,version:project.version});
    set(result);choose(result.operation||"off");
    if(form)note("Saved. Build settings and limits apply on the next deployment.");
  }catch(e){note((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{void submit()},[]);
 return <section className="px-card"><h2><Cpu size={18}/>Runtime and access</h2>
   {data&&<form onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget))}}>
    <label>Managed database<select name="database" defaultValue={data.database||""}>
      <option value="">None · keep built-in services</option>
      {data.database&&!data.databases?.some(d=>d.name===data.database)&&<option value={data.database}>{data.database} · scan required</option>}
      {data.databases?.filter(d=>d.engine!=="redis"||d.name===data.database).map(d=><option key={d.name} value={d.name}>{d.name} · {d.engine} · {d.state}</option>)}
    </select></label>
    <label>Managed Redis<select name="cache" defaultValue={data.cache||""}>
      <option value="">None · keep current project settings</option>
      {data.cache&&!data.databases?.some(d=>d.name===data.cache)&&<option value={data.cache}>{data.cache} · scan required</option>}
      {data.databases?.filter(d=>d.engine==="redis").map(d=><option key={d.name} value={d.name}>{d.name} · {d.state}</option>)}
    </select></label>
    <p>Save and deploy to attach private networks and inject DATABASE_URL and REDIS_URL. Only attach trusted projects. Remove conflicting environment keys first. If Redis is selected in the first menu, move it to the second before attaching a database.</p>
    <label>Private app network<input name="network" placeholder="e.g. storefront" maxLength={24} defaultValue={data.network}/></label>
    <p>Give trusted apps on this VPS the same network name and redeploy each. Peers can reach all listening ports. This app’s internal address is <code>{project.plan.app}-{environment}:{project.plan.appPort}</code>. Leave blank to detach on redeploy.</p>
    <h2>Build settings</h2>
    <div className="field-pair">
      <label>Root directory<input name="root" maxLength={180} placeholder="Repository root" defaultValue={data.root}/></label>
      <label>Build script<input name="script" maxLength={80} placeholder="build" defaultValue={data.script}/></label>
    </div>
    <p>Use a self-contained folder such as apps/web. Enter a package script like build:prod for npm or pnpm. Leave the script blank for Dockerfiles.</p>
    <p>Limits apply per app replica in {environment}. Zero leaves the resource unrestricted.</p>
    <div className="field-pair">
      <label>CPUs<input type="number" name="cpu" min="0" max="64" defaultValue={data.cpu??0} required/></label>
      <label>Memory (MiB)<input type="number" name="memory" min="0" max="65536" defaultValue={data.memory??0} required/></label>
    </div>
    <div className="option-group">
      <h2>Load balancing</h2>
      <label><input name="autoscale" type="checkbox" defaultChecked={data.autoscale} disabled={project.plan.environments.find(e=>e.name===environment)?.domain.endsWith(".internal.invalid")}/><span>Automatically scale app replicas</span>
        <small>Public stateless apps only. Editing the project plan turns automatic scaling off. Every five minutes, add one replica at the CPU target or remove one below a third of it. CPU is measured per replica in percent of a single core. Caddy distributes traffic across healthy replicas.</small></label>
      <div className="field-pair">
        <label>Minimum replicas<input required name="minimum" type="number" min={1} max={8} defaultValue={data.minimum??1}/></label>
        <label>Maximum replicas<input required name="maximum" type="number" min={1} max={8} defaultValue={data.maximum??3}/></label>
      </div>
      <label>CPU target (%)<input required name="threshold" type="number" min={30} max={95} defaultValue={data.threshold??75}/></label>
    </div>
    <div className="option-group">
      <h2><Bell size={18}/>Monitoring</h2>
      <label><input type="checkbox" name="monitor" defaultChecked={data.monitor}/><span>Monitor this environment</span>
        <small>Check HTTPS, resource usage and deployments every five minutes. Requires a public IPv4 address.</small></label>
      <label><input type="checkbox" name="email" disabled={!data.mailReady} defaultChecked={!!data.email&&data.mailReady}/><span>Email alerts</span>
        <small>{data.mailReady?"Receive a message when the monitored status changes.":"Configure the email provider to enable notifications."}</small></label>
    </div>
    <h2><CalendarClock size={18}/>Scheduled task</h2>
    <label>Action<select value={op} onChange={e=>choose(e.target.value)}><option value="off">Off</option>
      <option value="doctor">Health checks</option><option value="monitor">Resource report</option><option value="backup">Encrypted backup</option><option value="cleanup">Clean up unused app images</option></select></label>
    {op!=="off"&&<div className="field-pair"><label>UTC hour<select name="hour" defaultValue={data.hour??2}>
      <option value="-1">Every hour</option>{Array.from({length:24},(_,i)=><option key={i}>{i}</option>)}</select></label>
      <label>Minute<input type="number" name="minute" min="0" max="59" required defaultValue={data.minute??0}/></label></div>}
    {op==="cleanup"&&<p role="alert">Daily cleanup removes up to 20 unused project image tags and keeps the latest three. Deleted images require rebuilding.</p>}
    {op==="backup"&&<label>Public age recipient<input required name="recipient" defaultValue={data.recipient}/></label>}
    {data.last&&<p>Last queued {data.last} UTC</p>}
    <div className="option-group"><h2><ShieldCheck size={18}/>Project access</h2>
    <label><input type="checkbox" name="privateProject" defaultChecked={data.privateProject}/><span>Restrict visibility to owners</span><small>Hide this project from other workspace members. Public URLs remain accessible.</small></label></div>
    <button disabled={busy} className="button primary">Save runtime settings</button>
   </form>}
   {message&&<p role="status">{message}</p>}
 </section>
}
