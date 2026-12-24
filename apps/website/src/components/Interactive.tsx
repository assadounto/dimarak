"use client";

import { ArrowLeft,ArrowRight,Pause,Play,X } from "lucide-react";
import { memo, useCallback, useEffect, useState, useRef } from "react";
import { scenarios } from "../lib/content";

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
