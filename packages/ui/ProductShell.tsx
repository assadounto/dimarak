import { useState, useRef, useEffect, type ReactNode, type MouseEventHandler } from "react";
import {
  Store,
  BookOpen,
  Building2,
  ChevronRight,
  ChevronsLeft,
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
  const [compact, fold] = useState(false),
    [mobile, show] = useState(false),
    [query, search] = useState(""),
    [loading, busy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const email = product === "emailpad";
  const Brand = email ? Mail : Server;
  const links = Object.entries(items);
  const open = () => {
    search("");
    dialog.current?.showModal();
  };
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "Escape") show(false);
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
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
    <div id="shell" className="console product-shell" onClick={onClick}>
      <header className="topbar">
        <div className="header-left">
          <button className="icon-button mobile-menu" aria-label="Menu" onClick={() => show(true)}>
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
      {mobile && (
        <button className="nav-shade" aria-label="Close menu" onClick={() => show(false)} />
      )}
      <aside
        className={["sidebar", compact ? "compact" : "", mobile ? "sidebar-open" : ""].join(" ")}
      >
        <div className="rail-brand">
          <a href="#overview" aria-label={names[product]}>
            <Brand size={22} />
            <span className="wordmark">{names[product]}</span>
          </a>
          <button
            className="fold"
            onClick={() => fold(!compact)}
            aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
          >
            <ChevronsLeft size={16} />
          </button>
        </div>
        <div className="workspace-select">
          <span className="workspace-icon">
            <Building2 size={17} />
          </span>
          <span>
            <strong>{workspace?.workspaceName || "EmailPad Workspace"}</strong>
            <small>{workspace?.role ? "Workspace " + workspace.role : mode}</small>
          </span>
        </div>
        <nav className="nav-group" aria-label="Workspace">
          <div className="sidebar-label">{email ? "Email tools" : "Deployment"}</div>
          {links.map(([key, label]) => {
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
                {page === key && <ChevronRight className="nav-arrow" size={14} />}
              </a>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          {portal && (
            <a className="nav-item" href={portal} title="Dimarak Console">
              <House size={17} />
              Dimarak Console
            </a>
          )}
          <div className="mode-block">
            <span className="mode-dot" />
            <div>
              <strong>{mode}</strong>
              <small>{email ? "Amazon SES · SNS" : "Launchpad CLI · SSH"}</small>
            </div>
          </div>
        </div>
      </aside>
      <main className="main">{children}</main>
      <dialog ref={dialog} className="page-finder" aria-label="Find a page">
        <div>
          <input
            autoFocus
            placeholder="Search pages"
            aria-label="Search pages"
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </div>
        {links
          .filter(([, label]) => label.toLowerCase().includes(query.trim().toLowerCase()))
          .map(([key, label]) => (
            <a key={key} href={"#" + key} onClick={() => dialog.current?.close()}>
              {label}
              <ChevronRight size={16} />
            </a>
          ))}
        {!links.some(([, label]) => label.toLowerCase().includes(query.trim().toLowerCase())) && (
          <p>No matching pages</p>
        )}
      </dialog>
    </div>
  );
}
