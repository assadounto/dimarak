import {useEffect,useState, type FormEvent} from "react";
import {Check,Clock3,CircleCheck,CircleAlert,Copy,Globe2,LockKeyhole,RefreshCw,ShieldCheck,ArrowUpRight,Plus,Network,ChevronRight} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {type Project,type Plan} from "./PlanForm";

type Env=Plan["environments"][number];
export type Result={addresses?:string[];checkedAt?:string;provider?:boolean;domain:string;mode:string;pointsHere:boolean;verified:boolean;ready:boolean;expires:string|null;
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
  const [entry,set]=useState<{key:string;identity:string;data?:Result;error?:string}>();
  const [tick,bump]=useState(0);
  const identity=[project.id,project.version,target.name,target.domain,project.plan.vps].join("/");
  const key=[identity,tick,release].join("/");
  useEffect(()=>{
    if(!enabled)return;
    let alive=true,loading=false,attempts=0;
    let timer:ReturnType<typeof setTimeout>;
    async function check(){
      if(!alive||loading||document.hidden)return;
      clearTimeout(timer);
      loading=true;
      let healthy=false;
      try{
        const data=await request<Result>("/api/plans/"+project.id+"/domains",{environment:target.name,domain:target.domain});
        if(!alive||data.domain!==target.domain)return;
        healthy=data.ready&&!!data.expires&&Date.parse(data.expires)>Date.now();
        set({key,identity,data:{...data,expires:healthy?data.expires:null}});
      }catch(err){
        if(alive)set(old=>({key,identity,data:old?.identity===identity?old.data:undefined,error:(err as Error).message}));
      }finally{
        loading=false;
        if(alive){
          attempts=healthy?0:attempts+1;
          timer=setTimeout(check,healthy?300000:attempts<=12?8000:attempts<=30?20000:60000);
        }
      }
    }
    void check();
    document.addEventListener("visibilitychange",check);
    return ()=>{alive=false;clearTimeout(timer);document.removeEventListener("visibilitychange",check)};
  },[enabled,key,project.id,target.domain,target.name]);
  const current=entry?.key===key?entry:undefined;
  return {data:enabled&&entry?.identity===identity?entry.data:undefined,error:current?.error,checking:enabled&&!current,recheck:()=>bump(n=>n+1)};
}

export function Records({data}:{data?:Result}){
  if(!data?.records.length)return null;
  return <div className="dns-records">
    <p>Use the records below at your DNS provider. Keep the TXT record after verification.</p>
    {data.records.map(r=>{
      const ok=r.type==="TXT"?data.verified:data.pointsHere;
      return <div className="dns-record" key={r.type}>
        <div className="px-bar"><strong>{r.type} record</strong><small>{ok?"Verified":"Check this record"}</small></div>
        {[r.name,r.value].map((v,i)=><div className="dns-field" key={i}><small>{i?"Value":"Name"}</small>
          <code>{v}</code><CopyValue value={v} label={r.type+(i?" value":" name")}/></div>)}
      </div>
    })}
  </div>
}

function StatusRows({data,name,vps,checking,error,preview=false}:{data?:Result;name:string;vps:string;checking:boolean;error?:string;preview?:boolean}){
  const managed=name.endsWith(suffix);
  const rows:[string,boolean|undefined,string][]=[
    ["DNS routing",data?.pointsHere,data?.pointsHere?"Points to "+vps:data?.addresses?.length?"Found "+data.addresses.join(", ")+" · Expected "+vps:"Waiting for "+vps],
    ...(!managed?[["Ownership",data?.verified,data?.verified?"TXT verified":"Add the TXT record"] as [string,boolean|undefined,string]]:[]),
    ...(!preview?[["HTTPS",!!data?.expires,data?.expires?"Valid until "+new Date(data.expires).toLocaleDateString():"Certificate pending"] as [string,boolean,string]]:[])
  ];
  return <div className="dns-report" aria-busy={checking}>
    {rows.map(([title,ok,text])=>{
      const Icon=title==="HTTPS"?ShieldCheck:title==="Ownership"?LockKeyhole:Network;
      const State=ok?CircleCheck:!data||title==="HTTPS"?Clock3:CircleAlert;
      return <div className="dns-step" key={title}><strong><Icon size={16}/>{title}</strong>
        <span className={ok?"confirmed":""}><State size={15}/><span title={text}>{data?text:checking?"Checking…":"Unavailable"}</span></span></div>
    })}
    <small role="status">{checking?data?"Refreshing · Previous results shown":"Checking DNS…":error?"Check failed · Retrying automatically":data?.checkedAt?"Last checked "+new Date(data.checkedAt).toLocaleTimeString():""}</small>
  </div>
}

type Props={project:Project;target:Env;owner:boolean;platformOwner:boolean;refreshProject:()=>Promise<void>;
  onQueued?:(job:string)=>void;check:ReturnType<typeof useHostname>;liveDomain?:string;deployHref:string;job?:{id:string;status:string;result?:string}};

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
        <p>{name.endsWith(suffix)?"Dimarak subdomain":"Custom domain"} · {primary?"Primary":target.redirect?"Redirect to primary":"Alias"}</p></div>
        <CopyValue value={"https://"+name} label="URL"/></div>
      {owner&&<span className={"px-tag dns-badge "+(active&&data?.expires?"positive":"")}>
        {checking?"Checking…":error?"Unavailable":!data?.ready?"Check DNS":!active?"Awaiting deployment":data.expires?"HTTPS active":"Awaiting HTTPS"}</span>}
    </div>
    {owner&&data?.expires&&Date.parse(data.expires)-Date.now()<14*86400000&&<p role="alert">Certificate expires within 14 days. Check DNS and Caddy renewal.</p>}
    {owner&&details&&<>
      <StatusRows {...{data,name,checking,error}} vps={project.plan.vps}/>
      {!name.endsWith(suffix)&&<details className="dns-sheet"><summary>DNS records and setup</summary><Records data={data}/></details>}
      {error&&<p role="alert">{error}</p>}
    </>}
    {owner&&<div className="px-row">
      <button className="button secondary" onClick={()=>show(!details)}>{details?"Hide details":"DNS details"}</button>
      <button className="button secondary dns-recheck" disabled={checking} onClick={recheck}><RefreshCw className={checking?"dns-spin":""} size={15}/>{checking?"Checking…":"Recheck DNS"}</button>
      {active&&data?.expires&&<a className="button secondary" href={"https://"+name} target="_blank" rel="noreferrer">Visit <ArrowUpRight size={15}/></a>}
      {!primary&&<>
        <button className="button secondary" disabled={busy||checking||!!error||!data?.ready} onClick={()=>apply("primary",name)}>Make primary</button>
        <button className="button danger" disabled={busy} onClick={()=>{if(confirm("Remove "+name+" from this project? It will stop serving the app."))apply("remove",name)}}>Remove</button>
      </>}
    </div>}
  </section>
}

export function Domains(props:Props){
  const {project,target,owner,platformOwner,job,deployHref}=props;
  const {plan,id,version}=project;
  const internal=target.domain.endsWith(".internal.invalid");
  const canManage=platformOwner&&plan.vps==="187.7.23.201";
  const [redirect,toggle]=useState(!!target.redirect);
  const [rules,update]=useState(target.rules||[]);
  const pair=target.domain.startsWith("www.")?target.domain.slice(4):"www."+target.domain;
  const [editing,edit]=useState(false);
  const [mode,choose]=useState(canManage?"managed":"custom");
  const [label,setLabel]=useState(internal?plan.app:"");
  const [custom,setCustom]=useState("");
  const [problem,fail]=useState("");
  const [saving,wait]=useState(false);
  const [actionName,actionSet]=useState("");
  const [preview,setPreview]=useState<Result>();
  const [queued,setQueued]=useState("");
  const next=mode==="managed"?label.trim()+suffix:custom.trim().toLowerCase().replace(/\.$/,"");
  const pending=job?.status==="queued"||job?.status==="running"||!!queued&&queued!==job?.id;
  const busy=saving||pending;
  const ready=preview?.domain===next&&preview.ready;
  useEffect(()=>{
    if(!editing||busy||!preview||preview.domain!==next||ready)return;
    let alive=true;
    let timer:ReturnType<typeof setTimeout>;
    async function verify(){
      if(!alive)return;
      if(!document.hidden){
        try{
          const data=await request<Result>("/api/plans/"+id+"/domains",{environment:target.name,domain:next,action:"preview",version,redirect,rules});
          if(alive){setPreview(data);fail("")}
        }catch(e){if(alive)fail((e as Error).message)}
      }
      if(alive)timer=setTimeout(verify,15000);
    }
    timer=setTimeout(verify,15000);
    return ()=>{alive=false;clearTimeout(timer)};
  },[editing,busy,preview?.domain,next,ready,id,target.name,version,redirect,rules]);
  async function apply(action:string,domain:string){
    fail("");wait(true);actionSet(action);
    try{
      const result=await request<Result&{id:string}>("/api/plans/"+id+"/domains",{environment:target.name,domain,action,version,redirect,rules});
      if(action==="preview"||action==="dns")setPreview(result);
      else {setQueued(result.id);props.onQueued?.(result.id);edit(false);}
    }catch(e){fail((e as Error).message);if(action==="add")setPreview(undefined);}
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
      {owner&&!editing&&!internal&&!target.domain.endsWith(suffix)&&!target.aliases?.includes(pair)&&
        <button disabled={busy} className="button secondary" onClick={()=>{choose("custom");setCustom(pair);edit(true);void apply("preview",pair)}}>Configure {pair}</button>}
      {editing&&<form className="px-stack dns-editor" onSubmit={submit}>
        <div className="px-row">{canManage&&<button type="button" className="px-choice" aria-pressed={mode==="managed"} onClick={()=>choose("managed")}>Dimarak subdomain</button>}
          <button type="button" className="px-choice" aria-pressed={mode==="custom"} onClick={()=>choose("custom")}>Custom domain</button></div>
        {mode==="managed"?<label>Project name<div className="px-suffix"><input required maxLength={63} value={label} onChange={e=>setLabel(e.target.value.toLowerCase())}/><span>{suffix}</span></div></label>:
          <label>Hostname<input placeholder="shop.example.com" required maxLength={253} value={custom} onChange={e=>setCustom(e.target.value)}/></label>}
        <div className="dns-preview" tabIndex={0} aria-label="DNS verification results">
          {preview?.domain===next?<><StatusRows name={next} vps={plan.vps} data={preview} preview checking={saving&&actionName==="preview"} error={problem}/>
            <p>{ready?"Ready to connect. HTTPS will be requested automatically.":"DNS changes can take time. We’ll recheck these records automatically."}</p>
            {!ready&&preview.provider&&<button className="button secondary" disabled={busy} type="button" onClick={()=>{if(confirm("Create the missing records shown below in Cloudflare for "+next+"?"))void apply("dns",next)}}>Create missing records in Cloudflare</button>}
            <Records data={preview}/></>:<div className="dns-placeholder">
            {saving?<RefreshCw className="dns-spin" size={22}/>:<Globe2 size={22}/>}
            <strong>{saving?"Checking DNS…":"Verify your hostname"}</strong>
            <p>{saving?"Looking up routing and ownership.":mode==="managed"?"Check that your subdomain points to this VPS.":"Verify DNS to see the routing and ownership records you need."}</p></div>}
        </div>
        <div className="px-row"><button className="button primary dns-submit" disabled={busy}>{saving?(actionName==="add"?"Connecting…":actionName==="dns"?"Creating…":"Checking…"):ready?"Connect domain":preview?.domain===next?"Recheck DNS":"Verify DNS"}</button>
          <button type="button" className="button secondary" disabled={saving} onClick={()=>{edit(false);fail("");setPreview(undefined)}}>Cancel</button></div>
      </form>}
      {problem&&<p className="form-error" role="alert">{problem}</p>}
      {pending?<p role="status">Updating the live routes…</p>:job&&<p role="status">{job.result||job.status}</p>}
      {internal&&<div className="px-host"><LockKeyhole/>Internal only · 127.0.0.1:{target.hostPort}</div>}
    </section>
    {names.map(name=><Host key={name} {...props} name={name} busy={busy} apply={apply}/>)}
    {owner&&!internal&&<section className="px-card">
      <h2>Redirects and rewrites</h2>
      <label className="px-row"><input type="checkbox" checked={redirect} onChange={e=>toggle(e.target.checked)}/><span>Redirect aliases to the primary domain</span><small>Use a temporary 307 redirect that keeps the original path and request method.</small></label>
      <p>Match an exact path. A redirect changes the browser address. A rewrite serves another path internally.</p>
      {rules.map((rule,i)=><div className="px-row" key={i}>
        <select aria-label="Rule type" value={rule.kind} onChange={e=>update(rules.map((r,n)=>n===i?{...r,kind:e.target.value}:r))}><option value="redirect">Redirect</option><option value="rewrite">Rewrite</option></select>
        {(["from","to"] as const).map(k=><input style={{flex:"1 1 100px"}} key={k} aria-label={k} placeholder={k==="from"?"/old":"/new"} value={rule[k]} onChange={e=>update(rules.map((r,n)=>n===i?{...r,[k]:e.target.value}:r))}/>)}
        <button className="button secondary" onClick={()=>update(rules.filter((_,n)=>i!==n))}>Delete rule</button>
      </div>)}
      <div className="px-row"><button className="button secondary" disabled={rules.length>=20} onClick={()=>update([...rules,{kind:"redirect",from:"",to:""}])}>Add rule</button>
      <button className="button primary" disabled={busy} onClick={()=>apply("policy",target.domain)}>Apply routing</button></div>
    </section>}
    </div>
    <aside className="px-card"><h2>Routing</h2>
      <div className="px-path"><Globe2 size={19}/><div><small>Primary domain</small>{internal?"Internal only":target.domain}</div></div>
      <div className="px-path"><Network size={19}/><div><small>VPS address</small>{plan.vps}</div></div>
      <div className="px-path"><ArrowUpRight size={19}/><div><small>Application</small>{plan.app} · port {plan.appPort}</div></div>
      <p>After the first deployment, connect up to 20 names without rebuilding. {target.redirect?"Aliases redirect to the primary.":"Each serves the same app."} The primary is the default link in VPS Pad.</p>
      <p>Caddy requests and renews HTTPS certificates automatically.</p>
      <a className="px-link" href={deployHref}>View deployments <ChevronRight size={15}/></a>
    </aside>
  </div>;
}
