"use client";

import { useState, useEffect, useRef } from "react";
import { ArrowRight, ArrowLeft, Check, CalendarDays, Boxes, Cpu, Radio, Sparkles, PencilLine, Download, FolderOpen, Trash2, Plus } from "lucide-react";
import { goals, phases, consoleUrl } from "../lib/content";
import { Brief } from "./Brief";

const prefix = "dimarak.plan.v1.";
const steps = ["Goal", "Starting point", "Scope", "Timing", "Review"];
const titles = ["What would you like to do?", "Where are you starting?", "What should the first version do?", "When do you need it?", "Review your project brief"];
const choices = [...goals, ["Other project","My own idea",""] as const];
const icons = [CalendarDays,Sparkles,Boxes,Radio,Cpu,PencilLine];
const hints = [
  ["Online payments","Calendar sync","Reminders","Staff schedules"],
  ["Invoice capture","Approval steps","Reports","System integrations"],
  ["Stock alerts","Multiple locations","Sales reports","Barcode scanning"],
  ["Sensor readings","Mobile alerts","Live dashboard","Offline operation"],
  ["Circuit design","Firmware","Enclosure","Field testing"],
  ["Web app","Mobile app","Connected device","Automation"]
];
const timing = ["As soon as possible","Within a month","In 1–3 months","In 3–6 months","Flexible"];
const empty = {id:"",updated:0,step:0,goal:-1,stage:"",name:"",audience:"",details:"",features:[] as string[],when:"",budget:"",note:"",override:null as string|null};
type Draft = typeof empty;

function title(d:Draft) { return d.name.trim() || choices[d.goal]?.[1] || "Untitled project"; }
function summary(d:Draft) {
  return [
    d.name.trim() && "Project: "+d.name.trim(),
    choices[d.goal]?.[2], d.stage,
    d.audience.trim() && "For: "+d.audience.trim(),
    d.details.trim(),
    d.features.length ? "Priorities: "+d.features.join(", ") : "",
    d.when && "Timing: "+d.when,
    d.budget.trim() && "Budget: "+d.budget.trim(),
    d.note.trim()
  ].filter(Boolean).join("\n");
}
function loadDrafts() {
  const drafts:Draft[]=[];
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(!key?.startsWith(prefix))continue;
    try {
      const d=JSON.parse(localStorage.getItem(key) || "null");
      if(!d || typeof d.id!=="string" || !d.id || key!==prefix+d.id || !Number.isInteger(d.step) || !steps[d.step] ||
         !Number.isInteger(d.goal) || (!choices[d.goal] && !(d.step===0 && d.goal===-1)) || !Array.isArray(d.features) ||
         !d.features.every((item:unknown)=>typeof item==="string") ||
         !["name","stage","audience","details","when","budget","note"].every(k=>typeof d[k]==="string") ||
         !(typeof d.override==="string" || d.override===null) || !Number.isFinite(d.updated)) continue;
      drafts.push(d);
    } catch { /* Other valid projects remain available. */ }
  }
  return drafts.sort((a,b)=>b.updated-a.updated);
}

type AccountPlans={
  account:string; email:string;
  drafts:{id:string;content:Draft;saved_at:string}[];
  enquiries:{reference:string;topic:string;status:string;created_at:string}[];
};
function BudgetHelper({apply}:{apply:(text:string)=>void}){
  const [rate,setRate]=useState("");
  const [days,setDays]=useState("");
  const [extras,setExtras]=useState("");
  const [currency,setCurrency]=useState("GHS");
  const valid=+days>0 && Number.isInteger(+days) && +days<=3650 && +rate>0 && +rate<=1e7 && +extras>=0 && +extras<=1e9;
  const value=currency+" "+(+rate * +days + +extras).toLocaleString("en",{maximumFractionDigits:2});
  return <details className="cost-check">
    <summary>Calculate a working budget</summary>
    <p>Use your own assumptions. This is not a Dimarak quote or delivery commitment.</p>
    <div>
      <label>Currency<select value={currency} onChange={e=>setCurrency(e.target.value)}>{["GHS","USD","EUR","GBP"].map(c=><option key={c}>{c}</option>)}</select></label>
      <label>Daily rate<input type="number" min="0" step="any" value={rate} onChange={e=>setRate(e.target.value)}/></label>
      <label>Workdays<input type="number" min="1" value={days} onChange={e=>setDays(e.target.value)}/></label>
      <label>Other costs<input type="number" min="0" step="any" placeholder="0" value={extras} onChange={e=>setExtras(e.target.value)}/></label>
    </div>
    <p role="status">{valid?value+" · "+Math.ceil(+days/5)+" week(s) at five workdays per week":"Enter a daily rate and whole workdays."}</p>
    <button disabled={!valid} onClick={()=>apply(value)}>Use this budget</button>
  </details>
}

export function ProjectWizard(){
  const [cloud,setCloud]=useState<AccountPlans>();
  const [connecting,connect]=useState(false);
  const [login,showLogin]=useState(false);
  const [notice,notify]=useState("");
  const [confirmDelete,confirm]=useState("");
  const [draft,setDraft]=useState<Draft>(empty);
  const [library,setLibrary]=useState<Draft[]>([]);
  const [mode,setMode]=useState<"loading"|"list"|"edit"|"done">("loading");
  const [storage,setStorage]=useState(true);
  const [issue,setIssue]=useState("");
  const [pending,setPending]=useState(false);
  const [reference,setReference]=useState("");
  const [removing,setRemoving]=useState("");
  const formTitle=useRef<HTMLHeadingElement>(null);
  const d=draft, step=d.step;
  async function accountPlans(action="list",id=""){
    if(connecting||pending)return;
    connect(true);notify("");confirm("");
    const request=(body:object)=>fetch(new URL("/api/planner",consoleUrl),{
      method:"POST",credentials:"include",cache:"no-store",headers:{"Content-Type":"application/json"},
      signal:AbortSignal.timeout(15000),body:JSON.stringify(body)
    });
    try{
      if(action!=="list"){
        const change=await request({action,id,account:cloud?.account,draft:action==="save"?d:undefined});
        if(change.status===401){setCloud(undefined);showLogin(true);return}
        if(change.status===409){notify("Refresh your account. You can keep up to 25 copies.");return}
        if(!change.ok)throw Error();
      }
      const response=await request({action:"list"});
      if(response.status===401){setCloud(undefined);showLogin(true);return}
      if(!response.ok)throw Error();
      const data:AccountPlans=await response.json();
      setCloud(data);showLogin(false);
      notify(action==="save"?"Saved a separate copy to your account.":action==="delete"?"Account copy deleted.":"Account up to date.");
    }catch{notify("Couldn’t confirm the account changes. Refresh and check your copies.")}
    finally{connect(false)}
  }
  const generated=summary(d);
  const message=d.override ?? generated;
  useEffect(()=>{
    try {
      const saved=loadDrafts();
      setLibrary(saved);setMode(saved.length?"list":"edit");
    } catch {setStorage(false);setMode("edit")}
  },[]);
  function focus(){
    requestAnimationFrame(()=>{formTitle.current?.focus({preventScroll:true});formTitle.current?.scrollIntoView({block:"nearest"})});
  }
  function update(patch:Partial<Draft>){
    setIssue("");
    const next={...d,...patch,id:d.id||crypto.randomUUID(),updated:Date.now()};
    if(d.override===generated && patch.override===undefined)next.override=null;
    setDraft(next);
    try {
      localStorage.setItem(prefix+next.id,JSON.stringify(next));
      setLibrary(old=>[next,...old.filter(x=>x.id!==next.id)]);
      setStorage(true);
    } catch {setStorage(false)}
  }
  function open(item:Draft){
    setDraft(item);setMode("edit");setRemoving("");setIssue("");focus();
  }
  function remove(id:string){
    try {localStorage.removeItem(prefix+id)}
    catch {setStorage(false);return}
    setLibrary(old=>old.filter(x=>x.id!==id));setRemoving("");
  }
  function move(to:number){
    if(to===step)return;
    if(to>step && step===0 && d.goal<0){setIssue("Choose a goal, or select My own idea.");return}
    if(to>step && step===1 && !d.stage){setIssue("Choose the closest starting point.");return}
    if(to>step && step===2 && !d.details.trim() && !d.features.length){setIssue("Select a priority or describe what you need.");return}
    update({step:to});focus();
  }
  function download(){
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([message],{type:"text/plain;charset=utf-8"}));
    a.download="Dimarak-project-brief.txt";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  useEffect(()=>{
    const sync = (event: StorageEvent)=>{
      if(event.key && !event.key.startsWith(prefix))return;
      try {setLibrary(loadDrafts())}catch{setStorage(false)}
    };
    window.addEventListener("storage",sync);
    return ()=>window.removeEventListener("storage",sync);
  },[]);
  const warning="This browser couldn’t save your changes. Keep this tab open and download your brief on the review step.";
  return <div className="wizard">
    {(mode==="done"||(mode==="edit"&&step===4))&&<article className="brief-print">
      <strong>Dimarak</strong><h1>Project brief</h1>
      <p>{new Date().toLocaleDateString()}{mode==="done"?" · Reference #"+reference:" · Draft"}</p>
      <div>{message}</div><p>dimarak.com · hello@dimarak.com</p>
    </article>}
    <div className="wizard-wrap">
      <div className="wizard-heading">
        <h1>Plan your project</h1>
        {mode==="edit" && <button disabled={pending||(!storage&&!!d.id)} onClick={()=>{setMode("list");focus()}}><FolderOpen size={18}/>{d.id?"Save & exit":"Saved projects"}</button>}
      </div>
      {mode!=="loading"&&<div className="plan-account">
        <div>
          <strong>{cloud?cloud.email:"Continue on another device"}</strong>
          <p>{cloud?"Only copies you save here go to your account. Opening a copy creates a new local draft.":"Connect your account to save copies and track new enquiries. Guest drafts stay on this device."}</p>
        </div>
        <div className="account-actions">
          {login&&<a href={consoleUrl} target="_blank" rel="noopener">Sign in to Dimarak ↗</a>}
          <button disabled={pending||connecting} onClick={()=>accountPlans()}>{connecting?"Checking…":cloud?"Refresh account":login?"I’ve signed in":"Connect account"}</button>
          {cloud&&<>
            {mode==="edit"&&d.id&&<button disabled={pending||connecting} onClick={()=>accountPlans("save",crypto.randomUUID())}>Save account copy</button>}
            <button disabled={pending||connecting} onClick={()=>{setCloud(undefined);notify("");confirm("")}}>Disconnect</button>
          </>}
        </div>
        {login&&<p role="status">Sign in on the new tab, return here and select “I’ve signed in”.</p>}
        {notice&&<p role="status">{notice}</p>}
        {cloud&&<details key={cloud.account}>
          <summary>Account copies ({cloud.drafts.length}) · Enquiries ({cloud.enquiries.length})</summary>
          {cloud.drafts.map(item=><div key={item.id} className="draft-item">
            <div><h3>{title(item.content)}</h3><p>{new Date(item.saved_at).toLocaleString()}</p></div>
            {confirmDelete===item.id?<><button onClick={()=>confirm("")}>Cancel</button><button disabled={pending||connecting} onClick={()=>accountPlans("delete",item.id)}>Confirm delete</button></>:
            <><button disabled={pending||connecting} onClick={()=>{
              const copy={...item.content,id:crypto.randomUUID(),updated:Date.now()};
              open(copy);
              try{localStorage.setItem(prefix+copy.id,JSON.stringify(copy));setLibrary(old=>[copy,...old]);setStorage(true)}catch{setStorage(false)}
            }}>Open local copy</button><button disabled={pending||connecting} onClick={()=>confirm(item.id)}>Delete copy</button></>}
          </div>)}
          <p>Latest 50 enquiries sent while connected. Refresh to check for changes. <a href={new URL("/#projects",consoleUrl).href}>Open My projects ↗</a></p>
          {cloud.enquiries.map(item=><div className="draft-item" key={item.reference+item.created_at}><div>#{item.reference} · {item.topic}<p>{new Date(item.created_at).toLocaleDateString()}</p></div><strong>{item.status}</strong></div>)}
          <p>Disconnect hides these records here. To sign out on a shared device, also sign out of Dimarak Apps.</p>
        </details>}
      </div>}
      {mode==="loading" && <p className="loading-plan" role="status">Checking this browser for drafts…</p>}
      {mode==="list" && <div className="drafts">
        <h2 ref={formTitle} tabIndex={-1}>Saved projects</h2>
        <p>{library.length?"Continue where you left off on this browser.":"No drafts saved in this browser yet."}</p>
        {!storage && <p role="alert">{warning}</p>}
        {library.map(item=><div className="draft-item" key={item.id}>
          <div><h3>{title(item)}</h3><p>Step {item.step+1} of 5 · {steps[item.step]} · {new Date(item.updated).toLocaleString()}</p></div>
          {removing===item.id ? <><button onClick={()=>setRemoving("")}>Cancel</button><button className="remove" onClick={()=>remove(item.id)}>Confirm delete</button></> :
          <><button aria-label={"Resume "+title(item)} onClick={()=>open(item)}>Resume <ArrowRight size={17}/></button><button aria-label={"Delete "+title(item)} onClick={()=>setRemoving(item.id)}><Trash2 size={17}/></button></>}
        </div>)}
        <button className="next" onClick={()=>open(empty)}><Plus size={18}/>New project</button>
      </div>}
      {mode==="done" && <div className="drafts"><h2 ref={formTitle} tabIndex={-1}>Your brief is with Dimarak</h2>
        <p>Reference #{reference}. We’ll reply by email.</p>
        <button onClick={download}>Download brief</button> <button onClick={()=>window.print()}>Print / Save PDF</button> <button onClick={()=>setMode("list")}>Saved projects</button>
      </div>}
      {mode==="edit" && <div className="wizard-panel">
        <div className="plan-rail">
          <img src="/assets/step-sketch.svg" width="360" height="224" alt=""/>
          <ol>{steps.map((label,i)=><li key={label}><button disabled={pending||i>step} aria-current={i===step?"step":undefined} onClick={()=>move(i)}>
            <span>{i<step?<Check size={17}/>:i+1}</span>{label}</button></li>)}</ol>
          {d.id && <p className="rail-project">{title(d)}</p>}
          <p role="status">{!storage?warning:d.id?"✓ Saved in this browser":"Progress saves in this browser as you go."}</p>
        </div>
        <div className="plan-work">
          <small>Step {step+1} of 5 · {steps[step]}</small>
          <h2 tabIndex={-1} ref={formTitle}>{titles[step]}</h2>
          {step===0 && <>
            <p>Choose the closest goal. You can change it later.</p>
            <div className="plan-options">{choices.map(([,label],i)=>{
              const Icon=icons[i];
              return <button key={label} aria-pressed={i===d.goal} onClick={()=>update({goal:i,features:i===d.goal?d.features:[]})}><Icon/>{label}</button>
            })}</div>
            <label>Project name (optional)<input maxLength={55} value={d.name} onChange={e=>update({name:e.target.value})} placeholder="Give your draft a name"/></label>
          </>}
          {step===1 && <>
            <div className="plan-options single">{phases.map(text=><button key={text} aria-pressed={d.stage===text} onClick={()=>update({stage:text})}>{text}</button>)}</div>
            <label>Who will use it? (optional)<input maxLength={75} value={d.audience} onChange={e=>update({audience:e.target.value})} placeholder="Customers, field engineers, our sales team…"/></label>
          </>}
          {step===2 && <>
            <p>Select any priorities that fit or write your own.</p>
            <div className="plan-options">{hints[d.goal].map(text=><button key={text} aria-pressed={d.features.includes(text)} onClick={()=>update({features:d.features.includes(text)?d.features.filter(v=>v!==text):[...d.features,text]})}>{text}</button>)}</div>
            <label>What would a good result look like?<textarea rows={4} maxLength={260} value={d.details} onChange={e=>update({details:e.target.value})} placeholder="Describe the task, what’s difficult today and what should change."/></label>
          </>}
          {step===3 && <>
            <p>Estimates are fine. You can leave these details open.</p>
            <div className="plan-options">{timing.map(text=><button key={text} aria-pressed={d.when===text} onClick={()=>update({when:d.when===text?"":text})}>{text}</button>)}</div>
            <label>Budget and currency (optional)<input value={d.budget} maxLength={45} placeholder="e.g. GHS 10,000 or open to advice" onChange={e=>update({budget:e.target.value})}/></label>
            <BudgetHelper apply={budget=>update({budget})}/>
            <label>Key dates or constraints (optional)<textarea rows={2} maxLength={110} value={d.note} onChange={e=>update({note:e.target.value})}/></label>
          </>}
          {step===4 && <>
            <p>Download the brief now or add your contact details to send it. Contact fields aren’t saved with your draft.</p>
            <div className="review-tools"><button disabled={pending} onClick={download}><Download size={16}/>Download brief</button> <button onClick={()=>window.print()}>Print / Save PDF</button>
            {d.override!==null && <button disabled={pending} onClick={()=>update({override:null})}>Rebuild from answers</button>}</div>
            {d.override!==null && <p>Your edited message takes priority. Rebuilding replaces it with your latest answers.</p>}
            {cloud&&<p>This enquiry will be tracked under {cloud.email}. Disconnect to send as a guest.</p>}
            <Brief plan={{account:cloud?.account,topic:choices[d.goal][0],description:message,onMessage:value=>update({override:value}),onPending:setPending,onSent:ref=>{remove(d.id);setReference(ref);setMode("done");if(cloud)notify("Refresh your account to see the latest status.");focus()}}}/>
          </>}
          {issue && <p className="plan-error" role="alert">{issue}</p>}
          <div className="plan-nav">
            {step>0 && <button disabled={pending} onClick={()=>move(step-1)}><ArrowLeft size={17}/>Back</button>}
            {step<4 && <button className="next" onClick={()=>move(step+1)}>{step===3?"Review brief":"Continue"}<ArrowRight size={18}/></button>}
          </div>
          <p className="storage-note">Automatic saves stay on this device. Anyone using this browser profile can reopen drafts. Leave out passwords and sensitive data. <a href="/cookies#planner">Storage details</a></p>
        </div>
      </div>}
    </div>
  </div>
}
