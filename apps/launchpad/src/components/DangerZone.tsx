import {useEffect,useState} from "react";
import {AlertTriangle} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Project} from "./PlanForm";

type Review={id:string;services:number;images:number;volumes:string[];archived:boolean};
type Receipt={status:string;operation:string;result:string};
type LogRow=Receipt&{id:string;app:string;environment:string;created_at:string};
export function MaintenanceHistory(){
  const [rows,set]=useState<LogRow[]>([]);
  useEffect(()=>{
    let alive=true,timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try{
        const data=await request<{jobs:LogRow[]}>("/api/maintenance");
        if(!alive||!data.jobs)return;
        set(data.jobs);
        if(data.jobs.some(j=>["queued","running"].includes(j.status)))timer=setTimeout(poll,3000);
      }catch{if(alive)timer=setTimeout(poll,15000)}
    }
    void poll();
    return ()=>{alive=false;clearTimeout(timer)};
  },[]);
  if(!rows.length)return null;
  return <section className="project-page"><div className="px-card danger-zone">
    <h2>Recent environment changes</h2>
    {rows.map(j=><details key={j.id}>
      <summary>{j.app} / {j.environment} · {j.operation==="project-unarchive"?"restore":j.operation.slice(8)} · {j.status} · {new Date(j.created_at).toLocaleString()}</summary>
      <pre>{j.result||"Waiting for the VPS agent…"}</pre>
    </details>)}
  </div></section>
}

export function DangerZone({project,env,remove,refresh,enabled,canManage}:{
  project:Project;env:Project["plan"]["environments"][number];remove:()=>void;
  refresh:()=>Promise<void>;enabled:boolean;canManage:boolean;
}){
  const {plan,id,version}=project;
  const label=plan.app+"/"+env.name;
  const [action,choose]=useState(""),[review,setReview]=useState<Review>(),[job,track]=useState("");
  const [data,erase]=useState(false),[confirm,type]=useState(""),[check,verify]=useState("");
  const [error,fail]=useState(""),[log,report]=useState(""),[done,finish]=useState(false);
  const [sending,send]=useState(false);
  const dropping=action==="delete";
  const pending=!!job||sending;
  useEffect(()=>{
    if(!job)return;
    let active=true,timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try{
        const receipt=await request<Receipt>("/api/maintenance/"+job);
        if(!active)return;
        fail("");
        if(["running","queued"].includes(receipt.status)){
          report(receipt.result||"Waiting for the VPS agent…");
          timer=setTimeout(poll,1500);return;
        }
        track("");
        if(receipt.status!=="succeeded"){
          report(receipt.result);fail("The operation did not complete. Check the log before retrying.");return;
        }
        if(receipt.operation==="project-preview"){
          try{
            const preview=JSON.parse(receipt.result);
            if(!Array.isArray(preview.volumes)||preview.archived!==!!env.archived)throw Error();
            setReview({...preview,id:job});report("");
          }catch{fail("The VPS state differs from this plan. Refresh and verify the deployment.");}
        }else{report(receipt.result);finish(true);}
      }catch{
        if(active){fail("Reconnecting to the operation log…");timer=setTimeout(poll,4000);}
      }
    }
    void poll();
    return ()=>{active=false;clearTimeout(timer)};
  },[job,env.archived]);
  async function start(mode:string,apply=false){
    fail("");report("");send(true);
    if(!apply){choose(mode);setReview(undefined);erase(false);type("");verify("");}
    try{
      const result=await request<{id:string}>("/api/plans/"+id+"/jobs",{
        operation:apply?"project-"+mode:"project-preview",environment:env.name,version,
        ...(apply?{preview:review?.id,confirm,removeData:data,dataConfirm:check}:{})
      });
      track(result.id);
      if(apply)setReview(undefined);
    }catch(e){fail((e as Error).message)}finally{send(false)}
  }
  const restore=!!env.archived;
  const next=restore?"unarchive":"archive";
  const operation=dropping?"Permanently delete":restore?"Restore settings":"Archive";
  return <section className="px-card danger-zone">
    <h2><AlertTriangle size={18}/>Danger zone</h2>
    <p>Selected environment · <strong>{label}</strong> on {plan.vps}</p>
    {done?<div role="status"><strong>{dropping?"Deletion complete":restore?"Restored · redeploy to start":"Environment archived"}</strong>
      <p>You can find this log under Projects → Recent environment changes.</p>
      <button className="button secondary" onClick={async()=>{
        if(dropping)location.hash=plan.environments.length===1?"projects":"projects/"+id+"/settings";
        await refresh();
      }}>Continue</button></div>:<>
      {canManage&&<>
        <div className="danger-row"><div><strong>{restore?"Restore settings":"Archive environment"}</strong>
          <p>{restore?"Allow deployments again. Redeploy to restart the app.":"Stop all environment services and remove public routes. Keep files and volumes. Block deployments until restored."}</p></div>
          <button disabled={!enabled||pending} className="button secondary" onClick={()=>start(next)}>Review {restore?"restore":"archive"}</button></div>
        <div className="danger-row"><div><strong>Delete {env.name}</strong>
          <p>Back up the environment on this VPS, then remove containers, routes and runtime files. Local database volumes are kept by default.</p></div>
          <button disabled={!enabled||pending} className="button danger" onClick={()=>start("delete")}>Review deletion</button></div>
        {review&&<form className="danger-review" onSubmit={e=>{e.preventDefault();void start(action,true)}}>
          <strong>{operation} · {label}</strong>
          <p>{review.services} Compose services · {plan.repository}</p>
          <p>{env.domain.endsWith(".internal.invalid")?"Internal only":[env.domain,...(env.aliases||[])].join(", ")}</p>
          <p>DNS records, shared certificate storage, external databases and GitHub stay in place.</p>
          {dropping&&<p>Up to {review.images} unused release images will be removed. The backup includes private environment files and local volumes. Recovery is manual. {plan.environments.length===1?"This removes the last environment and the plan.":"The other environment stays in the dashboard."}</p>}
          {!!review.volumes.length&&<p>Local volumes · {review.volumes.join(", ")}</p>}
          {dropping&&!!review.volumes.length&&<label><input type="checkbox" checked={data} onChange={e=>{erase(e.target.checked);verify("")}}/> Also delete these local data volumes</label>}
          {data&&<label>Type DELETE DATA<input value={check} onChange={e=>verify(e.target.value)} autoComplete="off" required/></label>}
          <label>Type <strong>{label}</strong> to confirm<input value={confirm} onChange={e=>type(e.target.value)} autoComplete="off" required/></label>
          <div className="px-row"><button className="button danger" disabled={!enabled||pending||confirm!==label||(data&&check!=="DELETE DATA")}>{operation}</button>
            <button className="button secondary" type="button" onClick={()=>setReview(undefined)}>Cancel</button></div>
        </form>}
      </>}
      <div className="danger-row"><div><strong>Remove entire plan from dashboard</strong><p>All environments keep running. This removes dashboard settings and automatic deployment watches.</p></div>
        <button className="button secondary" disabled={pending||plan.environments.some(e=>e.archived)} onClick={remove}>Remove plan</button></div>
    </>}
    {error&&<p role="alert">{error}</p>}
    {log&&<pre role="log">{log}</pre>}
  </section>
}
