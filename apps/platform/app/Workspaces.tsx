import { ArrowRight, Building2, Plus } from "lucide-react";
import type { Workspace, Dashboard, View, Dialog } from "./types";
import { Status, Heading, date } from "./ui";

type Props = {
  data: Dashboard;
  workspace: Workspace;
  openDialog: (value: Dialog) => void;
  navigate: (view: View) => void;
  load: (workspaceId?: string) => Promise<void>;
};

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
      <section className="panel table-panel">
        <div className="panel-heading">
          <h2>Your workspaces</h2>
          <span className="small-note">{data.workspaces.length} total</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Workspace name</th>
                <th>Role</th>
                <th>Created</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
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
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
