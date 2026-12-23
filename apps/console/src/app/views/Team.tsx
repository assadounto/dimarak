import { Panel, DataTable } from "../../../../../packages/ui/Panel";
import { Mail, Plus } from "lucide-react";
import type { ConsoleProps } from "../types";
import { request } from "../request";
import { Status, Empty, Heading, initials, date } from "../components/ui";

type Props = Pick<
  ConsoleProps,
  "data" | "account" | "workspace" | "owner" | "busy" | "openDialog" | "load" | "mutate" | "flash"
>;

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
      <Panel
        title="Members"
        className="table-panel"
        meta={<span className="small-note">{data.members.length} total</span>}
      >
        <DataTable columns={["Name", "Email address", "Role", "Joined"]}>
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
        </DataTable>
      </Panel>
      {owner && (
        <Panel
          title="Pending invitations"
          className="table-panel"
          meta={<span className="small-note">{data.invites.length} pending</span>}
        >
          {data.invites.length ? (
            <DataTable columns={["Email address", "Expires", "Status", ""]}>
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
            </DataTable>
          ) : (
            <Empty icon={Mail} title="No pending invitations">
              Invite a teammate to share workspace access.
            </Empty>
          )}
        </Panel>
      )}
    </>
  );
}
