import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronsLeft, X } from "lucide-react";

type Props = {
  label: string;
  brand: ReactNode;
  mobile: boolean;
  close: () => void;
  onFold?: () => void;
  children: ReactNode;
};

export function Sidebar({label, brand, mobile, close, onFold, children}: Props) {
  const [compact, setCompact] = useState(false);
  const rail = useRef<HTMLElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  const onClose = useRef(close);
  useEffect(() => { onClose.current = close; }, [close]);

  useEffect(() => {
    if (!mobile || !rail.current) return;
    const desktop = matchMedia("(min-width: 961px)");
    const resize = () => { if (desktop.matches) onClose.current(); };
    desktop.addEventListener("change", resize);
    const shell = rail.current.parentElement!;
    const trigger = shell.querySelector<HTMLElement>(".mobile-menu");
    const background = shell.querySelectorAll<HTMLElement>(":scope > .topbar, :scope > .main");
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    background.forEach(node => { node.inert = true; });
    dismiss.current?.focus({preventScroll:true});
    return () => {
      desktop.removeEventListener("change", resize);
      document.body.style.overflow = overflow;
      background.forEach(node => { node.inert = false; });
      if (!document.querySelector("dialog[open]")) trigger?.focus({preventScroll:true});
    };
  }, [mobile]);

  return <>
    {mobile && <button className="nav-shade" tabIndex={-1} aria-label="Dismiss navigation" onClick={close}/>}
    <aside ref={rail} id="workspace-rail" aria-label={label}
      role={mobile ? "dialog" : undefined} aria-modal={mobile || undefined}
      className={"sidebar"+(compact?" compact":"")+(mobile?" sidebar-open":"")}
      onKeyDown={e=>{
        if(!mobile) return;
        if(e.key==="Escape"){ close(); return; }
        if(e.key!=="Tab") return;
        const items=Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a[href],button:not(:disabled)"))
          .filter(node=>node.getClientRects().length && node.tabIndex>=0);
        const first=items[0], last=items[items.length-1];
        if(e.shiftKey && e.target===first){ e.preventDefault(); last?.focus(); }
        if(!e.shiftKey && e.target===last){ e.preventDefault(); first?.focus(); }
      }}>
      <div className="rail-brand">
        {brand}
        <button className="fold" type="button" aria-label={compact?"Expand sidebar":"Collapse sidebar"}
          onClick={()=>{ setCompact(!compact); onFold?.(); }}>
          <ChevronsLeft size={17}/>
        </button>
        <button ref={dismiss} className="rail-dismiss" type="button" aria-label="Close menu" onClick={close}>
          <X size={20}/>
        </button>
      </div>
      {children}
    </aside>
  </>;
}

export function RailProfile({name, detail, children}:{name:string; detail:string; children?:ReactNode}) {
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase();
  return <div className="rail-profile" title={name+" · "+detail}>
    <span aria-hidden="true">{initials}</span>
    <div><strong>{name}</strong><small>{detail}</small></div>
    {children}
  </div>;
}
