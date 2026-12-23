import { useState, useEffect, type FormEvent } from "react";
import { request } from "../../../../packages/ui/Dashboard";
export const services = {
  postgres: "PostgreSQL",
  redis: "Redis",
  prisma: "Prisma migrations",
  actions: "GitHub Actions",
};
type Environment = {
  name: "production" | "development";
  hostPort: number;
  domain: string;
  branch: string;
} & Record<keyof typeof services, boolean>;
export type Plan = {
  app: string;
  repository: string;
  vps: string;
  appPort: number;
  sshPort: number;
  environments: Environment[];
};
export type Project = {
  id: string;
  version: number;
  updatedAt: string;
  plan: Plan;
  dns: { domain: string; type: string; value: string }[];
};
export type Draft = { plan: Plan; discoveryId: string };
type Repo = { fullName: string; defaultBranch: string; private: boolean };
type Github = { configured: boolean; connected: boolean; installUrl: string };
type Installation = { login: string; url: string };

export async function change<T>(url: string, method: string, body?: object): Promise<T> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const result = await res.json();
  if (!res.ok) throw Error(result.error || "Request failed.");
  return result;
}
type Props = { servers:string[]; repository?:string; project?: Project; draft?: Draft; close: () => void; saved: (id: string) => void };

function Fields({
  name,
  env,
  branches,
  fallback,
  confirm,
}: {
  name: Environment["name"];
  env?: Environment;
  branches?: string[];
  fallback?: string;
  confirm: boolean;
}) {
  const prod = name === "production";
  const branch = confirm ? "" : env?.branch || (prod ? fallback || "main" : "dev");
  return (
    <fieldset className="environment">
      <legend>{prod ? "Production" : "Development"} environment</legend>
      <div className="field-grid">
        <label>
          Git branch
          {branches ? (
            <select
              name={name + ".branch"}
              defaultValue={branches.includes(branch) ? branch : fallback}
              required
            >
              {branches.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          ) : (
            <input
              name={name + ".branch"}
              defaultValue={branch}
              required
              placeholder={confirm ? "Confirm deployed branch" : undefined}
            />
          )}
        </label>
        <label>
          Application hostname
          <input
            name={name + ".domain"}
            defaultValue={env?.domain}
            placeholder={prod ? "api.example.com" : "dev-api.example.com"}
            required
          />
        </label>
        <label>
          VPS loopback port
          <input
            name={name + ".hostPort"}
            type="number"
            min={1024}
            max={65535}
            defaultValue={env?.hostPort || (prod ? 13000 : 13001)}
            required
          />
        </label>
      </div>
      <div className="checks">
        {Object.entries(services).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              name={name + "." + key}
              defaultChecked={env?.[key as keyof typeof services]}
            />{" "}
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PlanForm({ project, draft, close, saved, servers, repository }: Props) {
  const plan = project?.plan ?? draft?.plan;
  const [repo, choose] = useState(plan?.repository || repository || ""),
    [dev, setDev] = useState(!!plan?.environments.some((e) => e.name === "development"));
  const [github, setGithub] = useState<Github>(),
    [repos, setRepos] = useState<Repo[]>(),
    [links, setLinks] = useState<Installation[]>([]);
  const [branches, setBranches] = useState<string[]>(),
    [revision, retry] = useState(0);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [loading, progress] = useState(!draft);
  const selected = repos?.find((r) => r.fullName === repo);
  useEffect(() => {
    if (draft) return;
    let alive = true;
    async function load() {
      progress(true);
      fail("");
      const status = await request<Github>("/api/github");
      if (!alive) return;
      setGithub(status);
      if (!status.connected) return;
      const { repositories } = await request<{ repositories: Repo[] }>("/api/github/repositories");
      if (!alive) return;
      setRepos(repositories);
      const { installations } = await request<{ installations: Installation[] }>(
        "/api/github/installations",
      );
      if (alive) setLinks(installations);
    }
    load()
      .catch((e) => alive && fail(e.message))
      .finally(() => alive && progress(false));
    return () => {
      alive = false;
    };
  }, [draft, revision]);
  useEffect(() => {
    if (!selected) return;
    let alive = true;
    request<{ branches: string[] }>(
      "/api/github/branches?repository=" + encodeURIComponent(selected.fullName),
    )
      .then((r) => {
        if (alive) { setBranches(r.branches); if (!r.branches.length) fail("No branches found. Push a commit to GitHub first."); }
      })
      .catch((e) => alive && fail(e.message));
    return () => {
      alive = false;
    };
  }, [selected, revision]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const input = {
      repository: repo,
      app: data.get("app"),
      vps: data.get("vps"),
      sshPort: Number(data.get("sshPort")),
      appPort: Number(data.get("appPort")),
      environments: (dev ? ["production", "development"] : ["production"]).map((name) => ({
        name,
        branch: data.get(name + ".branch"),
        domain: data.get(name + ".domain"),
        hostPort: Number(data.get(name + ".hostPort")),
        ...Object.fromEntries(Object.keys(services).map((k) => [k, data.has(name + "." + k)])),
      })),
    };
    wait(true);
    fail("");
    try {
      const result = await change<{ id: string }>(
        project ? "/api/plans/" + project.id : "/api/plans",
        project ? "PATCH" : "POST",
        { plan: input, version: project?.version, discoveryId: draft?.discoveryId },
      );
      saved(result.id);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <form id="project-form" onSubmit={submit}>
      {draft && (
        <p className="notice">
          Review the imported settings and enter the actual Git branches before saving.
        </p>
      )}
      <div className="field-grid">
        <label>
          GitHub repository
          {repos ? (
            <select
              required
              name="repository"
              value={selected ? repo : ""}
              onChange={(e) => {
                choose(e.target.value);
                setBranches(undefined);
                fail("");
              }}
            >
              <option value="">Select a repository</option>
              {repos.map((r) => (
                <option key={r.fullName} value={r.fullName}>
                  {r.fullName}
                  {r.private ? " · Private" : ""}
                </option>
              ))}
            </select>
          ) : (
            <input
              name="repository"
              value={repo}
              onChange={(e) => choose(e.target.value)}
              readOnly={!!draft}
              placeholder="owner/repository"
              maxLength={201}
              required
            />
          )}
        </label>
        <label>
          App name
          <input name="app" required maxLength={40} defaultValue={plan?.app} readOnly={!!draft} />
        </label>
        <label>
          VPS IP or hostname
          <input name="vps" required list="registered-servers" defaultValue={plan?.vps ?? (servers.length===1 ? servers[0] : "")} readOnly={!!draft} />
          <datalist id="registered-servers">{servers.map(address=><option key={address} value={address}/>)}</datalist>
        </label>
        <label>
          SSH port
          <input
            type="number"
            name="sshPort"
            min={1}
            max={65535}
            defaultValue={plan?.sshPort ?? 22}
            required
          />
        </label>
        <label>
          App container port
          <input
            name="appPort"
            type="number"
            min={1}
            max={65535}
            required
            defaultValue={plan?.appPort ?? 3000}
          />
        </label>
      </div>
      {github && !github.connected && (
        <a href="#github" onClick={close}>
          Connect GitHub to select a repository
        </a>
      )}
      {repos && github && (
        <details className="repo-controls">
          <summary>Add GitHub repositories</summary>
          <div className="repo-links">
            {links.map((item) => (
              <a key={item.url} href={item.url} target="_blank" rel="noreferrer">
                Manage {item.login} repositories ↗
              </a>
            ))}
            <a href={github.installUrl} target="_blank" rel="noreferrer">
              Install on another account ↗
            </a>
            <a href="https://github.com/new" target="_blank" rel="noreferrer">
              Create a repository ↗
            </a>
          </div>
          <button className="button secondary" type="button" onClick={() => retry((n) => n + 1)}>
            Refresh repositories
          </button>
        </details>
      )}
      {loading && <p role="status">Checking GitHub…</p>}
      {(["production", "development"] as const).map((name) => (
        <div key={name}>
          {name === "development" && (
            <label className="toggle">
              <input type="checkbox" checked={dev} onChange={(e) => setDev(e.target.checked)} /> Add a
              separate development environment
            </label>
          )}
          {(name === "production" || dev) && (
            <Fields
              name={name}
              env={plan?.environments.find((e) => e.name === name)}
              confirm={!!draft}
              branches={branches}
              fallback={selected?.defaultBranch}
            />
          )}
        </div>
      ))}
      {error && (
        <p className="form-error" role="alert">
          {error}{" "}
          <button type="button" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        </p>
      )}
      <div className="dialog-actions">
        <button className="button secondary" type="button" onClick={close}>
          Cancel
        </button>
        <button
          type="submit"
          className="button primary"
          disabled={busy || loading || (!!selected && !branches?.length)}
        >
          {project ? "Save changes" : draft ? "Import project" : "Create project"}
        </button>
      </div>
    </form>
  );
}
