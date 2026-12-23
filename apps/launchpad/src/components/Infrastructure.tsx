import {useEffect,useState} from "react";
import {ArrowRightLeft,Boxes,ShieldCheck,Network,KeyRound,RefreshCw,Trash2,Lock,ServerCog} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {serverState,type Agent} from "./Servers";
import type {Project} from "./PlanForm";
export type Grant={id:string;kind:"rule"|"key";source:string;label:string};
type Props={agent:Agent;items:Project[];agents:Agent[];refresh:()=>Promise<void>};
type Target={project:Project;env:Project["plan"]["environments"][number]};
type Cert={ready:boolean;expires:string|null};

function Certificate({agent,project,env,domain}:Target&{domain:string;agent:Agent}){
 const [report,set]=useState<Cert>(),[message,note]=useState("");
 async function check(){
   note("Checking…");set(undefined);
   try{
     set(await request<Cert>("/api/agents/"+agent.id+"/infrastructure",{action:"certificate",source:project.id,version:project.version,environment:env.name,domain}));
     note("");
   }catch(e){note((e as Error).message)}
 }
 const days=report?.expires?Math.floor((Date.parse(report.expires)-Date.now())/86400000):null;
 return <div className="px-bar"><div><strong>{domain}</strong><small>{project.plan.app} · {env.name}</small>
   {message&&<small role="status">{message}</small>}
   {report&&<small className={days!==null&&days>14?"px-tag positive":"px-tag negative"}>{!report.ready?"Verify DNS":days===null?"HTTPS unavailable":days<0?"Expired":"Expires in "+days+" days"}</small>}</div>
   <div className="px-row"><button className="button secondary" disabled={message==="Checking…"} onClick={check}>Check TLS</button>
     <a className="px-link" href={"#projects/"+project.id+"/domains"}>Domains →</a></div></div>
}
export function Infrastructure({agent,items,agents}:Props){
 const destinations=agents.filter(a=>a.id!==agent.id&&serverState(a)==="Online");
 const targets=items.flatMap(project=>project.plan.environments.map(env=>({project,env})));
 const [busy,wait]=useState(false),[note,set]=useState("");
 async function submit(form:FormData,action:"cleanup"|"migrate"){
   const row=targets.find(t=>t.project.id+"/"+t.env.name===form.get("source"));
   if(!row)return;
   const {project,env}=row;
   const dest=destinations.find(a=>a.id===form.get("destination"));
   const name=project.plan.app+" · "+env.name;
   if(action==="cleanup"?!confirm("Remove up to 20 unused app image tags for "+name+"? Keeps the latest three. Removed images require rebuilding."):
      !dest||!confirm("Prepare "+name+" on "+dest.address+" as a private plan? No secrets or data will be copied. Traffic stays on the source."))return;
   wait(true);set("");
   try{
     if(action==="cleanup"){
       await request("/api/plans/"+project.id+"/jobs",{environment:env.name,operation:"cleanup"});
       set("Cleanup queued. Open project Logs to see the removal count.");
     }else{
       const result=await request<{id:string}>("/api/agents/"+dest!.id+"/infrastructure",{action,environment:env.name,version:project.version,source:project.id});
       location.hash="#projects/"+result.id+"/settings";location.reload();
     }
   }catch(e){set((e as Error).message)}finally{wait(false)}
 }
 const picker=<label>Project environment<select name="source" required>{targets.map(t=>
   <option key={t.project.id+t.env.name} value={t.project.id+"/"+t.env.name}>{t.project.plan.app} · {t.env.name}</option>)}</select></label>;
 const domains=targets.flatMap(t=>[t.env.domain,...(t.env.aliases||[])].filter(d=>!d.endsWith(".internal.invalid")).map(domain=>({...t,domain})));
 return <>
   <section className="px-card"><div className="px-bar"><h2><ArrowRightLeft size={18}/>Migrate a project</h2>
     <button className="button secondary" data-action="add-server">Add VPS</button></div>
     <p>Prepare an owner-only destination plan with the same repository, build settings and limits. It pins the last successful commit when available, otherwise it uses the saved branch. The original remains online.</p>
     {!targets.length?<p>No projects on this server.</p>:!destinations.length?<p>Connect a second online VPS to prepare a migration.</p>:
       <form onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget),"migrate")}}>
         <div className="field-pair">{picker}<label>Destination<select name="destination" required>{destinations.map(a=><option key={a.id} value={a.id}>{a.address}</option>)}</select></label></div>
         <button disabled={busy} className="button primary">Prepare migration</button>
       </form>}
     <small>Restore data and configure secrets separately. Deploy privately, test health, then transfer domains and DNS. Keep the source available for rollback.</small>
   </section>
   {note&&<p role="status">{note}</p>}
   <section className="px-card"><h2><Network size={18}/>Traffic and private networks</h2>
     <p>Configure automatic scaling and private connections in each project’s runtime settings. Replica counts reflect the most recent service scan.</p>
     {targets.map(({project,env})=>{
       const group=project.plan.app+"-"+env.name;
       const replicas=agent.services?.filter(s=>s.managed&&s.group===group&&s.state==="running").length;
       return <div key={project.id+env.name} className="px-bar"><div><strong>{group}</strong>
         <small>{replicas??"Unknown"} running · app port {project.plan.appPort}</small></div>
         <a className="px-link" href={"#projects/"+project.id+"/settings"}>Configure →</a></div>
     })}
   </section>
   <section className="px-card"><h2><Lock size={18}/>TLS certificates</h2>
     <p>Caddy handles issuance and renewal on Caddy deployments. Enable project monitoring to check the primary certificate every five minutes.</p>
     {!domains.length&&<small>No published hostnames configured.</small>}
     {domains.map(t=><Certificate key={t.domain+t.project.version} agent={agent} {...t}/>)}
   </section>
   {!!targets.length&&<section className="px-card"><h2><Boxes size={18}/>Image cleanup</h2>
     <p>Keep the three newest tags and skip images referenced by containers. Volumes and databases stay intact.</p>
     <form onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget),"cleanup")}}>{picker}
       <button disabled={busy||serverState(agent)!=="Online"} className="button secondary"><Trash2 size={14}/>Clean unused image tags</button></form>
   </section>}
 </>
}

export function Security({agent,refresh}:Pick<Props,"agent"|"refresh">){
 const [message,note]=useState(""),[busy,wait]=useState(false),[mode,choose]=useState("rule");
 const host=agent.host,latest=agent.history?.[0],pending=["queued","running"].includes(latest?.status||"");
 const disabled=busy||pending||serverState(agent)!=="Online";
 useEffect(()=>{
   if(!pending)return;
   const timer=setInterval(()=>void refresh().catch(()=>note("Refresh failed.")),4500);
   return ()=>clearInterval(timer);
 },[pending,refresh]);
 async function run(form?:FormData,grant?:Grant){
   const source=String(form?.get("source")||"").trim(),port=Number(form?.get("port"));
   const publicKey=String(form?.get("publicKey")||"").trim().split(/\s+/).slice(0,2).join(" ");
   if(grant&&!confirm("Revoke "+grant.label+" from "+grant.source+" on "+agent.address+"? Existing sessions may remain active."))return;
   if(form&&!confirm((mode==="key"?"Allow this public key to read uptime, memory and disk usage":"Allow TCP port "+port)+" from "+source+" on "+agent.address+" until revoked?"))return;
   wait(true);note("");
   try{
     await request("/api/agents/"+agent.id+"/stacks",grant?{operation:"access-change",remove:grant.id}:form?
       {operation:"access-change",kind:mode,source,...(mode==="key"?{publicKey}:{port})}:{operation:"stack-status"});
     await refresh();
   }catch(e){note((e as Error).message)}finally{wait(false)}
 }
 return <>
   <section className="px-card"><div className="px-bar"><h2><ServerCog size={18}/>System maintenance</h2>
     <button className="button secondary" disabled={disabled} onClick={()=>run()}><RefreshCw size={14}/>Scan VPS</button></div>
     <div className="px-checks">{[["UFW firewall",host?.firewall||"Unknown"],["Package updates",host?.updates??"Unknown"],["Security updates",host?.security??"Unknown"],["Reboot required",host?.reboot===undefined?"Unknown":host.reboot?"Yes":"No"]].map(([label,value])=>
       <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
     <p>Based on the server’s local APT index. Review and install updates with your server administrator. {host?.security?"Prioritize security updates in your next maintenance window. ":""}{host?.reboot?"Schedule a reboot after checking app health. ":""}{host?.firewall==="Inactive"?"Verify SSH access and provider rules before enabling UFW manually.":""}</p>
     {latest&&<small>{latest.operation} · {latest.status} {latest.error}</small>}
     {message&&<p role="alert">{message}</p>}
   </section>
   <section className="px-card"><h2><ShieldCheck size={18}/>Restricted access</h2>
     <div className="px-row">{[["rule","Firewall rule"],["key","SSH public key"]].map(([key,label])=>
       <button key={key} className={"button "+(mode===key?"primary":"secondary")} onClick={()=>choose(key)}>{label}</button>)}</div>
     {!host?.grants?<p>Scan this VPS with the latest agent to manage access.</p>:mode==="rule"&&host.firewall!=="Active"?<p>Adding rules requires active UFW. This dashboard never enables or resets the firewall.</p>:
       <form key={mode} onSubmit={e=>{e.preventDefault();void run(new FormData(e.currentTarget))}}>
         <label>Allowed source IPv4<input name="source" required placeholder="One trusted address"/></label>
         {mode==="key"?<><label>Ed25519 public key<input name="publicKey" required placeholder="ssh-ed25519 …" autoComplete="off"/></label>
           <p>The first key creates the pad-observer account. It reports uptime, memory and disk space only. No shell, forwarding or sudo. Never paste a private key.</p></>:
           <><label>TCP port<input name="port" type="number" required min={1024} max={65535}/></label><p>One host application port. Docker-published ports may bypass UFW. Check the provider firewall separately.</p></>}
         <button className="button primary" disabled={disabled}>Add restricted access</button>
       </form>}
   </section>
   <section className="px-card"><h2><KeyRound size={18}/>VPS Pad grants</h2>
     {!host?.grants?.length&&<small>No managed grants reported.</small>}
     {host?.grants?.map(g=><div className="px-bar" key={g.id}><div><strong>{g.label}</strong><small>{g.kind==="key"?"pad-observer · ":""}{g.source}</small></div>
       <button className="button danger" disabled={disabled} onClick={()=>run(undefined,g)}>Revoke</button></div>)}
   </section></>
}
