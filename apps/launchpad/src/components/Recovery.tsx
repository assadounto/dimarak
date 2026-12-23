import {Archive,Download,RefreshCw,ShieldCheck} from "lucide-react";
import {useEffect,useState} from "react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent} from "./Servers";
import type {Project} from "./PlanForm";

export function backupCommand(address:string,name:string){
 if(!/^[A-Za-z0-9][a-zA-Z0-9.-]*$/.test(address)||!/^([a-z0-9][a-z0-9-]{0,55})\/(?:\d{8}T\d{6}Z-[0-9a-f]{12}\.tar\.gz|\d{8}-\d{6}\.(?:postgres|mongo|redis|mysql))\.age$/.test(name))
   return "";
 return "scp -o StrictHostKeyChecking=yes root@"+address+":/opt/dimarak-vps-agent/backups/"+name+" ./"+name.replace("/","-");
}

export function Recovery({agent,items,refresh,online}:{agent:Agent;items:Project[];refresh:()=>Promise<void>;online:boolean}){
 const [message,note]=useState(""),[busy,wait]=useState(false),[search,filter]=useState("");
 const [keep,change]=useState(7);
 const pending=["running","queued"].includes(agent.history?.[0]?.status||"");
 useEffect(()=>{
   if(!pending)return;
   const timer=setInterval(()=>void refresh().catch(()=>note("Refresh failed.")),5000);
   return ()=>clearInterval(timer);
 },[pending,refresh]);
 async function scan(){
   wait(true);note("");
   try{await request("/api/agents/"+agent.id+"/stacks",{operation:"stack-status"});await refresh()}
   catch(e){note((e as Error).message)}finally{wait(false)}
 }
 const backups=agent.host?.backups||[];
 const count=new Map<string,number>();
 return <><section className="px-card">
   <div className="px-bar"><h2><Archive size={18}/>Encrypted backups</h2>
   <button className="button secondary" disabled={busy||pending||!online} onClick={scan}><RefreshCw size={14}/>{pending?"Checking…":"Scan VPS"}</button></div>
   <p>Latest 30 snapshots. Run the download command in a local folder using a verified administrator SSH login. Keep your age key on this computer.</p>
   <div className="field-pair"><label>Find a snapshot<input type="search" value={search} onChange={e=>filter(e.target.value)} placeholder="Project or date"/></label>
   <label>Retention review<select value={keep} onChange={e=>change(Number(e.target.value))}>{[3,7,14,30].map(n=><option key={n} value={n}>Keep latest {n} per target</option>)}</select></label></div>
   <small>Older entries are flagged for review. Nothing is deleted automatically.</small>
   {message&&<p role="status">{message}</p>}
   {!backups.length&&<p>No encrypted backups reported. Scan after creating a backup.</p>}
   {backups.map(name=>{
     const target=name.split("/")[0],rank=(count.get(target)||0)+1;
     count.set(target,rank);
     if(!name.includes(search))return null;
     const command=backupCommand(agent.address,name);
     const project=name.endsWith(".tar.gz.age");
     return <details key={name}><summary>{name} · {rank>keep?"Review":"Keep"}</summary>
       {command?<div className="px-stack"><code>{command}</code>
         <button className="button secondary" onClick={()=>navigator.clipboard.writeText(command).then(()=>note("Download command copied."),()=>note("Copy the command above manually."))}><Download size={14}/>Copy download command</button>
         {project?<p>Run <code>vps-launchpad restore</code> locally. Select the destination server and “Encrypted backup on this laptop”. Verify the target before approving the restore.</p>:
         <p>Database dump. Decrypt locally with age and use the matching database tools in an isolated instance. Project restore accepts only project archives.</p>}</div>:<p>Check the file and server address with your administrator.</p>}
     </details>})}
 </section>
 <section className="px-card"><h2><ShieldCheck size={18}/>Backup schedules</h2>
   <p>Choose Backup in the project’s scheduled task settings. Supply only your public age recipient. Back up standalone databases separately.</p>
   {items.map(p=><a className="px-link" key={p.id} href={"#projects/"+p.id+"/settings"}>{p.plan.app} settings →</a>)}
   <a className="px-link" href={"#agents/"+agent.id+"/databases"}>Database backups →</a>
 </section></>
}
