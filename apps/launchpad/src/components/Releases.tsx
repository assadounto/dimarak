import {Pipeline} from "./Pipeline";
import {useEffect,useState} from "react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Project,Plan} from "./PlanForm";
type Target=Plan["environments"][number];
type Report={watch?:{sha:string;checked:string;error:string};framework?:string;build?:string;start?:string;warning?:string;id?:string};
export function Releases({project,target,shared,latest,refresh}:{latest?:{status:string;result?:string};refresh:()=>void;project:Project;target:Target;shared:boolean}){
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
  </section><RevisionPicker project={project} target={target} refresh={refresh} latest={latest} automatic={!!watch}/>{target.name==="production"&&<Pipeline project={project} automatic={!!watch}/>}</>;
}

type Commit={sha:string;title:string;date?:string};
function RevisionPicker({project,target,latest,refresh,automatic}:{
  project:Project;target:Target;latest?:{status:string;result?:string};refresh:()=>void;automatic:boolean
}){
  const [branches,list]=useState<string[]>([]);
  const [branch,choose]=useState(target.branch);
  const [commits,show]=useState<Commit[]>([]);
  const [sha,select]=useState("");
  const [busy,wait]=useState(false),[message,tell]=useState("");
  const base="/api/plans/"+project.id;
  const pending=busy||["queued","running"].includes(latest?.status??"");
  async function load(name:string){
    wait(true);tell("");show([]);select("");choose(name);
    try{
      const result=await request<{branches:string[]}>("/api/github/branches?repository="+encodeURIComponent(project.plan.repository));
      list(result.branches);
      if(!result.branches.includes(name))throw Error("Choose an available branch.");
      const data=await request<{commits:Commit[]}>(base+"/releases",{environment:target.name,action:"commits",version:project.version,branch:name});
      show(data.commits);select(data.commits[0]?.sha??"");
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  async function run(operation:"deploy"|"build-check"){
    const description=operation==="deploy"?"Replace the running app with this revision?":"Test this build without activating it?";
    if(!sha||!confirm(project.plan.app+" · "+target.name+" · "+branch+" · "+sha.slice(0,8)+"\n"+description+"\nOnly run trusted code. Build scripts can read build settings and public runtime keys. This uses VPS resources."))return;
    wait(true);tell("");
    try{
      await request(base+"/jobs",{environment:target.name,version:project.version,operation,selectedBranch:branch,selectedCommit:sha,approval:project.plan.app});
      tell("Queued "+sha.slice(0,8)+". Follow progress in Logs.");refresh();
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  return <section className="px-card">
    <div className="px-bar"><h2>GitHub revisions</h2>
      <button className="button secondary" disabled={busy} onClick={()=>load(branch)}>Load recent commits</button>
    </div>
    <p>Test or deploy a specific commit without changing the saved branch. A test builds the image and removes its tag. It skips startup and traffic changes.</p>
    {!!branches.length&&<label>Branch<select disabled={busy} value={branch} onChange={e=>load(e.target.value)}>
      {!branches.includes(branch)&&<option value={branch}>Choose a branch</option>}
      {branches.map(b=><option key={b}>{b}</option>)}
    </select></label>}
    {!!commits.length&&<>
      <label>Recent commits<select disabled={busy} value={sha} onChange={e=>select(e.target.value)}>
        {commits.map(c=><option key={c.sha} value={c.sha}>{c.sha.slice(0,8)} · {c.title}</option>)}
      </select></label>
      <div className="px-row"><button className="button secondary" disabled={pending||!sha} onClick={()=>run("build-check")}>Test build</button>
        <button className="button primary" disabled={pending||automatic||!sha} onClick={()=>run("deploy")}>Deploy {sha.slice(0,8)}</button></div>
      {automatic&&<small>Disable auto-deploy to deploy a selected commit manually.</small>}
    </>}
    {latest&&<div className="build-monitor"><strong>Last test · {latest.status}</strong><pre tabIndex={0}>{latest.result||"No output yet."}</pre></div>}
    {message&&<p role="status">{message}</p>}
  </section>
}
