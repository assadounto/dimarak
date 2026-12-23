import {StackSource} from "./StackSource";
import {useState} from "react";
import {Boxes, RefreshCw} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent, StackLink} from "./Servers";

export function StackProject({agent,link,refresh}:{agent:Agent;link:StackLink;refresh:()=>Promise<void>}) {
  const [busy,setBusy]=useState(false),[error,fail]=useState("");
  const stack=agent.stacks?.find(s=>s.name===link.name);
  const services=stack?.services??agent.services?.filter(s=>s.kind==="Docker"&&s.group===link.name)
    .map(s=>({name:s.name,state:s.state,health:s.detail}))??[];
  const latest=agent.history?.[0];
  const pending=latest && ["queued","running"].includes(latest.status);
  const path="#agents/"+agent.id;
  async function run(action:"scan"|"unlink"|"rebuild"){
    if(action==="unlink"&&!confirm("Remove "+link.name+" from Projects? All VPS services and files will stay in place."))return;
    if(action==="rebuild"&&(!stack||!confirm("Replace all service images, including GitHub updates? Rebuild "+link.name+" from "+stack.release+" on "+agent.address+"? Services including the dashboard may briefly restart.")))return;
    setBusy(true);fail("");
    try{
      if(action==="unlink"){
        await request("/api/stack-links/"+link.id,{unlink:true});
        location.hash="projects";
      }else{
        await request("/api/agents/"+agent.id+"/stacks",action==="scan"?{operation:"stack-status"}:
          {operation:"stack-redeploy",name:link.name,release:stack?.release});
      }
      await refresh();
    }catch(e){fail((e as Error).message);}finally{setBusy(false);}
  }
  return <article className="project-page px-stack">
    <div className="px-crumb"><a href="#projects">Projects</a> / CLI stack</div>
    <div className="px-head"><div className="px-row"><span className="px-mark"><Boxes/></span>
      <div><h1>{link.name}</h1><a href={path}>{agent.address}</a></div></div>
      <button className="button secondary" disabled={busy||pending} onClick={()=>run("scan")}><RefreshCw size={16}/>{pending?"Server job in progress…":"Refresh services"}</button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {latest?.status==="failed"&&<p role="alert">Last server job failed. Check the server’s Services page.</p>}
    <StackSource key={link.id} {...{link,stack,refresh,pending}}/>
    <section className="px-card"><h2>{stack?"Last verified release":"Release at import"}</h2>
      <strong>{stack?.release??link.release}</strong>
      <p>Rebuilding the entire CLI snapshot can replace newer service images. Use the GitHub panel above for individual releases.</p>
      {stack?<button className="button secondary" disabled={busy||pending} onClick={()=>run("rebuild")}>Rebuild this release</button>:
        <p>Refresh services to check whether this VPS allows rebuilds.</p>}
    </section>
    <section className="px-card"><h2>Services · {services.length}</h2>
      <small>{agent.checked?"Server snapshot from "+new Date(agent.checked).toLocaleString():"Refresh services to load the server snapshot."}</small>
      {services.map((s,i)=><div className="server-row" key={i}><strong>{s.name}</strong><span>{s.state} {s.health}</span></div>)}
      <a className="px-link" href={path+"/services"}>View server services →</a>
    </section>
    <section className="px-card"><h2>Workspace link</h2><p>Unlinking keeps the stack running and available to import again.</p>
      <button className="button secondary" disabled={busy} onClick={()=>run("unlink")}>Unlink project</button>
    </section>
  </article>
}
