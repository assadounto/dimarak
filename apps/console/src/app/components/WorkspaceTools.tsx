import { ArrowUpRight, Plus, UserPlus, Settings2, Layers3 } from "lucide-react";
import type { ConsoleProps } from "../types";
import { ProductGrid } from "./ProductCard";
import { Panel } from "../../../../../packages/ui/Panel";
import { initials } from "./ui";

type Props = Pick<
  ConsoleProps,
  "workspace" | "data" | "enabled" | "busy" | "navigate" | "openDialog" | "openProduct" | "load"
>;

export function WorkspaceTools({ data, enabled, navigate, load, ...actions }: Props) {
  const owner = actions.workspace.role === "owner";
  const products = [...enabled, ...data.products.filter((p) => p.available && !p.enabled)];
  const shortcuts = [
    { label: "Workspace", icon: Plus, run: () => actions.openDialog({ type: "workspace" }) },
    {
      label: owner ? "Invite" : "Team",
      icon: UserPlus,
      run: () => (owner ? actions.openDialog({ type: "invite" }) : navigate("team")),
    },
    { label: "Settings", icon: Settings2, run: () => navigate("settings") },
  ];

  return (
    <div className="tools">
      <Panel
        title="Applications"
        meta={
          <button className="detail" onClick={() => navigate("apps")}>
            View all
          </button>
        }
      >
        <ProductGrid compact products={products.slice(0, 2)} {...actions} />
        <div className="shortcuts">
          {shortcuts.map(({ label, icon: Icon, run }) => (
            <button key={label} onClick={run}>
              <span>
                <Icon size={18} />
              </span>
              {label}
            </button>
          ))}
        </div>
        <div className="workspace-directory">
          <div className="panel-heading">
            <h2>Team members</h2>
            <button className="detail" onClick={() => navigate("team")}>
              Manage
            </button>
          </div>
          <div className="people">
            {data.members.slice(0, 4).map((member) => (
              <button key={member.id} title={member.name} onClick={() => navigate("team")}>
                <span>{initials(member.name)}</span>
                {member.name.split(" ")[0]}
              </button>
            ))}
            {owner && (
              <button onClick={() => actions.openDialog({ type: "invite" })}>
                <span>
                  <Plus size={16} />
                </span>
                Invite
              </button>
            )}
          </div>
          <div className="panel-heading">
            <h2>Workspaces</h2>
            <button className="detail" onClick={() => navigate("workspaces")}>
              View all
            </button>
          </div>
          {data.workspaces.slice(0, 3).map((space) => (
            <button
              key={space.id}
              className="space-row"
              onClick={() => {
                if (space.id === actions.workspace.id) navigate("workspaces");
                else void load(space.id);
              }}
            >
              <Layers3 size={19} />
              <span>
                {space.name}
                <small>{space.role}</small>
              </span>
              {space.id === actions.workspace.id ? <em>Current</em> : <ArrowUpRight size={16} />}
            </button>
          ))}
        </div>
      </Panel>
      <button className="guide" onClick={() => navigate("help")}>
        <strong>Explore Dimarak</strong>
        <span>
          Help & resources <ArrowUpRight size={14} />
        </span>
      </button>
    </div>
  );
}
