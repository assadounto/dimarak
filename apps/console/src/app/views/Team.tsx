import {useState} from "react";
import {label,RolePicker,scoped} from "../components/RolePicker";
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
  owner:full,
  busy,
  openDialog,
  load,
  mutate,
  flash,
}: Props) {
  const owner=full||workspace.role==="admin";
  const [editing,edit]=useState(""),[role,set]=useState("member"),[selected,select]=useState<string[]>([]);
  const member=data.members.find(m=>m.id===editing);
  function change(person:ConsoleProps["data"]["members"][number],next:string){
    const remove=next==="remove";
    if(!confirm((remove?"Remove "+person.email:"Give "+person.email+" "+label(data,next)+" access")+" in "+workspace.name+"?"+(["owner","admin"].includes(person.role)?" Pending invitations they created will be revoked.":"")))return;
    void mutate(async()=>{
      await request("/workspaces/"+workspace.id+"/members/"+person.id,"POST",{role:next,previous:person.role,projects:remove?[]:selected});
      edit("");await load(workspace.id);flash("Workspace access updated.");
    });
  }
  function save(path:string,body:unknown){
    void mutate(async()=>{await request("/workspaces/"+workspace.id+"/"+path,"POST",body);await load(workspace.id);flash("Settings saved.");});
  }
  return (
    <>
      <Heading
        title="Team & access"
        description={"Manage access in "+workspace.name+". Project roles only apply to selected projects."}
      >
        {owner && (
          <button className="button primary" onClick={() => openDialog({ type: "invite" })}>
            <Plus size={17} /> Invite teammate
          </button>
        )}
      </Heading>
      {owner&&member&&<Panel title={"Access for "+member.email}>
        <div className="dialog-form" style={{padding:18,maxWidth:640}}>
          <RolePicker data={data} role={role} set={set} selected={selected} select={select}/>
          <div className="dialog-actions">
            {member.role!=="owner"&&<button className="button secondary" disabled={busy} onClick={()=>change(member,"remove")}>Remove</button>}
            <button className="button secondary" onClick={()=>edit("")}>Cancel</button>
            <button className="button primary" disabled={busy||(scoped(role)&&!selected.length)} onClick={()=>change(member,role)}>Save access</button>
          </div>
        </div></Panel>}
      <Panel
        title="Members"
        className="table-panel"
        meta={<span className="small-note">{data.members.length} total · {data.members.filter(m=>m.role==='owner').length} {data.members.filter(m=>m.role==="owner").length===1?"owner":"owners"}</span>}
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
              <td><span className="role-badge">{label(data,member.role)}</span>{!!member.projects?.length&&<small> · {member.projects.length} assigned</small>}</td>
              <td>{date(member.created_at)}</td>
              {owner&&<td>{member.id!==account.id&&(full||!["owner","admin"].includes(member.role))&&
                <button className="button compact secondary" onClick={()=>{edit(member.id);set(member.role);select(member.projects||[])}}>Edit access</button>}</td>}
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
                  <td>{invite.email}</td><td><span className="role-badge">{label(data,invite.role||'member')}</span></td>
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
      {full&&<Panel title="Custom project roles">
        <div className="dialog-form" style={{padding:18}}>
          {data.roles?.map(r=><div className="dialog-actions" key={r.id}><strong>{r.name}</strong><small>{r.permissions.join(" · ")}</small>
            <button className="button compact secondary" disabled={busy} onClick={()=>{if(confirm("Delete "+r.name+"?"))save("roles",{remove:r.id})}}>Delete</button></div>)}
          <form className="dialog-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);save("roles",{name:f.get("name"),permissions:f.getAll("permissions")})}}>
            <label>New role name<input name="name" required maxLength={40} placeholder="Release team"/></label>
            <small>Includes viewing assigned projects. Select any additional permissions.</small>
            {[["authorize","Authorize GitHub repositories"],["deploy","Deploy and roll back releases"],["domains","Manage project domains"]].map(([id,text])=>
              <label key={id} style={{display:"flex",alignItems:"center",gap:10}}><input type="checkbox" style={{width:17,height:17,minHeight:0,margin:0}} name="permissions" value={id}/>{text}</label>)}
            <button className="button primary" disabled={busy}>Create custom role</button>
          </form>
        </div>
      </Panel>}
      {data.billing&&<Panel title="Billing contact"><form key={workspace.id} className="dialog-form" style={{padding:18}} onSubmit={e=>{e.preventDefault();save("billing",{email:new FormData(e.currentTarget).get("email")})}}>
        <label>Billing email<input type="email" required name="email" defaultValue={data.billing.billing_email||""}/></label>
        <button disabled={busy} className="button secondary">Save billing contact</button>
      </form></Panel>}
    </>
  );
}
