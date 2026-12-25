"use client";
import { Operations } from "./views/Operations";


import { useState, useEffect, useRef } from "react";
import { CheckCircle2, Users, X } from "lucide-react";
import type { Account, Product, Dashboard, View, Dialog } from "./types";
import { request } from "./request";
import { Logo } from "./components/ui";
import { Auth } from "./views/Auth";
import { nav } from "./navigation";
import { Overview } from "./views/Overview";
import { Catalog } from "./views/Catalog";
import { Workspaces } from "./views/Workspaces";
import { Team } from "./views/Team";
import { Settings } from "./views/Settings";
import { Help } from "./views/Help";
import { ConsoleDialog } from "./components/ConsoleDialog";
import { ConsoleNavigation, type ActiveMenu } from "./components/ConsoleNavigation";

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
    [menu, setMenu] = useState<ActiveMenu>(null),
    [mobileNav, setMobileNav] = useState(false),
    [search, setSearch] = useState(""),
    [category, setCategory] = useState("All applications"),
    [inviteToken, setInviteToken] = useState(""),
    [createdLink, setCreatedLink] = useState("");
  const handledLaunch = useRef(false);
  useEffect(() => {
    if (!menu) return;
    function outside(event: PointerEvent) {
      if (
        event.target instanceof Element &&
        !event.target.closest(".workspace-control, .header-popover-wrap")
      ) {
        setMenu(null);
      }
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [menu]);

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
    const legacy=()=>{
      const params=new URLSearchParams(location.search);
      const view=location.hash.slice(1);
      if(["projects","billing"].includes(view)||["checkout","plan","project","alerts"].some(k=>params.has(k))){
        location.replace("/client"+location.search+(view==="billing"?"#billing":"#projects"));
        return true;
      }
    };
    if(legacy())return;
    const raw=location.hash.slice(1);
    if (nav.some((item) => item.id === raw) || raw === "help") setView(raw as View);
    setInviteToken(new URLSearchParams(window.location.search).get("invite") || "");
    void init();
    const handle = () => {
      if(legacy())return;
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
        setMenu(null);
        setMobileNav(false);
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
    window.scrollTo(0, 0);
    setView(next);
    window.location.hash = next;
    setMobileNav(false);
    setMenu(null);
    setSearch("");
  }
  function openDialog(value: Dialog) {
    setMenu(null);
    setCreatedLink("");
    setError("");
    setMobileNav(false);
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
      setMenu(null);
      localStorage.removeItem("dimarak-workspace");
      if (result.redirect) window.location.assign(result.redirect);
    });
  }
  async function openProduct(product: Product, workspaceId: string) {
    setMenu(null);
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
  const shared = {
    data,
    account,
    workspace,
    owner,
    enabled,
    busy,
    mode,
    navigate,
    openDialog,
    openProduct,
    load,
    logout,
    mutate,
    flash,
  };
  const filtered = data.products.filter(
    (product) =>
      (category === "All applications" || product.category === category) &&
      `${product.name} ${product.category} ${product.description}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <div className="console">
      <ConsoleNavigation
        {...shared}
        view={view}
        menu={menu}
        setMenu={setMenu}
        mobileNav={mobileNav}
        setMobileNav={setMobileNav}
      />
      <main className="main">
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
          {view === "overview" && <Overview {...shared} />}
          {(view==="support"||view==="security")&&<Operations key={view} area={view}/>}

          {view === "apps" && (
            <Catalog
              {...shared}
              filtered={filtered}
              category={category}
              search={search}
              setCategory={setCategory}
              setSearch={setSearch}
            />
          )}
          {view === "workspaces" && <Workspaces {...shared} />}
          {view === "team" && <Team {...shared} />}
          {view === "settings" && <Settings {...shared} />}
          {view === "help" && <Help navigate={navigate} />}
          <footer className="console-footer">
            <span>© 2026 Dimarak Software & Electronics</span>
            <span>Dimarak Console · {mode === "demo" ? "Development" : "Platform"}</span>
          </footer>
        </div>
      </main>
      {dialog && (
        <ConsoleDialog
          {...shared}
          error={error}
          setError={setError}
          search={search}
          createdLink={createdLink}
          dialog={dialog}
          setDialog={setDialog}
          setSearch={setSearch}
          setCreatedLink={setCreatedLink}
        />
      )}
    </div>
  );
}
