import {BriefcaseBusiness,ClipboardList} from "lucide-react";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Cloud,
  Grid2X2,
  House,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { Sidebar, RailProfile, PageShortcuts } from "../../../../../packages/ui/Sidebar";
import { ThemeSwitch } from "../../../../../packages/ui/ThemeSwitch";
import { useRef, useState, useEffect } from "react";
import type { ConsoleProps, Activity, Dashboard, View } from "../types";
import { request } from "../request";
import { groups } from "../navigation";
import { iconMap, ActivityList, Logo, ProductIcon, initials } from "./ui";

export type ActiveMenu = "apps" | "account" | "activity" | "workspace" | null;

type Props = Pick<
  ConsoleProps,
  | "data"
  | "account"
  | "enabled"
  | "busy"
  | "mode"
  | "navigate"
  | "openDialog"
  | "openProduct"
  | "load"
  | "logout"
> & {
  view: View;
  menu: ActiveMenu;
  setMenu: (menu: ActiveMenu) => void;
  mobileNav: boolean;
  setMobileNav: (open: boolean) => void;
};

export function ConsoleNavigation({
  data,
  account,
  enabled,
  busy,
  mode,
  view,
  menu,
  setMenu,
  mobileNav,
  setMobileNav,
  navigate,
  openDialog,
  openProduct,
  load,
  logout,
}: Props) {
  const { workspace } = data;

  const toggle = (next: ActiveMenu) => setMenu(menu === next ? null : next);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [activityItems, setActivityItems] = useState<Activity[] | null>(null);
  const seenKey="dimarak.activity."+account.id+"."+workspace.id;
  const [seen,markSeen]=useState("");
  useEffect(()=>{
    activityRequest.current++;
    setActivityItems(null);
    try {markSeen(localStorage.getItem(seenKey)||"")} catch {markSeen("")}
  },[seenKey]);
  const activity=activityItems??data.recent;
  const latest=activity[0]?.id;
  const unread=!!latest&&latest!==seen;
  function markRead(){
    if(!latest)return;
    markSeen(latest);
    try {localStorage.setItem(seenKey,latest)} catch {}
  }
  const activityRequest = useRef(0);
  async function refreshActivity(workspaceId: string) {
    const id = ++activityRequest.current;
    setActivityLoading(true);
    setActivityError("");
    setActivityItems(null);
    try {
      const result = await request<Dashboard>(
        `/dashboard?workspace=${encodeURIComponent(workspaceId)}`,
      );
      if (id === activityRequest.current) setActivityItems(result.recent);
    } catch {
      if (id === activityRequest.current) setActivityError("Could not load activity.");
    } finally {
      if (id === activityRequest.current) setActivityLoading(false);
    }
  }
  return (
    <>
      <header className="topbar">
        <div className="header-left">
          <button
            className="mobile-menu icon-button"
            aria-label="Menu" aria-expanded={mobileNav} aria-controls="workspace-rail"
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu size={20} />
          </button>
          <div className="header-popover-wrap app-switch-wrap">
            <button
              className="header-apps"
              aria-label="Switch applications"
              aria-expanded={menu === "apps"}
              onClick={() => {
                toggle("apps");
              }}
            >
              <LayoutGrid size={17} /> <span>Applications</span>
              <ChevronDown size={13} />
            </button>
            {menu === "apps" && (
              <div className="header-popover app-switch-menu">
                <div className="switch-menu-heading">
                  <strong>Switch application</strong>
                  <small>{workspace.name}</small>
                </div>
                <button
                  onClick={() => {
                    setMenu(null);
                    navigate("overview");
                  }}
                >
                  <House size={17} /> Dimarak Console <Check size={15} />
                </button>
                {enabled
                  .filter((p) => p.connected)
                  .map((p) => (
                    <button
                      key={p.slug}
                      disabled={busy}
                      onClick={() => void openProduct(p, workspace.id)}
                    >
                      <ProductIcon product={p} />
                      <span>
                        {p.name}
                        <small>{p.category}</small>
                      </span>
                      <ArrowRight size={15} />
                    </button>
                  ))}
                <button
                  onClick={() => {
                    setMenu(null);
                    navigate("apps");
                  }}
                >
                  <Grid2X2 size={16} /> Application catalog <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        </div>
        <button
          className="global-search"
          aria-label="Search applications and settings"
          onClick={() => openDialog({ type: "search" })}
        >
          <Search size={17} />
          <span>Search console</span>
          <kbd>Ctrl K</kbd>
        </button>
        <div className="header-right">
          <ThemeSwitch />
          <div className="header-popover-wrap">
            <button
              className="icon-button"
              aria-label="Activity"
              aria-expanded={menu === "activity"}
              onClick={() => {
                if (menu !== "activity") void refreshActivity(workspace.id);
                toggle("activity");
              }}
            >
              <Bell size={19} />{unread&&<span className="activity-unread" role="img" aria-label="Unread activity"/>}
            </button>
            {menu === "activity" && (
              <div className="header-popover activity-popover">
                <h3>Recent activity</h3>
                {activityLoading ? (
                  <div className="activity-skeleton" role="status" aria-label="Loading activity">
                    {[0, 1, 2].map((i) => (
                      <div key={i}>
                        <i />
                        <span>
                          <b />
                          <b />
                        </span>
                      </div>
                    ))}
                  </div>
                ) : activityError ? (
                  <div className="activity-error" role="alert">
                    {activityError}{" "}
                    <button onClick={() => void refreshActivity(workspace.id)}>Retry</button>
                  </div>
                ) : (
                  <>
                    <ActivityList items={activity} limit={6} />
                    {!!latest&&<button className="activity-read" disabled={!unread} onClick={markRead}>{unread?"Mark all as read":"All caught up"}</button>}
                  </>
                )}
              </div>
            )}
          </div>
          <button className="icon-button" aria-label="Help" onClick={() => navigate("help")}>
            <CircleHelp size={19} />
          </button>
          <span className="header-divider" />
          <div className="header-popover-wrap">
            <button
              className="account-button"
              aria-label="Account menu"
              aria-expanded={menu === "account"}
              onClick={() => {
                toggle("account");
              }}
            >
              <span className="avatar">{initials(account.name)}</span>
              <span className="account-name">
                {account.name}
                <small>{account.email}</small>
              </span>
              <ChevronDown size={14} />
            </button>
            {menu === "account" && (
              <div className="header-popover account-popover">
                <strong>{account.name}</strong>
                <small>{account.email}</small>
                <button onClick={() => navigate("settings")}>
                  <Settings2 size={16} /> Account settings
                </button>
                <button onClick={logout}>
                  <LogOut size={16} /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
      <Sidebar label="Console navigation" mobile={mobileNav}
        close={() => {setMenu(null); setMobileNav(false);}}
        onFold={() => setMenu(null)}
        brand={<button aria-label="Dimarak home" onClick={() => navigate("overview")}><Logo small /></button>}>
        <div className="sidebar-head">
          <div className="workspace-control">
            <button
              className="workspace-select"
              aria-label={"Switch workspace: " + workspace.name}
              aria-expanded={menu === "workspace"}
              onClick={() => toggle("workspace")}
            >
              <span className="workspace-icon">
                <Building2 size={18} />
              </span>
              <span>
                <strong>{workspace.name}</strong>
                <small>{data.roles?.find(role=>role.id===workspace.role)?.name || "Workspace "+workspace.role}</small>
              </span>
              <ChevronsUpDown size={16} />
            </button>
            {menu === "workspace" && (
              <div className="workspace-popover">
                {data.workspaces.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setMenu(null);
                      setMobileNav(false);
                      void load(item.id);
                    }}
                  >
                    <Building2 size={15} />
                    <span>{item.name}</span>
                    {item.id === workspace.id && <Check size={15} />}
                  </button>
                ))}
                <button
                  className="with-border"
                  onClick={() => {
                    setMenu(null);
                    openDialog({ type: "workspace" });
                  }}
                >
                  <Plus size={16} /> Create workspace
                </button>
              </div>
            )}
          </div>
        </div>
        <PageShortcuts product="console" page={view} links={groups.flatMap(group=>group.items.map(item=>[item.id,item.label] as [string,string]))}
          navigate={id=>navigate(id as View)}/>
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="sidebar-label">{group.label}</div>
            {group.items.map((item) => (
              <button
                key={item.id}
                title={item.label}
                aria-current={view === item.id ? "page" : undefined}
                className={view === item.id ? "nav-item selected" : "nav-item"}
                onClick={() => navigate(item.id)}
              >
                <item.icon size={18} />
                {item.label}
                {view === item.id && <ChevronRight size={15} className="nav-arrow" />}
              </button>
            ))}
          </div>
        ))}
        <div className="nav-group">
          <div className="sidebar-label">Other portals</div>
          <a href="/client" className="nav-item"><BriefcaseBusiness size={18}/> Client portal</a>
          {account.staff&&<a href="/staff" className="nav-item"><ClipboardList size={18}/> Staff portal</a>}
        </div>
        {(account.platformRole === "owner" || account.platformRole === "admin") && (
          <div className="nav-group">
            <div className="sidebar-label">Platform</div>
            <a href="/admin" title="Admin" aria-current={view === "admin" ? "page" : undefined}
              className={view === "admin" ? "nav-item selected" : "nav-item"}>
              <ShieldCheck size={18} /> Admin
              {view === "admin" && <ChevronRight size={15} className="nav-arrow" />}
            </a>
          </div>
        )}
        {enabled.length > 0 && (
          <div className="nav-group">
            <div className="sidebar-label">Your apps</div>
            {enabled.map((product) => {
              const Icon = iconMap[product.icon] || Cloud;
              return (
                <button
                  className="nav-item"
                  key={product.slug}
                  title={product.name}
                  onClick={() => openDialog({ type: "product", product })}
                >
                  <Icon size={18} />
                  {product.name}
                  <ArrowUpRight size={14} className="nav-arrow" />
                </button>
              );
            })}
          </div>
        )}
        <div className="sidebar-bottom">
          <button
            title="Help & resources" aria-current={view==="help"?"page":undefined}
            className={view === "help" ? "nav-item selected" : "nav-item"}
            onClick={() => navigate("help")}
          >
            <BookOpen size={18} /> Help & resources
          </button>
          <RailProfile name={account.name || account.email} detail={mode === "demo" ? "Local development" : account.email}>
            <button aria-label="Sign out" title="Sign out" onClick={logout}><LogOut size={17}/></button>
          </RailProfile>
        </div>
      </Sidebar>
    </>
  );
}
