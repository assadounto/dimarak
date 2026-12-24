"use client";

import { ArrowLeft,ArrowRight,Pause,Play,X } from "lucide-react";
import { memo, useCallback, useEffect, useState, useRef } from "react";
import { services, type Service } from "../lib/services";
import { offers, type Offer } from "../lib/pricing";
import { consoleUrl } from "../lib/content";
import { goals, scenarios, contact } from "../lib/content";

const phases=["I’m exploring an idea.","I have a prototype to improve.","I want to update an existing system."];
export function Planner() {
  const [stage,change]=useState("");
  const [index, select] = useState(0);
  const [project, , request] = goals[index];
  return (
    <section className="lab block" id="plan">
      <div className="wrap split">
        <div>
          <small>Plan your project</small>
          <h2>What would you like to do?</h2>
          <p>
            Choose a goal and a starting point. We’ll draft a short brief you can edit before sending it to Dimarak.
          </p>
          <a className="own-idea" href="/contact?project=Other%20project#brief">
            Describe my own idea →
          </a>
        </div>
        <div className="goal-card">
          <div className="goal-list">
            {goals.map(([, label], i) => (
              <button type="button" key={label} aria-pressed={i === index} onClick={() => select(i)}>
                {label}
              </button>
            ))}
          </div>
          <label className="planner-stage">Where are you starting?
            <select value={stage} onChange={e=>change(e.target.value)}>
              <option value="">Choose a starting point (optional)</option>
              {phases.map((s,i)=><option key={s} value={i}>{s}</option>)}
            </select>
          </label>
          <small>Your request</small>
          <p aria-live="polite">{stage&&phases[Number(stage)]+" "}{request}</p>
          <a className="pill" href={"/contact?project=" + project + "&goal=" + index + (stage?"&stage="+stage:"") + "#brief"}>
            Customize my request →
          </a>
        </div>
      </div>
    </section>
  );
}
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
export function Brief() {
  const [topic, setTopic] = useState("software");
  const [description, edit] = useState("");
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
    const signature = JSON.stringify(payload);
    if (description.trim().length<10) { report("Please add a few more details about your request.");return; }
    setPending(true); report("");
    try {
      if (signature!==retry.current.signature) retry.current={signature,id:crypto.randomUUID()};
      const response=await fetch(new URL("/api/enquiries",consoleUrl),{
        method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",
        body:JSON.stringify({...payload,id:retry.current.id}),signal:AbortSignal.timeout(18000)
      });
      if(response.status===429){report("Too many attempts. Please wait ten minutes or use the email link.");return;}
      if(response.status===400){report("Check your name, email address and message, then try again.");return;}
      if(!response.ok || (await response.json()).id!==retry.current.id) throw new Error();
      confirm(retry.current.id.slice(0,8));
      retry.current={signature:"",id:""};
      edit("");
    } catch { report("We couldn’t confirm receipt. Retry this message or email us directly."); }
    finally { setPending(false); }
  }
  useEffect(() => {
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
    <section className="wrap block split">
      <div>
        <small>Contact the team</small>
        <h2>What can we help with?</h2>
        <p>Tell us what you’re building or where you’re stuck. A short description of the goal, who it’s for and what you’ve tried will help us respond.</p>
        <div className="ask-path">
          <span>01</span><div><h3>Send your message</h3><p>Save the reference number that appears after submission.</p></div>
          <span>02</span><div><h3>Look out for our reply</h3><p>Our team reviews the details and follows up by email.</p></div>
        </div>
        <p>Prefer email? <a href={"mailto:"+contact}>{contact}</a></p>
      </div>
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
        <label>
          Enquiry type
          <select name="topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {Object.entries(topics).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Company (optional)
          <input name="company" maxLength={100} />
        </label>
        <label>
          Message
          <textarea
            required
            name="description"
            rows={5}
            minLength={10}
            maxLength={900}
            placeholder="We want to…"
            value={description}
            onChange={(e) => edit(e.target.value)}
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

const previewColumns = Array.from({ length: 5 }, (_, index) => {
  const lanes = Array.from({ length: index + 1 }, (): number[] => []);
  scenarios.forEach((_, i) => lanes[i % lanes.length].push(i));
  return lanes;
});

const Preview = memo(function Preview({i, open}: {i: number; open: (i: number) => void}) {
  const [name, title, , screen, steps, , , , image] = scenarios[i];
  return (
    <button
      type="button"
      className="sample-phone"
      data-case={i}
      tabIndex={-1}
      onClick={() => open(i)}
    >
      <img width="360" height="216" loading="lazy" decoding="async" src={"/assets/" + (image.endsWith(".jpg") ? image.replace(".jpg", "-preview.webp") : image)} alt="" />
      <span className="phone-body">
        <small>{name}</small>
        <b>{title}</b>
        <strong>{screen}</strong>
        {steps.map((step) => (
          <span key={step}>{step}</span>
        ))}
        <em>See how it works ↗</em>
      </span>
    </button>
  );
});

const PreviewWall = memo(function PreviewWall({open}: {open: (i: number) => void}) {
  const wall = useRef<HTMLDivElement>(null);
  const [columns, resize] = useState(0);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const el = wall.current!;
    let frame = 0;
    let mounted = 0;
    // Build one pair per frame before the wall enters view. A full track is
    // required before starting its seamless two-copy loop.
    const append = () => {
      mounted += 1;
      setCount(mounted);
      if (mounted < scenarios.length) frame = requestAnimationFrame(append);
    };
    const measure = () => resize(Number(getComputedStyle(el).getPropertyValue("--columns")) || 1);
    const sizes = new ResizeObserver(measure);
    const prepare = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      prepare.disconnect();
      measure();
      sizes.observe(el);
      frame = requestAnimationFrame(append);
    }, { rootMargin: "1500px 0px" });
    const visibility = new IntersectionObserver(([entry]) => {
      el.classList.toggle("visible", entry.isIntersecting);
    });
    prepare.observe(el);
    visibility.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      prepare.disconnect();
      visibility.disconnect();
      sizes.disconnect();
    };
  }, []);

  return <div ref={wall} className="phone-wall" aria-hidden="true">
    {previewColumns[columns - 1]?.map((ids, col) => {
      return <div className="phone-track" key={col}
        style={{ animationDuration: ids.length * 19 + "s", animationName: count < scenarios.length ? "none" : undefined }}>
        {ids.concat(ids).map((i, k) => i < count && <Preview key={k} i={i} open={open} />)}
      </div>;
    })}
  </div>;
});

export function Examples() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [paused, pause] = useState(false);
  const [opened, setOpened] = useState(false);
  const [active, setActive] = useState(0),
    [workflow, expand] = useState(false);
  const touch = useRef<Pick<Touch, "clientX" | "clientY"> | null>(null);
  useEffect(() => {
    const pref = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => pause(pref.matches);
    sync();
    pref.addEventListener("change", sync);
    return () => pref.removeEventListener("change", sync);
  }, []);
  const select = useCallback((index: number) => {
    expand(false);
    setActive((index + scenarios.length) % scenarios.length);
  }, []);
  const open = useCallback((i: number) => {
    select(i);
    setOpened(true);
  }, [select]);
  useEffect(() => {
    if (opened) dialog.current?.showModal();
  }, [opened]);
  useEffect(() => {
    if (dialog.current?.open)
      dialog.current
        .querySelector("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, opened]);
  const [name, title, solution, screen, steps, project, href, label, image] = scenarios[active];
  return (
    <section className={"project-wall" + (paused ? " paused" : "")} id="use-cases">
      <div className="wall-copy wrap">
        <div>
          <small>Example projects</small>
          <h2>How we can help</h2>
        </div>
        <p>
          From filling a cancelled appointment to catching a freezer fault, pick a project to see how it
          works.
        </p>
        <div className="wall-actions">
          <button className="pill" id="show-projects" onClick={() => open(0)}>
            View all projects
          </button>
          <button
            className="wall-motion"
            aria-label={paused ? "Play previews" : "Pause previews"}
            onClick={() => pause(!paused)}
          >
            {paused ? <Play size={17}/> : <Pause size={17}/>}
          </button>
        </div>
      </div>
      <PreviewWall open={open} />
      {opened && <dialog
        onClose={() => setOpened(false)}
        ref={dialog}
        className="examples"
        aria-label="Example projects"
        onCancel={(e) => {
          if (workflow) {
            e.preventDefault();
            expand(false);
          }
        }}
      >
        <button
          className="close-projects"
          aria-label="Close examples"
          onClick={() => dialog.current?.close()}
        >
          <X/>
        </button>
        <div className="case-layout">
          <div className="case-index">
            <small>Example projects</small>
            <h2>How we can help</h2>
            <div className="choices" aria-label="Choose an example" role="group">
              {scenarios.map(([name], i) => (
                <button
                  key={name}
                  type="button"
                  aria-controls="example"
                  aria-pressed={i === active}
                  onClick={() => select(i)}
                >
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  {name}
                  <i aria-hidden="true">↗</i>
                </button>
              ))}
            </div>
          </div>
          <div
            className="case-stage"
            onTouchStart={(e) => (touch.current = e.touches[0])}
            onTouchEnd={(e) => {
              const start = touch.current,
                end = e.changedTouches[0];
              if (!start) return;
              const dx = end.clientX - start.clientX;
              if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(end.clientY - start.clientY))
                select(active + (dx < 0 ? 1 : -1));
            }}
          >
            <div className="case-nav">
              <button aria-label="Previous example" onClick={() => select(active - 1)}>
                <ArrowLeft/>
              </button>
              <button aria-label="Next example" onClick={() => select(active + 1)}>
                <ArrowRight/>
              </button>
            </div>
            <div className="example" id="example">
              <img loading="lazy" src={"/assets/" + image} alt="" />
              <div className="case-content" inert={workflow}>
                <small>{name}</small>
                <h3>{title}</h3>
                <p>{solution}</p>
                <div className="case-links">
                  <a
                    className="pill"
                    href={"/contact?project=" + project + "&example=" + active + "#brief"}
                  >
                    Discuss a similar project
                  </a>
                  <a href={href}>{label} →</a>
                </div>
              </div>
              <button
                className="workflow"
                aria-expanded={workflow}
                aria-controls="steps"
                onClick={() => expand(!workflow)}
              >
                {workflow ? "Close workflow" : "View workflow"}
              </button>
              <div className="workflow-panel" id="steps" hidden={!workflow}>
                <small>Sample activity</small>
                <h3>{screen}</h3>
                <ol>
                  {steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </div>
      </dialog>}
    </section>
  );
}
