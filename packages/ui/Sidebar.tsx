import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronsLeft, X, Star, Clock3, ChevronDown } from "lucide-react";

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
  useEffect(()=>{
    try { setCompact(localStorage.getItem("dimarak.rail.compact")==="yes"); } catch {}
  },[]);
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
          onClick={()=>{ setCompact(!compact); onFold?.();
            try {localStorage.setItem("dimarak.rail.compact",compact?"no":"yes")} catch {} }}>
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

type SavedPages = { pinned: string[]; recent: string[] };
function readPages(key:string):SavedPages {
  try {
    const value=JSON.parse(localStorage.getItem(key)||"null");
    if(Array.isArray(value?.pinned)&&Array.isArray(value?.recent))
      return {pinned:value.pinned.filter((id:unknown)=>typeof id==="string"),recent:value.recent.filter((id:unknown)=>typeof id==="string")};
  } catch {}
  return {pinned:[],recent:[]};
}

// Only store fixed navigation keys. Never persist project URLs, searches or workspace content.
export function PageShortcuts({product,page,links,navigate}:{
  product:string; page:string; links:[string,string][]; navigate:(id:string)=>void;
}){
  const key="dimarak.shortcuts."+product;
  const [saved,set]=useState<SavedPages>({pinned:[],recent:[]});
  const [expanded,show]=useState(false);
  const active=links.find(([id])=>id===page);
  const valid=!!active;
  function save(next:SavedPages){
    set(next);
    try {localStorage.setItem(key,JSON.stringify(next))} catch {}
  }
  useEffect(()=>{
    if(!valid)return;
    const current=readPages(key);
    save({...current,recent:[page,...current.recent.filter(id=>id!==page)].slice(0,5)});
  },[key,page,valid]);
  if(!active||links.length<2)return null;
  const pinned=saved.pinned.includes(page);
  const recent=saved.recent.filter(id=>id!==page&&!saved.pinned.includes(id)).slice(0,3);
  const label=(pinned?"Unpin ":"Pin ")+active[1];
  return <div className="page-shortcuts">
    <div>
      <button aria-expanded={expanded} onClick={()=>show(!expanded)}><Clock3 size={15}/>Shortcuts<ChevronDown size={14}/></button>
      <button title={label} aria-label={label} aria-pressed={pinned} onClick={()=>{
        save({...saved,pinned:pinned?saved.pinned.filter(id=>id!==page):[page,...saved.pinned]});
        show(true);
      }}><Star size={16} fill={pinned?"currentColor":"none"}/></button>
    </div>
    {expanded&&<section aria-label="Page shortcuts">
      {saved.pinned.length===0&&<p>Star a page to keep it here.</p>}
      {[...saved.pinned,...recent].map(id=>{
        const link=links.find(([item])=>item===id);
        if(!link)return null;
        const Icon=saved.pinned.includes(id)?Star:Clock3;
        return <button key={id} onClick={()=>navigate(id)}><Icon size={14}/>{link[1]}</button>;
      })}
    </section>}
  </div>;
}
