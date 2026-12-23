import {useEffect,useState, type FormEvent} from "react";
import {Check,Copy,Globe2,LockKeyhole,RefreshCw,ShieldCheck,ArrowUpRight,Plus,Network,ChevronRight} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {type Project,type Plan} from "./PlanForm";

type Env=Plan["environments"][number];
type Result={domain:string;mode:string;pointsHere:boolean;verified:boolean;ready:boolean;expires:string|null;
  records:{type:string;name:string;value:string}[]};
const suffix=".deploy.dimarak.com";

export function CopyValue({value,label}:{value:string;label:string}){
  const [message,set]=useState("");
  return <button type="button" className="px-copy" aria-label={"Copy "+label} title={message||"Copy "+label}
    onClick={async()=>{try{await navigator.clipboard.writeText(value);set("Copied");}catch{set("Select the text to copy");}setTimeout(()=>set(""),2200);}}>
    {message==="Copied"?<Check size={15}/>:<Copy size={15}/>}
    {message&&<span role="status">{message}</span>}
  </button>;
}

export function useHostname(project:Project,target:Env,enabled:boolean,release?:string){
  const [entry,set]=useState<{key:string;data?:Result;error?:string}>();
  const [tick,bump]=useState(0);
  const key=[project.id,project.version,target.name,target.domain,tick,release].join("/");
  useEffect(()=>{
    if(!enabled)return;
    let alive=true;
    request<Result>("/api/plans/"+project.id+"/domains",{environment:target.name,domain:target.domain})
      .then(data=>{if(alive&&data.domain===target.domain)set({key,data});})
      .catch(err=>{if(alive)set({key,error:err.message});});
    return ()=>{alive=false;};
  },[enabled,key,project.id,target.domain,target.name]);
  const current=entry?.key===key?entry:undefined;
  return {data:current?.data,error:current?.error,checking:enabled&&!current,recheck:()=>bump(n=>n+1)};
}

function Records({data}:{data?:Result}){
  if(!data?.records.length)return null;
  return <div className="px-stack"><p>Add both records at your DNS provider. Keep the TXT record for future verification.</p>
    {data.records.map(r=><div className="px-record" key={r.type}><b>{r.type}</b>
      {[r.name,r.value].map((v,i)=><div key={i}><small>{i?"Value":"Name"}</small><div className="px-row"><code>{v}</code><CopyValue value={v} label={r.type+(i?" value":" name")}/></div></div>)}</div>)}
  </div>
}

type Props={project:Project;target:Env;owner:boolean;platformOwner:boolean;refreshProject:()=>Promise<void>;
  check:ReturnType<typeof useHostname>;liveDomain?:string;deployHref:string;job?:{id:string;status:string;result?:string}};

function Host({project,target,owner,check,liveDomain,name,busy,apply}:Props&{
  name:string;busy:boolean;apply:(action:string,name:string)=>void}){
  const primary=target.domain===name;
  const secondary=useHostname(project,{...target,domain:name},owner&&!primary);
  const {data,checking,error,recheck}=primary?check:secondary;
  const [details,show]=useState(primary);
  const active=liveDomain===target.domain;
  return <section className="px-card">
    <div className="px-bar">
      <div className="px-host"><span className="px-icon"><Globe2/></span><div><strong>{name}</strong>
        <p>{name.endsWith(suffix)?"Dimarak subdomain":"Custom domain"} · {primary?"Primary":"Alias"}</p></div>
        <CopyValue value={"https://"+name} label="URL"/></div>
      {owner&&<span className={"px-tag "+(active&&data?.expires?"positive":"")}>
        {checking?"Checking…":error?"Unavailable":!data?.ready?"Check DNS":!active?"Awaiting deployment":data.expires?"HTTPS active":"Awaiting HTTPS"}</span>}
    </div>
    {owner&&details&&<>
      <div className="px-checks">{[
        ["DNS routing",data?.pointsHere,"Points to "+project.plan.vps,"Waiting for "+project.plan.vps],
        ...(!name.endsWith(suffix)?[["Ownership",data?.verified,"TXT verified","Add the TXT record"]]:[]),
        ["HTTPS",!!data?.expires,"Valid until "+(data?.expires?new Date(data.expires).toLocaleDateString():""),"Awaiting certificate"]
      ].map(([title,ok,yes,no])=><div key={String(title)}><span className="px-row">{title==="HTTPS"?<ShieldCheck size={17}/>:<Network size={17}/>}{title}</span>
        <span className={"px-tag "+(ok?"positive":"")}>{checking?"Checking…":error?"Unavailable":ok?yes:no}</span></div>)}</div>
      <Records data={data}/>
      {error&&<p role="alert">{error}</p>}
    </>}
    {owner&&<div className="px-row">
      <button className="button secondary" onClick={()=>show(!details)}>{details?"Hide details":"DNS details"}</button>
      <button className="button secondary" disabled={checking} onClick={recheck}><RefreshCw size={15}/>Recheck</button>
      {active&&data?.expires&&<a className="button secondary" href={"https://"+name} target="_blank" rel="noreferrer">Visit <ArrowUpRight size={15}/></a>}
      {!primary&&<>
        <button className="button secondary" disabled={busy||!data?.ready} onClick={()=>apply("primary",name)}>Make primary</button>
        <button className="button danger" disabled={busy} onClick={()=>{if(confirm("Remove "+name+" from this project? It will stop serving the app."))apply("remove",name)}}>Remove</button>
      </>}
    </div>}
  </section>
}

export function Domains(props:Props){
  const {project,target,owner,platformOwner,refreshProject,job,deployHref}=props;
  const {plan,id,version}=project;
  const internal=target.domain.endsWith(".internal.invalid");
  const canManage=platformOwner&&plan.vps==="187.7.23.201";
  const [editing,edit]=useState(false);
  const [mode,choose]=useState(canManage?"managed":"custom");
  const [label,setLabel]=useState(internal?plan.app:"");
  const [custom,setCustom]=useState("");
  const [problem,fail]=useState("");
  const [saving,wait]=useState(false);
  const [preview,setPreview]=useState<Result>();
  const [queued,setQueued]=useState("");
  const next=mode==="managed"?label.trim()+suffix:custom.trim().toLowerCase().replace(/\.$/,"");
  const pending=job?.status==="queued"||job?.status==="running"||!!queued&&queued!==job?.id;
  const busy=saving||pending;
  const ready=preview?.domain===next&&preview.ready;
  useEffect(()=>{if(queued===job?.id&&job.status==="succeeded")void refreshProject()},[queued,job?.id,job?.status]);
  async function apply(action:string,domain:string){
    fail("");wait(true);
    try{
      const result=await request<Result&{id:string}>("/api/plans/"+id+"/domains",{environment:target.name,domain,action,version});
      if(action==="preview")setPreview(result);
      else {setQueued(result.id);edit(false);}
    }catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(mode==="custom" && (next==="dimarak.com"||next.endsWith(".dimarak.com")))return fail("Use the Dimarak subdomain option for managed names.");
    void apply(ready?"add":"preview",next);
  }
  const names=internal?[]:[target.domain,...(target.aliases||[])];
  return <div className="px-grid"><div className="px-stack">
    <section className="px-card">
      <div className="px-bar"><h2>Domains · {names.length}</h2>
        {owner&&!editing&&<button className="button primary" disabled={busy||names.length>=20} onClick={()=>edit(true)}><Plus size={15}/>Add domain</button>}
      </div>
      {editing&&<form className="px-stack" onSubmit={submit}>
        <div className="px-row">{canManage&&<button type="button" className="px-choice" aria-pressed={mode==="managed"} onClick={()=>choose("managed")}>Dimarak subdomain</button>}
          <button type="button" className="px-choice" aria-pressed={mode==="custom"} onClick={()=>choose("custom")}>Custom domain</button></div>
        {mode==="managed"?<label>Project name<div className="px-suffix"><input required maxLength={63} value={label} onChange={e=>setLabel(e.target.value.toLowerCase())}/><span>{suffix}</span></div></label>:
          <label>Hostname<input placeholder="shop.example.com" required maxLength={253} value={custom} onChange={e=>setCustom(e.target.value)}/></label>}
        {preview?.domain===next&&<><p>{ready?"DNS verified. Connect to the running application.":"DNS verification pending. Check the records and try again."}</p><Records data={preview}/></>}
        <div className="px-row"><button className="button primary" disabled={busy}>{saving?"Checking…":ready?"Connect domain":"Verify DNS"}</button>
          <button type="button" className="button secondary" disabled={saving} onClick={()=>{edit(false);fail("");setPreview(undefined)}}>Cancel</button></div>
      </form>}
      {problem&&<p className="form-error" role="alert">{problem}</p>}
      {pending?<p role="status">Updating the live routes…</p>:job&&<p role="status">{job.result||job.status}</p>}
      {internal&&<div className="px-host"><LockKeyhole/>Internal only · 127.0.0.1:{target.hostPort}</div>}
    </section>
    {names.map(name=><Host key={name} {...props} name={name} busy={busy} apply={apply}/>)}
    </div>
    <aside className="px-card"><h2>Routing</h2>
      <div className="px-path"><Globe2 size={19}/><div><small>Primary domain</small>{internal?"Internal only":target.domain}</div></div>
      <div className="px-path"><Network size={19}/><div><small>VPS address</small>{plan.vps}</div></div>
      <div className="px-path"><ArrowUpRight size={19}/><div><small>Application</small>{plan.app} · port {plan.appPort}</div></div>
      <p>After the first deployment, connect up to 20 names without rebuilding. Each serves the same app. The primary is the default link in VPS Pad.</p>
      <p>Caddy requests and renews HTTPS certificates automatically.</p>
      <a className="px-link" href={deployHref}>View deployments <ChevronRight size={15}/></a>
    </aside>
  </div>;
}
