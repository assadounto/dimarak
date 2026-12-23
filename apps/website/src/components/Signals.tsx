"use client";

import { ArrowRight, ArrowUpRight, RotateCcw } from "lucide-react";
import { type Service, services } from "../lib/services";
import { useState } from "react";
import { Activity, BatteryMedium, Bell, Check, CircleCheck, CircleAlert, Cloud, Cpu, Droplets, GitBranch, Globe, Inbox, Mail, Package, Radio, Send, Server, Thermometer, WifiOff } from "lucide-react";

export function ServiceTile({id}:{id:Service}) {
  const [example,choose]=useState(-1);
  const service=services[id];
  return <div className="sv-card" id={"area-"+service.anchor}>
    <div className={"service-art art-"+service.art} aria-hidden="true"/>
    <div>
      <h3><a href={"/services/"+id}>{service.name} <ArrowUpRight size={18}/></a></h3>
      <div className="tile-note" aria-live="polite" aria-atomic="true">
        <p style={{visibility:example<0?"visible":"hidden"}}>{service.description}</p>
        {service.examples.map(([title,,,,,,body],i)=>
          <p key={title} style={{visibility:example===i?"visible":"hidden"}}><b>{title} · </b>{body}</p>)}
      </div>
      <button type="button" onClick={()=>choose(example===2?-1:example+1)}>
        {example<0?"See examples":example===2?"Overview":"Next example"}
        {example===2?<RotateCcw size={16}/>:<ArrowRight size={16}/>}
      </button>
    </div>
  </div>;
}

export function Dashboard({email=false}:{email?:boolean}) {
  const Mark=email?Mail:Server;
  const points="M0 72 22 69 39 53 55 58 77 47 95 49 123 25 140 37 158 26 183 32 210 15 230 19 256 6";
  return <div className={"signal-dash "+(email?"sky-mail":"sky-vps")} aria-hidden="true">
    <div className="dash-top"><Mark/>{email?"EmailPad":"VPS Launchpad"}<span>Sample workspace</span><i/></div>
    <div className="dash-content">
      <div className="dash-title">{email?"Delivery overview":"Production"}<span><CircleCheck/>{email?"Verified":"Healthy"}</span></div>
      <div className="dash-panels">
        <div><span>{email?"Emails delivered":"Requests"}</span><b>{email?"1,562":"12,480"}</b>
          <svg className="signal-chart" viewBox="0 0 256 84" preserveAspectRatio="none">
            {[18,48,78].map(y=><path key={y} d={"M0 "+y+"h256"} stroke="currentColor" strokeOpacity=".15" strokeDasharray="4 4"/>)}
            {email ? [40,55,37,63,48,72,60,52,67,80,59,68,83].map((height,i)=>
              <rect key={i} x={i*20} y={84-height} width="14" height={height} rx="4" fill="currentColor" opacity={i%2?".55":"1"} style={{animationDelay:i*55+"ms"}}/>)
              : <><path d={points+" V84 H0Z"} fill="currentColor" opacity=".11"/><path className="trace" pathLength="1" d={points} stroke="currentColor" strokeWidth="3" strokeLinejoin="round" fill="none"/></>}
          </svg>
        </div>
        <div><span>{email?"Delivery rate":"Build progress"}</span>
          <div className="dash-ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeOpacity=".14" strokeWidth="9"/>
            <circle className="trace" cx="50" cy="50" r="42" pathLength="1" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" strokeDasharray={email?"0.986 1":"1 1"}/></svg>
            <strong>{email?"98.6%":"100%"}</strong></div>
        </div>
      </div>
      <div className="dash-log">{email?<Send/>:<GitBranch/>}{email?"Receipt #1042":"studio/booking · main"}<span><Check/>{email?"Delivered":"Deployed"}</span></div>
    </div>
  </div>;
}

const emailRoute = [[Globe,"Domain"],[Send,"Send"],[Inbox,"Delivery"]] as const;
const serverRoute = [[GitBranch,"Source"],[Package,"Build"],[Activity,"Health"]] as const;
export function RouteSteps({email,step,show}:{email:boolean;step:number;show:(step:number)=>void}) {
  return <div className="route-steps" role="group" aria-label={email?"Email flow":"Release flow"}>
    {(email?emailRoute:serverRoute).map(([Icon,label],i)=>
      <button key={label} aria-pressed={step===i} className={step>=i?"reached":""} onClick={()=>show(i)}>
        <span><Icon/></span>{label}
      </button>)}
  </div>;
}

const readings=[
  ["Normal","Within range","The device records a sample and sends it to the dashboard."],
  ["Alert","Limit crossed","The controller flags the reading and the dashboard alerts the site team."],
  ["Offline","Connection lost","The device stores samples locally. The dashboard marks the last reading as stale."],
];
export function DeviceSignal({water}:{water:boolean}) {
  const [mode,setMode]=useState(0);
  const Sensor=water?Droplets:Thermometer;
  const Status=[CircleCheck,CircleAlert,WifiOff][mode];
  const readingsForDevice=water?["74%","14%","74%"]:["21°C","36°C","21°C"];
  return <section className="wrap signal-lab" aria-labelledby="signal-title">
    <div>
      <small>Interactive example</small>
      <h2 id="signal-title">{water?"Follow a tank reading":"Inside a temperature sensor"}</h2>
      <p>{water?"Try a low water level or take the connection offline. See what a site manager would see.":"Follow a sample from a sensor through the controller to a dashboard. Try a temperature spike or a network outage."}</p>
      <div className="sv-switch" role="group" aria-label="Simulate a sensor state">
        {readings.map(([name],i)=><button key={name} aria-pressed={mode===i} onClick={()=>setMode(i)}>{name}</button>)}
      </div>
    </div>
    <div className={"signal-board mode-"+mode}>
      <div className="board-top"><Radio/> {water?"Tank 01":"Sensor 01"}<span>Sample</span><BatteryMedium/></div>
      <div className="signal-wiring" key={mode} aria-hidden="true">
        <svg viewBox="0 0 360 110" preserveAspectRatio="none">
          <path d="M48 55H98L115 38H180 M180 72H245L262 55H312" fill="none" stroke="currentColor" opacity=".23" strokeWidth="3"/>
          <path className="trace" pathLength="1" d="M48 55H98L115 38H180" fill="none" stroke="currentColor" strokeWidth="3"/>
          {mode!==2&&<path className="trace" pathLength="1" d="M180 72H245L262 55H312" fill="none" stroke="currentColor" strokeWidth="3"/>}
        </svg>
        {[Sensor,Cpu,[Cloud,Bell,WifiOff][mode]].map((Icon,i)=><i key={i}><Icon/></i>)}
      </div>
      <div className="wire-labels"><span>Sensor</span><span>Controller</span><span>Dashboard</span></div>
      <div className="signal-result" aria-live="polite" aria-atomic="true">
        <div><Status/>{readings[mode][1]}<strong>{mode===2?"Last · ":""}{readingsForDevice[mode]}</strong></div>
        {readings.map(([,title,text],i)=><p key={title} style={{visibility:mode===i?"visible":"hidden"}}>{text}</p>)}
      </div>
    </div>
  </section>;
}
