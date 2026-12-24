"use client";

import {useEffect,useState} from "react";
import {ArrowLeft,ArrowRight,Check,FolderOpen,Plus,Save} from "lucide-react";
import {request} from "../request";
import type {Account} from "../types";

const topics=["Custom software","AI and workflow automation","Scaling business systems","Equipment automation","Electronics","Other project"];
const goals=["Take bookings online","Cut repetitive admin","Track sales and stock","Monitor equipment","Build a prototype","My own idea"];
const phases=["I’m exploring an idea.","I have a prototype to improve.","I want to update an existing system."];
const times=["As soon as possible","Within a month","In 1–3 months","In 3–6 months","Flexible"];
const stages=["Goal","Starting point","Scope","Timing","Review"];
const priorities=[
  ["Online payments","Calendar sync","Reminders","Staff schedules"],
  ["Invoice capture","Approval steps","Reports","System integrations"],
  ["Stock alerts","Multiple locations","Sales reports","Barcode scanning"],
  ["Sensor readings","Mobile alerts","Live dashboard","Offline operation"],
  ["Circuit design","Firmware","Enclosure","Field testing"],
  ["Web app","Mobile app","Connected device","Automation"]
];
const blank={goal:-1,step:0,name:"",stage:"",audience:"",details:"",features:[] as string[],when:"",budget:"",note:"",override:null as string|null};
type Draft=typeof blank;
type Copy={id:string;content:Draft;saved_at:string;revision:number};
function brief(d:Draft){
  return [d.name.trim(),goals[d.goal],d.stage,d.audience&&"For "+d.audience,d.details,
    d.features.length?"Priorities: "+d.features.join(", "):"",d.when,d.budget&&"Budget: "+d.budget,d.note].filter(Boolean).join("\n");
}
export function Planner({account,close}:{account:Account;close:(id:string)=>void}){
  const [copies,list]=useState<Copy[]>([]),[id,select]=useState(""),[revision,revise]=useState<number>();
  const [d,set]=useState(blank),[busy,wait]=useState(true),[error,report]=useState(""),[dirty,mark]=useState(false);
  const [name,identify]=useState(account.name),[company,org]=useState("");
  const [sendId]=useState(()=>crypto.randomUUID());
  const api=(body:object)=>request<{drafts:Copy[];id:string;revision?:number}>("/project-planner","POST",{account:account.id,...body});
  useEffect(()=>{
    let current=true;
    request<{drafts:Copy[]}>("/project-planner","POST",{action:"list"}).then(r=>{if(current)list(r.drafts)}).catch(e=>{if(current)report(e.message)}).finally(()=>{if(current)wait(false)});
    return ()=>{current=false};
  },[account.id]);
  useEffect(()=>{
    if(!dirty)return;
    const leave=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
    window.addEventListener("beforeunload",leave);return ()=>window.removeEventListener("beforeunload",leave)
  },[dirty]);
  function start(c?:Copy){
    set(c?.content||blank);select(c?.id||crypto.randomUUID());revise(c?.revision);mark(false);report("");
  }
  function update(patch:Partial<Draft>){
    set({...d,override:null,...patch});mark(true);report("");
  }
  async function save(next:number,exit=false){
    if(busy)return;
    wait(true);report("");
    const content={...d,step:next};
    try{
      const r=await api({action:"save",draft:content,id,revision});
      const version=r.revision||1;
      list([{id,content,revision:version,saved_at:new Date().toISOString()},...copies.filter(c=>c.id!==id)]);
      mark(false);revise(version);set(content);
      if(exit)select("");
    }catch(e){report((e as Error).message)}finally{wait(false)}
  }
  async function send(){
    if(busy)return;
    wait(true);report("");
    try{
      if(dirty){
        const saved=await api({action:"save",draft:d,id,revision});
        revise(saved.revision||1);mark(false);
      }
      const result=await api({action:"send",id:sendId,projectTitle:d.name.trim()||goals[d.goal],email:account.email,name,company,description:message,topic:topics[d.goal]});
      close(result.id);
    }catch(e){report((e as Error).message)}finally{wait(false)}
  }
  const message=d.override??brief(d);
  return <section className="cp cp-planner">
    <div className="cp-heading">
      <button disabled={busy} onClick={()=>{if(!id)close("");else if(!dirty||window.confirm("Leave this step without saving its changes?")){select("");report("")}}}><ArrowLeft size={16}/>{id?"My plans":"My projects"}</button>
      {id&&<div className="cp-actions"><small role="status">{busy?"Working…":dirty?"Unsaved changes":revision?"Saved to your account":"New plan"}</small>
        <button disabled={busy} onClick={()=>save(d.step,true)}><Save size={16}/>Save & exit</button></div>}
    </div>
    {error&&<p className="cp-error" role="alert">{error}</p>}
    <fieldset disabled={busy}>
      {!id?<><div className="cp-box cp-line"><div><h1>Plan a project</h1><p>Build a brief in five steps. Your saved plans are private until you send a brief.</p></div>
        <button className="cp-primary" onClick={()=>start()}><Plus size={16}/>New plan</button></div>
        <h3><FolderOpen size={17}/> Saved plans · {copies.length} / 25</h3>
        {!copies.length&&<p>{busy?"Loading your account…":"Plans saved to your Dimarak account on the website will appear here too."}</p>}
        {copies.map(c=><article className="cp-line cp-box" key={c.id}>
          <div><h3>{c.content.name||goals[c.content.goal]||"Untitled plan"}</h3><p>Step {c.content.step+1} · {stages[c.content.step]} · {new Date(c.saved_at).toLocaleDateString()}</p></div>
          <div className="cp-actions"><button onClick={()=>start(c)}>Resume <ArrowRight size={16}/></button>
          <button onClick={async()=>{
            if(!window.confirm("Delete this account draft on all devices?"))return;
            wait(true);try{await api({action:"delete",id:c.id,revision:c.revision});list(copies.filter(x=>x.id!==c.id))}catch(e){report((e as Error).message)}finally{wait(false)}
          }}>Delete</button></div>
        </article>)}</>:<>
        <div className="cp-steps">{stages.map((stage,i)=><button key={stage} disabled={i>d.step} aria-current={i===d.step?"step":undefined} onClick={()=>set({...d,step:i})}>{i<d.step?<Check size={15}/>:i+1} {stage}</button>)}</div>
        <div className="cp-columns">
        <form className="cp-box" onSubmit={e=>{e.preventDefault();if(d.step<4)void save(d.step+1);else if(window.confirm("Send this brief to Dimarak for review?"))void send()}}>
          {d.step===0&&<><h2>What would you like to do?</h2>
            <div className="cp-options">{goals.map((goal,i)=><button key={goal} type="button" aria-pressed={d.goal===i} onClick={()=>update({goal:i,features:d.goal===i?d.features:[]})}>{goal}</button>)}</div>
            <label>Project name<input value={d.name} maxLength={55} placeholder="e.g. Studio booking calendar" onChange={e=>update({name:e.target.value})}/></label></>}
          {d.step===1&&<><h2>Where are you starting?</h2>
            {phases.map(stage=><button key={stage} type="button" aria-pressed={d.stage===stage} onClick={()=>update({stage})}>{stage}</button>)}
            <label>Who will use it?<input value={d.audience} maxLength={75} onChange={e=>update({audience:e.target.value})}/></label></>}
          {d.step===2&&<><h2>What should it do first?</h2>
            <label>Describe the most important outcome<textarea rows={5} maxLength={260} value={d.details} onChange={e=>update({details:e.target.value})}/></label>
            <div className="cp-actions">{priorities[d.goal].map(feature=><button type="button" key={feature} aria-pressed={d.features.includes(feature)} onClick={()=>update({features:d.features.includes(feature)?d.features.filter(x=>x!==feature):[...d.features,feature]})}>{feature}</button>)}</div></>}
          {d.step===3&&<><h2>Timing and budget</h2>
            <div className="cp-actions">{times.map(when=><button type="button" key={when} aria-pressed={d.when===when} onClick={()=>update({when})}>{when}</button>)}</div>
            <label>Budget range (optional)<input value={d.budget} maxLength={45} onChange={e=>update({budget:e.target.value})}/></label>
            <label>Anything else? (optional)<textarea maxLength={110} value={d.note} onChange={e=>update({note:e.target.value})}/></label></>}
          {d.step===4&&<><h2>Review your brief</h2>
            <label>Message to Dimarak<textarea rows={9} required minLength={10} maxLength={900} value={message} onChange={e=>update({override:e.target.value})}/></label>
            <small>{message.length} / 900 · Editing earlier answers regenerates this message.</small>
            <div className="cp-fields"><label>Your name<input required maxLength={100} value={name} onChange={e=>identify(e.target.value)}/></label><label>Company (optional)<input maxLength={100} value={company} onChange={e=>org(e.target.value)}/></label></div>
            <p>Replies go to {account.email}. Your saved draft remains available after sending.</p></>}
          <div className="cp-line">{d.step>0&&<button type="button" onClick={()=>set({...d,step:d.step-1})}>Back</button>}
            <button className="cp-primary" disabled={d.goal<0||d.step===4&&message.length>900}>{d.step===4?"Send brief":"Save & continue"} <ArrowRight size={16}/></button></div>
        </form>
        <aside className="cp-box"><h3>{d.step===4?"What happens next":"Your brief"}</h3>
          {d.step===4?<p>We’ll review your plan. Follow the discussion, approve a quote and track milestones in My projects.</p>:<p className="cp-body">{message||"Choose a goal to start your brief."}</p>}
          <p>Keep passwords, payment credentials and sensitive records out of the brief.</p>
        </aside>
        </div>
      </>}
    </fieldset>
  </section>
}
