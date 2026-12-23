import { Domains } from "./Domains";
import { serverState, type Agent } from "./Servers";
import { useState, useEffect } from "react";
import { request, Table } from "../../../../packages/ui/Dashboard";
import { services, type Project } from "./PlanForm";
type Job = {
  id: string;
  operation: string;
  environment: string;
  status: string;
  created_at: string;
  result?: string;
};
const operations = {
  doctor: "Run checks",
  info: "Status",
  logs: "Logs",
  monitor: "Resources",
  scale: "Scale",
  "env-set": "Set variable",
  backup: "Backup",
  deploy: "Deploy",
};
type Operation = keyof typeof operations;
export function Operations({
  server: initialServer,
  project,
  owner,
  connect,
  edit,
  remove,
}: {
  server: string;
  project: Project;
  owner: boolean;
  connect: () => void;
  edit: () => void;
  remove: () => void;
}) {
  const [status,setStatus] = useState(initialServer);
  const [domains,showDomains]=useState(false);
  const { id, plan } = project;
  const [jobs, setJobs] = useState<Job[]>(),
    [environment, setEnvironment] = useState(plan.environments[0].name),
    [email, setEmail] = useState("");
  const [kind, select] = useState<Operation>(),
    [busy, wait] = useState(false),
    [notice, notify] = useState(""),
    [revision, refresh] = useState(0);
  const target = plan.environments.find(env => env.name===environment)!;
  const internal = target.domain.endsWith(".internal.invalid");
  const destination = internal ? "127.0.0.1:"+target.hostPort : target.domain;
  const deploying = jobs?.some(job=>job.operation==="deploy" && ["queued","running"].includes(job.status));
  const server = deploying && status==="Offline" ? "Deployment in progress" : status;
  const url = "/api/plans/" + id + "/jobs";
  useEffect(() => {
    let alive = true;
    async function poll() {
      try {
        const result = await request<{ jobs: Job[]; agent: Pick<Agent,"lastSeen"|"pending"> | null }>(url);
        if (alive) {
          setJobs(result.jobs);
          setStatus(result.agent ? serverState(result.agent) : "Not connected");
          if (!result.jobs.some(job=>job.status==="running" || job.status==="queued"))
            notify(value=>value==="Operation queued for the VPS agent." ? "" : value);
        }
      } catch (e) {
        if (alive) notify((e as Error).message);
      }
    }
    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [url, revision]);
  async function queue(operation: Operation, fields?: FormData) {
    if (
      operation === "deploy" &&
      !confirm(
        "Deploy " + plan.repository + " (" + target.branch + ") to " + destination +
          " on " + plan.vps + " in " + environment + "? This can change running services and install server software.",
      )
    )
      return;
    if (!fields && ["scale", "env-set", "backup"].includes(operation)) {
      select(operation);
      return;
    }
    const input = fields
      ? operation === "scale"
        ? { count: Number(fields.get("count")) }
        : Object.fromEntries(fields)
      : { email: email.trim() };
    wait(true);
    notify("");
    try {
      await request(url, { operation, environment, ...input });
      refresh((n) => n + 1);
      notify("Operation queued for the VPS agent.");
      select(undefined);
    } catch (e) {
      notify((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <p>
        {plan.repository} · {plan.vps}
      </p>
      <div className="github-actions">
        <button aria-pressed={!domains} className={"button "+(!domains?"primary":"secondary")} onClick={()=>showDomains(false)}>Deployment</button>
        <button aria-pressed={domains} className={"button "+(domains?"primary":"secondary")} onClick={()=>showDomains(true)}>Domains</button>
      </div>
      {domains ? <Domains project={project} owner={owner} edit={edit}/> : <>
      <div className="detail-grid">
        <div>
          <small>App port</small>
          <strong>{plan.appPort}</strong>
        </div>
        <div>
          <small>SSH port</small>
          <strong>{plan.sshPort}</strong>
        </div>
        <div>
          <small>Services</small>
          {(Object.keys(services) as (keyof typeof services)[])
            .filter((key) => plan.environments.some((env) => env[key]))
            .map((key) => (
              <span key={key} className="chip">
                {services[key]}
              </span>
            ))}
        </div>
      </div>
      <section className="operations">
        <h3>Deploy to VPS</h3>
        <p>{plan.vps} · {server} · {target.branch} → {destination}</p>
        {internal ? <p className="vps-note">Internal only. To publish later, edit the plan, choose a domain type and redeploy.</p> : <p className="vps-note">Review DNS in Domains before deploying and set any required environment variables.</p>}
        {owner && (
          <>
            <div className="field-grid">
              <label>
                Environment
                <select
                  value={environment}
                  disabled={busy || !!kind}
                  onChange={(e) => setEnvironment(e.target.value as typeof environment)}
                >
                  {plan.environments.map((env) => (
                    <option key={env.name}>{env.name}</option>
                  ))}
                </select>
              </label>
              {!internal && <label>
                HTTPS certificate email
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>}
            </div>
            {!kind && <div className="github-actions">
              {server==="Not connected" || server==="Enrollment expired" ?
                <button className="button primary" onClick={connect}>Connect VPS</button> :
                <button className="button primary" disabled={busy || server!=="Online" || deploying || !jobs}
                  onClick={()=>queue("deploy")}>{deploying ? "Deployment in progress" : "Deploy to " + environment}</button>}
              {server==="Offline" && <span>Waiting for the VPS agent to reconnect.</span>}
            </div>}
            {kind ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void queue(kind, new FormData(e.currentTarget));
                }}
              >
                <h3>
                  {operations[kind]} · {environment}
                </h3>
                {kind === "scale" ? (
                  <label>
                    Replicas
                    <input name="count" type="number" min={1} max={8} defaultValue={2} required />
                  </label>
                ) : kind === "backup" ? (
                  <>
                    <label>
                      Public age recipient
                      <input name="recipient" placeholder="age1…" required />
                    </label>
                    <p>Install age on the VPS and keep the recovery key elsewhere.</p>
                  </>
                ) : (
                  <>
                    <label>
                      Variable name
                      <input name="name" required autoComplete="off" />
                    </label>
                    <label>
                      Value
                      <input name="value" type="password" autoComplete="new-password" />
                    </label>
                    <p>Redeploy after saving to apply the variable.</p>
                  </>
                )}
                <div className="dialog-actions">
                  <button className="button secondary" type="button" onClick={() => select(undefined)}>
                    Cancel
                  </button>
                  <button className="button primary" disabled={busy}>
                    {operations[kind]}
                  </button>
                </div>
              </form>
            ) : (
              <div className="dialog-actions">
                {(Object.keys(operations) as Operation[]).filter(op=>op!=="deploy").map((op) => (
                  <button
                    key={op}
                    className="button secondary"
                    disabled={busy}
                    onClick={() => queue(op)}
                  >
                    {operations[op]}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {notice && <p role="status">{notice}</p>}
        <h3>Operation history</h3>
        {!jobs
          ? "Loading…"
          : jobs.length
            ? jobs.map((job) => (
                <details className="job" key={job.id}>
                  <summary>
                    {job.operation} · {job.environment} · <strong>{job.status}</strong> ·{" "}
                    {new Date(job.created_at).toLocaleString()}
                  </summary>
                  <pre>{job.result || "Waiting for the VPS agent."}</pre>
                </details>
              ))
            : "No operations yet."}
      </section>
      <h3>Environments</h3>
      <Table columns={["Environment", "Branch", "Hostname", "VPS port"]}>
        {plan.environments.map((env) => (
          <tr key={env.name}>
            <td>{env.name}</td>
            <td>{env.branch}</td>
            <td>{env.domain.endsWith(".internal.invalid") ? "Internal only" : env.domain}</td>
            <td>{env.hostPort}</td>
          </tr>
        ))}
      </Table>

      <div className="dialog-actions">
        {owner && (
          <>
            <button className="button danger" onClick={remove}>
              Delete plan
            </button>
            <button className="button secondary" onClick={edit}>
              Edit plan
            </button>
          </>
        )}
        <a
          className="button primary"
          href={"/api/plans/" + id + "/export"}
          download={plan.app + ".dimarak-vps.json"}
        >
          ↓ Download deployment plan
        </a>
      </div>
      </>}
    </>
  );
}
