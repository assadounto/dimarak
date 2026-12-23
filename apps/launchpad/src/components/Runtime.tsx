import {useState,useEffect} from "react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Project} from "./PlanForm";
type Policy={monitor?:boolean;mailReady?:boolean;email?:string;cpu?:number;memory?:number;operation?:string;hour?:number;minute?:number;recipient?:string;privateProject:boolean;last?:string};
export function Runtime({project,environment}:{project:Project;environment:string}){
 const [data,set]=useState<Policy>(),[message,note]=useState(""),[op,choose]=useState("off"),[busy,wait]=useState(false);
 const endpoint="/api/plans/"+project.id+"/policy";
 async function submit(form?:FormData){
  wait(true);note("");
  try{
    const settings=form?{monitor:form.has('monitor'),email:form.has('email'),operation:op,privateProject:form.has("privateProject"),recipient:form.get("recipient"),
      cpu:Number(form.get("cpu")),memory:Number(form.get("memory")),hour:Number(form.get("hour")),minute:Number(form.get("minute"))}:undefined;
    const result=await request<Policy>(endpoint,{environment,settings,version:project.version});
    set(result);choose(result.operation||"off");
    if(form)note("Saved. Limits apply on the next deployment.");
  }catch(e){note((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{void submit()},[]);
 return <section className="px-card"><h2>Runtime and access</h2>
   {data&&<form onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget))}}>
    <p>Limits apply per app replica in {environment}. Zero leaves the resource unrestricted.</p>
    <div className="px-row">
      <label>CPUs<input type="number" name="cpu" min="0" max="64" defaultValue={data.cpu??0} required/></label>
      <label>Memory (MiB)<input type="number" name="memory" min="0" max="65536" defaultValue={data.memory??0} required/></label>
    </div>
    <h2>Monitoring</h2>
    <label className="px-row"><input type="checkbox" name="monitor" defaultChecked={data.monitor}/>Check HTTPS, resource usage and deployments every 5 minutes</label>
    <p>Public IPv4 servers only. Docker restarts crashed app containers unless manually stopped.</p>
    <label className="px-row"><input type="checkbox" name="email" disabled={!data.mailReady} defaultChecked={!!data.email&&data.mailReady}/>Email my account on status changes {data.mailReady?"":"(provider unavailable)"}</label>
    <h2>Scheduled task</h2>
    <label>Action<select value={op} onChange={e=>choose(e.target.value)}><option value="off">Off</option>
      <option value="doctor">Health checks</option><option value="monitor">Resource report</option><option value="backup">Encrypted backup</option><option value="cleanup">Clean up unused app images</option></select></label>
    {op!=="off"&&<div className="px-row"><label>UTC hour<select name="hour" defaultValue={data.hour??2}>
      <option value="-1">Every hour</option>{Array.from({length:24},(_,i)=><option key={i}>{i}</option>)}</select></label>
      <label>Minute<input type="number" name="minute" min="0" max="59" required defaultValue={data.minute??0}/></label></div>}
    {op==="cleanup"&&<p role="alert">Daily cleanup removes up to 20 unused project image tags and keeps the latest three. Deleted images require rebuilding.</p>}
    {op==="backup"&&<label>Public age recipient<input required name="recipient" defaultValue={data.recipient}/></label>}
    {data.last&&<p>Last queued {data.last} UTC</p>}
    <label className="px-row"><input type="checkbox" name="privateProject" defaultChecked={data.privateProject}/>Only workspace owners can view this project</label>
    <button disabled={busy} className="button primary">Save runtime settings</button>
   </form>}
   {message&&<p role="status">{message}</p>}
 </section>
}
