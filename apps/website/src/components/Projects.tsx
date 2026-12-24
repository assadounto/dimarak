"use client";
import "../styles/company.css";
import "../styles/business.css";

import { useEffect, useState } from "react";
import { FolderOpen,CloudOff, ArrowLeft, ArrowUpRight, Monitor, Smartphone } from "lucide-react";
import { consoleUrl } from "../lib/content";

type Item={slug:string;content:{name:string;category:string;summary:string;challenge:string;solution:string;image:string;url:string}};
const link=(slug:string)=>"/portfolio/"+(["xonbay","homeland-fund"].includes(slug)?slug:"project?slug="+encodeURIComponent(slug));
const screenshot=(image:string)=>image==="xonbay"||image==="homeland";
const asset=(image:string,phone=false)=>"/assets/"+image+(screenshot(image)?phone?"-mobile":"-desktop":"")+".jpg";

function usePortfolio(){
  const [items,show]=useState<Item[]>();
  const [failed,fail]=useState(false);
  const [attempt,refresh]=useState(0);
  useEffect(()=>{
    let live=true;
    fetch(new URL("/api/portfolio",consoleUrl),{credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(12000)})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(data=>{if(!Array.isArray(data))throw Error();if(live)show(data)})
      .catch(()=>{if(live)fail(true)});
    return ()=>{live=false};
  },[attempt]);
  const status=failed?<div className="study-message" role="alert">
    <CloudOff/><h3>Case studies couldn’t load</h3><p>Check your connection and try again.</p>
    <button className="pill" onClick={()=>{fail(false);refresh(n=>n+1)}}>Try again</button>
  </div>:<div className="work-pair study-list study-loading" role="status" aria-label="Loading case studies">
    {[0,1].map(i=><div key={i} aria-hidden="true"><div className="study-art"/><div><i/><i/><i/><i/></div></div>)}
  </div>;
  return {items,status};
}

export function Projects({featured=false}:{featured?:boolean}){
  const {items,status}=usePortfolio();
  if(!items)return status;
  if(!items.length)return <div className="study-message"><FolderOpen/><h3>More work is on the way</h3><p>Explore our project examples while we prepare the next case study.</p><a href="/#use-cases" className="pill">Browse examples</a></div>;
  return <div className="work-pair study-list">
    {(featured?items.slice(0,2):items).map(({slug,content:c})=>
      <a key={slug} href={link(slug)}>
        <div className={"study-art "+c.image}>
          <img src={asset(c.image)} alt="" loading="lazy"/>
          {screenshot(c.image)&&<img className="study-phone" src={asset(c.image,true)} loading="lazy" alt=""/>}
        </div>
        <div><small>{c.category}</small><h3>{c.name} <ArrowUpRight/></h3>
          <p>{c.summary}</p><b>Read case study →</b></div>
      </a>)}
  </div>;
}

const tours = {
  xonbay: [
    ["Find a product","Search by name or browse categories. The breadcrumb above the product gives shoppers a way back to the wider collection."],
    ["See the details","A large photo and smaller gallery images let shoppers inspect the design. The mobile layout puts the photo before the description."],
    ["Choose a seller","The shop link sits beside the product information, so a shopper can explore more from the same business."]
  ],
  homeland: [
    ["Meet the project","The skyline and opening message introduce the idea of connecting people abroad with development back home."],
    ["Understand the mission","The mission statement explains how the platform would connect communities and investment."],
    ["Explore the next step","Visitors can read how the platform works before signing up. The desktop view also shows the country selector."]
  ]
};
function Walkthrough({image,name}:{image:keyof typeof tours;name:string}){
  const [mobile,toggle]=useState(false);
  const [step,select]=useState(0);
  const points=tours[image];
  return <>
    <div role="group" aria-label="Website preview" className="study-switch">
      <button aria-pressed={!mobile} onClick={()=>toggle(false)}><Monitor size={17}/>Desktop</button>
      <button aria-pressed={mobile} onClick={()=>toggle(true)}><Smartphone size={17}/>Mobile web</button>
    </div>
    <figure className={"study-screen guided "+image+(mobile?" mobile":"")}>
      <div className="tour-image">
        <img width={mobile?375:image==="xonbay"?1280:1265} height={mobile?812:image==="xonbay"?820:810}
          src={asset(image,mobile)} alt={name+" website on "+(mobile?"mobile":"desktop")}/>
        {points.map(([title],i)=><button key={title} type="button" className={"tour-pin pin-"+i}
          aria-label={title} aria-pressed={step===i} onClick={()=>select(i)}>{i+1}</button>)}
      </div>
      <figcaption>
        <small>{name} · {step+1} of {points.length}</small>
        <div aria-live="polite" aria-atomic="true"><h2>{points[step][0]}</h2><p>{points[step][1]}</p></div>
        <div className="tour-controls">
          <button onClick={()=>select(step-1)} disabled={!step}>← Back</button>
          <button onClick={()=>select((step+1)%points.length)}>{step===points.length-1?"Start again":"Next →"}</button>
        </div>
      </figcaption>
    </figure>
  </>;
}

export function CaseStudy({slug}:{slug:string}){
  const {items,status}=usePortfolio();
  const [selected,pick]=useState(slug);
  useEffect(()=>{if(slug==="project")pick(new URLSearchParams(location.search).get("slug")||"")},[slug]);
  const c=items?.find(item=>item.slug===selected)?.content;
  useEffect(()=>{if(c)document.title=c.name+" · Case study | Dimarak"},[c]);
  return <div className="case-study">
    <div className="study-head"><div className="wrap">
      <a href="/portfolio#work"><ArrowLeft size={18}/> All case studies</a>
      <h1>{c?.name || "Case study"}</h1>
      {c?<><small>{c.category}</small><p>{c.summary}</p></>:items?<p>This case study is currently unavailable.</p>:<div className="case-wait">{status}</div>}
    </div></div>
    {c&&<div className="wrap">
      {c.image==="xonbay"||c.image==="homeland"?
        <Walkthrough key={c.image} image={c.image} name={c.name}/>:
        <figure className={"study-screen "+c.image}><img src={asset(c.image)} alt=""/></figure>}
      <div className="work-intro block">
        <div><small>01 · The challenge</small><h2>What mattered</h2><p>{c.challenge}</p></div>
        <div><small>02 · The solution</small><h2>What we built</h2><p>{c.solution}</p></div>
      </div>
      <div className="sv-more"><a href={c.url} rel="noreferrer">Visit {c.name} ↗</a>
        <a href="/plan">Plan a similar project →</a></div>
    </div>}
  </div>;
}
