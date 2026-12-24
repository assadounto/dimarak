"use client";

import { useEffect, useRef } from "react";

export function NavigationProgress() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = ref.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const key = "dimarak:navigation";
    let timer: number | undefined;
    let pending = false;

    function reset() {
      pending = false;
      clearTimeout(timer);
      bar.getAnimations().forEach(animation => animation.cancel());
      try { sessionStorage.removeItem(key); } catch { /* Storage may be disabled. */ }
    }

    function finish() {
      let progress = 0;
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) || "null");
        if (saved && Date.now() - saved.time < 30000) progress = saved.progress;
      } catch { /* Navigation works without storage. */ }
      reset();
      if (progress && !reduced.matches) {
        bar.animate([
          { transform: `scaleX(${progress})`, opacity: 1 },
          { transform: "scaleX(1)", opacity: 1, offset: 0.64 },
          { transform: "scaleX(1)", opacity: 0 },
        ], { duration: 360, easing: "ease-out" });
      }
    }

    function start(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin ||
          (url.pathname === location.pathname && url.search === location.search)) return;

      reset();
      pending = true;
      const scales = reduced.matches ? [0.45, 0.45] : [0.09, 0.55, 0.78, 0.93];
      bar.animate(scales.map((scale, i) => ({
        transform: `scaleX(${scale})`, opacity: 1,
        offset: reduced.matches ? i : [0, 0.06, 0.25, 1][i],
      })), { duration: 4800, easing: "ease-out", fill: "forwards" });
      timer = window.setTimeout(reset, 20000);
    }

    function save() {
      if (!pending) return;
      const progress = bar.getBoundingClientRect().width / window.innerWidth;
      try { sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), progress })); }
      catch { /* The next page will simply omit the finishing animation. */ }
    }

    finish();
    const restore = (event: PageTransitionEvent) => { if (event.persisted) finish(); };
    window.addEventListener("click", start);
    window.addEventListener("pagehide", save);
    window.addEventListener("pageshow", restore);
    window.addEventListener("keydown", cancel);
    function cancel(event: KeyboardEvent) { if (event.key === "Escape") reset(); }
    return () => {
      clearTimeout(timer);
      window.removeEventListener("click", start);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("keydown", cancel);
    };
  }, []);

  return <div ref={ref} className="navigation-progress" aria-hidden="true" />;
}
