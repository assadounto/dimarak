import {useEffect,useRef,useState} from "react";
import {CircleCheck,TriangleAlert,Clock3,ShieldCheck} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {Records,type Result} from "./Domains";
import {compareKeys} from "./ImportEnv";
import type {Project,Plan} from "./PlanForm";

export type PortChange={portCheck:string;nextPort:number;version:number};
type Check={id:string;status:string;result?:string};
type Profile={framework?:string;build?:string;start?:string;warning?:string;sha?:string};
type Audit={profile?:Profile;names?:string[];doctor?:string;env?:string;errors:string[]};
type Env=Plan["environments"][number];

type DomainCheck=Result&{issues:string[];unavailable?:boolean};
function useDeploymentDns(base:string,environment:string,version:number,internal:boolean){
  const [checks,show]=useState<DomainCheck[]>(),[error,note]=useState(""),[tick,retry]=useState(0),[checking,wait]=useState(false);
  useEffect(()=>{
    if(internal)return;
    let active=true,timer:ReturnType<typeof setTimeout>,loading=false;
    async function check(){
      if(!active||loading||document.hidden)return;
      clearTimeout(timer);
      loading=true;
      wait(true);
      let ready=false;
      try{
        const data=await request<{checks:DomainCheck[]}>(base+"/domains",{action:"preflight",environment,version});
        if(!active)return;
        if(!data.checks?.length)throw Error("No DNS results. Refresh the project.");
        ready=data.checks.every(d=>d.ready);
        show(data.checks);
        note("");
      }catch(e){if(active){show(undefined);note((e as Error).message)}}
      finally{
        loading=false;
        if(active){wait(false);timer=setTimeout(check,ready?120000:12000)}
      }
    }
    void check();
    document.addEventListener("visibilitychange",check);
    return ()=>{active=false;clearTimeout(timer);document.removeEventListener("visibilitychange",check)};
  },[base,environment,version,internal,tick]);
  return {checks,error,checking,retry:()=>retry(n=>n+1),ready:internal||!!checks?.every(d=>d.ready)};
}

export function Preflight({project,target,jobs,domainsHref,eligible,hold,close,deploy}:{
  project:Project;target:Env;jobs:Check[];domainsHref:string;eligible:boolean;hold:string;
  close:()=>void;deploy:(protectedRun:boolean,change?:PortChange)=>void
}){
  const [audit,set]=useState<Audit>(),[handoff,protect]=useState(false);
  const base="/api/plans/"+project.id;
  const internal=target.domain.endsWith(".internal.invalid");
  const dns=useDeploymentDns(base,target.name,project.version,internal);
  const {ready}=dns;
  const [attempt,repeat]=useState(0),[delayed,timeout]=useState(false);
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
    set(undefined);protect(false);timeout(false);
    const timer=setTimeout(()=>timeout(true),90000);
    panel.current?.scrollIntoView({block:"center"});
    let active=true;
    const options={environment:target.name,version:project.version};
    async function run(){
      const errors:string[]=[];
      async function read<T,>(path:string,fields:object,label:string){
        try{return await request<T>(base+path,{...options,...fields})}
        catch{errors.push(label+" unavailable");return undefined}
      }
      const [profile,template,doctor,env]=await Promise.all([
        read<Profile>("/releases",{action:"inspect"},"Build inspection"),
        read<{names:string[]}>("/releases",{action:"env-template"},"Repository template"),
        read<{id:string}>("/jobs",{operation:"doctor"},"VPS checks"),
        read<{id:string}>("/jobs",{operation:"env-check"},"Variable verification")
      ]);
      if(active)set({profile,names:template?.names,doctor:doctor?.id,env:env?.id,errors});
    }
    void run();
    return ()=>{active=false;clearTimeout(timer)};
  },[base,project.version,target.name,attempt]);
  const doctor=jobs.find(j=>j.id===audit?.doctor),env=jobs.find(j=>j.id===audit?.env);
  const waiting=(j?:Check)=>!j||["queued","running"].includes(j.status);
  const pending=!audit||!!audit.doctor&&waiting(doctor)||!!audit.env&&waiting(env);
  const lines=doctor?.result?.split("\n")||[];
  const port=lines.find(l=>/^(PASS VPS port|FAIL VPS port|FAIL Could not inspect VPS port)/.test(l));
  const busy=port?.startsWith("FAIL VPS port "+target.hostPort+" is busy.");
  const nextPort=Number(doctor?.result?.match(/^SUGGEST VPS port (1[3-9]\d{3})$/m)?.[1]);
  const change=busy&&nextPort&&doctor?.status==="succeeded"?{portCheck:doctor.id,nextPort,version:project.version}:undefined;
  const proxy=lines.find(l=>/^(PASS|WARN|INFO|FAIL) (Host (Nginx|Caddy)|Docker Caddy|Port 80|Web (proxy|ports)|Nginx|Could not inspect HTTP)/.test(l));
  const otherFailure=lines.find(l=>l.startsWith("FAIL")&&l!==port&&l!==proxy);
  const portOK=!!change||!!port?.startsWith("PASS");
  const profile=audit?.profile;
  const invalid=/^(Missing script|Clear the script)/.test(profile?.build||"");
  let variables:string[]|undefined,replicas:number|undefined;
  try{
    if(env?.status==="succeeded"&&env.result){
      const report=JSON.parse(env.result);
      replicas=report.replicas;
      if(audit?.names?.length)variables=[...new Set([...compareKeys(audit.names,[...Object.keys(report.runtime||{}),...report.build||[]]).missing,
        ...report.empty["app.env"],...report.empty["build.env"]])];
    }
  }catch{/* Unreadable results stay unverified. */}
  const canProtect=eligible&&replicas===1&&!change;
  const dnsPending=!internal&&!dns.checks&&!dns.error;
  const blockers=[
    hold,
    invalid&&profile?.build,
    otherFailure,
    !internal&&proxy?.startsWith("FAIL")&&proxy,
    audit&&!audit.doctor&&"VPS checks could not start. Retry checks when the agent is online.",
    doctor&&!waiting(doctor)&&doctor.status!=="succeeded"&&!otherFailure&&"VPS checks failed. Review the diagnostics and retry.",
    doctor?.status==="succeeded"&&!portOK&&(port||"Could not verify the app port. Retry checks.")
  ].filter(Boolean);
  const blocked=!!blockers.length||!ready||pending;
  const failures=dns.checks?.filter(d=>!d.ready)||[];
  const rows=[
    ["DNS and ownership",internal?"Private environment":ready?"Verified · "+dns.checks?.map(d=>d.domain).join(", "):dns.error?"DNS check unavailable":failures.map(d=>d.domain+" · "+(d.unavailable?"Lookup failed":!d.verified&&d.pointsHere?"TXT verification needed":!d.verified?"Routing and TXT verification needed":"Routing needs attention")).join(", "),ready],
    ["App port "+(change?.nextPort||target.hostPort)+" → "+project.plan.appPort,change?"Port "+target.hostPort+" is busy. Launchpad will use "+change.nextPort+" and save it only after a successful deployment.":port||"Could not verify the app port. Retry checks.",portOK],
    ["Web proxy · 80 / 443",internal?"Private deployment · no public listener needed":proxy||"Proxy status unavailable",internal||proxy?.startsWith("PASS")||proxy?.startsWith("INFO")],
    ["Build configuration",profile?.build?[profile.framework,profile.build,profile.start,profile.warning].filter(Boolean).join(" · "):"Could not inspect the repository",!!profile?.build&&!invalid&&!profile.warning],
    ["Environment keys",!variables?"No template comparison available · optional":variables.length?"Missing or empty · "+variables.join(", "):"Template keys present",variables?.length===0]
  ] as const;
  return <section ref={panel} className="px-card run-preflight">
    <div className="px-bar"><h2><ShieldCheck size={18}/>Deployment checks</h2><small>{target.name} · {target.branch}</small></div>
    {rows.map(([name,detail,ok],i)=>{
      const loading=i===0?dnsPending:(!audit||(i===1||i===2)&&audit.doctor&&waiting(doctor)||i===4&&audit.env&&waiting(env));
      const Icon=loading?Clock3:ok?CircleCheck:TriangleAlert;
      return <div className="run-check" key={name} data-ok={ok}><Icon size={17}/><strong>{name}</strong><span>{loading?"Checking…":detail}</span></div>
    })}
    {!ready&&!dnsPending&&<div className="dns-fix">
      <div className="px-bar"><strong>Deployment paused for DNS verification</strong>
        <button className="button secondary" disabled={dns.checking} onClick={dns.retry}>{dns.checking?"Checking…":"Recheck DNS"}</button></div>
      {dns.error&&<p>{dns.error}</p>}
      {failures.map(d=><div key={d.domain}>
        <p>{d.issues.join(" ")}</p>
        {!d.unavailable&&d.mode==="custom"&&<>
          {d.pointsHere&&<small>Routing is correct. Leave the address records unchanged.</small>}
          <Records data={{...d,records:d.records.filter(r=>r.type==="TXT"?!d.verified:!d.pointsHere)}}/>
          {!d.verified&&<small>If your provider appends the zone name, remove that suffix from the name above. For example, use <b>_dimarak</b> for the root domain.</small>}
        </>}
      </div>)}
      <small role="status">Rechecking every 12 seconds. Continue unlocks when all required checks pass. <a className="px-link" href={domainsHref}>Open Domains →</a></small>
    </div>}
    {!!blockers.length&&<div role="alert">{blockers.map((reason,i)=><p key={i}>{reason}</p>)}</div>}
    {pending&&delayed&&<p role="alert">Checks are taking longer than expected. Check the VPS connection or retry.</p>}
    {pending&&<small role="status">{!audit?"Inspecting repository and starting checks…":audit.doctor&&waiting(doctor)?"Waiting for the VPS agent to check ports and services…":"Waiting for the VPS agent to check environment keys…"}</small>}
    {doctor?.result&&<details><summary>VPS diagnostics</summary><pre>{doctor.result}</pre></details>}
    {audit?.errors.length?<small>{audit.errors.join(" · ")}</small>:null}
    <small>Checks use the saved branch. Template keys may be optional or provided by managed services. Review any warnings before continuing.</small>
    {canProtect&&<label className="handoff-option"><input type="checkbox" checked={handoff} onChange={e=>protect(e.target.checked)}/>Keep traffic online with a temporary second replica. Use only for apps that can run twice and have spare capacity.</label>}
    {replicas!==undefined&&replicas>1&&<small>Existing replicas roll one at a time when the route and port mapping are unchanged.</small>}
    <div className="px-row"><button className="button primary" disabled={!!blocked} onClick={()=>deploy(handoff&&canProtect,change)}>{change?"Deploy on port "+change.nextPort:"Continue to deploy"}</button>
      {(pending?delayed:!!(blockers.length||audit?.errors.length))&&<button className="button secondary" disabled={!!hold} onClick={()=>repeat(n=>n+1)}>Retry checks</button>}
      <button className="button secondary" onClick={close}>Cancel</button></div>
  </section>
}
