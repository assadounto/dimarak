import {useEffect,useState, type FormEvent} from "react";
import {Check,Copy,Globe2,LockKeyhole,RefreshCw,ShieldCheck,ArrowUpRight,Pencil,Network,ChevronRight} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {change,type Project,type Plan} from "./PlanForm";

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
    request<Result>("/api/plans/"+project.id+"/domains",{environment:target.name})
      .then(data=>{if(alive&&data.domain===target.domain)set({key,data});})
      .catch(err=>{if(alive)set({key,error:err.message});});
    return ()=>{alive=false;};
  },[enabled,key,project.id,target.domain,target.name]);
  const current=entry?.key===key?entry:undefined;
  return {data:current?.data,error:current?.error,checking:enabled&&!current,recheck:()=>bump(n=>n+1)};
}

export function Domains({project,target,owner,platformOwner,refreshProject,check,liveDomain,deployHref}:{
  project:Project;target:Env;owner:boolean;platformOwner:boolean;refreshProject:()=>Promise<void>;
  check:ReturnType<typeof useHostname>;liveDomain?:string;deployHref:string;
}){
  const {plan,id,version}=project;
  const internal=target.domain.endsWith(".internal.invalid");
  const managed=target.domain.endsWith(suffix);
  const name=internal?"127.0.0.1:"+target.hostPort:target.domain;
  const {data,error,checking,recheck}=check;
  const canManage=platformOwner&&plan.vps==="187.7.23.201";
  const [editing,edit]=useState(false);
  const [mode,choose]=useState(managed||internal&&canManage?"managed":"custom");
  const [label,setLabel]=useState(managed?name.slice(0,-suffix.length):plan.app+(target.name==="development"?"-dev":""));
  const [custom,setCustom]=useState(internal||managed?"":name);
  const [problem,fail]=useState("");
  const [saving,wait]=useState(false);
  const next=mode==="managed"?label.trim()+suffix:custom.trim().toLowerCase().replace(/\.$/,"");
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(mode==="custom" && (next==="dimarak.com"||next.endsWith(".dimarak.com")))return fail("Use the Dimarak subdomain option for managed names.");
    fail("");wait(true);
    try{
      const environments=plan.environments.map(e=>e.name===target.name?{...e,domain:next,internal:false}:e);
      await change("/api/plans/"+id,"PATCH",{version,plan:{...plan,environments}});
      await refreshProject();
      edit(false);
    }catch(e){fail((e as Error).message);}
    finally{wait(false);}
  }
  const active=liveDomain===target.domain;
  return <div className="px-grid">
    <div className="px-stack">
      <section className="px-card">
        <div className="px-bar"><h2>{internal?"Internal address":"Primary domain"}</h2>
          {owner&&!editing&&<button className="button secondary" onClick={()=>edit(true)}><Pencil size={14}/>{internal?"Add domain":"Change domain"}</button>}
        </div>
        {editing?<form className="px-stack" onSubmit={save}>
          <div className="px-row">{canManage&&<button type="button" className="px-choice" aria-pressed={mode==="managed"} onClick={()=>choose("managed")}>Dimarak subdomain</button>}
            <button type="button" className="px-choice" aria-pressed={mode==="custom"} onClick={()=>choose("custom")}>Custom domain</button></div>
          {mode==="managed"?<label>Project name<div className="px-suffix"><input required maxLength={63} value={label} onChange={e=>setLabel(e.target.value.toLowerCase())}/><span>{suffix}</span></div></label>:
            <label>Hostname<input placeholder="shop.example.com" required maxLength={253} value={custom} onChange={e=>setCustom(e.target.value)}/></label>}
          <p>Save the hostname, verify DNS and deploy to activate it. The existing route stays in place until deployment.</p>
          {problem&&<p className="form-error" role="alert">{problem}</p>}
          <div className="px-row"><button className="button primary" disabled={saving||next===name}>{saving?"Saving…":"Save domain"}</button>
            <button type="button" className="button secondary" disabled={saving} onClick={()=>{edit(false);fail("");}}>Cancel</button></div>
        </form>:<div className="px-host"><span className="px-icon">{internal?<LockKeyhole/>:<Globe2/>}</span><div>
          <strong>{name}</strong><p>{internal?"Visible only on the VPS":managed?"Managed by Dimarak":"Custom domain"}</p></div><CopyValue value={internal?name:"https://"+name} label="address"/></div>}
        {!internal&&owner&&<>
          <div className="px-checks">{[
            ["DNS routing",data?.pointsHere,"Points to "+plan.vps,"Waiting for "+plan.vps],
            ...(!managed?[["Ownership",data?.verified,"TXT verified","Add the TXT record"]]:[]),
            ["HTTPS",!!data?.expires,"Valid until "+(data?.expires?new Date(data.expires).toLocaleDateString(): ""),"Awaiting certificate"]
          ].map(([title,ok,yes,no])=><div key={String(title)}><span className="px-row">{title==="HTTPS"?<ShieldCheck size={17}/>:<Network size={17}/>}{title}</span>
            <span className={"px-tag "+(ok?"positive":"")}>{checking?"Checking…":error?"Unavailable":ok?yes:no}</span></div>)}</div>
          {error&&<p role="alert">{error}</p>}
          <div className="px-row"><button className="button secondary" disabled={checking} onClick={recheck}><RefreshCw size={15}/>Check DNS and HTTPS</button>
            {data?.expires&&active&&<a className="button secondary" href={"https://"+name} target="_blank" rel="noreferrer">Visit site <ArrowUpRight size={15}/></a>}</div>
        </>}
      </section>
      {data?.records.length ? <section className="px-card"><h2>DNS records</h2>
        <p>Add both records at your provider. Keep the TXT record for future deployments.</p>
        {data.records.map(record=><div className="px-record" key={record.type}><b>{record.type}</b>
          {[record.name,record.value].map((v,i)=><div key={i}><small>{i?"Value":"Name"}</small><div className="px-row"><code>{v}</code><CopyValue value={v} label={record.type+(i?" value":" name")}/></div></div>)}</div>)}
      </section>:null}
    </div>
    <aside className="px-card"><h2>Routing</h2>
      <div className="px-path"><Globe2 size={19}/><div><small>Hostname</small>{internal?"Internal only":name}</div></div>
      <div className="px-path"><Network size={19}/><div><small>VPS address</small>{plan.vps}</div></div>
      <div className="px-path"><ArrowUpRight size={19}/><div><small>Application</small>{plan.app} · port {plan.appPort}</div></div>
      {!internal&&<p>{!active?"Deploy the saved settings to apply this route.":managed?"Dimarak manages DNS. The VPS proxy renews HTTPS automatically.":"The VPS proxy requests and renews HTTPS after DNS verification."}</p>}
      {liveDomain&&!active&&<p>Last deployed hostname<br/>{liveDomain}</p>}
      <a className="px-link" href={deployHref}>View deployments <ChevronRight size={15}/></a>
    </aside>
  </div>;
}