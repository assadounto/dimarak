"use client";
import { ProductShell } from "../../../../packages/ui/ProductShell";

import { useEffect, useReducer, useState } from "react";
import {
  Gate,
  Heading,
  Table,
  request,
  useDashboard,
  usePage,
  type Workspace,
} from "../../../../packages/ui/Dashboard";
import { useWorkflows } from "./Workflows";
import type { Project as Plan } from "./PlanForm";
import { DeploymentOverview } from "./DeploymentOverview";
import { Guide } from "./Guide";

const items = {
  overview: "Overview",
  projects: "Projects",
  agents: "VPS servers",
  github: "GitHub",
  guide: "Setup guide",
};

type Data = { workspace: Workspace; plans: Plan[] };

function Plans({ plans, owner }: { plans: Plan[]; owner: boolean }) {
  if (!plans.length)
    return (
      <div className="empty">
        <div className="empty-icon">▤</div>
        <h3>No deployment plans yet</h3>
        <p>Connect a GitHub project, set its environment and prepare it for your VPS.</p>
        {owner && (
          <button className="button primary" data-action="create">
            Create project
          </button>
        )}
      </div>
    );
  return (
    <Table columns={["Project", "VPS", "Environments", "Status", "Updated", ""]}>
      {plans.map(({ plan, id, updatedAt }) => (
        <tr key={id}>
          <td>
            <strong>{plan.app}</strong>
            <small>{plan.repository}</small>
          </td>
          <td>
            {plan.vps}
            <small>SSH port {plan.sshPort}</small>
          </td>
          <td>{plan.environments.length}</td>
          <td>
            <span className="badge">● Plan ready</span>
          </td>
          <td>
            {new Date(updatedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </td>
          <td>
            <button className="button link" data-action="details" data-id={id}>
              View plan →
            </button>
          </td>
        </tr>
      ))}
    </Table>
  );
}
function Projects({
  plans,
  owner,
  overview,
}: {
  plans: Plan[];
  owner: boolean;
  overview: boolean;
}) {
  if (overview) return <DeploymentOverview plans={plans} owner={owner} />;
  return (
    <>
      <Heading title="Projects" description="Manage your workspace deployment plans.">
        {owner && (
          <>
            <button data-action="import" className="button secondary">
              Import from server
            </button>
            <button className="button primary" data-action="create">
              ＋ Create project
            </button>
          </>
        )}
      </Heading>
      <section className="panel">
        <div className="panel-heading">
          <h2>
            Project plans <span className="count">{plans.length}</span>
          </h2>
        </div>
        <Plans plans={plans} owner={owner} />
      </section>
    </>
  );
}
type Agent = { id: string; address: string; lastSeen: string; pending: boolean };
type Github = { configured: boolean; connected: boolean; login: string; installUrl: string };
function Integration({ agents, owner }: { agents: boolean; owner: boolean }) {
  const [servers, setServers] = useState<Agent[]>(),
    [github, setGithub] = useState<Github>(),
    [repos, setRepos] = useState<{ fullName: string; private: boolean }[]>(),
    [error, fail] = useState("");
  useEffect(() => {
    let alive = true;
    async function load() {
      if (agents) {
        const result = await request<{ agents: Agent[] }>("/api/agents");
        if (alive) setServers(result.agents);
        return;
      }
      const status = await request<Github>("/api/github");
      if (!alive) return;
      setGithub(status);
      if (status.connected) {
        const result = await request<{ repositories: NonNullable<typeof repos> }>(
          "/api/github/repositories",
        );
        if (alive) setRepos(result.repositories);
      }
    }
    load().catch((e) => alive && fail(e.message));
    return () => {
      alive = false;
    };
  }, [agents]);
  if (servers)
    return (
      <>
        <Heading
          title="VPS servers"
          description="Connect your own VPS to run deployments from the console."
        >
          {owner && (
            <button className="button primary" data-action="add-server">
              ＋ Add VPS
            </button>
          )}
        </Heading>
        <section className="panel">
          <div className="panel-heading">
            <h2>Registered servers</h2>
          </div>
          {servers.length ? (
            servers.map((agent) => (
              <div className="server-row" key={agent.id}>
                <div>
                  <strong>{agent.address}</strong>
                  <p>
                    {agent.pending
                      ? "Waiting for enrollment"
                      : agent.lastSeen && Date.now() - Date.parse(agent.lastSeen) < 120000
                        ? "Online"
                        : "Offline"}
                  </p>
                </div>
                {owner && (
                  <button className="button danger" data-action="revoke" data-id={agent.id}>
                    Revoke
                  </button>
                )}
              </div>
            ))
          ) : (
            <div className="empty">
              <h3>No connected servers</h3>
              <p>Add a VPS and install the Launchpad agent to connect it.</p>
            </div>
          )}
        </section>
      </>
    );
  if (!github) return <p role="status">{error || "Loading…"}</p>;
  return (
    <>
      <Heading
        title="GitHub integration"
        description="Connect repositories to your workspace for deployment."
      />
      <section className="panel guide">
        <h2>GitHub App</h2>
        <p>
          {!github.configured
            ? "The Dimarak GitHub App needs to be configured by the platform administrator."
            : github.connected
              ? "Connected as " + github.login + "."
              : "Connect a GitHub account to select repositories."}
        </p>
        {owner &&
          github.configured &&
          (github.connected ? (
            <>
              <button className="button secondary" data-action="github-disconnect">
                Disconnect
              </button>{" "}
              <a
                className="button primary"
                href={github.installUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Install or manage app ↗
              </a>
            </>
          ) : (
            <button className="button primary" data-action="github-connect">
              Connect GitHub
            </button>
          ))}
        {!github.configured && (
          <>
            <h2>Administrator setup</h2>
            <p>
              Create a GitHub App with read-only Contents and Metadata permissions. Set the callback
              URL to <code>{location.origin}/github/callback</code>. Follow WEB-DEPLOYMENT.md to add
              credentials.
            </p>
          </>
        )}
        {github.connected && (
          <>
            <h2>Repositories</h2>
            {error ||
              (!repos
                ? "Loading repositories…"
                : repos.length
                  ? repos.map((repo) => (
                      <div className="server-row" key={repo.fullName}>
                        <strong>{repo.fullName}</strong>
                        <span className="chip">{repo.private ? "Private" : "Public"}</span>
                      </div>
                    ))
                  : "No repositories available yet.")}
            <p>
              Install the app on your account and grant access to repositories you want to deploy.
            </p>
          </>
        )}
      </section>
    </>
  );
}

export default function Launchpad() {
  const { data, refresh, session, error } = useDashboard<Data>("/api/plans", 10000);
  const page = usePage(items) as keyof typeof items;
  const [revision, reload] = useReducer((n) => n + 1, 0);
  const owner = data?.workspace.role === "owner";
  const { modal, onClick, notice } = useWorkflows(data?.plans, owner, refresh, reload);
  return (
    <>
      {!data ? (
        <Gate product="vpspad" session={session} error={error} refresh={refresh} />
      ) : (
        <>
          <ProductShell
            product="vpspad"
            items={items}
            page={page}
            workspace={data.workspace}
            integrated
            mode="Developer preview"
            refresh={refresh}
            onClick={onClick}
          >
            <div className="content">
              {notice && (
                <div id="notice" className="notice" role="status">
                  {notice}
                </div>
              )}
              {error && <p role="alert">{error}</p>}
              <section id="view" aria-live="polite">
                {page === "guide" ? (
                  <>
                    <Heading
                      title="Setup guide"
                      description="Connect a VPS and deploy from the Dimarak console."
                    />
                    <Guide />
                  </>
                ) : page === "github" || page === "agents" ? (
                  <Integration key={page + revision} agents={page === "agents"} owner={owner} />
                ) : (
                  <Projects plans={data.plans} owner={owner} overview={page === "overview"} />
                )}
              </section>
            </div>
            <footer>
              © 2026 Dimarak Software &amp; Electronics{" "}
              <span>VPS Launchpad · Developer preview</span>
            </footer>
          </ProductShell>
          {modal}
        </>
      )}
    </>
  );
}
