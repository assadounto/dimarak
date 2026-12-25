import { Panel } from "../../../../../packages/ui/Panel";
import { LogOut, ShieldCheck } from "lucide-react";
import type { ConsoleProps } from "../types";
import { request } from "../request";
import { Status, Heading, initials } from "../components/ui";

type Props = Pick<
  ConsoleProps,
  "account" | "workspace" | "owner" | "busy" | "mode" | "load" | "mutate" | "logout" | "flash"
>;

function NameForm({
  label,
  name,
  detailLabel,
  detail,
  busy,
  editable = true,
  save,
  onSave,
}: {
  label: string;
  name: string;
  detailLabel: string;
  detail: string;
  busy: boolean;
  editable?: boolean;
  save: string;
  onSave: (name: string) => void;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (editable) onSave(String(new FormData(event.currentTarget).get("name")));
      }}
    >
      <label>
        {label}
        <input name="name" defaultValue={name} required maxLength={80} disabled={!editable} />
      </label>
      <label>
        {detailLabel}
        <input value={detail} disabled />
      </label>
      {editable && (
        <button className="button primary" disabled={busy}>
          {save}
        </button>
      )}
    </form>
  );
}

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
  function saveName(path: string, name: string, message: string) {
    void mutate(async () => {
      await request(path, "PATCH", { name });
      await load(workspace.id);
      flash(message);
    });
  }

  return (
    <>
      <Heading
        title="Account settings"
        description="Manage your Dimarak identity and workspace preferences."
      />
      <div className="account-grid">
      <Panel
        title="Personal profile"
        className="settings-panel"
        meta={<Status tone="green">Signed in</Status>}
      >
        <div className="profile-summary">
          <span className="avatar profile-avatar">{initials(account.name)}</span>
          <div>
            <strong>{account.name}</strong>
            <p>{account.email}</p>
          </div>
        </div>
        <NameForm
          key={account.id + account.name}
          label="Display name"
          name={account.name}
          detailLabel="Email address"
          detail={account.email}
          busy={busy}
          save="Save profile"
          onSave={(name) => saveName("/account", name, "Profile updated.")}
        />
      </Panel>
      <Panel
        title="Workspace settings"
        className="settings-panel"
        meta={<span className="role-badge">{workspace.role}</span>}
      >
        <NameForm
          key={workspace.id + workspace.name}
          label="Workspace name"
          name={workspace.name}
          detailLabel="Workspace ID"
          detail={workspace.id}
          busy={busy}
          editable={owner}
          save="Save workspace"
          onSave={(name) => saveName("/workspaces/" + workspace.id, name, "Workspace updated.")}
        />
      </Panel>
      <Panel title="Session" className="settings-panel" meta={<ShieldCheck size={20} />}>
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
      </Panel>
      </div>
    </>
  );
}
