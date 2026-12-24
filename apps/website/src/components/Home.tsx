"use client";

import {useState, type ReactNode} from "react";
import {ArrowRight, ArrowUpRight, Check, CirclePlay, Mail, Server, RotateCcw, MessageCircle, PencilRuler, Rocket, Terminal, GitBranch, Globe, Send, X} from "lucide-react";
import {RouteSteps} from "./Signals";
import {consoleUrl} from "../lib/content";

const mailSteps=[
  ["Verify your domain","DNS checks passed. Your app can send from orders@shop.example.","Domain verified"],
  ["Send a receipt","A customer places order #1042. Your checkout asks EmailPad to send a receipt.","Message accepted"],
  ["Check delivery","The customer’s mail server accepted the receipt. Find it in Activity.","Delivered"]
];
const deploySteps=[
  ["Choose a revision","Review the calendar update on the main branch of studio/booking.","Commit selected"],
  ["Build on your VPS","Launchpad builds the app on your server and starts the release.","Build complete"],
  ["Verify the release","The health check passed. The new calendar is ready at booking.example.","Healthy"]
];
export function ProductDemo({email=false,children}:{email?:boolean;children:ReactNode}){
 const [step,show]=useState(-1);
 const steps=email?mailSteps:deploySteps;
 const title=email?"EmailPad":"VPS Launchpad",Icon=email?Mail:Server;
 const url=email?"https://emailpad.dimarak.com/":"https://vps.dimarak.com/";
 return <article className={"tour "+(email?"delivery":"release")}>
   <div className="demo-window">
     <div className="frame" style={{visibility:step>=0?"hidden":"visible"}}>{children}</div>
     {step<0&&<a className="tour-link" href={url} aria-label={"Explore "+title}/>}
     {step>=0&&<div className="sample">
       <div className="sample-head"><Icon/>{title} <span>Sample · {step+1} / 3</span>
         <button aria-label={"Close "+title+" preview"} onClick={()=>show(-1)}><X size={19}/></button></div>
       <RouteSteps email={email} step={step} show={show}/>
       <div aria-live="polite" aria-atomic="true" className="sample-body">
         <strong>{steps[step][0]}</strong><p>{steps[step][1]}</p>
         <div key={step} className="sample-status"><Check size={16}/>{steps[step][2]}</div>
       </div>
       <div className="sample-track">{steps.map(([name],i)=><i key={name} className={i<=step?"done":""}/>)}</div>
     </div>}
   </div>
   <div className="tour-foot"><h2><a href={url}>{title} <ArrowUpRight size={18}/></a></h2>
     <button className="try-demo" aria-label={(step===-1?"Try demo":step===2?"Replay":"Next step")+" · "+title} onClick={()=>show((step+1)%3)}>
       {step<0?<CirclePlay/>:step===2?<RotateCcw/>:<ArrowRight/>}{step<0?"Try demo":step===2?"Replay":"Next step"}
     </button>
   </div>
   <p>{email?"Send receipts and password resets from your domain, then check what happened to each email.":"Deploy from GitHub, connect domains and manage databases on a virtual private server you own."}</p>
 </article>
}

const paths=[
 ["Businesses","Make daily work easier","Give customers a place to book appointments, pay for an order or track a repair. Your team can see each request in one place.","art-booking.svg","Explore our services","/services"],
 ["Startups","Test your idea with real users","Start with the smallest useful version of your product. Test an app, a circuit board or both before committing to a larger build.","bench.jpg","Plan a prototype","#plan"],
 ["Developers","Go from a commit to a live app","Deploy from GitHub to your own server, verify your domain and send the first welcome email from your app.","art-deploy.svg","Read the setup guides","/developers"],
 ["Enterprises","Connect systems across sites","Bring equipment readings and business records together. Give teams a shared view of stock levels, maintenance needs and changes across locations.","pump.jpg","Discuss an integration","/contact?project=Connected%20system#brief"]
];
export function Paths(){
 const [active,set]=useState(0);
 const [,title,copy,image,cta,href]=paths[active];
 return <section className="wrap block paths" id="who">
   <div className="intro-line"><div><small>Meet Dimarak</small><h2>What are you building?</h2></div>
   <p>Dimarak is a software and electronics team. We can build a custom system with you, or give your developers tools to run it themselves.</p></div>
   <div className="path-tabs" role="group" aria-label="Choose your team">{paths.map(([label],i)=>
    <button key={label} aria-pressed={i===active} onClick={()=>set(i)}>{label}</button>)}</div>
   <div className="path-scene">
    <img key={image} loading="lazy" src={"/assets/"+image} alt=""/>
    <div aria-live="polite"><h3>{title}</h3><p>{copy}</p><a href={href}>{cta}<ArrowRight size={19}/></a></div>
   </div>
 </section>
}

export function Process(){
 return <section className="wrap block roadmap" id="how">
   <small>Working together</small><h2>From a rough idea to a working system</h2>
   <div className="road-line">{[
     {Icon:MessageCircle,title:"Show us the problem",copy:"Walk us through a task, an existing system or a sketch. Together we decide what success looks like."},
     {Icon:PencilRuler,title:"Try a prototype",copy:"Test the key screens or hardware with the people who will use them. Their feedback shapes the build."},
     {Icon:Rocket,title:"Launch and hand over",copy:"We test the finished system, help your team get started and agree on the support you need after launch."}
   ].map(({Icon,title,copy},i)=><div key={title}><div className="road-icon"><Icon/><span>0{i+1}</span></div><h3>{title}</h3><p>{copy}</p></div>)}</div>
   <a href="/services#process">See our full process <ArrowRight size={18}/></a>
 </section>
}

export function DeveloperLinks(){
 return <section id="build" className="dev-band"><div className="wrap split">
  <div><small>For developers</small><h2>Your first release</h2>
  <p>Start with one Dimarak account. Open a workspace, choose a product and follow a guide for your next task.</p>
  <a href={consoleUrl} className="pill">Open Console ↗</a></div>
  <div className="guide-list">{[
   {Icon:GitBranch,text:"Deploy a GitHub repository",url:"/developers#guide-vpspad"},
   {Icon:Globe,text:"Verify a sending domain",url:"/developers#guide-emailpad"},
   {Icon:Send,text:"Send transactional email",url:"https://emailpad.dimarak.com/"},
   {Icon:Terminal,text:"Troubleshoot a deployment",url:"/developers#help"}
  ].map(({Icon,text,url})=><a key={text} href={url}><Icon/>{text}<ArrowUpRight/></a>)}</div>
 </div></section>
}

export function ServiceCards({children}:{children:ReactNode}){
 const [expanded,toggle]=useState(true);
 return <>
   <button className="service-toggle" aria-controls="expertise-list" aria-expanded={expanded} onClick={()=>toggle(!expanded)}>{expanded?"Hide examples −":"Show examples +"}</button>
   <div id="expertise-list" className={"service-cards"+(expanded?" with-examples":"")}>{children}</div>
 </>
}
