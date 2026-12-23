import {useState} from "react";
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

type Entry={operation:string;status:string;result?:string;created_at:string};
type Scope="app.env"|"build.env";
type Report={
  runtime:Record<string,"matched"|"changed"|"missing"|"offline">|null;
  build:string[]|null;
  replicas:number;
  empty:Record<Scope,string[]>;
  revision:Record<Scope,string>;
};
const states={matched:"Matches",changed:"Different",missing:"Missing",offline:"No running app"};

export function ImportEnv({url,environment,refresh,jobs}:{url:string;environment:string;refresh:()=>void;jobs?:Entry[]}){
  const [scope,change]=useState<Scope>("app.env");
  const [lines,set]=useState<string[][]>([]);
  const [note,tell]=useState("");
  const [busy,wait]=useState(false);
  const [replace,mode]=useState(false);
  const [editing,edit]=useState("");
  const check=jobs?.find(j=>j.operation==="env-check");
  const pending=busy||jobs?.some(j=>["queued","running"].includes(j.status));
  const lastWrite=jobs?.find(j=>/^(build-)?env-(set|bulk|replace)$/.test(j.operation));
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
