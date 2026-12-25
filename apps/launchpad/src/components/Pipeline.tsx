import {useState,useEffect} from "react";
import {GitPullRequest,RefreshCw} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Project} from "./PlanForm";

type Revision={id:string;sha:string;stage:string;app:string;source:string;date:string};
type Report={candidates:Revision[];staging?:string};
export function Pipeline({project,automatic,refresh}:{refresh:()=>void;project:Project;automatic:boolean}){
  const {id,plan,version}=project,base="/api/plans/"+id;
  const staging=plan.app.endsWith("-staging");
  const [data,show]=useState<Report>(),[busy,wait]=useState(false),[message,note]=useState("");
  const [selected,select]=useState<Revision>(),[approval,type]=useState("");
  const environment="production";
  async function load(){
    wait(true);select(undefined);type("");note("");
    try{show(await request<Report>(base+"/releases",{environment,version,action:"pipeline"}))}
    catch(e){note((e as Error).message)}finally{wait(false)}
  }
  useEffect(()=>{void load()},[id,version]);
  async function stage(){
    if(!confirm("Create a separate internal "+plan.app+"-staging plan? No deployment or secret copying will occur."))return;
    wait(true);
    try{
      const result=await request<{id:string}>(base+"/releases",{environment,version,action:"stage"});
      location.hash="#projects/"+result.id+"/settings";location.reload();
    }catch(e){note((e as Error).message)}finally{wait(false)}
  }
  async function promote(){
    if(!selected||!confirm("Rebuild "+selected.sha.slice(0,12)+" for "+plan.app+" on "+plan.vps+" using destination settings? This can replace the running app and run migrations."))return;
    wait(true);
    try{
      await request(base+"/jobs",{operation:"deploy",environment,version,promote:selected.id,sha:selected.sha,approval});
      type("");select(undefined);note("Approved release queued.");refresh();
    }catch(e){note((e as Error).message)}finally{wait(false)}
  }
  return <section className="px-card">
    <div className="px-bar"><h2><GitPullRequest size={18}/>Release pipeline</h2><button className="button secondary" disabled={busy} onClick={load}><RefreshCw size={14}/>Refresh</button></div>
    <p>{staging?"This separate staging project uses its production slot. Test here, then open the main project's Deployments tab to promote.":"Promote a successful development or staging commit to production. The target keeps its own secrets, build settings and domains."}</p>
    {!staging&&data&&(data.staging?<a className="px-link" href={"#projects/"+data.staging+"/deployments"}>Open staging project →</a>:
      <button className="button secondary" disabled={busy} onClick={stage}>Create internal staging plan</button>)}
    {automatic&&<p>Disable auto-deploy on this target to use manual promotion. Automatic pushes can otherwise replace an approved release.</p>}
    {data&&!data.candidates.length&&<small>No successful upstream release available. Deploy development or staging first.</small>}
    {data?.candidates.map(c=><div className="px-bar" key={c.id}><div><strong>{c.stage} · {c.sha.slice(0,10)}</strong><small>{c.app} · {new Date(c.date).toLocaleString()}</small></div>
      <button className="button secondary" disabled={busy||automatic} onClick={()=>{select(c);type("");note("")}}>Review</button></div>)}
    {selected&&!automatic&&<><a className="px-link" target="_blank" rel="noreferrer" href={"https://github.com/"+plan.repository+"/commit/"+selected.sha}>Review commit {selected.sha.slice(0,12)} →</a>
      <label>Type {plan.app} to approve<input autoComplete="off" value={approval} onChange={e=>type(e.target.value)}/></label>
      <button className="button primary" disabled={busy||approval!==plan.app} onClick={promote}>Approve and deploy to {staging?"staging":"production"}</button></>}
    {message&&<p role="status">{message}</p>}
  </section>
}
