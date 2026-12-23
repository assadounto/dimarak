import {Pipeline} from "./Pipeline";
import {useEffect,useState} from "react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Project,Plan} from "./PlanForm";
type Target=Plan["environments"][number];
type Report={watch?:{sha:string;checked:string;error:string};framework?:string;build?:string;start?:string;warning?:string;id?:string};
export function Releases({project,target,shared}:{project:Project;target:Target;shared:boolean}){
  const [expire,setExpire]=useState(false);
  const [watch,set]=useState<Report["watch"]>(),[profile,show]=useState<Report>(),[pr,number]=useState("");
  const [busy,wait]=useState(false),[error,fail]=useState("");
  async function action(action:string){
    if(action==="enable"&&!confirm("Automatically deploy future changes on "+target.branch+" to "+target.name+"? Anyone who can push to this branch could change the running app."))return;
    if(action==="preview"&&!confirm("Build PR #"+pr+" from "+project.plan.repository+" on this server and publish a separate public preview? Only run trusted code. No production variables are copied."))return;
    if(action!=="status")wait(true);
    fail("");
    try{
      const result=await request<Report>("/api/plans/"+project.id+"/releases",{environment:target.name,action,version:project.version,pr:Number(pr),expire});
      if(action==="inspect")show(result);
      else if(action==="preview")location.hash="#projects/"+result.id+"/deployments";
      else set(result.watch);
    }catch(e){fail((e as Error).message)}finally{if(action!=="status")wait(false)}
  }
  useEffect(()=>{void action("status");const t=setInterval(()=>void action("status"),90000);return()=>clearInterval(t)},[project.version]);
  return <><section className="px-card">
    <div className="px-bar"><h2>GitHub automation</h2><span className="px-tag">{watch?"On":"Manual"}</span></div>
    <p>Check {target.branch} every 90 seconds and deploy the latest new commit. Editing the plan disables tracking.</p>
    {watch&&<p>Last seen {watch.sha.slice(0,7)} · {new Date(watch.checked).toLocaleString()} {watch.error}</p>}
    <div className="px-row"><button disabled={busy} className="button secondary" onClick={()=>action(watch?"disable":"enable")}>{watch?"Disable auto-deploy":"Enable auto-deploy"}</button>
      <button disabled={busy} className="button secondary" onClick={()=>action("inspect")}>Detect build settings</button></div>
    {profile&&<div className="px-checks"><div><b>{profile.framework}</b><code>{profile.build}</code></div><div>Start<code>{profile.start}</code></div>{profile.warning}</div>}
    {shared&&<><h2>Pull request preview</h2><p>Creates a separate project with its own public URL.</p>
      <form onSubmit={e=>{e.preventDefault();void action("preview")}}><label>Pull request number<input required type="number" min={1} max={99999999} value={pr} onChange={e=>number(e.target.value)}/></label>
      <div className="option-group"><label><input type="checkbox" checked={expire} onChange={e=>setExpire(e.target.checked)}/><span>Remove route and stop preview when PR closes</span><small>Checks every five minutes with GitHub read access. Editing or redeploying the preview keeps it online. Files are retained.</small></label></div>
      <button className="button secondary" disabled={busy}>Create preview</button></form></>}
    {error&&<p role="alert">{error}</p>}
  </section>{target.name==="production"&&<Pipeline project={project} automatic={!!watch}/>}</>;
}
