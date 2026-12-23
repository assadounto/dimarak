"use client";

import { useEffect, useState } from "react";
import { Activity, Building2, RefreshCw, Search, ShieldCheck, Users } from "lucide-react";
import { DataTable, Panel } from "../../../../../packages/ui/Panel";
import { Heading, Status, date, initials } from "../components/ui";
import { request } from "../request";
import type { Account } from "../types";
import "./admin.css";

type Person = Pick<Account,"id" | "name" | "email" | "created_at"> & {
  role: Account["platformRole"]; eligible: boolean; workspaces: number; sessions: number;
};
type Directory = {
  totals: Record<"accounts" | "admins" | "workspaces" | "active", number>;
  users: Person[]; more: boolean;
  events: {id:string; actor:string; target:string; action:string; created_at:string}[];
};
const metrics = [
  ["accounts", "Accounts", Users], ["admins", "Admins & owner", ShieldCheck],
  ["workspaces", "Workspaces", Building2], ["active", "Signed-in accounts", Activity],
] as const;
const actions = { grant: "Grant admin access", revoke: "Revoke admin access", signout: "End app sessions" };

export function Admin({account}: {account: Account}) {
  const owner = account.platformRole === "owner";
  const allowed = owner || account.platformRole === "admin";
  const [data,setData] = useState<Directory>();
  const [query,setQuery] = useState("");
  const [page,setPage] = useState(1);
  const [refresh,setRefresh] = useState(0);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    if (!allowed) return;
    let active = true;
    setLoading(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        const result = await request<Directory>("/admin?q=" + encodeURIComponent(query) + "&page=" + page);
        if (active) setData(result);
      } catch (err) {
        if (active) { setData(undefined); setError((err as Error).message); }
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [allowed,query,page,refresh]);

  if (!allowed) return <Heading title="Admin access required"
    description="Ask the platform owner for access. Workspace roles apply only inside your workspace.">
    <a className="button secondary" href="/">Back to dashboard</a>
  </Heading>;

  async function change(person: Person, action: keyof typeof actions) {
    const detail = action === "grant" ? "Admins can view all accounts and end ordinary users’ app sessions."
      : action === "revoke" ? "They will keep their workspace memberships." : "This signs them out of Dimarak apps. Their identity provider session may remain active.";
    if (!window.confirm(actions[action] + " for " + person.email + "?\n\n" + detail)) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await request<{message:string}>("/admin/accounts/" + person.id,"POST",{action});
      setMessage(result.message + " · " + person.email);
      setRefresh(n=>n+1);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="platform-admin">
    <Heading title="Platform admin" description={owner ? "Manage access across all Dimarak workspaces. Only you can change admin roles." : "Review accounts and manage app sessions across Dimarak."}>
      <button className="button secondary" disabled={loading || busy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/> Refresh</button>
    </Heading>
    {error && <div className="alert" role="alert">{error}</div>}
    {message && <p role="status" className="admin-feedback">{message}</p>}
    {loading && !data && <p role="status">Loading accounts…</p>}
    {data && <>
      <div className="admin-stats">{metrics.map(([key,label,Icon])=>
        <div key={key}><Icon size={20}/><span>{label}</span><strong>{data.totals[key]}</strong></div>)}</div>
      <Panel title="Accounts" className="table-panel" meta={<Status tone="blue">{owner?"Platform owner":"Admin"}</Status>}>
        <label className="admin-search"><Search size={17}/><input type="search" aria-label="Find an account" maxLength={254}
          placeholder="Search by name or email" value={query} disabled={busy}
          onChange={e=>{setPage(1);setQuery(e.target.value);}}/></label>
        <DataTable columns={["Account","Platform role","Workspaces","Sessions","Joined","Actions"]}>
          {data.users.map(person=><tr key={person.id}>
            <td><div className="table-identity"><span className="member-avatar">{initials(person.name)}</span>
              <div><strong>{person.name}{person.id===account.id?" (you)":""}</strong><small>{person.email}</small></div></div></td>
            <td><Status tone={person.role==="owner"?"blue":person.role==="admin"?"green":"neutral"}>{person.role}</Status></td>
            <td>{person.workspaces}</td><td>{person.sessions}</td><td>{date(person.created_at)}</td>
            <td><div className="admin-actions">
              {person.eligible && person.id!==account.id && person.role!=="owner" && <>
                {owner && <button className="button compact secondary" disabled={busy||loading}
                  onClick={()=>change(person,person.role==="admin"?"revoke":"grant")}>{person.role==="admin"?"Revoke admin":"Make admin"}</button>}
                {person.role==="user" && person.sessions>0 && <button className="button compact secondary" disabled={busy||loading}
                  onClick={()=>change(person,"signout")}>End sessions</button>}
              </>}
            </div></td>
          </tr>)}
        </DataTable>
        {!data.users.length && <p className="admin-feedback">No matching accounts. Users appear after their first sign-in.</p>}
        <div className="admin-pages">
          <button className="button compact secondary" disabled={busy||loading||page===1} onClick={()=>setPage(page-1)}>Previous</button>
          <span aria-live="polite">{loading?"Updating…":"Page "+page}</span>
          <button className="button compact secondary" disabled={busy||loading||!data.more} onClick={()=>setPage(page+1)}>Next</button>
        </div>
      </Panel>
      <Panel title="Recent admin activity" className="table-panel">
        <DataTable columns={["Action","Account","Changed by","Time"]}>
          {data.events.map(event=><tr key={event.id}><td>{event.action}</td><td>{event.target}</td>
            <td>{event.actor}</td><td>{new Date(event.created_at).toLocaleString()}</td></tr>)}
        </DataTable>
        {!data.events.length && <p className="admin-feedback">No admin changes yet.</p>}
      </Panel>
    </>}
  </div>;
}
