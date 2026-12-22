import { Metric } from "../components/Metric";
import { Panel } from "../components/Panel";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Cloud,
  LayoutGrid,
  Plus,
  Users,
} from "lucide-react";
import type { ConsoleProps } from "../types";
import { Empty, ActivityList } from "../components/ui";
import { ProductGrid } from "../components/ProductCard";

type Props = Pick<
  ConsoleProps,
  "data" | "account" | "workspace" | "enabled" | "busy" | "openDialog" | "navigate" | "openProduct"
>;

export function Overview({
  data,
  account,
  workspace,
  enabled,
  busy,
  openDialog,
  navigate,
  openProduct,
}: Props) {
  const steps = [
    { title: "Create your Dimarak account", text: "Your identity is active.", done: true },
    { title: "Set up your workspace", text: workspace.name, done: true },
    {
      title: "Enable your first application",
      text: "Choose from the app catalog.",
      done: enabled.length > 0,
      action: () => navigate("apps"),
    },
    {
      title: "Invite your team",
      text: "Collaborate in your workspace.",
      done: data.members.length > 1,
      action: () => navigate("team"),
    },
  ];

  return (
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
        <Metric
          icon={LayoutGrid}
          label="Enabled applications"
          count={enabled.length}
          onClick={() => navigate("apps")}
          action="View applications"
        />
        <Metric
          icon={Building2}
          tone="blue"
          label="Your workspaces"
          count={data.workspaces.length}
          onClick={() => navigate("workspaces")}
          action="View workspaces"
        />
        <Metric
          icon={Users}
          tone="purple"
          label="Workspace members"
          count={data.members.length}
          onClick={() => navigate("team")}
          action="View members"
        />
      </div>
      <section className="section-block">
        <div className="section-heading">
          <div>
            <h2>Your applications</h2>
            <p>Open a workspace application with your Dimarak account.</p>
          </div>
          <button className="text-button" onClick={() => navigate("apps")}>
            View all applications <ArrowRight size={14} />
          </button>
        </div>
        <ProductGrid
          products={enabled}
          busy={busy}
          workspace={workspace}
          openProduct={openProduct}
          openDialog={openDialog}
        />
        {!enabled.length && (
          <Empty icon={LayoutGrid} title="No applications enabled">
            Browse the catalog to enable your first application.
          </Empty>
        )}
      </section>
      <div className="bottom-grid">
        <Panel
          title="Getting started"
          meta={
            <span className="small-note">
              {steps.filter((step) => step.done).length} of {steps.length} completed
            </span>
          }
        >
          <div className="checklist">
            {steps.map(({ title, text, done, action }) => {
              const content = (
                <>
                  {done ? (
                    <CheckCircle2 size={20} className="check-done" />
                  ) : (
                    <span className="check-open" />
                  )}
                  <span>
                    <strong>{title}</strong>
                    <small>{text}</small>
                  </span>
                </>
              );
              return action ? (
                <button key={title} onClick={action}>
                  {content}
                  <ChevronRight size={16} />
                </button>
              ) : (
                <div key={title}>{content}</div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Recent activity" meta={<span className="small-note">This workspace</span>}>
          <ActivityList items={data.recent} limit={5} />
        </Panel>
      </div>
    </>
  );
}
