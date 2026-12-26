import {Preflight} from "./Preflight";
import {ImportEnv} from "./ImportEnv";
import {Pause,Play,RotateCw,Square} from "lucide-react";
import {ProjectDatabases} from "./ProjectDatabases";
import {Runtime} from "./Runtime";
import {Releases} from "./Releases";
import {Layers3,Globe2,LayoutDashboard,Settings2,Terminal,GitBranch,GitCommitHorizontal,ArrowUpRight,ChevronRight,Box,Server,RefreshCw,ArrowUp,Clock3,Download,Activity,FolderGit2} from "lucide-react";

const tabs=[
  ["overview","Overview",LayoutDashboard],["deployments","Deployments",Layers3],
  ["domains","Domains",Globe2],["logs","Logs",Terminal],["settings","Settings",Settings2]
] as const;
const date=(value?:string)=>value?new Date(value).toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}):"—";
const commit=(job?:Job)=>job?.result?.match(/^Deployed commit ([a-f0-9]{40})/i)?.[1];
const title=(s:string)=>s.charAt(0).toUpperCase()+s.slice(1);
function Badge({value}:{value:string}){
  const tone=["Online","succeeded","Ready","Deployed","HTTPS verified"].includes(value)?"positive":value==="failed"?"negative":"";
  return <span className={"px-tag "+tone}><i/>{title(value)}</span>;
}
function History({rows,owner,restore,base}:{base?:string;rows?:Job[];owner:boolean;restore?:(j:Job)=>void}){
  if(!rows)return <p>Loading activity…</p>;
  if(!rows.length)return <p>No activity yet for this environment.</p>;
  return <div className="px-history">{rows.map(job=>
    <details key={job.id}>
      <summary>
        <span className="px-job-icon">{job.operation==="deploy"?<Layers3 size={17}/>:<Terminal size={17}/>}</span>
        <div><strong>{job.operation==="deploy"?"Deployment":operations[job.operation as Operation]||job.operation}</strong>
          <small>{job.trigger&&job.trigger+" · "}{job.branch} {commit(job)?" · "+commit(job)?.slice(0,7):""}</small></div>
        <Badge value={job.status}/><time dateTime={job.created_at}>{date(job.created_at)}</time><ChevronRight size={15}/>
      </summary>
      <div className="px-expanded"><p>{title(job.environment)} · {job.domain||"Internal only"} · {job.id.slice(0,8)}</p>
        {base&&<a className="px-link" href={base+"/"+job.id}>View deployment <ChevronRight size={14}/></a>}
        {owner&&<pre>{job.result||(["queued","running"].includes(job.status)?"Waiting for the VPS agent…":"No output recorded.")}</pre>}
        {restore&&commit(job)&&job.status==="succeeded"&&<button className="button secondary" onClick={()=>restore(job)}>Roll back to {commit(job)?.slice(0,7)}</button>}
      </div>
    </details>)}</div>;
}
import { Domains, CopyValue, useHostname } from "./Domains";
import { serverState, type Agent } from "./Servers";
import { useState, useEffect, useRef } from "react";
import { request } from "../../../../packages/ui/Dashboard";
import { services, type Project } from "./PlanForm";
import {DangerZone} from "./DangerZone";
import {BuildMonitor,progressStage} from "./BuildMonitor";
export {BuildMonitor};

type Job = {
  id: string;
  revision?:string;handoff?:boolean;cancelling?:boolean;operation: string;trigger?:string;
  environment: string;
  status: string;
  started_at?:string;
  created_at: string;
  result?: string; branch?:string; domain?:string; app?:string; repository?:string; hostPort?:number; appPort?:number; finished_at?:string;
};
const operations = {
  "project-start":"Resume",
  "project-stop":"Pause",
  "project-preview":"Review changes",
  "project-archive":"Archive",
  "project-delete":"Delete environment",
  "project-unarchive":"Restore settings",
  "project-restart":"Restart",
  "env-bulk":"Import app.env",
  "build-check":"Test build",
  "env-copy":"Copy environment keys",
  "env-restore":"Restore environment file",
  "env-check":"Verify environment",
  "env-replace":"Replace app.env",
  "build-env-replace":"Replace build.env",
  "build-env-bulk":"Import build.env",
  "build-env-set":"Set build variable",
  "preview-cleanup":"Close preview",
  doctor: "Run checks",
  info: "Status",
  logs: "Logs",
  monitor: "Resources",
  scale: "Scale",
  "env-set": "Set variable",
  backup: "Backup",
  deploy: "Deploy",
};
type Operation = keyof typeof operations;
export function ProjectPage({
  deployment,tab,platformOwner,refreshProject,agent,plans,canManage,
  project,
  owner,
  connect,
  edit,
  remove,
}: {
  deployment?:string;plans?:Project[];canManage?:boolean;
  agent?:import("./Servers").Agent; tab?:string; platformOwner:boolean; refreshProject:()=>Promise<void>;
  project: Project;
  owner: boolean;
  connect: () => void;
  edit: () => void;
  remove: () => void;
}) {
  const [following,follow]=useState(false);
  const [filter,search]=useState("");
  const [status,setStatus] = useState("Checking");
  useEffect(()=>{select(undefined);notify("");},[tab]);
  const { id, plan } = project;
  const [jobs, setJobs] = useState<Job[]>(),
    [environment, setEnvironment] = useState(plan.environments[0].name),
    [email, setEmail] = useState("");
  const [kind, select] = useState<Operation>(),
    [busy, wait] = useState(false),
    [notice, notify] = useState(""),
    [revision, refresh] = useState(0);
  const [review,inspect]=useState(false);
  const pinned=deployment?jobs?.find(j=>j.id===deployment&&j.operation==="deploy"):undefined;
  const target = plan.environments.find(env => env.name===(pinned?.environment||environment)) ?? plan.environments[0];
  const internal = target.domain.endsWith(".internal.invalid");
  const publicUrl=internal?undefined:"https://"+target.domain+"/";
  const destination = internal ? "127.0.0.1:"+target.hostPort : target.domain;
  const deploying = jobs?.some(job=>job.operation==="deploy" && ["queued","running"].includes(job.status));
  const server=status;
  const fastPoll=review||deploying||jobs?.some(j=>["routes","build-check"].includes(j.operation)&&["queued","running"].includes(j.status));
  const routing=useRef(new Set<string>());
  const [seen,setSeen]=useState<string>(),[syncError,sync]=useState("");
  const pending=jobs?.find(j=>j.operation==="deploy"&&["running","queued"].includes(j.status));
  const pendingStage=progressStage(pending?.result);
  const focusRun=(showRun=true)=>{
    refresh(n=>n+1);
    if(showRun)document.querySelector(".project-page .px-head")?.scrollIntoView({block:"center"});
  };
  const url = "/api/plans/" + id + "/jobs";
  const statusUrl=deployment?url+"?deployment="+encodeURIComponent(deployment):url;
  useEffect(() => {
    let alive = true;
    let timer:ReturnType<typeof setTimeout>,loading=false;
    async function poll() {
      if(!alive||loading||document.hidden)return;
      clearTimeout(timer);
      loading=true;
      try {
        const result = await request<{ jobs: Job[]; agent: Pick<Agent,"lastSeen"|"pending"> | null }>(statusUrl);
        if (alive) {
          sync("");
          setSeen(result.agent?.lastSeen||undefined);
          setJobs(result.jobs);
          for(const job of result.jobs){
            if(job.operation!=="routes"&&!(job.operation==="deploy"&&routing.current.has(job.id)))continue;
            if(["queued","running"].includes(job.status))routing.current.add(job.id);
            else if(routing.current.delete(job.id)&&job.status==="succeeded")void refreshProject();
          }
          setStatus(result.agent ? serverState(result.agent) : "Not connected");
          if (!result.jobs.some(job=>job.status==="running" || job.status==="queued"))
            notify(value=>value==="Operation queued for the VPS agent." ? "" : value);
        }
      } catch (e) {
        if(alive)sync((e as Error).message||"Connection interrupted");
      }finally{
        loading=false;
        if(alive)timer=setTimeout(poll,following||fastPoll?1500:5000);
      }
    }
    void poll();
    document.addEventListener("visibilitychange",poll);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange",poll);
      clearTimeout(timer);
    };
  }, [statusUrl, revision, following, fastPoll, refreshProject]);
  useEffect(()=>{follow(false);search("");inspect(false)},[environment,tab,deployment]);
  useEffect(()=>{
    if(!owner||!following||tab!=="logs")return;
    let active=true;
    async function update(){
      if(document.hidden)return;
      try{
        await request(url,{operation:"logs",environment,follow:true});
        if(active)refresh(n=>n+1);
      }catch(e){
        if(active&&(e as Error).message.startsWith("Server busy"))return;
        if(active){follow(false);notify((e as Error).message)}
      }
    }
    void update();
    const timer=setInterval(update,15000);
    return ()=>{active=false;clearInterval(timer)};
  },[url,environment,following,tab,owner]);
  async function cancel(job:Job){
    if(!confirm("Cancel this deployment? An active build can finish, but will stop before activation if the request arrives in time."))return;
    wait(true);
    try{await request(url,{operation:"cancel",jobId:job.id});refresh(n=>n+1)}
    catch(e){notify((e as Error).message)}finally{wait(false)}
  }
  async function queue(operation: Operation, fields?: FormData, rollback?:Job,handoff=false,change?:import("./Preflight").PortChange) {
    if (
      operation === "deploy" &&
      !confirm(
        rollback?"Rebuild "+commit(rollback)?.slice(0,7)+" on "+destination+" with current settings? Database changes are not reversed.":"Deploy " + plan.repository + " (" + target.branch + ") to " + destination +
          " on " + plan.vps + " in " + target.name + (change?" using VPS port "+change.nextPort+" instead of "+target.hostPort:"") + "? This can change running services and install server software.",
      )
    )
      return;
    if(operation.startsWith("project-")&&!confirm(operations[operation]+" all eligible "+target.name+" app replicas on "+plan.vps+"? This may interrupt traffic. Databases stay running."))return;
    if (!fields && ["scale", "env-set", "backup"].includes(operation)) {
      select(operation);
      return;
    }
    const input = fields
      ? operation === "scale"
        ? { count: Number(fields.get("count")) }
        : Object.fromEntries(fields)
      : { email: email.trim() };
    wait(true);
    notify("");
    try {
      const queued=await request<{id:string}>(url, { ...change,handoff,operation:operation==="env-set"&&fields?.get("scope")==="build"?"build-env-set":operation, environment:target.name,rollback:rollback?.id, ...input });
      refresh((n) => n + 1);
      if(change)routing.current.add(queued.id);
      notify("Operation queued for the VPS agent.");
      select(undefined);
      if(operation==="deploy"){inspect(false);location.hash="#projects/"+id+"/deployments/"+queued.id;}
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  const section=tabs.find(([key])=>key===tab)?.[0]??"overview";
  const root="#projects/"+id;
  const path=(key:string)=>root+(key==="overview"?"":"/"+key);
  const current=jobs?.filter(j=>j.environment===target.name);
  const releases=current?.filter(j=>j.operation==="deploy");
  const last=deployment?pinned:(pending?.environment===target.name?pending:releases?.[0]),live=releases?.find(j=>j.status==="succeeded");
  const active=!!live && (target.routed||live.domain===(internal?"":target.domain)) && live.app===plan.app &&
    live.repository===plan.repository && live.branch===target.branch && live.hostPort===target.hostPort && live.appPort===plan.appPort;
  const hash=commit(live);
  const domainLink=publicUrl?<a className="px-link px-public-url" href={publicUrl} target="_blank" rel="noopener noreferrer">{destination}<ArrowUpRight size={15}/></a>:<strong>{destination}</strong>;
  const lifecycle=current?.find(j=>j.operation.startsWith("project-")||j.operation==="preview-cleanup");
  const paused=current?.find(j=>j.status==="succeeded"&&(["project-start","project-stop","project-restart"].includes(j.operation)||["deploy","scale","preview-cleanup"].includes(j.operation)))?.operation;
  const state=target.archived?"Archived":paused==="project-stop"?"Paused":paused==="preview-cleanup"?"Preview closed":last?.status==="succeeded"?(active?"Deployed":"Changes pending"):last?.status??(jobs?"Not deployed":"Loading");
  const host=useHostname(project,target,owner&&!internal,live?.id);
  const httpsReady=!!host.data?.expires&&!host.error&&!host.checking&&host.data.ready;
  const routeInstalled=target.routed||live?.domain===target.domain;
  const updatingRoute=pending?.environment===target.name&&pendingStage.index===5;
  const certificate=host.error?"Check unavailable":host.checking?"Checking certificate":!host.data?.ready?"Waiting for DNS":updatingRoute?"Updating HTTPS":!routeInstalled?pending?.environment===target.name?"Waiting for routing":"Awaiting deployment":httpsReady?"HTTPS verified":"Certificate pending";
  const repo="https://github.com/"+plan.repository;
  const form=kind&&(
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void queue(kind, new FormData(e.currentTarget));
                }}
              >
                <h3>
                  {operations[kind]} · {environment}
                </h3>
                {kind === "scale" ? (
                  <label>
                    Replicas
                    <input name="count" type="number" min={1} max={8} defaultValue={2} required />
                  </label>
                ) : kind === "backup" ? (
                  <>
                    <label>
                      Public age recipient
                      <input name="recipient" placeholder="age1…" required />
                    </label>
                    <p>Install age on the VPS and keep the recovery key elsewhere.</p>
                  </>
                ) : (
                  <>
                    <label>
                      Save to
                      <select name="scope"><option value="runtime">app.env · runtime</option><option value="build">build.env · build only</option></select>
                    </label>
                    <label>
                      Variable name
                      <input name="name" required autoComplete="off" />
                    </label>
                    <label>
                      Value
                      <input name="value" type="password" autoComplete="new-password" />
                    </label>
                    <p>Redeploy after saving to apply the variable.</p>
                  </>
                )}
                <div className="dialog-actions">
                  <button className="button secondary" type="button" onClick={() => select(undefined)}>
                    Cancel
                  </button>
                  <button className="button primary" disabled={busy}>
                    {operations[kind]}
                  </button>
                </div>
              </form>
  );
  const open=!target.archived&&!internal&&(target.routed||live?.domain===target.domain) && (!owner||httpsReady);
  const deployButton=owner && !target.archived && (server==="Not connected"||server==="Enrollment expired"?
      <button className="button primary" onClick={connect}>Connect VPS</button>:
      <button className="button primary" disabled={busy||server!=="Online"||deploying||!jobs||!!syncError}
        onClick={()=>inspect(true)}><ArrowUp size={16}/>{deploying?"Deploying…":active?"Redeploy":"Deploy"}</button>);
  const activity=(rows?:Job[])=><History rows={rows} owner={owner}/>;
  const tools=(list:Operation[])=>owner && <div className="px-row">{list.map(op=>
    <button className="button secondary" key={op} disabled={busy||server!=="Online"} onClick={()=>queue(op)}>{operations[op]}</button>)}</div>;
  return <article className="project-page">
    <div className="px-crumb"><a href="#projects">Projects</a><ChevronRight size={14}/>{plan.app}</div>
    <header className="px-head">
      <div className="px-identity"><span className="px-mark"><Box size={27}/></span><div><h1>{plan.app}</h1>
        <a href={repo} target="_blank" rel="noreferrer"><FolderGit2 size={15}/>{plan.repository}<ArrowUpRight size={13}/></a></div></div>
      <div className="px-row">
        <select aria-label="Project environment" value={target.name} disabled={busy} onChange={e=>{select(undefined);setEnvironment(e.target.value as typeof environment);if(deployment)location.hash=path("deployments");}}>
          {plan.environments.map(e=><option key={e.name} value={e.name}>{e.name==="development"?"Staging / development":title(e.name)}</option>)}
        </select>
        {open&&<a className="button secondary" href={"https://"+target.domain} target="_blank" rel="noreferrer">Visit site <ArrowUpRight size={16}/></a>}
        {deployButton}
      </div>
    </header>
    <nav className="px-nav" aria-label="Project sections">{tabs.map(([key,label,Icon])=>
      <a key={key} href={path(key)} aria-current={section===key?"page":undefined}><Icon size={16}/>{label}</a>)}</nav>
    {review&&owner&&<Preflight key={target.name+project.version} project={project} target={target} jobs={current||[]}
      domainsHref={path("domains")} eligible={active&&!internal&&!target.prisma&&paused!=="project-stop"}
      hold={syncError?"Lost contact with Launchpad. Retrying…":server!=="Online"?"VPS agent "+server+". Reconnect it to continue.":deploying?"Wait for the current deployment to finish.":busy?"Submitting…":""} close={()=>inspect(false)} deploy={(handoff,change)=>queue("deploy",undefined,undefined,handoff,change)}/>}
    {syncError&&<div className="notice" role="alert">Refresh failed · {syncError}. Retrying automatically. <button className="px-link" onClick={()=>refresh(n=>n+1)}>Refresh now</button></div>}
    {pending&&(section!=="deployments"||pending.environment!==target.name||deployment&&pending.id!==deployment)&&<a className="run-banner" href={path("deployments")+"/"+pending.id} onClick={()=>{
      const env=plan.environments.find(e=>e.name===pending.environment);
      if(env)setEnvironment(env.name);
    }}><Activity size={16}/><strong>{title(pending.environment)} · {pending.cancelling?"Cancelling":pending.status==="queued"?"Queued":pendingStage.index?pendingStage.label:"Running"}</strong>
      <span>View deployment <ChevronRight size={15}/></span></a>}
    {notice&&<div className="notice" role="status">{notice}</div>}
    {server==="Offline"&&<p role="status">The VPS agent is offline. Deployment will be available when it reconnects.</p>}
    {section==="overview"&&<div className="px-grid">
      <div className="px-stack">
        <section className="px-card">
          <div className="px-bar"><h2>{title(target.name)} deployment</h2><Badge value={state}/></div>
          <div className="px-deploy">
            {publicUrl&&!target.archived&&paused!=="project-stop"&&paused!=="preview-cleanup"?
              <a className="px-homepage" href={publicUrl} target="_blank" rel="noopener noreferrer" aria-label={"Open "+target.domain+" in a new tab"}>
                <span className="px-chrome" aria-hidden="true"><i/><i/><i/><ArrowUpRight size={14}/></span>
                <span className="px-viewport" aria-hidden="true" inert>
                  {(jobs||syncError)&&<iframe key={target.name+target.domain} loading="lazy" referrerPolicy="no-referrer" tabIndex={-1}
                    title={target.domain+" homepage preview"}
                    src={"/api/plans/"+id+"/homepage?environment="+target.name+"&version="+project.version+"&release="+(live?.id||"current")}/>}
                </span>
              </a>:
              <div className="px-art" aria-hidden="true"><span>{plan.app.slice(0,2).toUpperCase()}</span></div>}
            <div className="px-meta">
              <div><small>{internal?"Internal address":"Primary domain"}</small>
                <div className="px-row">{domainLink}<CopyValue value={internal?destination:"https://"+destination} label="address"/></div></div>
              <div><small>Source</small><div className="px-row"><GitBranch size={15}/>{target.branch}
                {hash&&active&&<a className="px-link" href={repo+"/commit/"+hash} target="_blank" rel="noreferrer"><GitCommitHorizontal size={16}/>{hash.slice(0,7)}</a>}</div></div>
              <div><small>Last successful deployment</small><div className="px-row"><Clock3 size={15}/>{live?date(live.finished_at||live.created_at):"None recorded"}</div></div>
            </div>
          </div>
          {live&&!active&&<p>Saved settings differ from the last successful deployment. Deploy to apply them.</p>}
          <div className="px-bottom"><a className="px-link" href={path("deployments")}>Deployment history <ChevronRight size={15}/></a>
            <a className="px-link" href={path("domains")}>Manage domains <ChevronRight size={15}/></a></div>
        </section>
        <section className="px-card"><div className="px-bar"><h2>Recent activity</h2><a className="px-link" href={path("logs")}>All activity <ChevronRight size={15}/></a></div>
          {activity(current?.slice(0,4))}
        </section>
      </div>
      <div className="px-stack">
        <aside className="px-card"><div className="px-bar"><h2><Server size={18}/>VPS</h2><Badge value={server}/></div>
          <div className="px-meta"><div><small>Server address</small><div className="px-row">{plan.vps}<CopyValue value={plan.vps} label="VPS address"/></div></div>
          <div><small>Port mapping</small>{target.hostPort} → {plan.appPort}</div></div>
          <a href="#agents" className="px-link">Manage servers <ChevronRight size={15}/></a>
        </aside>
        <aside className="px-card"><h2><Globe2 size={18}/>Domain</h2>
          {domainLink}
          {owner&&!internal&&<div className="px-row"><Badge value={host.checking?"Checking":host.error?"Unavailable":host.data?.ready?"DNS verified":"DNS pending"}/>
            <Badge value={certificate}/></div>}
          {internal&&<p>Private on this VPS. Choose a hostname to publish.</p>}
          <a className="px-link" href={path("domains")}>Domain settings <ChevronRight size={15}/></a>
        </aside>
      </div>
    </div>}
    {section==="domains"&&<Domains key={target.name+project.version} {...{project,target,owner,platformOwner,refreshProject}} onQueued={job=>{routing.current.add(job);refresh(n=>n+1)}} check={host} liveDomain={target.routed?target.domain:live?.domain} job={current?.find(j=>j.operation==="routes")} deployHref={path("deployments")}/>}
    {section==="deployments"&&<div className="px-grid"><div className="px-stack"><section className="px-card">
      {deployment&&<a className="px-link" href={path("deployments")}>← Latest deployment</a>}
      <div className="px-bar"><h2>{deployment?"Deployment #"+deployment.slice(0,8):"Latest deployment"}</h2><button className="button secondary" onClick={()=>refresh(n=>n+1)}><RefreshCw size={14}/>Refresh</button></div>
      {!last&&<p>{!jobs?"Checking deployments…":deployment?"This deployment could not be found in this project.":owner?"Deploy the selected branch to start tracking this environment.":"No deployments for this environment yet."}</p>}
      {last&&<div className="px-bar">
        <div><strong>{last.domain||"Internal only"}</strong><small>{date(last.created_at)} · {last.handoff?"Protected handoff":"Deployment"}</small></div>
        {(commit(last)||last.revision)&&<a className="px-link" href={"https://github.com/"+last.repository+"/commit/"+(commit(last)||last.revision)} target="_blank" rel="noreferrer"><GitCommitHorizontal size={16}/>{(commit(last)||last.revision)?.slice(0,10)}</a>}
        {deployment?<CopyValue value={location.href} label="deployment URL"/>:<a className="px-link" href={path("deployments")+"/"+last.id}>View details →</a>}
      </div>}
      {last&&<BuildMonitor key={last.id} {...last} owner={owner} lastSeen={seen} stale={!!syncError}/>}
      {owner&&!internal&&<div className="run-certificate" aria-label="Certificate status">
        <div className="px-bar"><strong><Globe2 size={15}/> HTTPS</strong><Badge value={certificate}/></div>
        <small role="status">{host.error?"Verification failed. Retrying automatically.":host.checking?"Verifying DNS and HTTPS…":updatingRoute?"The VPS is updating routing. We’ll verify the certificate when it finishes.":httpsReady&&routeInstalled?
          "Valid until "+new Date(host.data!.expires!).toLocaleDateString():!host.data?.ready?"Checking DNS routing and ownership automatically.":routeInstalled?
          "The release is routed. Checking for a valid certificate automatically.":"Certificate checks continue after routing."}</small>
        {host.data?.checkedAt&&<small>Last checked {new Date(host.data.checkedAt).toLocaleTimeString()}</small>}
      </div>}
      {owner&&last&&<div className="build-actions">
      {["running","queued"].includes(last.status)&&<div className="px-row">
        <button className="button secondary" disabled={busy||last.cancelling} onClick={()=>cancel(last)}><Square size={14}/>{last.cancelling?"Cancellation requested":"Cancel deployment"}</button>
        <small>Stops before activation if the build is still in progress.</small></div>}
      {owner&&last&&["failed","cancelled"].includes(last.status)&&<button className="button secondary" disabled={busy||deploying||server!=="Online"} onClick={()=>inspect(true)}><RotateCw size={15}/>Retry latest on {target.branch}</button>}
      {last.status==="succeeded"&&last.id===live?.id&&<small>{active&&paused!=="project-stop"&&paused!=="preview-cleanup"?"Release matches the current settings.":"Check Overview for the current target and service status."}</small>}
      </div>}
    </section>
    <section className="px-card">
      <div className="px-bar"><h2>Release history</h2>
        {!!releases?.length&&<small>{releases.filter(j=>j.status==="succeeded").length} successful · {releases.filter(j=>j.status==="failed").length} failed</small>}
      </div>
      <History base={path("deployments")} rows={releases} owner={owner} restore={owner&&!deploying&&!busy&&server==="Online"?(job)=>void queue("deploy",undefined,job):undefined}/>
    </section>
    {owner&&!deployment&&<Releases latest={current?.find(j=>j.operation==="build-check")} refresh={focusRun} key={target.name+project.version} project={project} target={target} shared={platformOwner&&plan.vps==="187.7.23.201"}/>}
    </div><aside className="px-card"><h2>Deployment target</h2>
<p>For rolling updates, scale to at least two healthy replicas in Settings. Keep the same ports and hostname.</p><strong>{destination}</strong><p>{target.branch} · {plan.vps}</p>
      {owner&&!internal&&<label>Certificate email (optional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>}
      <a className="px-link" href={path("domains")}>Check routing <ChevronRight size={15}/></a>
      {owner&&<button className="button secondary" onClick={edit}>Edit deployment settings</button>}</aside></div>}
    {section==="logs"&&<div className="px-stack">
      <section className="px-card"><div className="px-bar"><h2><Activity size={18}/>Operations</h2>
        <button className="button secondary" onClick={()=>refresh(n=>n+1)}><RefreshCw size={14}/>Refresh</button></div>
        {owner&&<p>Request fresh logs or server checks. Open an activity row below to read the result.</p>}
        {tools(["logs","info","doctor","monitor"])}
        {owner&&<button className="button secondary" onClick={()=>follow(!following)}>{following?"Stop following":"Follow live app logs"}</button>}
        {owner&&following&&<small>Streaming the main app container in 10-second windows. Use Logs for all replicas.</small>}
        {owner&&following&&<pre style={{whiteSpace:"pre-wrap",maxHeight:420,overflow:"auto"}}>{current?.find(j=>j.operation==="logs"&&j.result)?.result||"Waiting for app logs…"}</pre>}</section>
      <section className="px-card"><h2>Activity history</h2><input aria-label="Search logs" type="search" placeholder="Search operation, status or output" value={filter} onChange={e=>search(e.target.value)}/>{activity(current?.filter(j=>[j.operation,j.status,j.result].join(" ").toLowerCase().includes(filter.toLowerCase())))}</section>
    </div>}
    {section==="settings"&&<div className="px-grid">
      <div className="px-stack">
        <section className="px-card"><div className="px-bar"><h2>Project settings</h2>{owner&&<button className="button secondary" onClick={edit}>Edit project</button>}</div>
          <div className="px-checks">{[["Repository",plan.repository],["Branch",target.branch],["Hostname",destination],["Server",plan.vps],["SSH port",plan.sshPort],["Container port",plan.appPort],["VPS port",target.hostPort],["Health check",target.homepageCheck?"/":"/health"],["Services",(Object.keys(services) as (keyof typeof services)[]).filter(key=>target[key]).map(key=>services[key]).join(", ")||"None"]].map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div>
          <div className="px-row"><a className="button secondary" href={"/api/plans/"+id+"/export"} download={plan.app+".dimarak-vps.json"}><Download size={15}/>Export plan</a></div>
        </section>
        {owner&&<section className="px-card"><ImportEnv version={project.version} app={plan.app} sources={(plans??[project]).filter(p=>p.plan.vps===plan.vps).flatMap(p=>p.plan.environments.filter(e=>p.plan.app!==plan.app||e.name!==target.name).map(e=>({id:p.id,app:p.plan.app,env:e.name})))} jobs={current} key={id+target.name} url={url} environment={target.name} refresh={()=>refresh(n=>n+1)}/></section>}
        {owner&&agent&&<ProjectDatabases key={agent.id+target.name} agent={agent} project={project} environment={target.name} refresh={refreshProject}/>}
        {owner&&<Runtime key={target.name+project.version} project={project} environment={target.name}/>}
        {owner&&<DangerZone key={id+target.name+project.version} project={project} env={target} remove={remove} refresh={refreshProject} canManage={!!canManage} enabled={!busy&&server==="Online"&&!!jobs&&!jobs.some(j=>["queued","running"].includes(j.status))}/>}
      </div>
      {owner&&<aside className="px-card"><h2>Environment controls</h2><p>Changes apply to {target.name}. Check the result under Logs.</p>
        <div className="px-row">{([["project-stop",Pause],["project-start",Play],["project-restart",RotateCw]] as const).map(([op,Icon])=>
          <button className="button secondary" key={op} disabled={target.archived||busy||deploying||server!=="Online"||current?.some(j=>["queued","running"].includes(j.status))} onClick={()=>queue(op)}><Icon size={15}/>{operations[op]}</button>)}</div>
        <p>Only app replicas are affected. Deployments can start paused apps again.</p>
        {lifecycle&&<div className="px-row">{operations[lifecycle.operation as Operation]} <Badge value={lifecycle.status}/></div>}
        {form||tools(internal?["env-set","backup"]:["env-set","scale","backup"])}
        <a className="px-link" href={path("logs")}>View operations <ChevronRight size={15}/></a>
      </aside>}
    </div>}
  </article>;
}
