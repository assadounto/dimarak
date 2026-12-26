import { repositoryList, appName, suggestedPorts } from "./repositories";
import { useState, useEffect, type FormEvent } from "react";
import { request } from "../../../../packages/ui/Dashboard";
export const services = {
  postgres: "PostgreSQL",
  redis: "Redis",
  prisma: "Prisma migrations",
  actions: "GitHub Actions",
};
type ProcessSpec={name:string;command:string;minutes:number};
type Profile={framework:string;port:number;build:string;start:string;warning:string;homepage:boolean;compose?:string;sha:string};
type Environment = {
  archived?:boolean;
  workers?:ProcessSpec[];
  name: "production" | "development";
  hostPort: number;
  homepageCheck?: boolean;
  domain: string;
  aliases?:string[];
  rules?:{from:string;to:string;kind:string}[];
  redirect?:boolean;
  routed?:boolean;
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
type Props = { platformOwner:boolean; plans:Project[]; servers:string[]; repository?:string; project?: Project; draft?: Draft; close: () => void; saved: (id: string) => void };

function Processes({name,initial=[]}:{name:string;initial?:ProcessSpec[]}){
  const [jobs,set]=useState(initial);
  function edit(i:number,change:Partial<ProcessSpec>){set(rows=>rows.map((row,k)=>k===i?{...row,...change}:row))}
  return <details className="repo-controls">
    <summary>Background workers & scheduled jobs · {jobs.length}</summary>
    <p>Each process runs in its own container with the app image and variables. Use simple command arguments without secrets or shell syntax.</p>
    <input type="hidden" name={name+".workers"} value={JSON.stringify(jobs)}/>
    {jobs.map((job,i)=><fieldset key={i}>
      <legend>Process {i+1}</legend>
      <div className="field-grid">
        <label>Name<input required pattern="[a-z][a-z0-9\-]*" maxLength={24} value={job.name} placeholder="queue" onChange={e=>edit(i,{name:e.target.value})}/></label>
        <label>Command<input required maxLength={300} value={job.command} placeholder="node worker.js" onChange={e=>edit(i,{command:e.target.value})}/></label>
        <label>Repeat after (minutes)<input type="number" min="0" max="43200" required value={job.minutes} onChange={e=>edit(i,{minutes:Number(e.target.value)})}/></label>
        <button type="button" className="button secondary" onClick={()=>set(jobs.filter((_,k)=>i!==k))}>Remove process</button>
      </div>
    </fieldset>)}
    <small>Zero keeps a worker running. A timed job starts immediately and waits after each run. Timed jobs need /bin/sh and sleep in the image.</small>
    {jobs.length<6&&<button type="button" className="button secondary" onClick={()=>set([...jobs,{name:"",command:"",minutes:0}])}>Add process</button>}
  </details>
}
function Fields({
  home,onBranch,
  projectName, managed,
  name,
  env,
  branches,
  fallback,
  port,
  confirm,
}: {
  home?:boolean;onBranch?:(value:string)=>void;
  projectName: string; managed:boolean;
  name: Environment["name"];
  env?: Environment;
  branches?: string[];
  fallback?: string;
  port?: number;
  confirm: boolean;
}) {
  const suffix=".deploy.dimarak.com";
  const [mode,setMode]=useState(env?.domain.endsWith(suffix) ? "managed" : env?.domain.endsWith(".internal.invalid") ? "internal" : "custom");
  const internal=mode==="internal";
  const [label,setLabel]=useState<string|undefined>(env?.domain.endsWith(suffix)?env.domain.slice(0,-suffix.length):undefined);
  const slug=label ?? (projectName + (name==="development"?"-dev":""));
  const prod = name === "production";
  const branch = env?.branch || (confirm ? "" : prod ? fallback || "main" : "dev");
  return (
    <fieldset className="environment">
      <legend>{prod ? "Production" : "Development"} environment</legend>
      <div className="field-grid">
        <label>
          Git branch
          {branches ? (
            <select
              onChange={e=>onBranch?.(e.target.value)} name={name + ".branch"}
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
        <label>Domain type
          <select name={name+".mode"} value={mode} onChange={e=>setMode(e.target.value)}>
            <option value="internal">Internal only</option>
            <option value="managed" disabled={!managed}>Dimarak subdomain</option>
            <option value="custom">Custom domain</option>
          </select>
        </label>
        {internal ? <p className="vps-note">Private on the VPS. Attach a hostname later.</p> : mode==="managed" ?
          <label>Subdomain
            <input value={slug} onChange={e=>setLabel(e.target.value.toLowerCase())} maxLength={63} required pattern="[a-z0-9][a-z0-9\-]*" />
            <input type="hidden" name={name+".domain"} value={slug+suffix}/>
            <small>{slug}{suffix}</small>
          </label> :
          <label>Custom domain
            <input name={name+".domain"} defaultValue={env && !env.domain.endsWith(".internal.invalid") && !env.domain.endsWith(suffix) ? env.domain : ""}
              placeholder={prod?"app.example.com":"dev.example.com"} required/>
            <small>Save to see where to point your domain.</small>
          </label>}
        {!managed && <small>Dimarak names are managed by the platform owner on the shared VPS.</small>}
        <label>
          VPS loopback port
          <input
            key={port}
            name={name + ".hostPort"}
            type="number"
            min={1024}
            max={65535}
            defaultValue={env?.hostPort ?? port}
            required
          />
        </label>
      </div>
      <div className="checks">
        <label><input type="checkbox" key={String(internal)+String(home)} name={name+".homepageCheck"} defaultChecked={internal || (env?.homepageCheck??home)} disabled={internal}/> Check homepage instead of /health</label>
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
      {!confirm&&<Processes name={name} initial={env?.workers}/>}
    </fieldset>
  );
}

export function PlanForm({ platformOwner, plans, project, draft, close, saved, servers, repository }: Props) {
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
  const [account, setAccount] = useState("");
  const { active, accounts, matches } = repositoryList(repos ?? [], account);
  const [name, setName] = useState(plan?.app ?? appName(repo));
  const [vps, setVps] = useState(plan?.vps ?? (servers.length === 1 ? servers[0] : ""));
  const ports = suggestedPorts(plans.filter(p=>p.plan.vps===vps && p.id!==project?.id)
    .flatMap(p=>p.plan.environments.map(env=>env.hostPort)));
  const [branch,setBranch]=useState(""),[profile,detect]=useState<Profile>(),[detection,describe]=useState("");
  const [portOverride,setPort]=useState<string>();
  function selectRepo(value:string) {
    setBranch("");detect(undefined);setPort(undefined);
    if (!plan && (!name || name === appName(repo))) setName(appName(value));
    choose(value);
    setBranches(undefined);
    fail("");
  }
  const nameForDomain = name;
  const selected = repos?.find((r) => r.fullName === repo);
  const [includeProduction,setIncludeProduction]=useState(!plan||plan.environments.some(e=>e.name==="production"));
  const production=plan?.environments.find(e=>e.name==="production");
  const source=branch||production?.branch||selected?.defaultBranch;
  useEffect(()=>{
    detect(undefined);describe("");
    if(!selected||!source||draft)return;
    let alive=true;
    describe("Detecting framework and build settings…");
    request<Profile>("/api/github/profile",{repository:selected.fullName,branch:source}).then(info=>{
      if(alive){detect(info);describe("")}
    }).catch(e=>{if(alive)describe(e.message)});
    return ()=>{alive=false};
  },[selected,source,draft]);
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
      environments: [...(includeProduction?["production"]:[]),...(dev?["development"]:[])].map((name) => ({
        name,
        branch: data.get(name + ".branch"),
        workers:JSON.parse(String(data.get(name+".workers")||"[]")),
        internal: data.get(name + ".mode")==="internal",
        homepageCheck: data.has(name + ".homepageCheck") || data.get(name + ".mode")==="internal",
        domain: data.get(name + ".domain"),
        hostPort: Number(data.get(name + ".hostPort")),
        ...Object.fromEntries(Object.keys(services).map((k) => [k, data.has(name + "." + k)])),
      })),
    };
    const conflict = plans.find(p=>p.id!==project?.id && p.plan.vps===vps.trim() &&
      (p.plan.app===name.trim() || p.plan.environments.some(env=>input.environments.some(next=>
        env.domain===String(next.domain).trim().toLowerCase() || env.hostPort===next.hostPort))));
    if (conflict) {
      fail("The app name, hostname or VPS port is already used by " + conflict.plan.app + ". Choose different settings or open that project.");
      return;
    }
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
          Confirm the Git branches and keep the scanned ports and domains. Saving leaves the running app unchanged.
        </p>
      )}
      <div className="field-grid">
        {repos && <label>
          GitHub account
          <select value={active} onChange={e=>{
            const value=e.target.value;
            setAccount(value);
            if(value && repo.split("/")[0]!==value) selectRepo("");
          }}>
            <option value="">All accounts ({repos.length})</option>
            {accounts.map(([login,count])=><option key={login} value={login}>{login} ({count})</option>)}
          </select>
        </label>}
        <label>
          GitHub repository
          {repos ? (
            <select
              required
              name="repository"
              value={selected ? repo : ""}
              onChange={(e) => selectRepo(e.target.value)}
            >
              <option value="">Select a repository</option>
              {matches.map((r) => (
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
              onChange={(e) => selectRepo(e.target.value)}
              readOnly={!!draft}
              placeholder="owner/repository"
              maxLength={201}
              required
            />
          )}
        </label>
        <label>
          App name
          <input name="app" required maxLength={40} value={name} onChange={e=>setName(e.target.value)} readOnly={!!draft} />
        </label>
        <label>
          VPS IP or hostname
          <input name="vps" required list="registered-servers" value={vps} onChange={e=>setVps(e.target.value)} readOnly={!!draft} />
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
            value={portOverride??plan?.appPort??profile?.port??3000}
            onChange={e=>setPort(e.target.value)}
          />
        </label>
      </div>
      {!draft&&<section className="vps-note" aria-live="polite">
        {profile&&<><strong>{profile.framework} · {source} · {profile.sha.slice(0,7)}</strong>
          <p>{profile.build} → {profile.start}</p>{profile.warning&&<p>{profile.warning}</p>}
          {profile.compose&&<p>Found {profile.compose}. Use the multi-service workflow below to deploy the entire stack.</p>}</>}
        {detection||(!profile?"Select a connected repository for automatic detection. Manual repositories are detected on the VPS.":"")}
        <small>Match the app to the container port. Public apps need DNS verification before HTTPS is enabled.</small>
      </section>}
      {!draft&&<details className="repo-controls">
        <summary>Docker Compose & multi-service projects</summary>
        <p>For one web image, add workers below. For multiple images, download the CLI, run <code>vps-launchpad setup</code> and choose Multi-service project → GitHub. Review the Compose services and deploy, then import the stack from the server.</p>
        <a href="/api/cli/download">Download Launchpad CLI</a>
      </details>}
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
          {name==="production"&&!production&&plan&&<label className="toggle"><input type="checkbox" checked={includeProduction} onChange={e=>setIncludeProduction(e.target.checked)}/> Add production</label>}
          {name === "development" && (
            <label className="toggle">
              <input type="checkbox" checked={dev} onChange={(e) => setDev(e.target.checked)} /> Add a
              separate staging / development environment
            </label>
          )}
          {(name === "production" ? includeProduction : dev) && (
            <Fields
              name={name}
              onBranch={name==="production"?setBranch:undefined}
              home={name==="production"?profile?.homepage:undefined}
              env={plan?.environments.find((e) => e.name === name)}
              projectName={nameForDomain}
              managed={platformOwner && vps.trim()==="187.7.23.201"}
              port={ports[name==="production" ? 0 : 1]}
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
          disabled={busy || profile?.framework==="Docker Compose" || detection.startsWith("Detecting") || loading || (!!github?.connected && (!selected || !branches?.length))}
        >
          {project ? "Save changes" : draft ? "Import project" : "Create project & review deployment"}
        </button>
      </div>
    </form>
  );
}
