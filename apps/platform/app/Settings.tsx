import { LogOut, ShieldCheck } from "lucide-react";
import type { Account, Workspace } from "./types";
import { request } from "./request";
import { Status, Heading, initials } from "./ui";

type Props = {
  account: Account;
  workspace: Workspace;
  owner: boolean;
  busy: boolean;
  mode: "demo" | "oidc";
  load: (workspaceId?: string) => Promise<void>;
  mutate: (action: () => Promise<void>) => Promise<void>;
  logout: () => Promise<void>;
  flash: (message: string) => void;
};

export function Settings({
  account,
  workspace,
  owner,
  busy,
  mode,
  load,
  mutate,
  logout,
  flash,
}: Props) {
  return (
    <>
      <Heading
        title="Account settings"
        description="Manage your Dimarak identity and workspace preferences."
      />
      <section className="panel settings-panel">
        <div className="panel-heading">
          <h2>Personal profile</h2>
          <Status tone="green">Signed in</Status>
        </div>
        <div className="profile-summary">
          <span className="avatar profile-avatar">{initials(account.name)}</span>
          <div>
            <strong>{account.name}</strong>
            <p>{account.email}</p>
          </div>
        </div>
        <form
          key={account.id + account.name}
          onSubmit={(event) => {
            event.preventDefault();
            const payload = Object.fromEntries(new FormData(event.currentTarget));
            void mutate(async () => {
              await request("/account", "PATCH", payload);
              await load(workspace.id);
              flash("Profile updated.");
            });
          }}
        >
          <label>
            Display name
            <input name="name" defaultValue={account.name} required maxLength={80} />
          </label>
          <label>
            Email address
            <input value={account.email} disabled />
          </label>
          <button className="button primary" disabled={busy}>
            Save profile
          </button>
        </form>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading">
          <h2>Workspace settings</h2>
          <span className="role-badge">{workspace.role}</span>
        </div>
        <form
          key={workspace.id + workspace.name}
          onSubmit={(event) => {
            event.preventDefault();
            const payload = Object.fromEntries(new FormData(event.currentTarget));
            void mutate(async () => {
              await request(`/workspaces/${workspace.id}`, "PATCH", payload);
              await load(workspace.id);
              flash("Workspace updated.");
            });
          }}
        >
          <label>
            Workspace name
            <input
              name="name"
              defaultValue={workspace.name}
              required
              maxLength={80}
              disabled={!owner}
            />
          </label>
          <label>
            Workspace ID
            <input value={workspace.id} disabled />
          </label>
          {owner && (
            <button className="button primary" disabled={busy}>
              Save workspace
            </button>
          )}
        </form>
      </section>
      <section className="panel settings-panel">
        <div className="panel-heading">
          <h2>Session</h2>
          <ShieldCheck size={20} />
        </div>
        <p className="muted">
          Signed in using{" "}
          {mode === "demo"
            ? "the local development account system"
            : "Dimarak Accounts (OpenID Connect)"}
          .
        </p>
        <button className="button secondary" onClick={logout} disabled={busy}>
          <LogOut size={16} /> Sign out
        </button>
      </section>
    </>
  );
}
