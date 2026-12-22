import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronRight,
  Cloud,
  LayoutGrid,
  Plus,
  Users,
} from "lucide-react";
import type { Account, Workspace, Product, Dashboard, View, Dialog } from "./types";
import { Empty, ActivityList } from "./ui";
import { ProductCard } from "./ProductCard";

type Props = {
  data: Dashboard;
  account: Account;
  workspace: Workspace;
  enabled: Product[];
  busy: boolean;
  openDialog: (value: Dialog) => void;
  navigate: (view: View) => void;
  openProduct: (product: Product, workspaceId: string) => Promise<void>;
};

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
        <article className="metric">
          <span className="metric-icon">
            <LayoutGrid size={19} />
          </span>
          <div>
            <small>Enabled applications</small>
            <strong>{enabled.length}</strong>
          </div>
          <button onClick={() => navigate("apps")} aria-label="View applications">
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
          <button onClick={() => navigate("workspaces")} aria-label="View workspaces">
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
          <button onClick={() => navigate("team")} aria-label="View members">
            <ArrowUpRight size={17} />
          </button>
        </article>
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
        <div className="product-grid">
          {enabled.map((product) => (
            <ProductCard
              key={product.slug}
              product={product}
              busy={busy}
              workspace={workspace}
              openProduct={openProduct}
              openDialog={openDialog}
            />
          ))}
        </div>
        {!enabled.length && (
          <Empty icon={LayoutGrid} title="No applications enabled">
            Browse the catalog to enable your first application.
          </Empty>
        )}
      </section>
      <div className="bottom-grid">
        <section className="panel">
          <div className="panel-heading">
            <h2>Getting started</h2>
            <span className="small-note">
              {2 + Number(enabled.length > 0) + Number(data.members.length > 1)} of 4 completed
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
          <ActivityList items={data.recent} limit={5} />
        </section>
      </div>
    </>
  );
}
