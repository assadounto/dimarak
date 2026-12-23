import {useEffect,useState} from "react";
import {GitBranch,GitCommitHorizontal,RefreshCw,RotateCcw} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent,StackService,StackLink} from "./Servers";

type Commit={sha:string;title:string;date?:string};
type Source={version:string;repository?:string;branch?:string;kind?:string;automatic?:boolean;install?:string;commits?:Commit[];job?:string;url?:string};
type Props={link:StackLink;stack?:NonNullable<Agent["stacks"]>[number];refresh:()=>Promise<void>;pending?:boolean};

export function StackSource(props:Props){
  const [chosen,choose]=useState("");
  const services=props.stack?.services||[];
  const current=services.find(s=>s.name===chosen)||services.find(s=>s.eligible)||services[0];
  return <section className="px-card">
    <h2><GitBranch size={18}/>GitHub releases</h2>
    {!current?<p>Refresh services to load approved CLI services. If none appear, check the server’s stack approval.</p>:<>
      <label>Service<select value={current.name} onChange={e=>choose(e.target.value)}>
        {services.map((s,i)=><option key={i} value={s.name}>{s.name}{s.eligible?"":" · protected or unavailable"}</option>)}
      </select></label>
      <ServiceSource key={[props.link.id,current.name,current.container,props.stack?.release].join("/")} {...props} row={current}/>
    </>}
  </section>
}

function ServiceSource({link,stack,row,refresh,pending}:Props&{row:StackService}){
  const [data,set]=useState<Source>(),[busy,wait]=useState(false),[error,fail]=useState(""),[notice,notify]=useState("");
  const [repo,name]=useState(row.repository||""),[branch,select]=useState(row.branch||"");
  const endpoint="/api/stack-links/"+link.id+"/source";
  useEffect(()=>{
    let live=true;
    request<Source>(endpoint,{action:"status",service:row.name}).then(r=>{if(live)set(r)}).catch(e=>{if(live)fail(e.message)});
    return ()=>{live=false};
  },[endpoint,row.name]);
  const head=data?.commits?.[0],locked=busy||pending||!data;
  async function send(action:string,question?:string,sha?:string,latest=false){
    if(question&&!confirm(question))return;
    wait(true);fail("");notify("");
    try{
      const result=await request<Source>(endpoint,{action,service:row.name,version:data?.version,container:row.container,
        repository:repo.trim().replace(/^https:\/\/github\.com\//i,"").replace(/\.git$/,""),branch:branch.trim(),release:stack?.release,rollback:row.rollback,sha,latest});
      if(result.url){location.assign(result.url);return}
      if(result.job){notify("Release queued. Check server jobs for progress.");await refresh();return}
      set({...result,install:data?.install});
    }catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  const risk=" This runs repository code with this service’s access. Back up data before migrations. Image recovery cannot undo data changes.";
  function deploy(c:Commit,latest=false){
    return send("deploy","Deploy "+data?.repository+" @ "+c.sha.slice(0,10)+" to "+link.name+" / "+row.name+"?"+risk,c.sha,latest);
  }
  return <>
    {error&&<p role="alert" className="form-error">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!row.eligible&&<p>Refresh services. Only healthy app containers with a supported local build and no mounted data can be replaced here.</p>}
    {row.eligible&&<div className="px-row"><strong>Running</strong><code>{row.sha?.slice(0,12)||"Commit unknown"}</code>
      {head&&<span className="px-tag">{head.sha===row.sha?"Up to date":row.sha?"Different from latest":"Latest available"}</span>}</div>}
    {data?.version?<><div className="px-bar"><strong>{data.repository} · {data.branch}</strong>
      <small>{data.kind==="public"?"Public":data.kind==="grant"?"Project authorization":"Workspace GitHub"}</small></div>
      <div className="px-row">
        {row.eligible&&<button className="button secondary" disabled={locked} onClick={()=>send("inspect")}><RefreshCw size={15}/>Check commits</button>}
        {(row.eligible||data.automatic)&&<button className="button secondary" disabled={locked} onClick={()=>send(data.automatic?"disable":"enable",data.automatic?"Stop future automatic deployments?":"Deploy future changes on "+data.branch+" to "+row.name+" automatically?"+risk)}>{data.automatic?"Disable auto-deploy":"Enable auto-deploy"}</button>}
        <button className="button secondary" disabled={locked} onClick={()=>send("disconnect","Remove this service’s repository link and stop auto-deploy? The running image stays in place.")}>Disconnect</button>
      </div>
      {data.automatic&&<p>Watching future branch changes. Disable auto-deploy to deploy manually or roll back.</p>}
      {head&&<><div className="px-bar"><strong>Latest · {head.sha.slice(0,10)}</strong><button className="button primary" disabled={locked||data.automatic} onClick={()=>deploy(head,true)}>Deploy latest</button></div>
        <div className="stack-commits">{data.commits?.map(c=><div className="px-bar" key={c.sha}>
          <div><small><GitCommitHorizontal size={14}/> {c.sha.slice(0,10)} · {c.date&&new Date(c.date).toLocaleDateString()}</small><p>{c.title}</p></div>
          <button className="button secondary" disabled={locked||data.automatic} onClick={()=>deploy(c)}>Deploy</button>
        </div>)}</div></>}
    </>:row.eligible&&<>
      <p>Connect an existing repository without restarting {row.name}. Public repositories need no sign-in.</p>
      <label>GitHub repository<input placeholder="owner/repository" value={repo} onChange={e=>name(e.target.value)} readOnly={!!row.repository&&!row.suggestion}/></label>
      <label>Branch<input placeholder="Repository default" value={branch} onChange={e=>select(e.target.value)}/></label>
      <div className="px-row"><button className="button primary" disabled={locked||!repo.trim()} onClick={()=>send("link")}>Link repository</button>
        <a className="px-link" href="#github">Workspace GitHub</a></div>
      <details><summary>Repository belongs to someone else?</summary>
        <p>A workspace owner with repository admin access can install the GitHub App for just this repository, then authorize it here. Other workspace owners can deploy without sharing a personal token.</p>
        <div className="px-row">{data?.install&&<a className="px-link" target="_blank" rel="noreferrer" href={data.install}>Install GitHub App ↗</a>}
        <button className="button secondary" disabled={locked||!repo.trim()||!data?.install} onClick={()=>send("authorize","Give this workspace ongoing read access to "+repo+" for "+link.name+" / "+row.name+"?")}>Authorize this repository</button></div>
      </details>
    </>}
    {row.rollback&&<button className="button secondary" disabled={locked||data?.automatic} onClick={()=>send("rollback","Restore the previous image for "+row.name+"? This does not restore database contents.")}><RotateCcw size={15}/>Roll back previous image</button>}
  </>
}
