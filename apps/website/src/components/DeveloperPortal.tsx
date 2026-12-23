"use client";

import { useRef, useState } from "react";
import { SearchX, ArrowUpRight, Check, Copy, GitBranch, Mail, Search, Server, Terminal } from "lucide-react";
import { consoleUrl } from "../lib/content";
import { requests } from "../lib/requests";

const results = [
  ["202", "Accepted", "EmailPad submitted the message. Save its ID and check Activity for delivery events. Acceptance doesn’t confirm inbox placement."],
  ["400", "Provide text or HTML content", "Include a non-empty text or html string. Check that from and to each contain one address and subject is a single line."],
  ["401", "Valid API key required", "Check that the backend loaded EMAILPAD_API_KEY and sent it as a Bearer token. Never paste it into a support request."],
  ["403", "Sender email address or domain must be verified", "Verify the address or its domain in the same workspace as the API key. If the error mentions workspace access, check that EmailPad is enabled."],
  ["409", "Idempotency key already used for a different message", "Only reuse the same key for the same message. If the error mentions suppression, investigate the bounce or complaint before sending again."],
  ["429", "Hourly sending limit reached", "Pause the queue. Check whether the hourly, workspace daily or account daily limit was reached before resuming."],
  ["502", "Email submission unknown. Check the message history before retrying.", "Look up the message first. A timeout can leave the outcome unknown. Avoid sending a duplicate with a fresh key."],
];
const paths = [
  ["New GitHub project", [
    ["Connect your VPS", "Add your server in VPS Launchpad. Review the agent installation and wait for the server to appear online."],
    ["Choose the source", "Give the GitHub App access to the repository. Create a project, select that server and choose the repository and branch."],
    ["Match the app settings", "For a monorepo, set the app’s root directory. Check the build settings, environment variables and internal port against your start command."],
    ["Deploy and verify", "Review the commit, start the deployment and follow the build logs. Check the health result and open the app to test a real user flow."],
  ]],
  ["Imported CLI stack", [
    ["Find the running stack", "Open the connected server, refresh its services and import the supported Launchpad stack. Check the service names against the running project."],
    ["Check eligibility", "Select a healthy app service with a supported local build and no mounted data. Keep databases and persistent volumes separate. Verify your backups first."],
    ["Link the repository", "Confirm the original repository and branch. For private code, request project or workspace authorization from someone with GitHub access."],
    ["Compare before releasing", "Use Check commits to compare the running revision with the latest one. Review any migrations before deploying the selected service, then verify its logs and health."],
  ]],
] as const;
const help = [
  ["EmailPad", "My DNS records are still pending", "Compare each record name, type and value with the entries in EmailPad. Some providers add the domain automatically. Check for a repeated suffix, then retry verification after DNS updates."],
  ["EmailPad", "The API returned 202 but the email hasn’t arrived", "Search Activity for the message ID. Check the recipient address, bounce events and suppressions. If delivered, ask the recipient to check their spam folder."],
  ["EmailPad", "Can I send to an unverified recipient?", "In the SES sandbox, use a verified recipient or the mailbox simulator. Sending to other addresses requires production access in the sending region."],
  ["EmailPad", "Can I keep my existing inbox?", "Keep the existing MX records for incoming mail. Add the sending records shown for your domain without replacing your inbox routing."],
  ["Launchpad", "A GitHub repository is missing", "Check the account filter, GitHub App installation and selected repositories. An organization may require approval. Refresh the repository list after access changes."],
  ["Launchpad", "My build fails in a monorepo", "Find the first failing command in the logs. Check the root directory, package manager, lockfile and build script. Confirm required build variables are present."],
  ["Launchpad", "The health check failed", "Compare the internal port with the app’s listening port. Check that the app listens on the container network and that the health path responds without signing in."],
  ["Launchpad", "A custom domain is pending", "Compare the DNS targets with the project’s domain settings. Check for conflicting address records and confirm the app responds internally before retrying verification."],
  ["Launchpad", "An imported service cannot deploy", "Refresh server services and check eligibility. Confirm the project has repository access and the selected application has a supported build and no mounted data."],
];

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
