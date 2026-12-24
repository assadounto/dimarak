"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {ArrowDown,ArrowUp,ArrowUpRight,Boxes,BriefcaseBusiness,ChevronDown,CodeXml,Contact,Info,Menu,MessagesSquare,Tag,X} from "lucide-react";
import { pages, intros, consoleUrl, contact } from "../lib/content";

type Path = keyof typeof pages;
type SitePath = Path | "/trust";
function Brand() {
  return (
    <a className="brand" href="/">
      <span className="brand-mark" aria-hidden="true" />
      Dimarak
    </a>
  );
}
function Cover({ path }: { path: Exclude<Path, "/"> }) {
  const [label, title, text, image, links] = intros[path];
  const photos: Partial<Record<typeof image, [number, number]>> = {
    "work.jpg": [1200, 801], "advisor.jpg": [879, 435], "review.jpg": [879, 435],
  };
  const photo = photos[image];
  const [width, height] = photo ?? [600, 400];
  const [line, second] = title.split("<br>");
  return (
    <>
      <section className={"cover " + path.slice(1)}>
        <img src={"/assets/" + image} alt="" width={width} height={height} fetchPriority="high"
          srcSet={photo ? `/assets/${image.slice(0,-4)}-cover.webp 768w, /assets/${image} ${width}w` : undefined}
          sizes={photo ? "(max-width: 760px) 100vw, 64vw" : undefined} />
        <div className="wrap">
          <small>{label}</small>
          <h1>
            {line}
            {second && (
              <>
                <br />
                {second}
              </>
            )}
          </h1>
          <p>{text}</p>
          <svg viewBox="0 0 400 155" fill="none" stroke="currentColor" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => (
              <g key={i} transform={"translate(" + i * 34 + " " + i * 12 + ")"}>
                <path d="M10 111h74l95-95h130" />
                <circle cx="6" cy="111" r="4" />
              </g>
            ))}
          </svg>
        </div>
      </section>
      <div className="jump">
        <div className="wrap">
          {links.map(([t, url]) => (
            <a key={url} href={url}>
              {t} <span>{url.startsWith("#") ? <ArrowDown size={17}/> : <ArrowUpRight size={17}/>}</span>
            </a>
          ))}
        </div>
      </div>
    </>
  );
}
const groups = {
  Products: [
    ["EmailPad", "/products/emailpad"],
    ["VPS Launchpad", "/products/vpspad"],
    ["Dimarak Apps ↗", consoleUrl],
    ["Try the demos", "/#products"],
  ],
  Services: [
    ["Software development", "/services/software"],
    ["Electronics design", "/services/electronics"],
    ["AI for business", "/services/ai"],
    ["Connected systems", "/services/connected"],
    ["Example projects", "/#use-cases"],
    ["How we work", "/#how"],
  ],
  Dimarak: [
    ["About us", "/about"],
    ["Portfolio", "/portfolio"],
    ["Pricing", "/pricing"],
    ["Developer guides", "/developers"],
    ["Contact us", "/contact"],
    ["Common questions", "/#help"],
    ["Project planner", "/#plan"],
  ],
};
const shortcuts:Record<string,string[][]>={
  Products:groups.Products,Services:groups.Services,
  About:[["Portfolio","/portfolio"],["How we build","/about#process"],["Trust Center","/trust"]],
  Developers:[["Set up EmailPad","/developers#guide-emailpad"],["Email API reference","/developers#email-api"],["Deploy an app","/developers#guide-vpspad"],["Troubleshooting","/developers#help"]],
};
const navIcons:Record<string,typeof Tag>={Products:Boxes,Services:BriefcaseBusiness,Developers:CodeXml,Pricing:Tag,About:Info,Contact};
function Header({path}:{path:SitePath}){
  const [mobile,toggle]=useState(false),[open,expand]=useState("");
  const root=useRef<HTMLElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const layout=matchMedia("(max-width:930px)");
    const reset=()=>{toggle(false);expand("")};
    layout.addEventListener("change",reset);
    const outside=(e:Event)=>{if(!root.current?.contains(e.target as Node)){toggle(false);expand("")}};
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    return ()=>{layout.removeEventListener("change",reset);document.removeEventListener("pointerdown",outside);document.removeEventListener("focusin",outside)};
  },[]);
  useEffect(()=>{
    if(mobile)root.current?.querySelector<HTMLAnchorElement>("nav a")?.focus({preventScroll:true});
  },[mobile]);
  return <header ref={root} className="main-head" onKeyDown={e=>{
    if(e.key!=="Escape")return;
    if(open){root.current?.querySelector<HTMLButtonElement>(".more-links[aria-expanded=true]")?.focus();expand("")}
    else if(mobile){toggle(false);trigger.current?.focus()}
  }}>
    <Brand/>
    {mobile&&<div className="nav-curtain" aria-hidden="true" onClick={()=>{toggle(false);expand("");trigger.current?.focus()}}/>}
    <nav id="primary-nav" aria-label="Main" className={mobile?"expanded":""} onClick={e=>{if((e.target as HTMLElement).closest("a")){toggle(false);expand("")}}}>
      {Object.entries(pages).slice(1).filter(([url])=>url!=="/portfolio").map(([url,{title}])=>{
        const Icon=navIcons[title];
        return <div className="nav-branch" key={url}>
        <a href={url} aria-current={url===path?"page":undefined}>{Icon&&<Icon size={19}/>}{title}</a>
        {shortcuts[title]&&<>
          <button className="more-links" aria-label={title+" links"} aria-expanded={open===title} aria-controls={"links-"+title} onClick={()=>expand(open===title?"":title)}><ChevronDown size={15}/></button>
          <div hidden={open!==title} className="nav-drop" id={"links-"+title}>
            {shortcuts[title].map(([text,href])=><a key={href} href={href}>{text}</a>)}
          </div>
        </>}
      </div>})}
      <a className="quick-work" href="/portfolio"><BriefcaseBusiness size={19}/>Portfolio<ArrowUpRight size={17}/></a>
    </nav>
    <a className="pill" href={consoleUrl}>Open Console</a>
    <button ref={trigger} className="menu-trigger" aria-expanded={mobile} aria-controls="primary-nav" aria-label={mobile?"Close menu":"Open menu"} onClick={()=>{toggle(!mobile);expand("")}}>{mobile?<X/>:<Menu/>}</button>
  </header>
}
export function Site({ path, children, cover = true }: { path: SitePath; cover?: boolean; children: ReactNode }) {
  const footer = useRef<HTMLElement>(null);
  const [up, setUp] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => entry.target.classList.toggle("in-view", entry.isIntersecting),
      { rootMargin: "0px 0px -90px" },
    );
    if (footer.current) watch.observe(footer.current);
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    const appear = new IntersectionObserver(entries=>{
      for(const entry of entries)if(entry.isIntersecting){
        if(!motion.matches)entry.target.classList.add("arrived");
        appear.unobserve(entry.target);
      }
    },{rootMargin:"0px 0px -20px"});
    document.querySelectorAll("main :is(.steps article,.sv-card,.offer,.service-cards>a,.road-line>div,.sv-feature,.pd-feature,.work-own>a,.signal-board,.guide-list a,.dev-console)").forEach(el=>appear.observe(el));
    const scroll = () => setUp(scrollY >= 500);
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      appear.disconnect();
      watch.disconnect();
      window.removeEventListener("scroll", scroll);
    };
  }, []);
  return (
    <div className={path === "/" ? "home" : "inner"} data-page={path}>
      <a className="skip-content" href="#content">Skip to content</a>
      <Header path={path}/>
      <main id="content">
        {cover && path !== "/" && path !== "/trust" && <Cover path={path} />}
        {children}
      </main>
      <footer ref={footer} id="footer">
        <div className="foot-inner">
          <div className="foot-invite">
            <svg viewBox="0 0 640 240" preserveAspectRatio="none" aria-hidden="true">
              {Array.from({ length: 30 }, (_, i) => (
                <path
                  key={i}
                  d={`M0 ${203 + i * 2} C185 ${230 - i * 7} 195 ${-110 + i * 11} 360 ${96 + i * 3} S580 ${260 - i * 6} 690 ${12 + i * 4}`}
                />
              ))}
            </svg>
            <div>
              <small>Work with Dimarak</small>
              <h2>{path === "/contact" ? "Tell us about your idea" : "Have a project in mind?"}</h2>
            </div>
            <a className="project-link" href={path==="/"?"#plan":"/contact#brief"}>
              Start a project <ArrowUpRight/>
            </a>
          </div>
          <div className="foot-grid">
            <div className="foot-brand">
              <Brand />
              <p>Software &amp; electronics</p>
              <a href={"mailto:" + contact}>{contact}</a>
            </div>
            {Object.entries(groups).map(([label, links]) => (
              <div className="foot-group" key={label}>
                <h3>{label}</h3>
                {links.map(([t, url]) => (
                  <a key={url} href={url}>
                    {t}
                  </a>
                ))}
              </div>
            ))}
          </div>
          <nav aria-label="Legal and trust" className="trust-footer">
            <a href="/trust">Trust Center</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
            <a href="/cookies">Cookies</a>
            <a href="/security">Security</a>
            <a href="/company">Company</a>
          </nav>
          <div className="foot-base">
            <span>© {new Date().getFullYear()} Dimarak</span>
            <a href="#top">Back to top <ArrowUp size={16}/></a>
          </div>
        </div>
      </footer>
      <aside>
        <a href={path === "/contact" ? "mailto:" + contact : "/contact"} aria-label="Contact Dimarak">
          <MessagesSquare size={21}/>
        </a>
        <a href="#top" aria-label="Back to top" hidden={!up}>
          <ArrowUp size={20}/>
        </a>
      </aside>
    </div>
  );
}
