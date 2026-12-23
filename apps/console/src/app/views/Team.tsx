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
  function change(member:ConsoleProps["data"]["members"][number],role:string){
    if(role===member.role)return;
    const warning=role==="owner"?"Owners can manage people, applications, deployments and credentials.":
      role==="remove"?"They will lose access to this workspace and its applications.":"They will lose owner permissions and their pending invitations will be revoked.";
    if(!confirm((role==="remove"?"Remove "+member.email+" from "+workspace.name:"Change "+member.email+" to "+role+" in "+workspace.name)+"? "+warning))return;
    void mutate(async()=>{
      await request("/workspaces/"+workspace.id+"/members/"+member.id,"POST",{role,previous:member.role});
      await load(workspace.id);
      flash(role==="remove"?"Workspace access removed.":"Workspace role updated.");
    });
  }
  return (
    <>
      <Heading
        title="Team & access"
        description={`Manage people and invitations in ${workspace.name}. Owners can manage apps, credentials and team access. Members can use enabled apps.`}
      >
        {owner && (
          <button className="button primary" onClick={() => openDialog({ type: "invite" })}>
            <Plus size={17} /> Invite teammate
          </button>
        )}
      </Heading>
      <Panel
        title="Members"
        className="table-panel"
        meta={<span className="small-note">{data.members.length} total · {data.members.filter(m=>m.role==='owner').length} owners</span>}
      >
        <DataTable columns={["Name", "Email address", "Role", "Joined",...(owner?["Access"]:[])]}>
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
                {owner&&member.id!==account.id?<select aria-label={"Role for "+member.email} value={member.role} disabled={busy}
                  onChange={e=>change(member,e.target.value)} style={{minWidth:130,padding:"7px 10px",borderRadius:8,border:"1px solid var(--line)",background:"transparent",color:"inherit"}}>
                  <option value="member">Member</option><option value="owner">Owner</option>
                </select>:<span className="role-badge">{member.role}</span>}
              </td>
              <td>{date(member.created_at)}</td>
              {owner&&<td>{member.id!==account.id&&member.role==="member"&&<button className="button compact secondary" disabled={busy} onClick={()=>change(member,"remove")}>Remove</button>}</td>}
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
            <DataTable columns={["Email address", "Role", "Expires", "Status", ""]}>
              {data.invites.map((invite) => (
                <tr key={invite.id}>
                  <td>{invite.email}</td><td><span className="role-badge">{invite.role||'member'}</span></td>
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
