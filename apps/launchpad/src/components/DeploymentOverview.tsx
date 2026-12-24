import {serverState,type Agent} from "./Servers";
import {
  FolderGit2,
  Server,
  Layers3,
  Plus,
  Download,
  GitBranch,
  BookOpen,
  ChevronRight,
  ArrowUpRight,
  ServerCog,
} from "lucide-react";
import { Metric } from "../../../../packages/ui/Metric";
import { Panel } from "../../../../packages/ui/Panel";
import { History, calendar } from "../../../../packages/ui/History";
import { Distribution } from "../../../../packages/ui/Distribution";
import { ProductTools, SetupProgress } from "../../../../packages/ui/ProductTools";
import type { Project } from "./PlanForm";

const series = [
  { key: "production", label: "Production", color: "azure" },
  { key: "development", label: "Development", color: "mint" },
  { key: "both", label: "Both", color: "gold" },
] as const;

function target(project: Project) {
  const names = new Set(project.plan.environments.map((e) => e.name));
  return names.size > 1 ? "both" : names.has("production") ? "production" : "development";
}

export function DeploymentOverview({ plans, owner, agents }: { plans: Project[]; owner: boolean; agents: Agent[] }) {
  const servers = new Map<string, number>();
  const days = new Map<
    string,
    { production: number; development: number; both: number; total: number }
  >();
  for (const project of plans) {
    const { plan } = project;
    const host = plan.vps + ":" + plan.sshPort;
    servers.set(host, (servers.get(host) ?? 0) + 1);
    const date = new Date(project.updatedAt).toISOString().slice(0, 10);
    const row = days.get(date) ?? { production: 0, development: 0, both: 0, total: 0 };
    row[target(project)]++;
    row.total++;
    days.set(date, row);
  }
  const projects = () => {
    location.hash = "projects";
  };

  return (
    <>
      <div className="overview-head">
        <div>
          <h1>Deployment overview</h1>
          <p>Manage your projects, environments and VPS connections.</p>
        </div>
        <div className="metrics">
          <Metric
            icon={FolderGit2}
            label="Projects"
            count={plans.length}
            action="View projects"
            onClick={projects}
          />
          <Metric
            icon={Server}
            label="Registered servers"
            count={agents.length}
            tone="purple"
            action="Manage servers"
            onClick={()=>{location.hash="agents";}}
          />
          <Metric
            icon={Layers3}
            label="Environments"
            count={plans.reduce((n, p) => n + p.plan.environments.length, 0)}
            tone="blue"
            action="View projects"
            onClick={projects}
          />
        </div>
      </div>
      {owner&&<SetupProgress title="Set up a deployment" steps={[
        {label:"Register a VPS",done:agents.some(a=>!!a.lastSeen&&!a.pending),href:"#agents"},
        {label:"Create a project",done:!!plans.length,href:"#projects"}
      ]}/>}
      <div className="overview-grid">
        <Distribution
          title="Project targets"
          caption="Projects"
          groups={series.map((s) => ({
            ...s,
            count: plans.filter((p) => target(p) === s.key).length,
          }))}
        />
        <Panel
          title="Recent projects"
          className="recent"
          meta={
            <a className="detail" href="#projects">
              View all
            </a>
          }
        >
          {plans.slice(0, 4).map(({ id, plan }) => (
            <a className="feed-row" href={"#projects/"+id} key={id}>
              <span className="activity-dot">
                <FolderGit2 size={17} />
              </span>
              <span>
                <strong>{plan.app}</strong>
                <small>{plan.repository}</small>
              </span>
              <ChevronRight size={16} />
            </a>
          ))}
          {!plans.length && (
            <div className="first-use">
              <FolderGit2 size={26} />
              <strong>No deployment plans yet</strong>
              {owner ? (
                <button className="detail" data-action="create">
                  Create your first project →
                </button>
              ) : (
                <a href="#guide">Read the setup guide →</a>
              )}
            </div>
          )}
        </Panel>
        <History
          title="Latest plan updates"
          unit="project"
          series={series}
          rows={(range) =>
            calendar(range, new Date()).map((d) => ({
              ...d,
              ...(days.get(d.day) ?? { production: 0, development: 0, both: 0, total: 0 }),
            }))
          }
        />
        <ProductTools
          title="VPS servers"
          link="#agents"
          guide="#guide"
          actions={
            owner
              ? [
                  { label: "Create project", icon: Plus, action: "create" },
                  { label: "Connect VPS", icon: ServerCog, action: "add-server" },
                ]
              : [
                  { label: "Projects", icon: FolderGit2, href: "#projects" },
                  { label: "VPS servers", icon: Server, href: "#agents" },
                ]
          }
          shortcuts={[
            owner
              ? { label: "Import", icon: Download, action: "import" }
              : { label: "Guide", icon: BookOpen, href: "#guide" },
            { label: "GitHub", icon: GitBranch, href: "#github" },
            { label: "Servers", icon: Server, href: "#agents" },
          ]}
        >
          {agents.slice(0,4).map(a=><a key={a.id} href="#agents" className="feed-row"><span className="activity-dot"><Server size={17}/></span><span><strong>{a.address}</strong><small>{serverState(a)} · {a.stacks?.length||0} approved stacks</small></span><ChevronRight size={16}/></a>)}
          {!agents.length && [...servers].slice(0, 4).map(([host, n]) => (
            <a className="feed-row" key={host} href="#projects">
              <span className="activity-dot">
                <Server size={17} />
              </span>
              <span>
                <strong>{host}</strong>
                <small>
                  {n} {n === 1 ? "project" : "projects"}
                </small>
              </span>
              <ChevronRight size={15} />
            </a>
          ))}
          {!agents.length && !servers.size && (
            <p className="muted">Saved plans will show their server addresses here.</p>
          )}
          <a className="resource" href="#agents">
            <ServerCog size={17} />
            Manage VPS servers
            <ArrowUpRight size={15} />
          </a>
        </ProductTools>
      </div>
    </>
  );
}
