import { useState, useRef, useEffect, type ReactNode, type MouseEventHandler } from "react";
import {
  Store,
  BookOpen,
  Building2,
  ChevronRight,
  ArrowLeft,
  Settings2,
  CircleOff,
  FolderGit2,
  GitBranch,
  Globe2,
  House,
  Inbox,
  KeyRound,
  Mail,
  Menu,
  RefreshCw,
  Search,
  Server,
  X,
  type LucideIcon,
} from "lucide-react";
import { usePageSearch } from "./usePageSearch";
import { Sidebar, RailProfile, PageShortcuts } from "./Sidebar";
import { AppBar, names } from "./Dashboard";
import { ThemeSwitch } from "./ThemeSwitch";
import type { Product, Workspace } from "../types/dashboard";

const icons: Record<string, LucideIcon> = {
  overview: House,
  emails: Mail,
  inboxes: Inbox,
  domains: Globe2,
  keys: KeyRound,
  suppressions: CircleOff,
  docs: BookOpen,
  projects: FolderGit2,
  agents: Server,
  marketplace: Store,
  github: GitBranch,
  guide: BookOpen,
};

type Props = {
  product: Product;
  workspace?: Workspace;
  mode: string;
  items: Record<string, string>;
  page: string;
  integrated: boolean;
  portal?: string;
  refresh: () => Promise<void>;
  onClick?: MouseEventHandler;
  children: ReactNode;
};

export function ProductShell({
  product,
  workspace,
  mode,
  items,
  page,
  integrated,
  portal,
  refresh,
  onClick,
  children,
}: Props) {
  const [mobile, show] = useState(false),
    [query, search] = useState(""),
    [loading, busy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const email = product === "emailpad";
  const Brand = email ? Mail : Server;
  const links = Object.entries(items);
  const groups: [string,string[]][] = email
    ? [["Email tools",["overview","emails","inboxes"]],["Configuration",["domains","keys","suppressions"]],["Resources",["docs"]]]
    : [["Deployment",["overview","projects","agents"]],["Integrations",["marketplace","github"]],["Resources",["guide"]]];
  const settings = portal && portal.split(/[?#]/)[0] + "#settings";
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches = links.filter(([key,label]) => {
    const group = groups.find(([, keys]) => keys.includes(key))?.[0];
    const text = [key,label,group].join(" ").toLowerCase();
    return terms.every(term => text.includes(term));
  });
  const finder = usePageSearch(matches.length);
  const open = () => {
    finder.reset();
    search("");
    dialog.current?.showModal();
    dialog.current?.querySelector("section")?.scrollTo(0,0);
  };
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "Escape") show(false);
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open], .sidebar-open")
      ) {
        e.preventDefault();
        open();
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    show(false);
    window.scrollTo(0, 0);
  }, [page]);
  return (
    <div id="shell" data-section={page} className="console product-shell" onClick={onClick}>
      <header className="topbar">
        <div className="header-left">
          <button className="icon-button mobile-menu" aria-label="Menu" aria-controls="workspace-rail" aria-expanded={mobile} onClick={() => show(true)}>
            <Menu size={18} />
          </button>
        </div>
        <button className="global-search" onClick={open} aria-label="Search pages">
          <Search size={17} />
          <span>Search {names[product]}</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="header-right">
          <ThemeSwitch />
          <button
            className="icon-button"
            aria-label="Refresh dashboard"
            disabled={loading}
            onClick={async () => {
              busy(true);
              try {
                await refresh();
              } finally {
                busy(false);
              }
            }}
          >
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </button>
          {integrated && <AppBar product={product} />}
        </div>
      </header>
      <Sidebar label={names[product]+" navigation"} mobile={mobile} close={()=>show(false)}
        brand={<a href={"#"+(items.overview?"overview":links[0]?.[0])} aria-label={names[product]} onClick={()=>show(false)}>
          <Brand size={22} /><span className="wordmark">{names[product]}</span>
        </a>}>
        <div className="workspace-select">
          <span className="workspace-icon">
            <Building2 size={17} />
          </span>
          <span>
            <strong>{workspace?.workspaceName || names[product]+" Workspace"}</strong>
            <small>{workspace?.role ? "Workspace " + workspace.role : mode}</small>
          </span>
        </div>
        <PageShortcuts product={product} page={page} links={links} navigate={id=>{show(false);location.hash=id}}/>
        <nav aria-label="Workspace">
          {groups.map(([heading,keys])=>{
            const visible=links.filter(([key])=>keys.includes(key));
            return visible.length ? <div key={heading} className="nav-group">
              <div className="sidebar-label">{heading}</div>
              {visible.map(([key, label]) => {
                const Icon = icons[key];
                return (
                  <a
                    key={key}
                    className={key === page ? "nav-item selected" : "nav-item"}
                    aria-current={page === key ? "page" : undefined}
                    title={label}
                    onClick={() => show(false)}
                    href={"#" + key}
                  >
                    <Icon size={18} />
                    {label}
                  </a>
                );
              })}
            </div> : null;
          })}
        </nav>
        <div className="sidebar-bottom">
          {portal && (
            <a className="nav-item" href={portal} title="Back to apps">
              <ArrowLeft size={17} />
              Back to apps
            </a>
          )}
          <RailProfile name={workspace?.name || workspace?.email || mode}
            detail={workspace?.name || workspace?.email ? mode : email ? "Amazon SES · SNS" : "Launchpad CLI · SSH"}>
            {settings && <a href={settings} aria-label="Account settings" title="Account settings"><Settings2 size={17}/></a>}
          </RailProfile>
        </div>
      </Sidebar>
      <main className="main">{children}</main>
      <dialog ref={dialog} className="page-finder" aria-label="Find a page">
        <div>
          <input
            autoFocus
            {...finder.input}
            placeholder="Search pages"
            aria-label="Search pages"
            type="search"
            value={query}
            onChange={(e) => {
              finder.reset();
              search(e.target.value);
              dialog.current?.querySelector("section")?.scrollTo(0,0);
            }}
          />
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <section id="page-options" role="listbox" aria-label="Pages">
          {matches.map(([key, label], i) => (
            <a key={key} {...finder.option(i)} href={"#" + key} onClick={() => dialog.current?.close()}>
              {label}
              {key===page ? <small>Current page</small> : <ChevronRight size={16} />}
            </a>
          ))}
        </section>
        {!matches.length && <p role="status">No matching pages</p>}
      </dialog>
    </div>
  );
}
