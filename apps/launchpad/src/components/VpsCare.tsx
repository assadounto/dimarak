import {useEffect,useState} from "react";
import {ArchiveRestore,ScanSearch,ShieldCheck,Trash2} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent} from "./Servers";

type Backup={id:string;name:string;date:number;size:number;app:string;env:string;domain:string;branch:string;port:number;removed:boolean};
type Report={files?:Backup[];more?:boolean;images?:{ref:string;digest:string}[];free:number;total:number;
 settings?:Record<string,string>;ssh?:Record<string,string>;changes?:string[]};
type Action={operation:string;phrase:string;detail:string;title:string;backup?:string};
type Result={status:string;message?:string;report?:Report;project?:string};
const size=(n:number)=>n>=2**30?(n/2**30).toFixed(1)+" GB":n>=2**20?(n/2**20).toFixed(1)+" MB":Math.ceil(n/1024)+" KB";
const labels:Record<string,string>={"fs.protected_hardlinks":"Restrict hard links","fs.protected_symlinks":"Restrict symbolic links","kernel.dmesg_restrict":"Restrict kernel log access"};
const titles:Record<string,string>={Backups:"Deleted projects",Cleanup:"Release cleanup",Security:"Security review"};
const descriptions:Record<string,string>={
 Backups:"Find private recovery archives created when you deleted an environment on this VPS.",
 Cleanup:"Keep the three newest releases per environment, saved Compose references and images used by any container. Volumes, backups and build cache stay intact.",
 Security:"Review SSH defaults and kernel protections. Applying changes leaves sign-in and firewall settings untouched."};

export function VpsCare({agent,page,refresh}:{agent:Agent;page:string;refresh:()=>Promise<void>}){
 const url="/api/agents/"+agent.id+"/care",key=url+"/"+page;
 const [job,setJob]=useState(""),[review,setReview]=useState(""),[report,show]=useState<Report>(),
 [action,choose]=useState<Action>(),[phrase,type]=useState(""),[message,note]=useState(""),
 [busy,wait]=useState(false),[index,turn]=useState(0),[project,link]=useState("");
 useEffect(()=>{const id=sessionStorage.getItem(key);if(id)setJob(id)},[key]);
 useEffect(()=>{
  if(!job)return;
  let gone=false,timer:number;
  async function poll(){
   try{
    const result=await request<Result>(url+"/"+job);
    if(gone)return;
    if(["queued","running"].includes(result.status)){timer=window.setTimeout(poll,1600);return}
    sessionStorage.removeItem(key);
    setJob("");show(result.report);setReview(job);note(result.message||"");
    if(result.project){link(result.project);void refresh().catch(()=>note("Restored offline. Refresh your project list."))}
   }catch{if(!gone)note("Connection interrupted. Check the job again before retrying.")}
  }
  void poll();
  return ()=>{gone=true;clearTimeout(timer)};
 },[job,key,url]);
 async function run(selected?:Action,next=0){
  wait(true);note("");link("");
  try{
   const result=await request<{id:string}>(url,selected?{operation:selected.operation,confirm:phrase,review,backup:selected.backup}:
     {operation:"host-review",section:page.toLowerCase(),page:next});
   turn(next);choose(undefined);type("");show(undefined);setJob(result.id);sessionStorage.setItem(key,result.id);
  }catch(error){note((error as Error).message)}finally{wait(false)}
 }
 function select(next:Action){type("");choose(next)}
 const images=report?.images,ssh=report?.ssh,changes=report?.changes||[];
 return <section className="px-card vps-care">
  <div className="px-bar"><h2>{titles[page]}</h2>
   <button className="button secondary" disabled={busy||!!job} onClick={()=>void run()}><ScanSearch size={16}/>{job?"Checking VPS…":report?"Review again":page==="Backups"?"Find backups":"Review VPS"}</button></div>
  <p>{descriptions[page]}</p>
  {message&&<div role="status">{message} {job&&<button className="button secondary" onClick={()=>{setJob("");note("");window.setTimeout(()=>setJob(job),50)}}>Check job</button>}
   {project&&<a href={"#projects/"+project}>Open project →</a>}</div>}
  {report?.files&&<>
   {!report.files.length&&<p>No matching deletion archives on this page.</p>}
   {report.files.map(f=><div className="care-file" key={f.id}>
    <div><strong>{f.app} · {f.env}</strong><small>{new Date(f.date*1000).toLocaleString()} · {size(f.size)} · {f.id.slice(0,8)}</small>
    <small>{f.domain||"Private"} · {f.branch} · Port {f.port}</small></div>
    <div className="px-row">
     <button className="button secondary" disabled={busy} onClick={()=>select({title:"Restore offline",operation:"deleted-restore",backup:f.id,phrase:"RESTORE "+f.app+"/"+f.env+" "+f.id.slice(0,8),
       detail:"Recover "+f.app+" settings and environment files. "+(f.removed?"Recreate archived data volumes.":"Reuse retained data volumes and recover missing ones from the archive.")+" Review domains, aliases, automation and access before redeploying. The archive stays here."})}><ArchiveRestore size={15}/>Restore</button>
     <button className="button secondary" disabled={busy} onClick={()=>select({title:"Delete permanently",operation:"deleted-purge",backup:f.id,phrase:"DELETE "+f.app+"/"+f.env+" "+f.id.slice(0,8),
       detail:"Permanently remove "+f.name+" from this VPS. This cannot be undone. Live files and retained volumes stay intact."})}><Trash2 size={15}/>Delete</button>
    </div></div>)}
    {(index>0||report.more)&&<div className="px-row"><button disabled={!index||busy} onClick={()=>void run(undefined,index-1)}>Previous</button>Page {index+1}<button disabled={!report.more||busy} onClick={()=>void run(undefined,index+1)}>Next</button></div>}
  </>}
  {images&&report&&<>
   <div className="care-file"><strong>{size(report.free)} free of {size(report.total)}</strong><span>{images.length} eligible tags</span></div>
   {images.length>0&&<><details><summary>View release tags</summary>{images.map(i=><small key={i.ref}>{i.ref}</small>)}</details>
    <button className="button secondary" onClick={()=>select({title:"Remove unused tags",operation:"host-cleanup",phrase:"CLEAN "+agent.address,detail:"Remove these "+images.length+" tags in a batch of up to 40. Shared layers may remain on disk."})}>Review removal</button></>}
  </>}
  {ssh&&report&&<>
   <div><strong>SSH defaults</strong><small>Root login · {ssh.permitrootlogin||"Unknown"} / Password authentication · {ssh.passwordauthentication||"Unknown"} / Attempts · {ssh.maxauthtries||"Unknown"}</small>
    <p>Verify key access in a second session before changing SSH manually. User-specific rules may differ.</p></div>
   {Object.entries(report.settings||{}).map(([k,v])=><div className="care-file" key={k}><div><strong>{labels[k]}</strong><small>{k}</small></div><span>{v==="1"?"Enabled":v==="0"?"Off":"Unknown"}</span></div>)}
   {!!changes.length&&<button className="button secondary" onClick={()=>select({title:"Apply protections",operation:"host-harden",phrase:"HARDEN "+agent.address,detail:"Set "+changes.join(", ")+" to 1 now and persist in /etc/sysctl.d/99-dimarak-launchpad.conf. This may affect tools using links or kernel logs."})}><ShieldCheck size={16}/>Enable {changes.length} protections</button>}
  </>}
  {action&&<form key={action.phrase} className="care-confirm" onSubmit={e=>{e.preventDefault();if(!busy&&phrase===action.phrase)void run(action)}}>
   <strong>{action.title}</strong><p>{action.detail}</p>
   <label>Type <b>{action.phrase}</b> to confirm<input autoFocus autoComplete="off" value={phrase} onChange={e=>type(e.target.value)}/></label>
   <div className="px-row"><button type="submit" className={"button "+(action.operation==="deleted-purge"?"danger":"primary")} disabled={busy||phrase!==action.phrase}>{action.title}</button>
    <button type="button" className="button secondary" disabled={busy} onClick={()=>choose(undefined)}>Cancel</button></div>
  </form>}
 </section>
}
