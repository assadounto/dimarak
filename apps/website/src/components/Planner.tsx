"use client";

import { useState } from "react";
import { goals, phases } from "../lib/content";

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
