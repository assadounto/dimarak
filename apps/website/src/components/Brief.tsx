"use client";

import { useEffect, useRef, useState } from "react";
import { services, type Service } from "../lib/services";
import { offers, type Offer } from "../lib/pricing";
import { consoleUrl, goals, phases, scenarios, contact } from "../lib/content";

const topics = {
  email:offers.email.topic, vps:offers.vps.topic, custom:offers.custom.topic, hardware:offers.hardware.topic, enterprise:offers.enterprise.topic,
  support: "Product support",
  partnership: "Partnerships",
  software: "Custom software",
  ai: "AI and workflow automation",
  scale: "Scaling business systems",
  electronics: "Electronics",
  automation: "Equipment automation",
  "Connected system": "Connected system",
  "Other project": "Other project",
};
type Plan = {
  account?:string; topic:string; description:string; onMessage:(value:string)=>void;
  onSent:(reference:string)=>void; onPending:(value:boolean)=>void;
};
export function Brief({plan}:{plan?:Plan} = {}) {
  const [topic, setTopic] = useState(plan?.topic ?? "software");
  const [message, edit] = useState("");
  const description = plan?.description ?? message;
  const [pending, setPending] = useState(false);
  const [error, report] = useState("");
  const [reference, confirm] = useState("");
  const retry = useRef({signature:"",id:""});
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = new FormData(e.currentTarget);
    const payload = {
      name:form.get("name"),email:form.get("email"),company:form.get("company"),website:form.get("website"),
      topic:topics[topic as keyof typeof topics],description,
    };
    const signature = JSON.stringify([plan?.account,payload]);
    if (description.trim().length<10) { report("Please add a few more details about your request.");return; }
    setPending(true); plan?.onPending(true); report("");
    try {
      if (signature!==retry.current.signature) retry.current={signature,id:crypto.randomUUID()};
      const response=await fetch(new URL(plan?.account?"/api/planner":"/api/enquiries",consoleUrl),{
        method:"POST",headers:{"Content-Type":"application/json"},credentials:plan?.account?"include":"omit",
        body:JSON.stringify({...payload,id:retry.current.id,account:plan?.account,action:plan?.account?"send":undefined}),signal:AbortSignal.timeout(18000)
      });
      if(plan?.account && [401,409].includes(response.status)){report("Reconnect to the same Dimarak account before sending.");return;}
      if(response.status===429){report("Too many attempts. Please wait ten minutes or use the email link.");return;}
      if(response.status===400){report("Check your name, email address and message, then try again.");return;}
      if(!response.ok || (await response.json()).id!==retry.current.id) throw new Error();
      confirm(retry.current.id.slice(0,8));
      plan?.onSent(retry.current.id.slice(0,8));
      retry.current={signature:"",id:""};
      edit("");
    } catch { report("We couldn’t confirm receipt. Retry this message or email us directly."); }
    finally { setPending(false); plan?.onPending(false); }
  }
  useEffect(() => {
    if (plan) return;
    const params = new URLSearchParams(location.search),
      project = params.get("project");
    if (project && Object.hasOwn(topics, project)) setTopic(project);
    if(project && Object.hasOwn(offers,project)) edit(offers[project as Offer].brief);
    const service = params.get("service");
    const selected = params.get("case");
    if (service && Object.hasOwn(services, service) && selected && /^[0-2]$/.test(selected)) {
      const area = services[service as Service];
      setTopic(area.topic);
      edit(area.examples[Number(selected)][7]);
    } else if (params.has("goal")) edit([params.has("stage")?phases[Number(params.get("stage"))]:"",goals[Number(params.get("goal"))]?.[2]].filter(Boolean).join(" "));
    else if (params.has("example")) edit(scenarios[Number(params.get("example"))]?.[9] ?? "");
  }, []);
  return (
    <section className={plan ? "plan-form" : "wrap block split"}>
      {!plan && <div>
        <small>Contact the team</small>
        <h2>What can we help with?</h2>
        <p>Tell us what you’re building or where you’re stuck. A short description of the goal, who it’s for and what you’ve tried will help us respond.</p>
        <div className="ask-path">
          <span>01</span><div><h3>Send your message</h3><p>Save the reference number that appears after submission.</p></div>
          <span>02</span><div><h3>Look out for our reply</h3><p>Our team reviews the details and follows up by email.</p></div>
        </div>
        <p>Prefer email? <a href={"mailto:"+contact}>{contact}</a></p>
      </div>}
      {reference ? <div className="brief ask-done" role="status" id="brief">
        <small>Received · #{reference}</small><h3>Thanks for getting in touch.</h3>
        <p>Your message is in our inbox. Include this reference if you contact us about it again.</p>
        <button className="pill" onClick={()=>confirm("")}>Send another enquiry</button>
      </div> : <form id="brief" className="brief" method="post" onSubmit={send}>
        <fieldset disabled={pending}>
        <label hidden aria-hidden="true">Website<input name="website" autoComplete="off" tabIndex={-1}/></label>
        <div className="ask-row">
          <label>Your name<input name="name" required maxLength={100} autoComplete="name"/></label>
          <label>Reply email<input name="email" type="email" required maxLength={254} autoComplete="email"/></label>
        </div>
        {!plan && <label>
          Enquiry type
          <select name="topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {Object.entries(topics).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>}
        <label>
          Company (optional)
          <input name="company" maxLength={100} />
        </label>
        <label>
          Message
          <textarea
            required
            name="description"
            rows={plan ? 9 : 5}
            minLength={10}
            maxLength={900}
            placeholder="We want to…"
            value={description}
            onChange={(e) => plan ? plan.onMessage(e.target.value) : edit(e.target.value)}
          />
        </label>
        <p className="ask-privacy">Dimarak Limited Company stores your details so our team can review and reply. Leave out passwords, API keys and confidential data. See our <a href="/privacy#contact" target="_blank" rel="noopener">privacy policy (opens in a new tab)</a> for access and correction rights.</p>
        {error&&<p className="ask-error" role="alert">{error}</p>}
        <button className="pill" type="submit">{pending?"Sending…":"Send enquiry →"}</button>
        </fieldset>
      </form>}
    </section>
  );
}
