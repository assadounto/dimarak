import {useEffect,useState} from "react";
import {FileUp} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

export function parseEnv(source:string){
  const pairs=new Map<string,string>();
  for(const [i,raw] of source.split(/\r?\n/).entries()){
    const line=raw.trim();
    if(!line||line.startsWith("#"))continue;
    const match=line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]{0,127})\s*=\s*(.*)$/);
    if(!match||pairs.has(match[1])||["PORT","NODE_ENV"].includes(match[1]))
      throw new Error("Invalid, repeated or reserved key on line "+(i+1));
    let value=match[2];
    if(/^['"]/.test(value)){
      const quoted=value.match(/^(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/);
      if(!quoted)throw new Error("Use single-line values without escaped quotes on line "+(i+1));
      value=quoted[1]??quoted[2];
    }else value=value.replace(/\s+#.*$/,"").trim();
    pairs.set(match[1],value);
  }
  if(!pairs.size)throw new Error("No variables found.");
  return [...pairs];
}

type Source={id:string;env:string;app:string};
type Entry={id?:string;environment?:string;operation:string;status:string;result?:string;created_at:string};
type Scope="app.env"|"build.env";
type Report={
  runtime:Record<string,"matched"|"changed"|"missing"|"offline">|null;
  build:string[]|null;
  replicas:number;
  empty:Record<Scope,string[]>;
  history?:Record<Scope,{id:string;count:number}[]>;
  revision:Record<Scope,string>;
};
const states={matched:"Matches",changed:"Different",missing:"Missing",offline:"No running app"};

export function ImportEnv({url,environment,refresh,jobs,app,version,sources=[]}:{version?:number;app?:string;sources?:Source[];url:string;environment:string;refresh:()=>void;jobs?:Entry[]}){
  const [scope,change]=useState<Scope>("app.env");
  const [lines,set]=useState<string[][]>([]);
  const [note,tell]=useState("");
  const [busy,wait]=useState(false);
  const [replace,mode]=useState(false);
  const [editing,edit]=useState("");
  const check=jobs?.find(j=>j.operation==="env-check");
  const pending=busy||jobs?.some(j=>["queued","running"].includes(j.status));
  const lastWrite=jobs?.find(j=>/^(build-)?env-(set|bulk|replace|copy|restore)$/.test(j.operation));
  const stale=!!(check&&lastWrite&&lastWrite.created_at>=check.created_at);
  const activity=jobs?.some(j=>check&&j.created_at>check.created_at&&["deploy","scale","project-start","project-stop","project-restart"].includes(j.operation));
  let report:Report|undefined;
  try{
    if(check?.status==="succeeded"&&check.result?.startsWith("{"))report=JSON.parse(check.result);
  }catch{}
  const runtime=scope==="app.env";
  const saved=runtime?report?.runtime:report?.build;
  const names=runtime?Object.keys(report?.runtime??{}):report?.build??[];
  const ready=!!report&&!stale;
  const incoming=new Set(lines.map(([key])=>key));
  const removed=replace?names.filter(key=>!incoming.has(key)):[];
  function clear(){set([]);mode(false);edit("");tell("")}
  async function submit(operation:string,input:object={}){
    wait(true);tell("");
    try{
      await request(url,{operation,environment,...input});
      if(operation!=="env-check")clear();
      refresh();
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  function preview(source:string){
    clear();
    try{
      const pairs=parseEnv(source);
      if(pairs.length>100||new TextEncoder().encode(JSON.stringify(pairs)).length>24000)
        throw Error("Use up to 100 keys and 24 KB at a time.");
      set(pairs);
    }catch(error){tell((error as Error).message)}
  }
  async function choose(file?:File){
    if(!file)return;
    if(file.size>24000)return tell("Choose a file under 24 KB.");
    wait(true);
    try{preview(await file.text())}catch{tell("Could not read the file.")}finally{wait(false)}
  }
  function save(){
    if(replace&&!ready)return;
    const message=replace?"Replace the entire file, including comments? "+removed.length+" keys will be removed.":"Merge these keys? Existing values for matching names will be overwritten.";
    if(!confirm(environment+" · "+scope+"\n"+message))return;
    void submit((runtime?"":"build-")+(replace?"env-replace":"env-bulk"),
      {lines,...(replace?{revision:report?.revision[scope],confirmReplace:true}:{})});
  }
  return <div className="px-stack">
    <div className="px-bar"><h2>Environment variables</h2>
      <button className="button secondary" disabled={pending} onClick={()=>submit("env-check")}>Verify saved settings</button>
    </div>
    <p>The CLI and VPS Pad share these files for {environment}. Saved values stay hidden.</p>
    <label>Environment file<select value={scope} disabled={busy} onChange={e=>{clear();change(e.target.value as Scope)}}>
      <option value="app.env">app.env · runtime</option><option value="build.env">build.env · build only</option>
    </select></label>
    {!check&&<small>Verify to see saved names and which keys have values.</small>}
    {check&&<small>{new Date(check.created_at).toLocaleString()} · Verification {check.status}</small>}
    {check&&!report&&check.result&&<p role="status">{check.result.startsWith("{")?"Verify again to refresh the list.":check.result}</p>}
    {lastWrite&&(!check||stale)&&<p role="status">Save {lastWrite.status}. {lastWrite.status==="failed"?"Verify again and retry.":lastWrite.result}</p>}
    {report&&<>
      {(stale||activity)&&<strong>Settings or services may have changed. Verify again.</strong>}
      <strong>{scope} · {names.length} keys {runtime&&" · "+report.replicas+" running replicas"}</strong>
      {!names.length&&<small>{saved===null?"File not created":"No keys saved"}</small>}
      <div style={{maxHeight:360,overflow:"auto"}}>
        {names.map(name=><div className="px-bar" style={{padding:"8px 0",flexWrap:"wrap"}} key={name}>
          <code style={{overflowWrap:"anywhere"}}>{name}</code>
          <div className="px-row"><strong>{report!.empty[scope].includes(name)?"Empty":"Value set"}</strong>
            {runtime&&<small>{states[report!.runtime![name]]}</small>}
            <button className="button secondary" disabled={pending||!!lines.length||stale} onClick={()=>edit(name)}>Change</button>
          </div>
        </div>)}
      </div>
      {runtime&&<small>Matches means all running app replicas have the saved value. Generated service credentials are excluded.</small>}
    </>}
    {ready&&report&&version&&<TemplateCheck key={check?.created_at} endpoint={url.replace(/jobs$/,"releases")} environment={environment} version={version} report={report}/>}
    {ready&&report&&!editing&&!lines.length&&<Transfers key={scope+check?.created_at} scope={scope} sources={sources}
      target={(app??"")+" · "+environment} names={names} report={report} pending={!!pending} submit={submit}/>}
    {editing&&<form key={editing} className="px-stack" onSubmit={event=>{
      event.preventDefault();
      const field=event.currentTarget.elements.namedItem("secret") as HTMLInputElement;
      set([[editing,field.value]]);field.value="";edit("");mode(false);
    }}><label>New value for {editing}<input type="password" name="secret" autoComplete="new-password" required/></label>
      <div className="px-row"><button className="button" disabled={pending}>Preview change</button>
      <button type="button" className="button secondary" onClick={clear}>Cancel</button></div></form>}
    {!editing&&!lines.length&&<>
      <h2><FileUp size={17}/>Add or update keys</h2>
      <p>{runtime?"Choose .env or app.env. NEXT_PUBLIC_ keys also go to the build and may become public.":"Build scripts can read these values. Custom Dockerfiles must mount the launchpad_build_env secret."}</p>
      <small>One KEY=value per line. Omit PORT and NODE_ENV. Redeploy to apply saved changes.</small>
      <label>Paste variables<input type="password" autoComplete="off" disabled={pending} value="" onChange={()=>{}}
        placeholder="Paste here to preview names only" onPaste={e=>{e.preventDefault();preview(e.clipboardData.getData("text/plain"))}}/></label>
      <label>Or upload a file<input type="file" disabled={pending} onChange={e=>{void choose(e.target.files?.[0]);e.target.value=""}}/></label>
    </>}
    {!!lines.length&&<>
      <label>How to save<select disabled={pending} value={replace?"replace":"merge"} onChange={e=>mode(e.target.value==="replace")}>
        <option value="merge">Merge · keep other keys</option>
        <option value="replace" disabled={!ready}>Replace · remove unlisted keys</option>
      </select></label>
      {!ready&&<small>Verify saved settings to compare keys or enable replacement.</small>}
      {lines.map(([name,value])=><div key={name} className="px-bar"><code style={{overflowWrap:"anywhere"}}>{name}</code>
        <span>{ready?(names.includes(name)?"Update":"Add"):"Save"} · {value?"Value set":"Empty"}</span></div>)}
      {replace&&<strong style={{overflowWrap:"anywhere"}}>Replaces the whole file and its comments. Keys to remove · {removed.join(", ")||"None"}</strong>}
      <div className="px-row">
        <button className={replace?"button danger":"button primary"} disabled={pending||(replace&&!ready)} onClick={save}>{replace?"Replace "+scope:"Merge into "+scope}</button>
        <button className="button secondary" disabled={busy} onClick={clear}>Clear</button>
      </div>
    </>}
    {note&&<p role="status">{note}</p>}
  </div>
}

function Transfers({scope,sources,target,names,report,pending,submit}:{
  scope:Scope;sources:Source[];target:string;names:string[];report:Report;pending:boolean;
  submit:(operation:string,input:object)=>Promise<void>
}){
  const [origin,choose]=useState("");
  const [job,track]=useState("");
  const [source,show]=useState<Report>();
  const [issue,tell]=useState("");
  const [keys,select]=useState<string[]>([]);
  const [version,pick]=useState("");
  const from=sources.find(s=>s.id+"/"+s.env===origin);
  const endpoint="/api/plans/"+from?.id+"/jobs";
  const versions=report.history?.[scope]??[];
  const selected=versions.find(v=>v.id===version);
  const available=scope==="app.env"?Object.keys(source?.runtime??{}):source?.build??[];
  const common={scope,revision:report.revision[scope],confirm:true};

  useEffect(()=>{
    if(!job)return;
    let active=true,timer:ReturnType<typeof setTimeout>,tries=0;
    async function poll(){
      try{
        const result=await request<{jobs:Entry[]}>(endpoint);
        if(!active)return;
        const row=result.jobs.find(j=>j.id===job&&j.operation==="env-check");
        if(row?.status==="succeeded"&&row.result){
          show(JSON.parse(row.result));track("");return;
        }
        if(!row||!["queued","running"].includes(row.status)||++tries>=60)throw Error();
        timer=setTimeout(poll,2000);
      }catch{if(active){track("");tell("Could not verify the source. Try again.")}}
    }
    void poll();
    return ()=>{active=false;clearTimeout(timer)};
  },[job,endpoint]);
  async function verify(){
    if(!from)return;
    show(undefined);select([]);tell("");
    try{track((await request<{id:string}>(endpoint,{operation:"env-check",environment:from.env})).id)}
    catch{tell("Source verification failed. Check the agent.")}
  }
  function copy(){
    if(!from||!source||!keys.length)return;
    const replaced=keys.filter(k=>names.includes(k));
    if(!confirm("Copy "+keys.length+" keys from "+from.app+" · "+from.env+" to "+target+" · "+scope+"?\nOverwrite "+(replaced.join(", ")||"none")+"?\nThe destination app can use these secrets after deployment."))return;
    void submit("env-copy",{...common,sourcePlan:from.id,sourceEnvironment:from.env,sourceRevision:source.revision[scope],keys});
  }
  function restore(){
    if(!selected||!confirm("Replace all of "+target+" · "+scope+" with "+selected.count+" keys from "+when(selected.id)+"? Keys missing from that version will be removed."))return;
    void submit("env-restore",{...common,snapshot:selected.id});
  }
  const when=(id:string)=>new Date(Number(id.slice(0,13))).toLocaleString();
  return <>
    {!!sources.length&&<details><summary>Copy keys from another environment</summary>
      <div className="px-stack">
        <p>Copy once on this VPS. Values stay on the server. Other destination keys are preserved.</p>
        <label>Source · {scope}<select value={origin} disabled={pending||!!job} onChange={e=>{choose(e.target.value);show(undefined);select([]);tell("")}}>
          <option value="">Choose project and environment</option>
          {sources.map(s=><option key={s.id+s.env} value={s.id+"/"+s.env}>{s.app} · {s.env}</option>)}
        </select></label>
        <button className="button secondary" disabled={pending||!!job||!from} onClick={verify}>{job?"Checking…":"Verify source"}</button>
        {issue&&<small role="alert">{issue}</small>}
        {source&&<>
          {!available.length&&<small>No saved keys in this source file.</small>}
          <div style={{maxHeight:300,overflow:"auto"}}>{available.map(k=><label key={k} style={{display:"flex",alignItems:"center",gap:10,padding:"6px 0",flexDirection:"row"}}>
            <input type="checkbox" style={{width:16,height:16,flexShrink:0}} checked={keys.includes(k)} onChange={e=>select(e.target.checked?[...keys,k]:keys.filter(v=>v!==k))}/>
            <code style={{overflowWrap:"anywhere"}}>{k}</code><small>{source.empty[scope].includes(k)?"Empty":"Value set"} · {names.includes(k)?"Overwrite":"Add"}</small>
          </label>)}</div>
          <button className="button primary" disabled={pending||!keys.length||keys.length>100} onClick={copy}>Copy {keys.length} keys to {target}</button>
        </>}
      </div>
    </details>}
    <details><summary>Version history · {versions.length}</summary>
      <div className="px-stack"><p>Before a dashboard edit, the VPS keeps a private copy of the existing file. Up to 10 versions are retained. Redeploy after restoring.</p>
        {!!versions.length&&<><select aria-label="Previous version" value={version} onChange={e=>pick(e.target.value)}>
          <option value="">Choose a previous version</option>
          {versions.map(v=><option key={v.id} value={v.id}>{when(v.id)} · {v.count} keys</option>)}
        </select><button className="button danger" disabled={!selected||pending} onClick={restore}>Restore {scope}</button></>}
      </div>
    </details>
  </>
}

export function compareKeys(expected:string[],saved:string[]){
  const known=new Set(expected),actual=new Set(saved);
  return {missing:expected.filter(k=>!actual.has(k)&&!["PORT","NODE_ENV"].includes(k)),
    extra:saved.filter(k=>!known.has(k))};
}

function TemplateCheck({endpoint,environment,version,report}:{endpoint:string;environment:string;version:number;report:Report}){
  const [template,show]=useState<{sha?:string;template:string;names:string[]}>();
  const [note,tell]=useState("");
  const [loading,wait]=useState(false);
  const saved=[...new Set([...Object.keys(report.runtime??{}),...report.build??[]])];
  const {missing,extra}=compareKeys(template?.names??[],saved);
  async function compare(file?:File){
    tell("");show(undefined);wait(true);
    try{
      if(file){
        if(file.size>262144)throw Error("Use a template under 256 KB.");
        const names=[...new Set([...(await file.text()).matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]{0,127})[ \t]*=/gm)].map(m=>m[1]))];
        if(!names.length)throw Error("No template keys found.");
        show({template:file.name,names});
      }else show(await request<{sha:string;template:string;names:string[]}>(endpoint,{action:"env-template",environment,version}));
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  return <details><summary>Check for missing keys</summary>
    <div className="px-stack">
      <p>Compare both saved files with a template. Generated database settings may be supplied separately.</p>
      <button className="button secondary" disabled={loading} onClick={()=>compare()}>Check GitHub template</button>
      <label>Or compare a local .env.example<input type="file" disabled={loading} onChange={e=>{const file=e.target.files?.[0];if(file)void compare(file);e.target.value=""}}/></label>
      {note&&<small role="alert">{note}</small>}
      {template&&<div className="px-stack" style={{overflowWrap:"anywhere"}}>
        <strong>{template.template} · {template.names.length} keys {template.sha?.slice(0,7)}</strong>
        <span>Missing · {missing.join(", ")||"None"}</span>
        <span>Outside template · {extra.join(", ")||"None"}</span>
        <small>Keys outside the template may still be used. This check compares names only.</small>
      </div>}
    </div>
  </details>
}
