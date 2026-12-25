import {useEffect,useRef,useState} from "react";
import {CircleCheck,TriangleAlert,Clock3,ShieldCheck} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import {compareKeys} from "./ImportEnv";
import type {Project,Plan} from "./PlanForm";

type Check={id:string;status:string;result?:string};
type Profile={framework?:string;build?:string;start?:string;warning?:string;sha?:string};
type Audit={profile?:Profile;names?:string[];doctor?:string;env?:string;errors:string[]};
type Env=Plan["environments"][number];

export function Preflight({project,target,jobs,ready,eligible,disabled,close,deploy}:{
  project:Project;target:Env;jobs:Check[];ready:boolean;eligible:boolean;disabled:boolean;
  close:()=>void;deploy:(protectedRun:boolean)=>void
}){
  const [audit,set]=useState<Audit>(),[handoff,protect]=useState(false);
  const base="/api/plans/"+project.id;
  const panel=useRef<HTMLElement>(null);
  useEffect(()=>{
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
    return ()=>{active=false};
  },[base,project.version,target.name]);
  const doctor=jobs.find(j=>j.id===audit?.doctor),env=jobs.find(j=>j.id===audit?.env);
  const waiting=(j?:Check)=>!j||["queued","running"].includes(j.status);
  const pending=!audit||!!audit.doctor&&waiting(doctor)||!!audit.env&&waiting(env);
  const port=doctor?.result?.split("\n").find(l=>/^FAIL/.test(l))||doctor?.result?.split("\n").find(l=>/^PASS VPS port/.test(l));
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
  const canProtect=eligible&&replicas===1;
  const blocked=invalid||!ready||port?.startsWith("FAIL")||disabled||pending;
  const rows=[
    ["DNS and ownership",ready?"Verified or private":"Check routing and ownership in Domains",ready],
    ["Port "+target.hostPort+" → "+project.plan.appPort,port||"Port availability unverified",port?.startsWith("PASS")],
    ["Build configuration",profile?.build?[profile.framework,profile.build,profile.start,profile.warning].filter(Boolean).join(" · "):"Could not inspect the repository",!!profile?.build&&!invalid&&!profile.warning],
    ["Environment keys",!variables?"No comparison available":variables.length?"Missing or empty · "+variables.join(", "):"Template keys present",variables?.length===0]
  ] as const;
  return <section ref={panel} className="px-card run-preflight">
    <div className="px-bar"><h2><ShieldCheck size={18}/>Deployment checks</h2><small>{target.name} · {target.branch}</small></div>
    {rows.map(([name,detail,ok],i)=>{
      const loading=i>0&&(!audit||i===1&&audit.doctor&&waiting(doctor)||i===3&&audit.env&&waiting(env));
      const Icon=loading?Clock3:ok?CircleCheck:TriangleAlert;
      return <div className="run-check" key={name} data-ok={ok}><Icon size={17}/><strong>{name}</strong><span>{loading?"Checking…":detail}</span></div>
    })}
    {doctor?.result&&<details><summary>VPS diagnostics</summary><pre>{doctor.result}</pre></details>}
    {audit?.errors.length?<small>{audit.errors.join(" · ")}</small>:null}
    <small>Checks use the saved branch. Template keys may be optional or provided by managed services. Review any warnings before continuing.</small>
    {canProtect&&<label className="handoff-option"><input type="checkbox" checked={handoff} onChange={e=>protect(e.target.checked)}/>Keep traffic online with a temporary second replica. Use only for apps that can run twice and have spare capacity.</label>}
    {replicas!==undefined&&replicas>1&&<small>Existing replicas roll one at a time when the route and port mapping are unchanged.</small>}
    <div className="px-row"><button className="button primary" disabled={!!blocked} onClick={()=>deploy(handoff&&canProtect)}>Continue to deploy</button>
      <button className="button secondary" onClick={close}>Cancel</button></div>
  </section>
}
