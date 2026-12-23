"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronDown, Check, PencilLine } from "lucide-react";
import { DeviceSignal } from "./Signals";
import { Site } from "./Site";
import { services, serviceKeys, type Service } from "../lib/services";

export function ServicePage({ slug }: { slug: Service }) {
  const service = services[slug];
  const [index, choose] = useState(0);
  const [label, title, image, first, second, third, description, request] = service.examples[index];
  const brief = "/contact?project=" + encodeURIComponent(service.topic);
  const example = brief + "&service=" + slug + "&case=" + index + "#brief";
  return <Site path="/services" cover={false}>
    <div className="sv-page">
      <div className="pd-sky">
        <div className="wrap pd-lead">
          <div>
            <a href="/services" className="pd-name"><ArrowLeft size={18}/>{service.name}</a>
            <h1>{service.headline} <span>{service.accent}
              <svg viewBox="0 0 220 18" aria-hidden="true"><path d="M5 14 Q115 -3 215 9 Q150 7 70 15" fill="none" stroke="#ffdf52" strokeWidth="5" strokeLinecap="round"/></svg>
            </span></h1>
            <p>{service.description}</p>
            <div className="pd-actions">
              <a className="pill" href={brief+"#brief"}>Start a project <ArrowUpRight size={18}/></a>
              <a href="#examples">See examples <ChevronDown size={17}/></a>
            </div>
          </div>
          <div className="sv-orbit">
            <svg viewBox="0 0 400 360" aria-hidden="true">
              <ellipse cx="200" cy="180" rx="178" ry="148" transform="rotate(-25 200 180)" stroke="white" strokeOpacity=".65" strokeDasharray="5 7" fill="none"/>
              <path d="M313 65l9-28m5 35 24-24m-12 40 29-10M52 269l-13 9 14 3 5 15 4-16 14-7-15-4-5-15z" stroke="#ffe363" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
            </svg>
            <div className={"service-art art-"+service.art} aria-hidden="true"/>
            {service.tags.map(tag=><span key={tag}><Check size={16}/>{tag}</span>)}
          </div>
        </div>
      </div>
      <section className="wrap block sv-examples" id="examples">
        <small>Example projects</small>
        <h2>What could this look like?</h2>
        <div className="sv-switch" role="group" aria-label="Project examples">
          {service.examples.map(([name],i)=><button key={name} aria-pressed={index===i} onClick={()=>choose(i)}>{name}</button>)}
        </div>
        <div className="sv-case" aria-live="polite" aria-atomic="true">
          <img key={image} loading="lazy" src={"/assets/"+image+".jpg"} alt=""/>
          <div>
            <h3>{title}</h3>
            <p>{description}</p>
            <ol>{[first,second,third].map(step=><li key={step}>{step}</li>)}</ol>
            <a href="#enquire">Plan a similar project <ArrowRight size={18}/></a>
          </div>
        </div>
      </section>
      {(slug==="connected"||slug==="electronics")&&<DeviceSignal water={slug==="connected"}/>}
      <section className="mist block" id="workflow">
        <div className="wrap">
          <small>How we work</small><h2>From idea to handover</h2>
          <div className="steps">{service.steps.map(([name,body],i)=>
            <article key={name}><small>0{i+1}</small><h3>{name}</h3><p>{body}</p></article>)}</div>
        </div>
      </section>
      <section className="wrap block split" id="enquire">
        <div><small>Starting a conversation</small><h2>Tell us about your project</h2>
          <p>{service.prompt}</p>
          <details><summary>{service.question}</summary><p>{service.answer}</p></details>
        </div>
        <div className="sv-note">
          <a href="#examples"><PencilLine size={18}/>{label} · Change example</a>
          <blockquote>{request}</blockquote>
          <a className="pill" href={example}>Edit this brief <ArrowUpRight size={18}/></a>
          <p>You can change the wording before sending your enquiry.</p>
        </div>
      </section>
      <div className="wrap sv-more">
        <small>Other services</small>
        {serviceKeys.filter(key=>key!==slug).map(key=><a href={"/services/"+key} key={key}>{services[key].name} <ArrowRight size={16}/></a>)}
      </div>
    </div>
  </Site>;
}
