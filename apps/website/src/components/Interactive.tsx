"use client";

import { useEffect, useState, useRef } from "react";
import { services, type Service } from "../lib/services";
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
            Choose a goal and a starting point. We’ll draft a short brief you can edit before opening your email app.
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
  useEffect(() => {
    const params = new URLSearchParams(location.search),
      project = params.get("project");
    if (project && Object.hasOwn(topics, project)) setTopic(project);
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
        <small>Project enquiries</small>
        <h2>What are you working on?</h2>
        <p>
          A short description is enough to start. Include who will use the product, what needs to change
          and any existing equipment or software.
        </p>
        <p>
          This opens a draft in your email app for you to review and send to{" "}
          <a href={"mailto:" + contact}>{contact}</a>. Leave out passwords, private keys and confidential
          data.
        </p>
      </div>
      <form
        id="brief"
        className="brief"
        onSubmit={(e) => {
          e.preventDefault();
          const company = new FormData(e.currentTarget).get("company");
          location.href =
            "mailto:" +
            contact +
            "?subject=" +
            encodeURIComponent(topics[topic as keyof typeof topics] + " enquiry") +
            "&body=" +
            encodeURIComponent([company, description].filter(Boolean).join("\n\n"));
        }}
      >
        <label>
          Project type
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
          Project description
          <textarea
            required
            name="description"
            rows={5}
            maxLength={900}
            placeholder="We want to…"
            value={description}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        <button className="pill">Create email draft ↗</button>
      </form>
    </section>
  );
}

export function Examples() {
  const wall = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [paused, pause] = useState(false),
    [columns, resize] = useState(3);
  const [active, setActive] = useState(0),
    [workflow, expand] = useState(false);
  const touch = useRef<Pick<Touch, "clientX" | "clientY"> | null>(null);
  useEffect(() => {
    const pref = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => pause(pref.matches);
    sync();
    pref.addEventListener("change", sync);
    const el = wall.current!;
    const observer = new ResizeObserver(() =>
      resize(Number(getComputedStyle(el).getPropertyValue("--columns")) || 1),
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      pref.removeEventListener("change", sync);
    };
  }, []);
  function select(index: number) {
    expand(false);
    setActive((index + scenarios.length) % scenarios.length);
  }
  function open(i: number) {
    select(i);
    dialog.current?.showModal();
  }
  useEffect(() => {
    if (dialog.current?.open)
      dialog.current
        .querySelector("[aria-pressed=true]")
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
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
            {paused ? "▶" : "Ⅱ"}
          </button>
        </div>
      </div>
      <div ref={wall} className="phone-wall" aria-hidden="true">
        {Array.from({ length: columns }, (_, col) => {
          const ids = scenarios.map((_, i) => i).filter((i) => i % columns === col);
          return (
            <div className="phone-track" key={col} style={{ animationDuration: ids.length * 19 + "s" }}>
              {ids.concat(ids).map((i, k) => {
                const [name, title, , screen, steps, , , , image] = scenarios[i];
                return (
                  <button
                    type="button"
                    key={k}
                    className="sample-phone"
                    data-case={i}
                    tabIndex={-1}
                    onClick={() => open(i)}
                  >
                    <img loading="lazy" src={"/assets/" + image + ".jpg"} alt="" />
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
              })}
            </div>
          );
        })}
      </div>
      <dialog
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
          ×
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
                ←
              </button>
              <button aria-label="Next example" onClick={() => select(active + 1)}>
                →
              </button>
            </div>
            <div className="example" id="example">
              <img src={"/assets/" + image + ".jpg"} alt="" />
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
      </dialog>
    </section>
  );
}
