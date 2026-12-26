import {useEffect,useRef,useState} from "react";
import {Plus,Settings2} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {parseEnv} from "./ImportEnv";
import type {Plan} from "./PlanForm";

type Target=Plan["environments"][number];
type Hint={name:string;kind:"required"|"optional"|"review"|"default";via:string;build:boolean};
type Scan={keys:Hint[];sha:string;partial:boolean;scanned:number;cached:boolean};
export type Template={sha?:string;names:string[];required?:string[];optional?:string[]};
export type SavedKeys={runtime:Record<string,string>|null;build:string[]|null;empty:Record<"app.env"|"build.env",string[]>;replicas:number};
type Row={name:string;detail:string;build:boolean};
type Groups=Record<"Required"|"Needs review"|"Optional"|"Configured"|"Managed"|"Conflict"|"Has default",Row[]>;

export function keyGroups(target:Target,template?:Template,report?:SavedKeys,hints:Hint[]=[]){
  const groups:Groups={Conflict:[],Required:[],"Needs review":[],Optional:[],"Has default":[],Configured:[],Managed:[]};
  const managed=new Map([["PORT","App port"],["NODE_ENV","Production runtime"]]);
  if(target.postgres)managed.set("DATABASE_URL","PostgreSQL");
  if(target.redis)managed.set("REDIS_URL","Redis");
  const runtime=new Set(Object.keys(report?.runtime||{})),build=new Set(report?.build||[]);
  const required=new Set(template?.required),optional=new Set(template?.optional);
  const emptyApp=new Set(report?.empty?.["app.env"]),emptyBuild=new Set(report?.empty?.["build.env"]);
  const sourceKeys=new Map(hints.map(h=>[h.name,h]));
  for(const name of new Set([...(template?.names||[]),...sourceKeys.keys(),...runtime,...build,...managed.keys()])){
    const source=managed.get(name),app=runtime.has(name),compiled=build.has(name);
    if(source){
      if(app)groups.Conflict.push({name,detail:"Remove the runtime override in Settings or disable the managed service.",build:false});
      else groups.Managed.push({name,detail:source+" · supplied at runtime"+(compiled?" · also in build":""),build:false});
      continue;
    }
    const hint=sourceKeys.get(name);
    const evidence=hint?" · "+hint.via+(hint.build?" · public build key":""):"";
    if(hint?.build&&app&&!compiled){
      groups["Needs review"].push({name,detail:"Runtime only · check build settings"+evidence,build:true});
      continue;
    }
    const empty=emptyApp.has(name)||emptyBuild.has(name);
    const scope=[app?"Runtime":"",compiled?"Build":""].filter(Boolean).join(" + ");
    if(!empty&&(app||compiled)){
      groups.Configured.push({name,detail:scope+" · saved"+evidence,build:!app});
      continue;
    }
    const mismatch=optional.has(name)&&hint?.kind==="required";
    const kind=!report||mismatch?"Needs review":required.has(name)?"Required":optional.has(name)?"Optional":
      hint?.kind==="required"?"Required":hint?.kind==="optional"?"Optional":hint?.kind==="default"&&!empty?"Has default":"Needs review";
    groups[kind].push({name,detail:(mismatch?"Template and source disagree":!report?"Unverified":empty?[emptyApp.has(name)?"Empty runtime value":"",emptyBuild.has(name)?"Empty build value":""].filter(Boolean).join(" · "):kind==="Has default"?"Fallback found":"Missing")+evidence,build:!!hint?.build||emptyBuild.has(name)&&!emptyApp.has(name)});
  }
  return groups;
}

type Props={base:string;version:number;target:Target;template?:Template;report?:SavedKeys;loading:boolean;disabled:boolean;
  jobs:{id:string;status:string}[];lock:(value:boolean)=>void;refresh:()=>void};
export function DeploymentEnv({base,version,target,template,report,loading,disabled,jobs,lock,refresh}:Props){
  const [scan,setScan]=useState<Scan>(),[scanFailed,failScan]=useState(false),[retry,retryScan]=useState(0);
  useEffect(()=>{
    let active=true;
    setScan(undefined);failScan(false);
    void request<Scan>(base+"/releases",{action:"env-scan",environment:target.name,version})
      .then(result=>{if(!Array.isArray(result.keys))throw Error();if(active)setScan(result)})
      .catch(()=>{if(active)failScan(true)});
    return ()=>{active=false};
  },[base,target.name,version,retry]);
  const stale=!!(template?.sha&&scan&&scan.sha!==template.sha);
  const groups=keyGroups(target,template,report,stale?[]:scan?.keys);
  const [groupFilter,select]=useState(""),[open,expand]=useState(false),[editing,edit]=useState(false),[bulk,paste]=useState(false);
  const [name,key]=useState(""),[build,scope]=useState(false),[note,tell]=useState(""),[filter,search]=useState("");
  const [busy,wait]=useState(false),[job,track]=useState("");
  const field=useRef<HTMLInputElement>(null),box=useRef<HTMLTextAreaElement>(null);
  const status=jobs.find(j=>j.id===job)?.status;
  const saving=busy||!!job;
  useEffect(()=>{
    if(!job||!status||["running","queued"].includes(status))return;
    track("");lock(false);
    if(status==="succeeded"){
      select("Configured");search("");
      tell("Saved on the VPS. Rechecking before deployment…");
      refresh();
    }else tell("Save could not be confirmed. Verify settings before trying again.");
  },[job,status]);
  useEffect(()=>{if(editing&&(bulk||name))(bulk?box.current:field.current)?.focus()},[editing,bulk]);
  function start(row?:Row){
    if(saving)return;
    lock(true);edit(true);paste(false);scope(!!row?.build);key(row?.name||"");tell("");
  }
  function cancel(){edit(false);lock(false);key("");tell("")}
  async function save(){
    if(saving||disabled||loading)return;
    try{
      const lines=bulk?parseEnv(box.current?.value||""):[[name.trim(),field.current?.value||""]];
      if(lines.some(([k,v])=>!/^[_A-Za-z][_A-Za-z0-9]{0,127}$/.test(k)||!v.trim()))throw Error("Enter a valid name and a non-empty value for each variable.");
      const reserved=lines.find(([k])=>["PORT","NODE_ENV"].includes(k)||(!build&&((target.postgres&&k==="DATABASE_URL")||(target.redis&&k==="REDIS_URL"))));
      if(reserved)throw Error(reserved[0]+" is managed by Launchpad.");
      if(lines.length>100||new TextEncoder().encode(JSON.stringify(lines)).length>24000)throw Error("Save up to 100 variables and 24 KB at a time.");
      const existing=new Set(build?report?.build||[]:Object.keys(report?.runtime||{}));
      const count=lines.filter(([k])=>existing.has(k)).length;
      if(!confirm("Save "+lines.length+" "+(build?"build":"runtime")+" variable(s) to "+target.name+"? "+(report?count+" existing key(s) will be updated.":"Matching keys will be overwritten.")))return;
      wait(true);tell("");
      const result=await request<{id:string}>(base+"/jobs",{operation:build?"build-env-bulk":"env-bulk",environment:target.name,version,lines});
      edit(false);key("");track(result.id);
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  const rows=Object.entries(groups) as [keyof Groups,Row[]][];
  return <section className="deploy-env">
    <div className="px-bar"><strong>Environment variables</strong><div className="px-row">
      <button className="button secondary" aria-expanded={open} onClick={()=>{select("");search("");expand(!open)}}><Settings2 size={15}/>{open?"Hide keys":"Review keys"}</button>
      <button className="button secondary" disabled={editing||saving||loading} onClick={()=>start()}><Plus size={15}/>Add variable</button>
    </div></div>
    <small role="status">{scanFailed?"Source scan unavailable.":stale?"Branch changed during checks. Reopen deployment checks.":
      scan?(scan.partial?"Partial scan":"Source scan")+" · "+scan.scanned+" files · "+scan.keys.length+" keys · "+scan.sha.slice(0,7)+(scan.cached?" · cached":""):
      "Scanning source in the background…"} {scanFailed&&<button className="px-link" onClick={()=>retryScan(n=>n+1)}>Retry scan</button>}</small>
    {loading?<small>Checking saved variables…</small>:<>
      <div className="env-counts">{rows.map(([group,list])=>list.length>0&&<button type="button" key={group} data-kind={group} aria-pressed={open&&groupFilter===group} onClick={()=>{expand(true);search("");select(groupFilter===group?"":group)}}>{group} <b>{list.length}</b></button>)}</div>
      {!report&&<small>Saved keys could not be verified. Matching names may already exist.</small>}
      {!template&&<small>No template available. You can still add variables.</small>}
    </>}
    {editing&&<form className="env-add" autoComplete="off" onSubmit={e=>{e.preventDefault();void save()}}>
      <div className="px-bar"><strong>Add to {target.name}</strong>
        <button type="button" className="px-link" disabled={saving} onClick={()=>{if((field.current?.value||box.current?.value)&&!confirm("Discard the unsaved value and switch input mode?"))return;paste(!bulk);tell("")}}>{bulk?"Single variable":"Paste .env"}</button></div>
      <label>Available during<select value={build?"build":"runtime"} disabled={saving} onChange={e=>scope(e.target.value==="build")}><option value="runtime">Runtime · app.env</option><option value="build">Build · build.env</option></select></label>
      {bulk?<label>Paste KEY=value lines · visible while editing<textarea ref={box} disabled={saving} rows={5} spellCheck={false} autoComplete="off" required/></label>:<div className="env-fields">
        <label>Key<input autoFocus={!name} value={name} spellCheck={false} autoCapitalize="none" disabled={saving} onChange={e=>key(e.target.value)} placeholder="API_KEY" required/></label>
        <label>Value<input type="password" ref={field} disabled={saving} autoComplete="new-password" required placeholder="Enter a value"/></label>
      </div>}
      {build&&<small>Build variables can appear in browser code. Never put secrets in NEXT_PUBLIC_ or VITE_ keys.</small>}
      <small>Merge into the selected file. Other keys stay unchanged. Deploy to apply changes.</small>
      <div className="px-row"><button className="button primary" disabled={saving||disabled||loading}>Save variables</button>
        <button type="button" className="button secondary" disabled={saving} onClick={cancel}>Discard</button></div>
    </form>}
    {(saving||note)&&<small role="status">{saving?"Saving variables on the VPS…":!loading&&note.startsWith("Saved on")?"Variables saved. Deploy to apply changes.":note}</small>}
    {open&&!loading&&<div className="env-list">
      <input type="search" aria-label="Filter environment keys" placeholder="Filter keys" value={filter} onChange={e=>search(e.target.value)}/>
      <small>Labels use template comments and detected validation rules. Review inferred keys before deploying. Values stay hidden.</small>
      {!rows.some(([group,list])=>(!groupFilter||groupFilter===group)&&list.some(r=>r.name.toLowerCase().includes(filter.trim().toLowerCase())))&&<small>No matching keys.</small>}
      <div className="env-scroll">{rows.map(([group,list])=>{
        if(groupFilter&&groupFilter!==group)return null;
        const visible=list.filter(r=>r.name.toLowerCase().includes(filter.trim().toLowerCase()));
        return visible.length>0&&<div key={group} id={"env-"+group.replace(" ","-")}>
          <strong>{group} · {visible.length}</strong>
          {visible.map(row=><div className="env-item" key={row.name}><div><code>{row.name}</code><small>{row.detail}</small></div>
            {!["Managed","Conflict"].includes(group)&&<button type="button" className="button secondary" disabled={editing||saving||loading} onClick={()=>start(row)}>{group==="Configured"?"Update":"Add"}</button>}
          </div>)}
        </div>
      })}</div>
    </div>}
  </section>
}
