import { Panel, DataTable } from "../../../../../packages/ui/Panel";
import { ArrowRight, Building2, Plus } from "lucide-react";
import type { ConsoleProps } from "../types";
import { Status, Heading, date } from "../components/ui";

type Props = Pick<ConsoleProps, "data" | "workspace" | "openDialog" | "navigate" | "load">;

export function Workspaces({ data, workspace, openDialog, navigate, load }: Props) {
  return (
    <>
      <Heading
        title="Workspaces"
        description="Organize your applications and teams by business or project."
      >
        <button className="button primary" onClick={() => openDialog({ type: "workspace" })}>
          <Plus size={17} /> Create workspace
        </button>
      </Heading>
      <Panel
        title="Your workspaces"
        className="table-panel"
        meta={<span className="small-note">{data.workspaces.length} total</span>}
      >
        <DataTable columns={["Workspace name", "Role", "Created", "Status", ""]}>
          {data.workspaces.map((item) => (
            <tr key={item.id}>
              <td>
                <div className="table-identity">
                  <span className="workspace-icon">
                    <Building2 size={18} />
                  </span>
                  <strong>{item.name}</strong>
                </div>
              </td>
              <td>
                <span className="role-badge">{item.role}</span>
              </td>
              <td>{date(item.created_at)}</td>
              <td>
                {item.id === workspace.id ? (
                  <Status tone="green">Current</Status>
                ) : (
                  <Status>Available</Status>
                )}
              </td>
              <td>
                <button
                  className="button compact secondary"
                  onClick={() => {
                    void load(item.id);
                    navigate("overview");
                  }}
                >
                  {item.id === workspace.id ? "Open" : "Switch"} <ArrowRight size={14} />
                </button>
              </td>
            </tr>
          ))}
        </DataTable>
      </Panel>
    </>
  );
}
