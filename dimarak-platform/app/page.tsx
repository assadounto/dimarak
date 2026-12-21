"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownRight,
  ArrowLeft,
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
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Grid2X2,
  Github,
  House,
  LayoutGrid,
  LockKeyhole,
  LogOut,
  Mail,
  Menu,
  Plus,
  Search,
  Server,
  Settings2,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

type Account = {
  id: string;
  name: string;
  email: string;
  provider: string;
  created_at: string;
};
type Workspace = {
  id: string;
  name: string;
  role: "owner" | "member";
  created_at: string;
};
type Product = {
  slug: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  color: string;
  stage: string;
  available: boolean;
  url: string;
  enabled: boolean;
  connected: boolean;
};
type Member = {
  id: string;
  name: string;
  email: string;
  role: string;
  created_at: string;
};
type Invitation = { id: string; email: string; expires_at: string };
type Activity = { id: string; label: string; created_at: string };
type Dashboard = {
  account: Account;
  workspaces: Workspace[];
  workspace: Workspace;
  products: Product[];
  members: Member[];
  invites: Invitation[];
  recent: Activity[];
};
type View = "overview" | "apps" | "workspaces" | "team" | "settings" | "help";
type Dialog = {
  type: "workspace" | "invite" | "product" | "search";
  product?: Product;
};

const nav: { id: View; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Console home", icon: House },
  { id: "apps", label: "Application catalog", icon: Grid2X2 },
  { id: "workspaces", label: "Workspaces", icon: Building2 },
  { id: "team", label: "Team & access", icon: Users },
  { id: "settings", label: "Account settings", icon: Settings2 },
];
const iconMap: Record<string, LucideIcon> = {
  mail: Mail,
  server: Server,
  database: Database,
  cpu: Cpu,
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "D";
const date = (value: string) =>
  new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

async function request<T>(
  url: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${url}`, {
    method,
    headers:
      body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      Array.isArray(data.message)
        ? data.message.join(", ")
        : data.message || "Something went wrong. Try again.",
    );
  return data as T;
}
function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`brand ${small ? "brand-small" : ""}`}>
      <span className="brand-mark" aria-hidden="true" />
      <span className="wordmark">Dimarak</span>
    </span>
  );
}
function ProductIcon({ product }: { product: Product }) {
  const Icon = iconMap[product.icon] || Cloud;
  return (
    <span className={`product-icon ${product.color}`}>
      <Icon size={23} strokeWidth={1.7} />
    </span>
  );
}
function Status({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "green" | "blue" | "amber";
}) {
  return (
    <span className={`status ${tone}`}>
      <i />
      {children}
    </span>
  );
}
function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="empty-symbol">
        <Icon size={24} />
      </span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}
function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}
function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="modal-shade" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <button
            className="icon-button light"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={19} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3050/";

function Auth({
  mode,
  onSuccess,
  invite,
  socialProviders,
}: {
  mode: "demo" | "oidc";
  onSuccess: () => void;
  invite: string;
  socialProviders: string[];
}) {
  const [visible, setVisible] = useState(false);
  const [register, setRegister] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const returnPath = typeof window === "undefined" ? "/" : window.location.pathname + window.location.search + window.location.hash;
  const signInUrl = `/api/auth/oidc?return=${encodeURIComponent(returnPath)}`;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request(
        `/auth/${register ? "register" : "login"}`,
        "POST",
        Object.fromEntries(new FormData(event.currentTarget)),
      );
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function demo() {
    setBusy(true);
    setError("");
    try {
      await request("/auth/demo", "POST");
      onSuccess();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-layout">
      <header className="auth-bar">
        <a href={siteUrl}><Logo /></a>
        <a href={siteUrl}><ArrowLeft size={16} /> Back to website</a>
      </header>
      <main className="auth-main">
        <div className="auth-card">
          <div className="auth-title">
            <small>Dimarak Console</small>
            <h1>{register ? "Create your account" : "Sign in to Dimarak"}</h1>
            <p>
              {invite
                ? "Sign in using the email address on your workspace invitation."
                : "Access your apps and workspaces."}
            </p>
          </div>
          {mode === "demo" ? (
            <>
              <form onSubmit={submit}>
                {register && (
                  <label>
                    Full name
                    <input
                      name="name"
                      placeholder="Full name"
                      autoComplete="name"
                      required
                      maxLength={80}
                    />
                  </label>
                )}
                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                  />
                </label>
                <div className="password-field">
                  <label htmlFor="password">Password</label>
                  <input
                    name="password"
                    id="password"
                    type={visible ? "text" : "password"}
                    placeholder={
                      register ? "At least 10 characters" : "Enter password"
                    }
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    required
                    minLength={register ? 10 : undefined}
                  />
                  <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {error && (
                  <p className="form-error" role="alert">
                    {error}
                  </p>
                )}
                <button className="button primary full" disabled={busy}>
                  {busy
                    ? "Please wait…"
                    : register
                      ? "Create account"
                      : "Sign in"}
                  <ArrowRight size={15} />
                </button>
              </form>
              <p className="auth-toggle">
                {register ? "Already have an account?" : "New to Dimarak?"}{" "}
                <button
                  className="text-button"
                  onClick={() => {
                    setVisible(false);
                    setRegister(!register);
                    setError("");
                  }}
                >
                  {register ? "Sign in" : "Create an account"}
                </button>
              </p>
              <div className="form-divider">
                <span>or</span>
              </div>
              <button
                className="button secondary full"
                onClick={demo}
                disabled={busy}
              >
                Explore the local demo <ArrowUpRight size={15} />
              </button>
              <div className="dev-note">
                <ShieldCheck size={15} />
                <span>
                  Local development mode. No external identity provider is
                  connected.
                </span>
              </div>
            </>
          ) : (
            <>
              {socialProviders.length > 0 && <>
              <div className="social-signin">
                {([
                  ["google", "Google", <span className="google-mark" aria-hidden="true">G</span>],
                  ["github", "GitHub", <Github size={20} aria-hidden="true" />],
                ] as const).map(([provider, name, icon]) => (
                  socialProviders.includes(provider) && (
                    <a key={provider} className="social-button" href={`${signInUrl}&provider=${provider}`}>{icon} Continue with {name}<ArrowRight size={15}/></a>
                  )
                ))}
              </div>
              <div className="form-divider"><span>or</span></div>
              </>}
              <a className="button primary full" href={signInUrl}><Mail size={17}/> Continue with email <ArrowRight size={16} /></a>
              <p className="auth-toggle">New to Dimarak? <a className="text-button" href={signInUrl}>Create an account</a></p>
              
            </>
          )}
        </div>
      </main>
      <footer>© 2026 Dimarak</footer>
    </div>
  );
}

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
      const result = await request<Dashboard>(`/dashboard?workspace=${encodeURIComponent(workspaceId)}`);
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
      if (session.account)
        await load(localStorage.getItem("dimarak-workspace") || undefined);
      else setData(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setReady(true);
    }
  }
  useEffect(() => {
    const raw = window.location.hash.slice(1);
    if (nav.some((item) => item.id === raw) || raw === "help")
      setView(raw as View);
    setInviteToken(
      new URLSearchParams(window.location.search).get("invite") || "",
    );
    void init();
    const handle = () => {
      const next = window.location.hash.slice(1);
      if (nav.some((item) => item.id === next) || next === "help")
        setView(next as View);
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
    const product = data.products.find(p => p.slug === slug && p.enabled && p.connected);
    if (product) void openProduct(product, data.workspace.id);
    else { navigate("apps"); flash("Enable the application in this workspace to open it."); }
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
    setTimeout(
      () => setNotice((current) => (current === message ? "" : current)),
      5000,
    );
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
      const result = await request<{ redirect: string | null }>(
        "/auth/logout",
        "POST",
        {},
      );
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
        `/workspaces/${workspaceId}/apps/${product.slug}/launch`, "POST", {},
      );
      window.location.assign(result.url);
    });
  }
  async function acceptInvite() {
    await mutate(async () => {
      const result = await request<{ workspaceId: string }>(
        "/invites/accept",
        "POST",
        { token: inviteToken },
      );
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
    return <Auth mode={mode} onSuccess={init} invite={inviteToken} socialProviders={socialProviders} />;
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
    view === "help"
      ? "Help & resources"
      : nav.find((item) => item.id === view)?.label;

  function ProductCard({ product }: { product: Product }) {
    return (
      <article className="product-card">
        <div className="product-card-top">
          <ProductIcon product={product} />
          <Status
            tone={
              product.enabled
                ? "green"
                : product.available
                  ? "amber"
                  : "neutral"
            }
          >
            {product.enabled ? "Enabled" : product.stage}
          </Status>
        </div>
        <div>
          <p className="product-category">{product.category}</p>
          <h3>{product.name}</h3>
          <p className="product-description">{product.description}</p>
        </div>
        <div className="product-card-actions">
          <button className="product-link" disabled={busy}
            onClick={() => product.enabled && product.connected
              ? void openProduct(product, workspace.id)
              : openDialog({ type: "product", product })}>
            {product.enabled && product.connected ? "Open application" : product.enabled ? "Manage application" : "View application"}
            <ArrowRight size={15} />
          </button>
          {product.enabled && product.connected && <button className="card-settings" aria-label={`Manage ${product.name}`}
            onClick={() => openDialog({ type: "product", product })}><Settings2 size={16}/></button>}
        </div>
      </article>
    );
  }
  const activityList = (limit = 10, items = data.recent) =>
    items.length ? (
      <div className="activity-list">
        {items.slice(0, limit).map((item) => (
          <div className="activity-row" key={item.id}>
            <span className="activity-dot">
              <Check size={12} />
            </span>
            <div>
              <strong>{item.label}</strong>
              <small>{date(item.created_at)}</small>
            </div>
          </div>
        ))}
      </div>
    ) : (
      <Empty icon={Bell} title="No activity yet">
        Workspace activity will appear here.
      </Empty>
    );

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
            <button className="header-apps" aria-label="Switch applications" aria-expanded={appsMenu}
              onClick={() => { setAppsMenu(!appsMenu); setAccountMenu(false); setActivityMenu(false); }}>
              <LayoutGrid size={17} /> <span>Applications</span><ChevronDown size={13} />
            </button>
            {appsMenu && <div className="header-popover app-switch-menu">
              <div className="switch-menu-heading"><strong>Switch application</strong><small>{workspace.name}</small></div>
              <button onClick={() => { setAppsMenu(false); navigate("overview"); }}><House size={17}/> Dimarak Console <Check size={15}/></button>
              {enabled.filter(p => p.connected).map(p => <button key={p.slug} disabled={busy} onClick={() => void openProduct(p, workspace.id)}>
                <ProductIcon product={p}/><span>{p.name}<small>{p.category}</small></span><ArrowRight size={15}/>
              </button>)}
              <button onClick={() => { setAppsMenu(false); navigate("apps"); }}><Grid2X2 size={16}/> Application catalog <ArrowRight size={15}/></button>
            </div>}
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
                {activityLoading ? <div className="activity-skeleton" role="status" aria-label="Loading activity">{[0,1,2].map(i => <div key={i}><i/><span><b/><b/></span></div>)}</div>
                  : activityError ? <div className="activity-error" role="alert">{activityError} <button onClick={() => void refreshActivity(workspace.id)}>Retry</button></div>
                  : activityList(4, activityItems ?? [])}
              </div>
            )}
          </div>
          <button
            className="icon-button"
            aria-label="Help"
            onClick={() => navigate("help")}
          >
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
            <button
              className="workspace-select"
              onClick={() => setWorkspaceMenu(!workspaceMenu)}
            >
              <span className="workspace-icon">
                <Building2 size={18} />
              </span>
              <span>
                <strong>{workspace.name}</strong>
                <small>
                  {workspace.role === "owner"
                    ? "Workspace owner"
                    : "Workspace member"}
                </small>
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
        <div className="nav-group">
          <div className="sidebar-label">CONSOLE</div>
          {nav.slice(0, 2).map((item) => (
            <button
              key={item.id}
              className={view === item.id ? "nav-item selected" : "nav-item"}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={18} />
              {item.label}
              {view === item.id && (
                <ChevronRight size={15} className="nav-arrow" />
              )}
            </button>
          ))}
        </div>
        <div className="nav-group">
          <div className="sidebar-label">MANAGEMENT</div>
          {nav.slice(2).map((item) => (
            <button
              key={item.id}
              className={view === item.id ? "nav-item selected" : "nav-item"}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={18} />
              {item.label}
              {view === item.id && (
                <ChevronRight size={15} className="nav-arrow" />
              )}
            </button>
          ))}
        </div>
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
              <strong>
                {mode === "demo" ? "Local development" : "Dimarak Cloud"}
              </strong>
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
              <button
                className="button primary"
                disabled={busy}
                onClick={acceptInvite}
              >
                Accept invitation
              </button>
            </div>
          )}
          {view === "overview" && (
            <>
              <section className="hero-panel" aria-labelledby="welcome">
                <div className="hero-copy">
                  <span className="hero-eyebrow">Dimarak Console</span>
                  <h1 id="welcome">Welcome, {account.name.split(" ")[0]}.</h1>
                  <div className="overview-actions">
                    <button className="button" onClick={() => navigate("apps")}>
                      Explore apps <ArrowRight size={16} />
                    </button>
                    <button className="button" onClick={() => openDialog({ type: "workspace" })}>
                      <Plus size={16} /> Create workspace
                    </button>
                  </div>
                </div>
                <div className="workspace-summary">
                  <Cloud size={23} />
                  <div>
                    <strong>{workspace.name}</strong>
                    <small>{workspace.role === "owner" ? "Workspace owner" : "Workspace member"}</small>
                  </div>
                  <button className="button secondary compact" onClick={() => navigate("workspaces")}>
                    Manage <ArrowRight size={14} />
                  </button>
                </div>
              </section>
              <div className="metric-grid">
                <article className="metric">
                  <span className="metric-icon">
                    <LayoutGrid size={19} />
                  </span>
                  <div>
                    <small>Enabled applications</small>
                    <strong>{enabled.length}</strong>
                  </div>
                  <button
                    onClick={() => navigate("apps")}
                    aria-label="View applications"
                  >
                    <ArrowUpRight size={17} />
                  </button>
                </article>
                <article className="metric">
                  <span className="metric-icon blue">
                    <Building2 size={19} />
                  </span>
                  <div>
                    <small>Your workspaces</small>
                    <strong>{data.workspaces.length}</strong>
                  </div>
                  <button
                    onClick={() => navigate("workspaces")}
                    aria-label="View workspaces"
                  >
                    <ArrowUpRight size={17} />
                  </button>
                </article>
                <article className="metric">
                  <span className="metric-icon purple">
                    <Users size={19} />
                  </span>
                  <div>
                    <small>Workspace members</small>
                    <strong>{data.members.length}</strong>
                  </div>
                  <button
                    onClick={() => navigate("team")}
                    aria-label="View members"
                  >
                    <ArrowUpRight size={17} />
                  </button>
                </article>
              </div>
              <section className="section-block">
                <div className="section-heading">
                  <div>
                    <h2>Your applications</h2>
                    <p>
                      Open a workspace application with your Dimarak account.
                    </p>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => navigate("apps")}
                  >
                    View all applications <ArrowRight size={14} />
                  </button>
                </div>
                <div className="product-grid">
                  {enabled.map((product) => (
                    <ProductCard key={product.slug} product={product} />
                  ))}
                </div>
                {!enabled.length && <Empty icon={LayoutGrid} title="No applications enabled">
                  Browse the catalog to enable your first application.
                </Empty>}
              </section>
              <div className="bottom-grid">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Getting started</h2>
                    <span className="small-note">
                      {2 +
                        Number(enabled.length > 0) +
                        Number(data.members.length > 1)}{" "}
                      of 4 completed
                    </span>
                  </div>
                  <div className="checklist">
                    <div>
                      <CheckCircle2 size={20} className="check-done" />
                      <span>
                        <strong>Create your Dimarak account</strong>
                        <small>Your identity is active.</small>
                      </span>
                    </div>
                    <div>
                      <CheckCircle2 size={20} className="check-done" />
                      <span>
                        <strong>Set up your workspace</strong>
                        <small>{workspace.name}</small>
                      </span>
                    </div>
                    <button onClick={() => navigate("apps")}>
                      {enabled.length ? (
                        <CheckCircle2 size={20} className="check-done" />
                      ) : (
                        <span className="check-open" />
                      )}
                      <span>
                        <strong>Enable your first application</strong>
                        <small>Choose from the app catalog.</small>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                    <button onClick={() => navigate("team")}>
                      {data.members.length > 1 ? (
                        <CheckCircle2 size={20} className="check-done" />
                      ) : (
                        <span className="check-open" />
                      )}
                      <span>
                        <strong>Invite your team</strong>
                        <small>Collaborate in your workspace.</small>
                      </span>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Recent activity</h2>
                    <span className="small-note">This workspace</span>
                  </div>
                  {activityList(5)}
                </section>
              </div>
            </>
          )}
          {view === "apps" && (
            <>
              <Heading
                title="Application catalog"
                description="Discover and enable Dimarak products for your workspace."
              />
              <div className="filter-bar">
                <label className="search-input">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search applications"
                    aria-label="Search applications"
                  />
                </label>
                <select
                  aria-label="Filter application category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  {[
                    "All applications",
                    ...new Set(
                      data.products.map((product) => product.category),
                    ),
                  ].map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
                <span>{filtered.length} applications</span>
              </div>
              <div className="product-grid catalog-grid">
                {filtered.map((product) => (
                  <ProductCard key={product.slug} product={product} />
                ))}
              </div>
              {!filtered.length && (
                <Empty icon={Search} title="No matching applications">
                  Try a different search or category.
                </Empty>
              )}
              <section className="panel catalog-note">
                <ShieldCheck size={23} />
                <div>
                  <h3>Workspace access</h3>
                  <p>
                    Product previews can be enabled by workspace owners. Product
                    account integration will be connected as each service is
                    developed.
                  </p>
                </div>
              </section>
            </>
          )}
          {view === "workspaces" && (
            <>
              <Heading
                title="Workspaces"
                description="Organize your applications and teams by business or project."
              >
                <button
                  className="button primary"
                  onClick={() => openDialog({ type: "workspace" })}
                >
                  <Plus size={17} /> Create workspace
                </button>
              </Heading>
              <section className="panel table-panel">
                <div className="panel-heading">
                  <h2>Your workspaces</h2>
                  <span className="small-note">
                    {data.workspaces.length} total
                  </span>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Workspace name</th>
                        <th>Role</th>
                        <th>Created</th>
                        <th>Status</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.workspaces.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="table-identity">
                              <span className="workspace-icon">
                                <Building2 size={18} />
                              </span>
                              <strong>{item.name}</strong>
                            </div>
                          </td>
                          <td>
                            <span className="role-badge">{item.role}</span>
                          </td>
                          <td>{date(item.created_at)}</td>
                          <td>
                            {item.id === workspace.id ? (
                              <Status tone="green">Current</Status>
                            ) : (
                              <Status>Available</Status>
                            )}
                          </td>
                          <td>
                            <button
                              className="button compact secondary"
                              onClick={() => {
                                void load(item.id);
                                navigate("overview");
                              }}
                            >
                              {item.id === workspace.id ? "Open" : "Switch"}{" "}
                              <ArrowRight size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
          {view === "team" && (
            <>
              <Heading
                title="Team & access"
                description={`Manage people and invitations in ${workspace.name}.`}
              >
                {owner && (
                  <button
                    className="button primary"
                    onClick={() => openDialog({ type: "invite" })}
                  >
                    <Plus size={17} /> Invite member
                  </button>
                )}
              </Heading>
              <section className="panel table-panel">
                <div className="panel-heading">
                  <h2>Members</h2>
                  <span className="small-note">
                    {data.members.length} total
                  </span>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Email address</th>
                        <th>Role</th>
                        <th>Joined</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.members.map((member) => (
                        <tr key={member.id}>
                          <td>
                            <div className="table-identity">
                              <span className="member-avatar">
                                {initials(member.name)}
                              </span>
                              <strong>
                                {member.name}
                                {member.id === account.id ? " (you)" : ""}
                              </strong>
                            </div>
                          </td>
                          <td>{member.email}</td>
                          <td>
                            <span className="role-badge">{member.role}</span>
                          </td>
                          <td>{date(member.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              {owner && (
                <section className="panel table-panel">
                  <div className="panel-heading">
                    <h2>Pending invitations</h2>
                    <span className="small-note">
                      {data.invites.length} pending
                    </span>
                  </div>
                  {data.invites.length ? (
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Email address</th>
                            <th>Expires</th>
                            <th>Status</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {data.invites.map((invite) => (
                            <tr key={invite.id}>
                              <td>{invite.email}</td>
                              <td>{date(invite.expires_at)}</td>
                              <td>
                                <Status tone="amber">Pending</Status>
                              </td>
                              <td>
                                <button
                                  className="button compact secondary"
                                  disabled={busy}
                                  onClick={() =>
                                    mutate(async () => {
                                      await request(
                                        `/workspaces/${workspace.id}/invites/${invite.id}/revoke`,
                                        "POST",
                                        {},
                                      );
                                      await load(workspace.id);
                                      flash("Invitation revoked.");
                                    })
                                  }
                                >
                                  Revoke
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty icon={Mail} title="No pending invitations">
                      Invite a teammate to share workspace access.
                    </Empty>
                  )}
                </section>
              )}
            </>
          )}
          {view === "settings" && (
            <>
              <Heading
                title="Account settings"
                description="Manage your Dimarak identity and workspace preferences."
              />
              <section className="panel settings-panel">
                <div className="panel-heading">
                  <h2>Personal profile</h2>
                  <Status tone="green">Signed in</Status>
                </div>
                <div className="profile-summary">
                  <span className="avatar profile-avatar">
                    {initials(account.name)}
                  </span>
                  <div>
                    <strong>{account.name}</strong>
                    <p>{account.email}</p>
                  </div>
                </div>
                <form
                  key={account.id + account.name}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const payload = Object.fromEntries(
                      new FormData(event.currentTarget),
                    );
                    void mutate(async () => {
                      await request("/account", "PATCH", payload);
                      await load(workspace.id);
                      flash("Profile updated.");
                    });
                  }}
                >
                  <label>
                    Display name
                    <input
                      name="name"
                      defaultValue={account.name}
                      required
                      maxLength={80}
                    />
                  </label>
                  <label>
                    Email address
                    <input value={account.email} disabled />
                  </label>
                  <button className="button primary" disabled={busy}>
                    Save profile
                  </button>
                </form>
              </section>
              <section className="panel settings-panel">
                <div className="panel-heading">
                  <h2>Workspace settings</h2>
                  <span className="role-badge">{workspace.role}</span>
                </div>
                <form
                  key={workspace.id + workspace.name}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const payload = Object.fromEntries(
                      new FormData(event.currentTarget),
                    );
                    void mutate(async () => {
                      await request(
                        `/workspaces/${workspace.id}`,
                        "PATCH",
                        payload,
                      );
                      await load(workspace.id);
                      flash("Workspace updated.");
                    });
                  }}
                >
                  <label>
                    Workspace name
                    <input
                      name="name"
                      defaultValue={workspace.name}
                      required
                      maxLength={80}
                      disabled={!owner}
                    />
                  </label>
                  <label>
                    Workspace ID
                    <input value={workspace.id} disabled />
                  </label>
                  {owner && (
                    <button className="button primary" disabled={busy}>
                      Save workspace
                    </button>
                  )}
                </form>
              </section>
              <section className="panel settings-panel">
                <div className="panel-heading">
                  <h2>Session</h2>
                  <ShieldCheck size={20} />
                </div>
                <p className="muted">
                  Signed in using{" "}
                  {mode === "demo"
                    ? "the local development account system"
                    : "Dimarak Accounts (OpenID Connect)"}
                  .
                </p>
                <button
                  className="button secondary"
                  onClick={logout}
                  disabled={busy}
                >
                  <LogOut size={16} /> Sign out
                </button>
              </section>
            </>
          )}
          {view === "help" && (
            <>
              <Heading
                title="Help & resources"
                description="Get started with the Dimarak platform."
              />
              <section className="panel help-panel">
                <div className="panel-heading">
                  <h2>Using the console</h2>
                  <BookOpen size={20} />
                </div>
                <h3>Dimarak Accounts</h3>
                <p>
                  Use one identity to manage your profile, workspaces,
                  memberships and application access. This local console uses
                  development authentication. The included Keycloak setup
                  supports a shared OpenID Connect identity provider for
                  connected products.
                </p>
                <h3>Applications</h3>
                <p>
                  Enable EmailPad or VPS Launchpad within a workspace.
                  Integration with the live products' authentication and billing
                  is a subsequent development step.
                </p>
                <h3>Invitations</h3>
                <p>
                  A workspace owner can create an invitation link for a specific
                  account email. Share this link directly with the teammate; it
                  expires after seven days.
                </p>
                <div className="help-links">
                  <button
                    className="button secondary"
                    onClick={() => navigate("workspaces")}
                  >
                    Manage workspaces <ArrowRight size={16} />
                  </button>
                  <button
                    className="button secondary"
                    onClick={() => navigate("apps")}
                  >
                    Browse applications <ArrowRight size={16} />
                  </button>
                </div>
              </section>
            </>
          )}
          <footer className="console-footer">
            <span>© 2026 Dimarak Software & Electronics</span>
            <span>
              Dimarak Console · {mode === "demo" ? "Development" : "Platform"}
            </span>
          </footer>
        </div>
      </main>
      {dialog && (
        <Modal
          title={
            dialog.type === "workspace"
              ? "Create workspace"
              : dialog.type === "invite"
                ? "Invite a member"
                : dialog.type === "search"
                  ? "Search Dimarak"
                  : dialog.product?.name || "Application"
          }
          onClose={() => {
            setDialog(null);
            setSearch("");
            setError("");
          }}
        >
          {dialog.type === "workspace" && (
            <form
              className="dialog-form"
              onSubmit={(event) => {
                event.preventDefault();
                const body = Object.fromEntries(
                  new FormData(event.currentTarget),
                );
                void mutate(async () => {
                  const result = await request<{ id: string }>(
                    "/workspaces",
                    "POST",
                    body,
                  );
                  setDialog(null);
                  await load(result.id);
                  navigate("overview");
                  flash("Workspace created.");
                });
              }}
            >
              <p>A workspace keeps your applications and team organized.</p>
              <label>
                Workspace name
                <input
                  name="name"
                  placeholder="e.g. Acme Labs"
                  autoFocus
                  required
                  maxLength={80}
                />
              </label>
              {error && <p className="form-error">{error}</p>}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setDialog(null)}
                >
                  Cancel
                </button>
                <button className="button primary" disabled={busy}>
                  Create workspace
                </button>
              </div>
            </form>
          )}
          {dialog.type === "invite" &&
            (createdLink ? (
              <div className="dialog-form">
                <p>
                  The invitation is valid for seven days and can be accepted
                  only by the invited email address.
                </p>
                <label>
                  Invitation link
                  <input readOnly value={createdLink} />
                </label>
                <button
                  className="button primary"
                  onClick={async () => {
                    await navigator.clipboard.writeText(createdLink);
                    flash("Invitation link copied.");
                  }}
                >
                  Copy invitation link
                </button>
              </div>
            ) : (
              <form
                className="dialog-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const body = Object.fromEntries(
                    new FormData(event.currentTarget),
                  );
                  void mutate(async () => {
                    const result = await request<{ token: string }>(
                      `/workspaces/${workspace.id}/invites`,
                      "POST",
                      body,
                    );
                    setCreatedLink(
                      `${location.origin}/?invite=${result.token}`,
                    );
                    await load(workspace.id);
                  });
                }}
              >
                <p>Create a secure invitation link for a teammate.</p>
                <label>
                  Email address
                  <input
                    type="email"
                    name="email"
                    placeholder="team@example.com"
                    autoFocus
                    required
                  />
                </label>
                <div className="role-info">
                  <Users size={18} /> Member · Can access enabled workspace
                  applications.
                </div>
                {error && <p className="form-error">{error}</p>}
                <div className="dialog-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={() => setDialog(null)}
                  >
                    Cancel
                  </button>
                  <button className="button primary" disabled={busy}>
                    Create invitation
                  </button>
                </div>
              </form>
            ))}
          {dialog.type === "product" && dialog.product && (
            <div className="dialog-form product-detail">
              <div className="product-detail-head">
                <ProductIcon product={dialog.product} />
                <div>
                  <p className="product-category">{dialog.product.category}</p>
                  <h3>{dialog.product.name}</h3>
                </div>
                <Status
                  tone={
                    dialog.product.enabled
                      ? "green"
                      : dialog.product.available
                        ? "amber"
                        : "neutral"
                  }
                >
                  {dialog.product.enabled ? "Enabled" : dialog.product.stage}
                </Status>
              </div>
              <p>{dialog.product.description}</p>
              <div className="detail-status">
                <strong>Workspace</strong>
                <span>{workspace.name}</span>
              </div>
              <div className="detail-status">
                <strong>Access</strong>
                <span>
                  {dialog.product.enabled
                    ? "Preview enabled"
                    : dialog.product.available
                      ? "Available to enable"
                      : "In development"}
                </span>
              </div>
              {dialog.product.connected ? (
                <p className="dev-note"><ShieldCheck size={16} /> Secure sign-in with Dimarak Accounts. Each workspace has its own application data.</p>
              ) : dialog.product.available && (
                <p className="dev-note">
                  <LockKeyhole size={16} /> App previews use their existing
                  authentication until single sign-on integration is completed.
                </p>
              )}
              {error && <p className="form-error">{error}</p>}
              <div className="dialog-actions">
                <button
                  className="button secondary"
                  onClick={() => setDialog(null)}
                >
                  Close
                </button>
                {dialog.product.enabled && dialog.product.connected ? (
                  <button className="button primary" disabled={busy} onClick={()=>mutate(async()=>{const result=await request<{url:string}>(`/workspaces/${workspace.id}/apps/${dialog.product!.slug}/launch`,"POST",{});window.location.assign(result.url);})}>Open {dialog.product.name} <ExternalLink size={16}/></button>
                ) : dialog.product.enabled && dialog.product.url ? (
                  <a
                    href={dialog.product.url}
                    target="_blank"
                    rel="noreferrer"
                    className="button primary"
                  >
                    Open preview <ExternalLink size={16} />
                  </a>
                ) : dialog.product.available &&
                  !dialog.product.enabled &&
                  owner ? (
                  <button
                    className="button primary"
                    disabled={busy}
                    onClick={() =>
                      mutate(async () => {
                        await request(
                          `/workspaces/${workspace.id}/apps/${dialog.product!.slug}`,
                          "POST",
                          {},
                        );
                        const active = { ...dialog.product!, enabled: true };
                        await load(workspace.id);
                        setDialog({ type: "product", product: active });
                        flash(`${active.name} preview enabled.`);
                      })
                    }
                  >
                    Enable preview
                  </button>
                ) : (
                  <span className="small-note">
                    {dialog.product.enabled
                      ? "Preview URL pending"
                      : dialog.product.available
                        ? "Ask your workspace owner"
                        : "Coming soon"}
                  </span>
                )}
              </div>
            </div>
          )}
          {dialog.type === "search" && (
            <div className="dialog-form">
              <label className="search-input dialog-search">
                <Search size={18} />
                <input
                  autoFocus
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search apps or console pages"
                />
              </label>
              <div className="search-results">
                {nav
                  .filter((item) =>
                    item.label.toLowerCase().includes(search.toLowerCase()),
                  )
                  .map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setDialog(null);
                        navigate(item.id);
                      }}
                    >
                      <item.icon size={18} />
                      <span>{item.label}</span>
                      <ArrowRight size={15} />
                    </button>
                  ))}
                {data.products
                  .filter((product) =>
                    `${product.name} ${product.category}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((product) => (
                    <button
                      key={product.slug}
                      onClick={() => openDialog({ type: "product", product })}
                    >
                      <ProductIcon product={product} />
                      <span>
                        {product.name}
                        <small>{product.category}</small>
                      </span>
                      <ArrowRight size={15} />
                    </button>
                  ))}
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}


