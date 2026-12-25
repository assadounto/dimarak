import { useState } from "react";
import { Building2, LayoutGrid, Users, Plus } from "lucide-react";
import { Metric } from "../../../../../packages/ui/Metric";
import { Panel } from "../../../../../packages/ui/Panel";
import { ActivityList } from "../components/ui";
import { ActivityChart } from "../components/ActivityChart";
import { AppBreakdown } from "../components/AppBreakdown";
import { WorkspaceTools } from "../components/WorkspaceTools";
import type { ConsoleProps } from "../types";

export function Overview(props: ConsoleProps) {
  const { account, data, enabled, navigate } = props;
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <div className="overview-head">
        <div>
          <h1>Workspace overview</h1>
          <p>
            Welcome, {account.name.split(" ")[0]}. Here’s what’s happening in {data.workspace.name}.
          </p>
          <a className="plan-link" href="/?plan=1#projects"><Plus size={16}/>Plan a project</a>
        </div>
        <div className="metrics">
          <Metric
            icon={LayoutGrid}
            count={enabled.length}
            label="Enabled apps"
            action="View applications"
            onClick={() => navigate("apps")}
          />
          <Metric
            icon={Building2}
            count={data.workspaces.length}
            label="Workspaces"
            tone="purple"
            action="View workspaces"
            onClick={() => navigate("workspaces")}
          />
          <Metric
            icon={Users}
            count={data.members.length}
            label="Members"
            tone="blue"
            action="View members"
            onClick={() => navigate("team")}
          />
        </div>
      </div>
      {(!data.planned||!enabled.length)&&<section className="cp" aria-label="Getting started">
        <details className="cp-box">
          <summary>Getting started · {1+Number(!!data.planned)+Number(!!enabled.length)} of 3 complete</summary>
          <p>✓ Workspace ready</p>
          <p>{enabled.length?"✓ First app enabled":<a href="#apps">Choose your first app →</a>}</p>
          <p>{data.planned?"✓ Project planned":<a href="/?plan=1#projects">Save or submit a project plan →</a>}</p>
          <a href="#support">Get help from support</a>
        </details>
      </section>}
      <div className="overview-grid">
        <AppBreakdown products={data.products} onView={() => navigate("apps")} />
        <Panel
          className="recent"
          title="Recent activity"
          meta={
            data.recent.length > 4 && (
              <button
                className="detail"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                {expanded ? "Show less" : "View all"}
              </button>
            )
          }
        >
          <ActivityList items={data.recent} limit={expanded ? 10 : 4} />
        </Panel>
        <ActivityChart daily={data.daily ?? []} />
        <WorkspaceTools {...props} />
      </div>
    </>
  );
}
