import {useState,useEffect} from "react";
import {Box,GitBranch,ShieldCheck,ArrowRight} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

type Target={name:string;domain?:string;aliases?:string[];repository?:string;branch?:string;sha?:string};
export type SharedProject={id:string;name:string;version?:number;repository?:string;stack?:boolean;targets:Target[]};
type Details={version?:string;kind?:string;install?:string;repository?:string;branch?:string;automatic?:boolean;last?:string;
  releases?:{id:string;sha:string}[];rollback?:string;url?:string;commits?:{sha:string;title:string}[]};
export function Assigned({projects,id,permissions}:{projects:SharedProject[];id?:string;permissions:string[]}){
 const project=projects.find(p=>p.id===id);
 const [selected,select]=useState("");
 const target=project?.targets.find(t=>t.name===selected)||project?.targets[0];
 return <article className="content project-page">
   <div className="px-bar"><h1>{project?.name||"Assigned projects"}</h1>{project&&<a className="px-link" href="#projects">All assigned projects</a>}</div>
   {!project&&projects.map(p=><a className="px-card" href={"#projects/"+p.id} key={p.id}>
    <div className="px-bar"><h2><Box size={18}/>{p.name}</h2><ArrowRight size={18}/></div>
    <p>{p.repository||"CLI stack"} · {p.targets.map(t=>t.name).join(", ")}</p></a>)}
   {!projects.length&&<p>No projects assigned. Ask your workspace owner to edit your access.</p>}
   {project&&!target&&<p>Ask the server administrator to refresh the approved services for this stack.</p>}
   {project&&target&&<>
     <label>{project.stack?"Service":"Environment"}<select value={target.name} onChange={e=>select(e.target.value)}>
       {project.targets.map(t=><option key={t.name}>{t.name}</option>)}
     </select></label>
     <AssignedTarget key={JSON.stringify([project.id,project.version,target,permissions])} {...{project,target,permissions}}/>
   </>}
 </article>
}

function AssignedTarget({project,target,permissions}:{project:SharedProject;target:Target;permissions:string[]}){
 const [state,set]=useState<Details>(),[busy,wait]=useState(false),[error,fail]=useState(""),[notice,say]=useState("");
 const [repo,update]=useState(project.repository||target.repository||""),[branch,choose]=useState(target.branch||"");
 const [host,domain]=useState("");
 const [records,list]=useState<{name:string;type:string;value:string}[]>([]);
 const authorize=permissions.includes("authorize"),deploy=permissions.includes("deploy");
 async function run(action:string,params:Record<string,unknown>={}){
   if(action==="authorize"&&!confirm("Grant this workspace ongoing read access to "+repo+" for "+project.name+"?"))return;
   if(["deploy","rollback"].includes(action)&&!confirm("Replace "+project.name+" / "+target.name+" with the selected release? This can run migrations. Rollback cannot undo data changes."))return;
   wait(true);fail("");say("");
   try{
     const r=await request<Details>("/api/assigned",{id:project.id,action,target:target.name,version:project.version??state?.version,repository:repo,branch,...params});
     if(r.url){location.assign(r.url);return}
     if(action==="status")set(r);
     else if(action==="commits")set(s=>({...s,commits:r.commits}));
     else say("Release queued. Refresh status to check progress.");
   }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 useEffect(()=>{void run("status")},[]);
 async function route(action:string,name:string){
   if(action!=="preview"&&!confirm(action+" · "+name+" on "+project.name+"?"))return;
   wait(true);fail("");say("");list([]);
   try{
     const r=await request<{records?:typeof records;ready?:boolean}>("/api/plans/"+project.id+"/domains",{action,domain:name,version:project.version,environment:target.name});
     list(r.records||[]);say(action==="preview"?(r.ready?"DNS verified.":"Check these DNS records."):"Route update queued.");
   }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 return <>
   <section className="px-card">
     <div className="px-bar"><h2><GitBranch size={18}/>Repository access</h2>
       <button disabled={busy} className="button secondary" onClick={()=>run("status")}>Refresh status</button></div>
     <p>{state?.repository||repo} · {state?.branch||branch||"Default branch"}</p>
     {state&&<div className="px-row"><span className="px-tag"><ShieldCheck size={15}/>{state.kind?"Linked":"No project link"}</span>
       {state.last&&<small>Latest deployment · {state.last}</small>}{target.sha&&<code>{target.sha.slice(0,10)}</code>}</div>}
     {state&&!state.kind&&authorize&&<>
       {project.stack&&!target.repository&&<label>GitHub repository<input placeholder="owner/repository" value={repo} onChange={e=>update(e.target.value)}/></label>}
       {project.stack&&!target.branch&&<label>Branch<input placeholder="Repository default" value={branch} onChange={e=>choose(e.target.value)}/></label>}
       <p>Install the GitHub App for this repository, then authorize access as a repository administrator. This does not deploy code.</p>
       <div className="px-row">{state.install?<a className="button secondary" href={state.install} target="_blank" rel="noreferrer">Install GitHub App ↗</a>:<p>Ask the owner to configure the GitHub App.</p>}
       <button className="button primary" disabled={busy||!repo||!state.install} onClick={()=>run("authorize")}>Authorize this repository</button></div>
     </>}
     {state?.kind&&deploy&&<>
       {state.automatic?<small>Auto-deploy is enabled. Ask an owner before deploying manually.</small>:<>
       <button className="button secondary" disabled={busy} onClick={()=>run("commits")}>Check commits</button>
       {state.commits?.map((c,i)=><div className="px-bar" key={c.sha}><p>{c.sha.slice(0,9)} · {c.title}</p>
         <button className="button secondary" disabled={busy} onClick={()=>run("deploy",{sha:c.sha,latest:i===0})}>{i?"Deploy":"Deploy latest"}</button></div>)}
       {state.rollback&&<button className="button secondary" disabled={busy} onClick={()=>run("rollback",{rollback:state.rollback})}>Roll back previous image</button>}
       {state.releases?.slice(1).map(r=><button className="button secondary" disabled={busy} key={r.id} onClick={()=>run("rollback",{rollback:r.id})}>Roll back to {r.sha.slice(0,9)}</button>)}
       </>}
     </>}
   </section>
   {permissions.includes("domains")&&!project.stack&&<section className="px-card"><h2>Domains</h2>
     {[target.domain,...target.aliases||[]].map(d=>d&&<div key={d} className="px-bar">{d}
       {d===target.domain?<small>Primary</small>:<div className="px-row"><button className="button secondary" disabled={busy} onClick={()=>route("primary",d)}>Make primary</button><button className="button secondary" disabled={busy} onClick={()=>route("remove",d)}>Remove</button></div>}</div>)}
     <label>Custom domain<input value={host} placeholder="shop.example.com" onChange={e=>domain(e.target.value)}/></label>
     <div className="px-row">{["preview","add"].map(a=><button className="button secondary" key={a} disabled={busy||!host} onClick={()=>route(a,host)}>{a==="add"?"Connect domain":"Check DNS"}</button>)}</div>
     {records.map(r=><code key={r.type}>{r.type} · {r.name} · {r.value}</code>)}
   </section>}
   {notice&&<p role="status">{notice}</p>}{error&&<p className="form-error" role="alert">{error}</p>}
 </>
}
