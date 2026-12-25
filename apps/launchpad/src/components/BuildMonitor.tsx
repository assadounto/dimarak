import {useEffect,useRef,useState} from "react";
import {Check,Clock3,Copy,Download,GitBranch,Search,Terminal,ArrowDown,Activity} from "lucide-react";

type Props={
  status:string;result?:string;id?:string;branch?:string;environment?:string;trigger?:string;
  created_at?:string;started_at?:string;finished_at?:string;cancelling?:boolean;
  testBuild?:boolean;owner?:boolean;lastSeen?:string;stale?:boolean;
};
const stages=["Queue","Source","Build","Services","Health","Routing","Finish"];
const signals=["","Preparing source","Building image","Starting services","Checking app health","Updating HTTPS"];
const labels=["Waiting for the VPS agent","Preparing source","Building image","Starting services","Checking app health","Updating routing"];
const hints=[
  "The agent picks up jobs in order. Check the VPS connection if the queue stalls.",
  "Check repository access and confirm the selected branch or revision exists.",
  "Check the build command, dependencies and build variables in Settings.",
  "Check service configuration, port availability and runtime variables.",
  "Check startup logs, the listening port and the application health endpoint.",
  "Check domain routing and HTTPS configuration before retrying."
];
export function progressStage(result=""){
  let index=0,rolling=false;
  for(const line of result.split("\n")){
    const event=line.replace(/^\d\d:\d\d:\d\d UTC\s+/,"").trim();
    const stage=signals.indexOf(event);
    if(stage>0){index=stage;rolling=false}
    else if(event==="Fetching GitHub source")index=1;
    else if(/^#\d+ /.test(event)||/^Build step \d+ (DONE|CACHED|ERROR)$/.test(event)||event==="Preparing build…")index=2;
    else if(["Routing candidate","Handoff complete"].includes(event))index=5;
    else if(event==="Starting candidate")index=4;
    else if(event==="Rolling update"){index=4;rolling=true}
  }
  return {index,label:rolling?"Rolling update":labels[index]};
}
export function explainFailure(output:string){
  const rules:[RegExp,string][]=[
    [/Rollback incomplete/,"Recovery did not finish. Inspect the VPS and proxy before retrying."],
    [/Handoff unavailable|Update the VPS agent/,"Protected handoff was unavailable. Check the agent version, single-replica route, unchanged ports and migration settings."],
    [/VPS port .*in use|EADDRINUSE/,"The VPS port is occupied. Select a free host port in Settings."],
    [/GitHub access failed|Git revision/,"Repository access or revision changed. Reconnect GitHub and select an available commit."],
    [/ENOSPC|No space left on device/,"The build ran out of disk space. Check storage on the VPS and free space before retrying."],
    [/heap out of memory|exit code 137/,"The build may have exhausted memory. Check the VPS memory graph and build limits."],
    [/ERESOLVE/,"npm could not resolve compatible dependency versions. Review peer dependencies and update the lockfile."],
    [/E401|EACCES/,"A dependency request or file operation was denied. Check package registry access and file permissions."],
    [/Module not found|Cannot find module/,"The build cannot resolve an import. Check dependencies, filename case and the build root."],
    [/TypeScript error|Type error/,"Type checking failed. Run the project type check locally and fix the reported errors."],
    [/EUSAGE/,"Check that the package manifest and lockfile agree with the install command."]
  ];
  return rules.find(([pattern])=>pattern.test(output))?.[1];
}
export function timeline(result:string){
  const rows:{label:string;time:string;seconds:number}[]=[];
  for(const line of result.split("\n")){
    const m=line.match(/^(\d\d):(\d\d):(\d\d) UTC\s+(.+)$/);
    if(!m)continue;
    const msg=m[4];
    const label=[...signals,"Fetching GitHub source","Rolling update","Starting candidate","Routing candidate","Handoff complete","Rollback completed."].includes(msg)?msg:
      /added \d+ packages?|Progress: resolved/.test(msg)?"Dependencies":
      /Creating an optimized production build|transforming/.test(msg)?"Compiling":
      /Running TypeScript/.test(msg)?"Type checking":/Generating static pages/.test(msg)?"Generating pages":"";
    if(label&&rows.at(-1)?.label!==label)rows.push({label,time:m[0].slice(0,8),seconds:+m[1]*3600+ +m[2]*60+ +m[3]});
  }
  return rows;
}
function duration(ms:number){
  const seconds=Math.max(0,Math.floor(ms/1000));
  return seconds>=3600?Math.floor(seconds/3600)+"h "+Math.floor(seconds%3600/60)+"m":
    seconds>=60?Math.floor(seconds/60)+"m "+seconds%60+"s":seconds+"s";
}
function Elapsed({created_at,finished_at,lastSeen,status}:Props){
  const [now,setNow]=useState(Date.now);
  const active=status==="running"||status==="queued";
  useEffect(()=>{
    if(!active)return;
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[active]);
  const start=Date.parse(created_at||""),end=active?now:Date.parse(finished_at||"");
  const age=now-Date.parse(lastSeen||"");
  return <div className="run-time">
    {Number.isFinite(end-start)&&<span><Clock3 size={14}/>{duration(end-start)} {active?"elapsed":"total"}</span>}
    {active&&Number.isFinite(age)&&<span data-late={age>30000}><Activity size={14}/>Agent seen {duration(age)} ago</span>}
  </div>
}
export function BuildMonitor(props:Props){
  const {status,result="",id,branch,environment,trigger,cancelling,owner=true,stale}=props;
  const log=useRef<HTMLPreElement>(null);
  const [filter,search]=useState(""),[follow,setFollow]=useState(true),[copy,setCopy]=useState("");
  const lines=(result||"").split("\n");
  const output=filter?lines.filter(line=>line.toLowerCase().includes(filter.toLowerCase())).join("\n"):result;
  useEffect(()=>{
    const el=log.current;
    if(!el||!follow||filter)return;
    const latest=()=>{el.scrollTop=el.scrollHeight};
    latest();
    const resize=new ResizeObserver(latest);
    resize.observe(el);
    return ()=>resize.disconnect();
  },[output,follow,filter]);
  useEffect(()=>{setCopy("")},[result]);
  const running=status==="running",active=running||status==="queued",success=status==="succeeded";
  const {index,label}=progressStage(owner?result:"");
  const step=success?6:index;
  const heading=props.testBuild&&success?"Test build passed":props.testBuild&&status==="failed"?"Test build failed":success?"Deployment complete":status==="failed"?"Deployment failed":status==="cancelled"?"Deployment cancelled":
    status==="unknown"?"Outcome unconfirmed":cancelling?"Cancellation requested":running&&!index?"Agent running":label;
  const events=owner?timeline(result||""):[];
  const advice=status==="failed"&&owner?explainFailure(result||""):undefined;
  const hint=stale?"Connection interrupted. Showing the last known status.":status==="unknown"?"Inspect the VPS before starting another deployment.":
    status==="failed"?advice||(index?"Last signal · "+label+". "+hints[index]:"Inspect the agent job log on the VPS before retrying."):
    status==="queued"?hints[0]:running&&!cancelling?"Watching for agent updates. Some build steps run quietly.":"";
  function download(){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([result||""],{type:"text/plain"}));
    a.download="deployment-"+id+".log";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }
  return <div className="build-monitor run-monitor" data-state={status} data-live={active&&!stale}>
    <div className="px-bar">
      <div role="status" className="run-title"><i/><strong>{heading}</strong><small>{status}</small></div>
      <Elapsed {...props}/>
    </div>
    <div className="run-meta">
      {branch&&<span><GitBranch size={14}/>{branch}</span>}
      {environment&&<span>{environment}</span>}{trigger&&<span>{trigger}</span>}
      {id&&<code>#{id.slice(0,8)}</code>}
    </div>
    {owner&&!props.testBuild&&<ol className="run-track" aria-label="Deployment stages">{stages.map((stage,i)=>
      <li key={stage} data-reached={i<=step} aria-current={i===step?"step":undefined}>{stage}</li>)}</ol>}
    {hint&&<p className="run-hint">{hint}</p>}
    {owner&&status==="failed"&&result?.includes("Rollback completed.")&&<strong>Automatic rollback completed. Check the previous release before retrying.</strong>}
    {!!events.length&&<details className="run-events" open={active}>
      <summary>Stage history · UTC</summary>
      {events.map((event,i)=>{
        const next=events[i+1];
         return <div key={i}><time>{event.time}</time><span>{event.label}</span>
          <small>{next?duration((86400+next.seconds-event.seconds)%86400*1000):active?"Current":"—"}</small></div>
      })}
    </details>}
    {owner&&<>
      <div className="run-tools">
        <strong><Terminal size={16}/>Build log</strong>
        <label><Search size={14}/><input type="search" placeholder="Filter log" aria-label="Filter deployment log" value={filter} onChange={e=>search(e.target.value)}/></label>
        <button type="button" title="Copy log" aria-label="Copy deployment log" disabled={!result} onClick={async()=>{
          try{await navigator.clipboard.writeText(result);setCopy("Copied")}catch{setCopy("Copy unavailable")}
        }}>{copy==="Copied"?<Check size={16}/>:<Copy size={16}/>}</button>
        <button type="button" title="Download log" aria-label="Download deployment log" disabled={!result} onClick={download}><Download size={16}/></button>
      </div>
      <small>Selected build output · Commands and unrecognized lines stay on the VPS.</small>
      <pre ref={log} tabIndex={0} aria-label="Latest deployment output" onScroll={e=>{
        if(filter)return;
        const el=e.currentTarget;
        setFollow(el.scrollHeight-el.scrollTop-el.clientHeight<24);
      }}>{output||(filter?"No matching events.":active?"Waiting for the first deployment event…":"No output recorded.")}</pre>
      <div className="px-bar run-foot">
        <small role="status">{copy||("Showing "+(output?output.split("\n").length:0)+" of "+(result?lines.length:0)+" lines · UTC")}</small>
        {!follow&&!filter&&<button className="px-link" onClick={()=>setFollow(true)}><ArrowDown size={14}/>Jump to latest</button>}
      </div>
    </>}
  </div>
}
