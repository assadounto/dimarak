"use client";

import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CircleHelp,
  Cloud,
  Command,
  Grid2X2,
  House,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings2,
  Users,
  X,
} from "lucide-react";
import type { Account, Product, Activity, Dashboard, View, Dialog } from "./types";
import { request } from "./request";
import { iconMap, ActivityList, Logo, ProductIcon, initials } from "./ui";
import { Auth } from "./Auth";
import { groups, nav } from "./navigation";
import { Overview } from "./Overview";
import { Catalog } from "./Catalog";
import { Workspaces } from "./Workspaces";
import { Team } from "./Team";
import { Settings } from "./Settings";
import { Help } from "./Help";
import { ConsoleDialog } from "./ConsoleDialog";

export default function Home() {
  const [mode, setMode] = useState<"demo" | "oidc">("demo"),
    [socialProviders, setSocialProviders] = useState<string[]>([]),
    [account, setAccount] = useState<Account | null>(null),
    [ready, setReady] = useState(false),
    [data, setData] = useState<Dashboard | null>(null),
    [view, setView] = useState<View>("overview");
  const [dialog, setDialog] = useState<Dialog | null>(null),
    [notice, setNotice] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [workspaceMenu, setWorkspaceMenu] = useState(false),
    [accountMenu, setAccountMenu] = useState(false),
    [appsMenu, setAppsMenu] = useState(false),
    [activityMenu, setActivityMenu] = useState(false),
    [mobileNav, setMobileNav] = useState(false),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("All applications"),
    [inviteToken, setInviteToken] = useState(""),
    [createdLink, setCreatedLink] = useState("");
  const handledLaunch = useRef(false);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [activityItems, setActivityItems] = useState<Activity[] | null>(null);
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

  async function load(workspaceId?: string) {
    try {
      const dash = await request<Dashboard>(
        `/dashboard${workspaceId ? `?workspace=${encodeURIComponent(workspaceId)}` : ""}`,
      );
      setData(dash);
      setAccount(dash.account);
      localStorage.setItem("dimarak-workspace", dash.workspace.id);
      setError("");
    } catch (err) {
      if (workspaceId) {
        localStorage.removeItem("dimarak-workspace");
        return load();
      }
      setError((err as Error).message);
    }
  }
  async function init() {
    setReady(false);
    setError("");
    try {
      const session = await request<{
        mode: "demo" | "oidc";
        account: Account | null;
        socialProviders: string[];
      }>("/session");
      setMode(session.mode);
      setSocialProviders(session.socialProviders || []);
      setAccount(session.account);
      if (session.account) await load(localStorage.getItem("dimarak-workspace") || undefined);
      else setData(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    const raw = window.location.hash.slice(1);
    if (nav.some((item) => item.id === raw) || raw === "help") setView(raw as View);
    setInviteToken(new URLSearchParams(window.location.search).get("invite") || "");
    void init();
    const handle = () => {
      const next = window.location.hash.slice(1);
      if (nav.some((item) => item.id === next) || next === "help") setView(next as View);
    };
    window.addEventListener("hashchange", handle);
    return () => window.removeEventListener("hashchange", handle);
  }, []);
  useEffect(() => {
    const handle = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (account) {
          setSearch("");
          setDialog({ type: "search" });
        }
      }
      if (event.key === "Escape") {
        setDialog(null);
        setWorkspaceMenu(false);
        setAccountMenu(false);
        setAppsMenu(false);
        setActivityMenu(false);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [account]);
  useEffect(() => {
    if (!data || handledLaunch.current) return;
    const url = new URL(window.location.href);
    const slug = url.searchParams.get("open");
    if (!slug) return;
    handledLaunch.current = true;
    url.searchParams.delete("open");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    const product = data.products.find((p) => p.slug === slug && p.enabled && p.connected);
    if (product) void openProduct(product, data.workspace.id);
    else {
      navigate("apps");
      flash("Enable the application in this workspace to open it.");
    }
  }, [data]);
  function navigate(next: View) {
    setView(next);
    window.location.hash = next;
    setMobileNav(false);
    setAccountMenu(false);
    setSearch("");
  }
  function openDialog(value: Dialog) {
    setCreatedLink("");
    setError("");
    setDialog(value);
    setSearch("");
  }
  function flash(message: string) {
    setNotice(message);
    setTimeout(() => setNotice((current) => (current === message ? "" : current)), 5000);
  }
  async function mutate(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    await mutate(async () => {
      const result = await request<{ redirect: string | null }>("/auth/logout", "POST", {});
      setAccount(null);
      setData(null);
      setAccountMenu(false);
      localStorage.removeItem("dimarak-workspace");
      if (result.redirect) window.location.assign(result.redirect);
    });
  }
  async function openProduct(product: Product, workspaceId: string) {
    setAppsMenu(false);
    await mutate(async () => {
      const result = await request<{ url: string }>(
        `/workspaces/${workspaceId}/apps/${product.slug}/launch`,
        "POST",
        {},
      );
      window.location.assign(result.url);
    });
  }
  async function acceptInvite() {
    await mutate(async () => {
      const result = await request<{ workspaceId: string }>("/invites/accept", "POST", {
        token: inviteToken,
      });
      setInviteToken("");
      window.history.replaceState({}, "", window.location.pathname + "#team");
      await load(result.workspaceId);
      navigate("team");
      flash("You joined the workspace.");
    });
  }
  if (!ready)
    return (
      <div className="loading-screen">
        <Logo />
        <div className="loading-spinner" />
        <p>Loading your console…</p>
      </div>
    );
  if (!account || !data) {
    if (error)
      return (
        <div className="loading-screen">
          <Logo />
          <h2>Console unavailable</h2>
          <p>{error}</p>
          <button className="button primary" onClick={init}>
            Try again
          </button>
        </div>
      );
    return (
      <Auth mode={mode} onSuccess={init} invite={inviteToken} socialProviders={socialProviders} />
    );
  }
  const workspace = data.workspace;
  const enabled = data.products.filter((product) => product.enabled);
  const owner = workspace.role === "owner";
  const filtered = data.products.filter(
    (product) =>
      (category === "All applications" || product.category === category) &&
      `${product.name} ${product.category} ${product.description}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const currentTitle =
    view === "help" ? "Help & resources" : nav.find((item) => item.id === view)?.label;
  return (
    <div className="console">
      <header className="topbar">
        <div className="header-left">
          <button
            className="mobile-menu icon-button"
            aria-label="Menu"
            onClick={() => setMobileNav(!mobileNav)}
          >
            <Menu size={20} />
          </button>
          <button className="brand-button" onClick={() => navigate("overview")}>
            <Logo small />
          </button>
          <div className="header-divider" />
          <div className="header-popover-wrap app-switch-wrap">
            <button
              className="header-apps"
              aria-label="Switch applications"
              aria-expanded={appsMenu}
              onClick={() => {
                setAppsMenu(!appsMenu);
                setAccountMenu(false);
                setActivityMenu(false);
              }}
            >
              <LayoutGrid size={17} /> <span>Applications</span>
              <ChevronDown size={13} />
            </button>
            {appsMenu && (
              <div className="header-popover app-switch-menu">
                <div className="switch-menu-heading">
                  <strong>Switch application</strong>
                  <small>{workspace.name}</small>
                </div>
                <button
                  onClick={() => {
                    setAppsMenu(false);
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
                    setAppsMenu(false);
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
          <span>Search applications and settings</span>
          <kbd>
            <Command size={12} /> K
          </kbd>
        </button>
        <div className="header-right">
          <div className="header-popover-wrap">
            <button
              className="icon-button"
              aria-label="Activity"
              onClick={() => {
                if (!activityMenu) void refreshActivity(workspace.id);
                setActivityMenu(!activityMenu);
                setAccountMenu(false);
              }}
            >
              <Bell size={19} />
            </button>
            {activityMenu && (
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
                  <ActivityList items={activityItems ?? []} limit={4} />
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
              aria-expanded={accountMenu}
              onClick={() => {
                setAccountMenu(!accountMenu);
                setActivityMenu(false);
              }}
            >
              <span className="avatar">{initials(account.name)}</span>
              <span className="account-name">
                {account.name}
                <small>Dimarak Account</small>
              </span>
              <ChevronDown size={14} />
            </button>
            {accountMenu && (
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
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="sidebar-head">
          <div className="sidebar-label">WORKSPACE</div>
          <div className="workspace-control">
            <button className="workspace-select" onClick={() => setWorkspaceMenu(!workspaceMenu)}>
              <span className="workspace-icon">
                <Building2 size={18} />
              </span>
              <span>
                <strong>{workspace.name}</strong>
                <small>{workspace.role === "owner" ? "Workspace owner" : "Workspace member"}</small>
              </span>
              <ChevronsUpDown size={16} />
            </button>
            {workspaceMenu && (
              <div className="workspace-popover">
                {data.workspaces.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setWorkspaceMenu(false);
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
                    setWorkspaceMenu(false);
                    openDialog({ type: "workspace" });
                  }}
                >
                  <Plus size={16} /> Create workspace
                </button>
              </div>
            )}
          </div>
        </div>
        {groups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="sidebar-label">{group.label}</div>
            {group.items.map((item) => (
              <button
                key={item.id}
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
        {enabled.length > 0 && (
          <div className="nav-group">
            <div className="sidebar-label">YOUR APPS</div>
            {enabled.map((product) => {
              const Icon = iconMap[product.icon] || Cloud;
              return (
                <button
                  className="nav-item"
                  key={product.slug}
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
            className={view === "help" ? "nav-item selected" : "nav-item"}
            onClick={() => navigate("help")}
          >
            <BookOpen size={18} /> Help & resources
          </button>
          <div className="mode-block">
            <span className="mode-dot" />
            <div>
              <strong>{mode === "demo" ? "Local development" : "Dimarak Cloud"}</strong>
              <small>Platform console v0.1</small>
            </div>
          </div>
        </div>
      </aside>
      <main className="main">
        <div className="breadcrumb">
          <House size={14} />
          <ChevronRight size={14} />
          <span>Dimarak Console</span>
          <ChevronRight size={14} />
          <strong>{currentTitle}</strong>
        </div>
        <div className="content">
          {notice && (
            <div className="toast" role="status">
              <CheckCircle2 size={17} />
              {notice}
              <button onClick={() => setNotice("")} aria-label="Dismiss">
                <X size={16} />
              </button>
            </div>
          )}
          {error && !dialog && (
            <div className="alert" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss">
                <X size={16} />
              </button>
            </div>
          )}
          {inviteToken && (
            <div className="invite-banner">
              <Users size={21} />
              <div>
                <strong>You have a workspace invitation</strong>
                <p>Accept it using your current Dimarak account.</p>
              </div>
              <button className="button primary" disabled={busy} onClick={acceptInvite}>
                Accept invitation
              </button>
            </div>
          )}
          {view === "overview" && (
            <Overview
              data={data}
              account={account}
              workspace={workspace}
              enabled={enabled}
              busy={busy}
              openDialog={openDialog}
              navigate={navigate}
              openProduct={openProduct}
            />
          )}
          {view === "apps" && (
            <Catalog
              data={data}
              workspace={workspace}
              filtered={filtered}
              busy={busy}
              category={category}
              search={search}
              openDialog={openDialog}
              openProduct={openProduct}
              setCategory={setCategory}
              setSearch={setSearch}
            />
          )}
          {view === "workspaces" && (
            <Workspaces
              data={data}
              workspace={workspace}
              openDialog={openDialog}
              navigate={navigate}
              load={load}
            />
          )}
          {view === "team" && (
            <Team
              data={data}
              account={account}
              workspace={workspace}
              owner={owner}
              busy={busy}
              openDialog={openDialog}
              load={load}
              mutate={mutate}
              flash={flash}
            />
          )}
          {view === "settings" && (
            <Settings
              account={account}
              workspace={workspace}
              owner={owner}
              busy={busy}
              mode={mode}
              load={load}
              mutate={mutate}
              logout={logout}
              flash={flash}
            />
          )}
          {view === "help" && <Help navigate={navigate} />}
          <footer className="console-footer">
            <span>© 2026 Dimarak Software & Electronics</span>
            <span>Dimarak Console · {mode === "demo" ? "Development" : "Platform"}</span>
          </footer>
        </div>
      </main>
      {dialog && (
        <ConsoleDialog
          error={error}
          setError={setError}
          data={data}
          workspace={workspace}
          owner={owner}
          busy={busy}
          search={search}
          createdLink={createdLink}
          dialog={dialog}
          openDialog={openDialog}
          setDialog={setDialog}
          navigate={navigate}
          load={load}
          mutate={mutate}
          openProduct={openProduct}
          flash={flash}
          setSearch={setSearch}
          setCreatedLink={setCreatedLink}
        />
      )}
    </div>
  );
}
