"use client";

import { useRef, useState } from "react";
import { SearchX, ArrowUpRight, Check, Copy, GitBranch, Mail, Search, Server, Terminal } from "lucide-react";
import { consoleUrl } from "../lib/content";
import { requests } from "../lib/requests";

import { results, paths, help } from "../../../../packages/config/public/guides";

function ApiReference() {
  const [language, select] = useState<keyof typeof requests>("cURL");
  const [response, preview] = useState(0);
  const [notice, report] = useState("");
  const code = useRef<HTMLElement>(null);
  const [status, message, hint] = results[response];
  async function copy() {
    try {
      await navigator.clipboard.writeText(requests[language]);
      report("Copied");
    } catch {
      if (code.current) window.getSelection()?.selectAllChildren(code.current);
      report("Select and copy the code manually");
    }
  }
  return <section id="email-api" className="wrap block dev-api">
    <div>
      <small>API reference</small>
      <h2>Send one email</h2>
      <p>Choose a language and copy the request into your backend. This page only shows examples. Running the code with valid settings sends a real email.</p>
      <dl>
        <dt>Authorization</dt><dd>Set <code>EMAILPAD_API_KEY</code> in your server environment. Send it as a Bearer token.</dd>
        <dt>Message body</dt><dd>Replace <code>from</code> with a verified sender and <code>to</code> with one test recipient you control. Include a subject and either text or HTML.</dd>
        <dt>Idempotency-Key · optional</dt><dd>Choose a unique value per message, up to 128 characters. Retry the same payload with the same key and API credential.</dd>
      </dl>
    </div>
    <div className="dev-console">
      <div className="dev-endpoint"><Terminal size={20}/><b>POST</b> /v1/emails</div>
      <div className="dev-controls" role="group" aria-label="Request language">
        {(Object.keys(requests) as (keyof typeof requests)[]).map(name=>
          <button key={name} aria-pressed={language===name} onClick={()=>{select(name);report("")}}>{name}</button>)}
        <button className="dev-copy" onClick={copy} aria-label="Copy request">{notice==="Copied"?<Check size={16}/>:<Copy size={16}/>} Copy</button>
      </div>
      <span role="status" className="dev-notice">{notice}</span>
      <pre key={language} tabIndex={0} aria-label={language+" request"}><code ref={code}>{requests[language]}</code></pre>
      <div className="dev-output">
        <strong>Sample response</strong>
        <div className="dev-controls" role="group" aria-label="HTTP status">
          {results.map(([number],i)=><button key={number} aria-pressed={response===i} onClick={()=>preview(i)}>{number}</button>)}
        </div>
        <div aria-live="polite">
          <pre>{JSON.stringify(status==="202" ? {id:"example-id",ses_id:"example-provider-id",status:"accepted"} : {error:message},null,2)}</pre>
          <p>{hint}</p>
        </div>
      </div>
    </div>
  </section>;
}

function Deployment() {
  const [path, setPath] = useState(0);
  const [done, mark] = useState<string[]>([]);
  const steps = paths[path][1];
  const count = steps.filter(([name])=>done.includes(name)).length;
  return <section className="mist block" id="guide-vpspad">
    <div className="wrap dev-grid">
      <div>
        <small><Server/> VPS Launchpad</small>
        <h2>Plan your deployment</h2>
        <p>Bring a VPS you manage. Pick a starting point and tick off each step as you go. This checklist resets on reload and never changes your server.</p>
        <div className="dev-paths" role="group" aria-label="Deployment path">
          {paths.map(([name],i)=><button key={name} aria-pressed={path===i} onClick={()=>setPath(i)}>{name}</button>)}
        </div>
        <a className="pill" href={consoleUrl+"?open=vpspad"}>Open VPS Launchpad <ArrowUpRight size={17}/></a>
      </div>
      <div className="dev-check">
        <div role="status"><GitBranch size={19}/>{count} of {steps.length} complete</div>
        <progress max={steps.length} value={count} aria-label="Completed steps"/>
        {steps.map(([name,body])=><label key={name}><input type="checkbox" checked={done.includes(name)}
          onChange={e=>mark(e.target.checked?[...done,name]:done.filter(x=>x!==name))}/>
          <span><strong>{name}</strong>{body}</span></label>)}
      </div>
    </div>
  </section>;
}

function Troubleshooting() {
  const [query, search] = useState("");
  const matches = help.filter(parts=>parts.join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="wrap block dev-grid" id="help">
    <div>
      <small>Developer support</small><h2>Troubleshooting</h2>
      <p>Search by product, symptom or keyword. For email status codes, see the <a href="#email-api">API reference</a>.</p>
      <label className="dev-search"><Search size={20}/><input type="search" value={query} onChange={e=>search(e.target.value)} aria-label="Search troubleshooting" placeholder="Try DNS, GitHub or health"/></label>
      <p><a href="/contact#brief">Contact Dimarak</a> with the error and approximate time. Leave out credentials and customer data.</p>
    </div>
    <div>
      <div role="status">{matches.length ? matches.length+" matching "+(matches.length===1?"guide":"guides") : "No matches. Try a shorter keyword."}</div>
      {!matches.length&&<div className="study-message"><SearchX/><h3>Try another search</h3><p>Search by product or a keyword like DNS.</p><button onClick={()=>search("")}>Show all guides</button></div>}
      {matches.map(([product,title,body])=><details key={title}><summary>{title}</summary><p><b>{product}</b> · {body}</p></details>)}
    </div>
  </section>;
}

export function DeveloperPortal() {
  return <div className="dev-portal">
    <section id="guide-emailpad" className="wrap block">
      <small><Mail/> EmailPad</small><h2>From domain to first receipt</h2>
      <div className="steps">
        <article><small>01</small><h3>Verify your sender</h3><p>Add your sending domain in EmailPad. Publish the requested DNS records and check verification.</p></article>
        <article><small>02</small><h3>Connect your backend</h3><p>Create a workspace API key and store it on your server. Use the <a href="#email-api">request examples</a> below with a verified test recipient.</p></article>
        <article><small>03</small><h3>Trace the message</h3><p>Keep the returned ID. Check Activity for delivery or bounce events before retrying a missing message.</p></article>
      </div>
      <a className="pill" href={consoleUrl+"?open=emailpad"}>Open EmailPad <ArrowUpRight size={17}/></a>
    </section>
    <ApiReference/><Deployment/><Troubleshooting/>
  </div>;
}
