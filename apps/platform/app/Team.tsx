import { Mail, Plus } from "lucide-react";
import type { Account, Workspace, Dashboard, Dialog } from "./types";
import { request } from "./request";
import { Status, Empty, Heading, initials, date } from "./ui";

type Props = {
  data: Dashboard;
  account: Account;
  workspace: Workspace;
  owner: boolean;
  busy: boolean;
  openDialog: (value: Dialog) => void;
  load: (workspaceId?: string) => Promise<void>;
  mutate: (action: () => Promise<void>) => Promise<void>;
  flash: (message: string) => void;
};

export function Team({
  data,
  account,
  workspace,
  owner,
  busy,
  openDialog,
  load,
  mutate,
  flash,
}: Props) {
  return (
    <>
      <Heading
        title="Team & access"
        description={`Manage people and invitations in ${workspace.name}.`}
      >
        {owner && (
          <button className="button primary" onClick={() => openDialog({ type: "invite" })}>
            <Plus size={17} /> Invite member
          </button>
        )}
      </Heading>
      <section className="panel table-panel">
        <div className="panel-heading">
          <h2>Members</h2>
          <span className="small-note">{data.members.length} total</span>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email address</th>
                <th>Role</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {data.members.map((member) => (
                <tr key={member.id}>
                  <td>
                    <div className="table-identity">
                      <span className="member-avatar">{initials(member.name)}</span>
                      <strong>
                        {member.name}
                        {member.id === account.id ? " (you)" : ""}
                      </strong>
                    </div>
                  </td>
                  <td>{member.email}</td>
                  <td>
                    <span className="role-badge">{member.role}</span>
                  </td>
                  <td>{date(member.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {owner && (
        <section className="panel table-panel">
          <div className="panel-heading">
            <h2>Pending invitations</h2>
            <span className="small-note">{data.invites.length} pending</span>
          </div>
          {data.invites.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Email address</th>
                    <th>Expires</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.invites.map((invite) => (
                    <tr key={invite.id}>
                      <td>{invite.email}</td>
                      <td>{date(invite.expires_at)}</td>
                      <td>
                        <Status tone="amber">Pending</Status>
                      </td>
                      <td>
                        <button
                          className="button compact secondary"
                          disabled={busy}
                          onClick={() =>
                            mutate(async () => {
                              await request(
                                `/workspaces/${workspace.id}/invites/${invite.id}/revoke`,
                                "POST",
                                {},
                              );
                              await load(workspace.id);
                              flash("Invitation revoked.");
                            })
                          }
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty icon={Mail} title="No pending invitations">
              Invite a teammate to share workspace access.
            </Empty>
          )}
        </section>
      )}
    </>
  );
}
