import { useEffect, useRef, useState, useCallback, type ReactNode } from "react";
import Head from "next/head";
export type Workspace = { name: string; email: string; workspaceName: string; role: string };
type Navigation = {
  apps: { slug: string; name: string; connected: boolean }[];
  workspace: Workspace;
  portal: string;
};
type Session = { authenticated: boolean; integrated?: boolean; portal: string };
type Product = "emailpad" | "vpspad";
const names = { emailpad: "EmailPad", vpspad: "VPS Launchpad" };
export async function request<T>(url: string, input?: object): Promise<T> {
  const response = await fetch(
    url,
    input
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }
      : undefined,
  );
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(result.error || "Request failed"), { status: response.status });
  return result;
}
export function useDashboard<T>(url: string, interval: number) {
  const [data, setData] = useState<T>(),
    [session, setSession] = useState<Session>(),
    [error, fail] = useState("");
  const version = useRef(0);
  const refresh = useCallback(
    async (sessionOnly = false) => {
      const id = ++version.current;
      try {
        const session = await request<Session>("/api/session");
        if (id !== version.current) return;
        setSession(session);
        if (!session.authenticated) {
          setData(undefined);
          return;
        }
        if (sessionOnly) return;
        const result = await request<T>(url);
        if (id === version.current) {
          setData(result);
          fail("");
        }
      } catch (e) {
        if (id === version.current) {
          if (e instanceof Error && "status" in e && e.status === 401) setData(undefined);
          fail(e instanceof Error ? e.message : "Connection failed");
        }
      }
    },
    [url],
  );
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh(Boolean(document.querySelector("dialog[open]")));
    }, interval);
    return () => {
      version.current++;
      clearInterval(timer);
    };
  }, [refresh, interval]);
  return { data, refresh, session, error };
}
export function Gate({
  product,
  session,
  error,
  refresh,
}: {
  product: Product;
  session?: Session;
  error: string;
  refresh: () => Promise<void>;
}) {
  const [problem, setProblem] = useState("");
  const name = names[product];
  if ((!session && !error) || (session?.authenticated && !error))
    return (
      <div className="boot-loading" role="status">
        <div className="view-skeleton" aria-label={"Loading " + name}>
          <i />
          <i />
          <i />
        </div>
      </div>
    );
  const email = product === "emailpad";
  const admin = email && session && !session.integrated && !session.authenticated;
  const url = session?.portal ? new URL(session.portal, location.href) : null;
  url?.searchParams.set("open", product);
  return (
    <main className={email ? "login" : "signin"}>
      <div className={email ? "panel login-card" : "signin-card"}>
        <div className="brand">
          {email ? (
            <>
              <span className="logo">✳</span>EmailPad
            </>
          ) : (
            <>
              <span className="brand-mark">
                D<span>.</span>
              </span>{" "}
              dimarak.
            </>
          )}
        </div>
        <h1>{admin ? "Welcome back" : email ? "Connect your workspace" : "Sign in to VPS Launchpad"}</h1>
        {admin ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await request("/api/session", Object.fromEntries(new FormData(e.currentTarget)));
                await refresh();
              } catch (e) {
                setProblem((e as Error).message);
              }
            }}
          >
            <label>
              Admin token
              <input name="token" type="password" required autoComplete="current-password" />
            </label>
            <button className="primary">Sign in</button>
          </form>
        ) : (
          <>
            <p>
              Open {name} from your Dimarak workspace to{" "}
              {email
                ? "access your team's domains, inboxes and sending activity."
                : "manage your deployment plans."}
            </p>
            {url && (
              <a className={email ? "primary portal-link" : "button primary"} href={url.href}>
                Continue with Dimarak Accounts →
              </a>
            )}
          </>
        )}
        {(problem || error) && (
          <p role="alert" className="error">
            {problem || error}
          </p>
        )}
        {error && <button onClick={refresh}>Try again</button>}
      </div>
    </main>
  );
}
export function usePage(labels: Record<string, string>) {
  const [page, setPage] = useState("overview");
  useEffect(() => {
    const sync = () => {
      const hash = location.hash.slice(1);
      setPage(Object.hasOwn(labels, hash) ? hash : "overview");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [labels]);
  return page;
}
export function Sidebar({
  items,
  page,
  label,
}: {
  items: Record<string, string>;
  page: string;
  label: string;
}) {
  return (
    <nav aria-label={label}>
      <div className="nav-label">{label}</div>
      {Object.entries(items).map(([key, text]) => (
        <a
          key={key}
          data-page={key}
          aria-current={key === page ? "page" : undefined}
          className={key === page ? "active" : ""}
          href={"#" + key}
        >
          <span aria-hidden="true">{text.split(" ")[0]}</span>
          {text.slice(text.indexOf(" ") + 1)}
        </a>
      ))}
    </nav>
  );
}
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="actions flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
export function Table({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap relative overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function AppBar({ product }: { product: Product }) {
  const [data, setData] = useState<Navigation>(),
    [menu, open] = useState<"apps" | "account" | null>(null),
    [status, notify] = useState("");
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const abort = new AbortController();
    fetch("/api/navigation", { signal: abort.signal })
      .then((r) => (r.ok ? r.json() : undefined))
      .then(setData)
      .catch(() => {});
    const close = (e: MouseEvent) => {
      if (!bar.current?.contains(e.target as Node)) open(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        bar.current?.querySelector<HTMLButtonElement>("[aria-expanded=true]")?.focus();
        open(null);
      }
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", key);
    return () => {
      abort.abort();
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", key);
    };
  }, []);
  if (!data) return null;
  const { workspace, apps, portal } = data;
  function link(hash: string) {
    const url = new URL(portal, location.href);
    url.search = "";
    url.hash = hash;
    return url.href;
  }
  async function launch(target: string) {
    notify("Opening application…");
    try {
      const result = await request<{ url: string }>("/api/switch", { target });
      location.assign(result.url);
    } catch {
      notify("Unable to switch. Open Dimarak Console to sign in again.");
    }
  }
  return (
    <header id="dimarak-shell" data-app={product} className="dimarak-bar" ref={bar}>
      <a className="ds-brand" href={link("overview")}>
        <span className="ds-mark">D</span>
        <span className="ds-word">dimarak.</span>
      </a>
      <span className="ds-divider" />
      <div className="ds-switcher">
        <button
          className="ds-trigger transition-colors motion-reduce:transition-none"
          aria-expanded={menu === "apps"}
          onClick={() => open(menu === "apps" ? null : "apps")}
        >
          <span className="ds-grid">▦</span>
          <span>{names[product]}</span>
          <span className="ds-chevron">⌄</span>
        </button>
        <div className="ds-menu" hidden={menu !== "apps"}>
          <strong className="ds-menu-title">Switch application</strong>
          <small className="ds-menu-sub">{workspace.workspaceName}</small>
          <a className="ds-item" href={link("overview")}>
            <span className="ds-item-icon">⌂</span>
            <span className="ds-item-name">Dimarak Console</span>
          </a>
          {apps.map((app) => (
            <button
              key={app.slug}
              className="ds-item"
              disabled={app.slug === product || !app.connected || status === "Opening application…"}
              onClick={() => launch(app.slug)}
            >
              <span className="ds-item-icon">{app.slug === "emailpad" ? "✉" : "▤"}</span>
              <span className="ds-item-name">{app.name}</span>
              {app.slug === product && <small className="ds-current">Current</small>}
            </button>
          ))}
          {status && (
            <p role="status" className="ds-feedback">
              {status}
            </p>
          )}
        </div>
      </div>
      <span className="ds-spacer" />
      <span className="ds-workspace">{workspace.workspaceName}</span>
      <div className="ds-account">
        <button
          className="ds-avatar"
          aria-label="Account menu"
          aria-expanded={menu === "account"}
          onClick={() => open(menu === "account" ? null : "account")}
        >
          {(workspace.name || "D")
            .split(/\s+/)
            .slice(0, 2)
            .map((x) => x[0])
            .join("")
            .toUpperCase()}
        </button>
        <div className="ds-menu ds-account-menu" hidden={menu !== "account"}>
          <strong className="ds-menu-title">{workspace.name}</strong>
          <small className="ds-menu-sub">{workspace.email}</small>
          <a className="ds-item" href={link("settings")}>
            Account settings
          </a>
          <a className="ds-item" href={link("workspaces")}>
            Switch workspace
          </a>
        </div>
      </div>
    </header>
  );
}
export function ProductPage({ product, children }: { product: Product; children: ReactNode }) {
  return (
    <>
      <Head>
        <title>{names[product] + " | Dimarak"}</title>
      </Head>
      {children}
    </>
  );
}
