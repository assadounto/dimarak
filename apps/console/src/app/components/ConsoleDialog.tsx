import {RolePicker,scoped} from "./RolePicker";
import { useState } from "react";
import { ArrowRight, ExternalLink, LockKeyhole, Search, ShieldCheck, Users } from "lucide-react";
import type { ConsoleProps, Dialog } from "../types";
import { request } from "../request";
import { ProductIcon, Status, Modal } from "./ui";
import { usePageSearch } from "../../../../../packages/ui/usePageSearch";
import { nav } from "../navigation";

type Props = Pick<
  ConsoleProps,
  | "data"
  | "workspace"
  | "owner"
  | "busy"
  | "openDialog"
  | "navigate"
  | "load"
  | "mutate"
  | "openProduct"
  | "flash"
> & {
  error: string;
  setError: (message: string) => void;
  search: string;
  createdLink: string;
  dialog: Dialog;
  setDialog: (value: Dialog | null) => void;
  setSearch: (value: string) => void;
  setCreatedLink: (link: string) => void;
};

export function ConsoleDialog({
  error,
  setError,
  data,
  workspace,
  owner,
  busy,
  search,
  createdLink,
  dialog,
  openDialog,
  setDialog,
  navigate,
  load,
  mutate,
  openProduct,
  flash,
  setSearch,
  setCreatedLink,
}: Props) {
  const [assigned,setAssigned]=useState<string[]>([]);
  const [inviteRole,setInviteRole]=useState("member");
  const terms = search.trim().toLowerCase().split(/\s+/);
  const matches = (value:string) => terms.every(term => value.toLowerCase().includes(term));
  const pages = nav.filter(item => matches(item.label));
  const products = data.products.filter(p => matches(p.name+" "+p.category));
  const finder = usePageSearch(pages.length + products.length);
  return (
    <Modal
      title={
        dialog.type === "workspace"
          ? "Create workspace"
          : dialog.type === "invite"
            ? "Invite a teammate"
            : dialog.type === "search"
              ? "Search Dimarak"
              : dialog.product?.name || "Application"
      }
      onClose={() => {
        setDialog(null);
        setSearch("");
        setError("");
      }}
    >
      {dialog.type === "workspace" && (
        <form
          className="dialog-form"
          onSubmit={(event) => {
            event.preventDefault();
            const body = Object.fromEntries(new FormData(event.currentTarget));
            void mutate(async () => {
              const result = await request<{ id: string }>("/workspaces", "POST", body);
              setDialog(null);
              await load(result.id);
              navigate("overview");
              flash("Workspace created.");
            });
          }}
        >
          <p>A workspace keeps your applications and team organized.</p>
          <label>
            Workspace name
            <input name="name" placeholder="e.g. Acme Labs" autoFocus required maxLength={80} />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="button secondary" onClick={() => setDialog(null)}>
              Cancel
            </button>
            <button className="button primary" disabled={busy}>
              Create workspace
            </button>
          </div>
        </form>
      )}
      {dialog.type === "invite" &&
        (createdLink ? (
          <div className="dialog-form">
            <p>
              The invitation is valid for seven days and can be accepted only by the invited email
              address.
            </p>
            <label>
              Invitation link
              <input readOnly value={createdLink} />
            </label>
            <button
              className="button primary"
              onClick={async () => {
                await navigator.clipboard.writeText(createdLink);
                flash("Invitation link copied.");
              }}
            >
              Copy invitation link
            </button>
          </div>
        ) : (
          <form
            className="dialog-form"
            onSubmit={(event) => {
              event.preventDefault();
              const body = Object.fromEntries(new FormData(event.currentTarget));
              if(["owner","admin"].includes(inviteRole)&&!confirm("Give "+body.email+" "+inviteRole+" access to "+workspace.name+"? They can manage people, deployments and credentials."))return;
              void mutate(async () => {
                const result = await request<{ token: string }>(
                  `/workspaces/${workspace.id}/invites`,
                  "POST",
                  {...body,projects:assigned},
                );
                setCreatedLink(`${location.origin}/?invite=${result.token}`);
                await load(workspace.id);
              });
            }}
          >
            <p>Links expire after seven days. A new link replaces any pending invitation for this email.</p>
            <label>
              Email address
              <input type="email" name="email" placeholder="team@example.com" autoFocus required />
            </label>
            <RolePicker data={data} role={inviteRole} set={setInviteRole} selected={assigned} select={setAssigned}/>
            {error && <p className="form-error">{error}</p>}
            <div className="dialog-actions">
              <button type="button" className="button secondary" onClick={() => setDialog(null)}>
                Cancel
              </button>
              <button className="button primary" disabled={busy||(scoped(inviteRole)&&!assigned.length)}>
                Create invitation
              </button>
            </div>
          </form>
        ))}
      {dialog.type === "product" && dialog.product && (
        <div className="dialog-form product-detail">
          <div className="product-detail-head">
            <ProductIcon product={dialog.product} />
            <div>
              <p className="product-category">{dialog.product.category}</p>
              <h3>{dialog.product.name}</h3>
            </div>
            <Status
              tone={
                dialog.product.enabled ? "green" : dialog.product.available ? "amber" : "neutral"
              }
            >
              {dialog.product.enabled ? "Enabled" : dialog.product.stage}
            </Status>
          </div>
          <p>{dialog.product.description}</p>
          <div className="detail-status">
            <strong>Workspace</strong>
            <span>{workspace.name}</span>
          </div>
          <div className="detail-status">
            <strong>Access</strong>
            <span>
              {dialog.product.enabled
                ? "Preview enabled"
                : dialog.product.available
                  ? "Available to enable"
                  : "In development"}
            </span>
          </div>
          {dialog.product.connected ? (
            <p className="dev-note">
              <ShieldCheck size={16} /> Secure sign-in with Dimarak Accounts. Each workspace has its
              own application data.
            </p>
          ) : (
            dialog.product.available && (
              <p className="dev-note">
                <LockKeyhole size={16} /> App previews use their existing authentication until
                single sign-on integration is completed.
              </p>
            )
          )}
          {error && <p className="form-error">{error}</p>}
          <div className="dialog-actions">
            <button className="button secondary" onClick={() => setDialog(null)}>
              Close
            </button>
            {dialog.product.enabled && dialog.product.connected ? (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => openProduct(dialog.product!, workspace.id)}
              >
                Open {dialog.product.name} <ExternalLink size={16} />
              </button>
            ) : dialog.product.enabled && dialog.product.url ? (
              <a
                href={dialog.product.url}
                target="_blank"
                rel="noreferrer"
                className="button primary"
              >
                Open preview <ExternalLink size={16} />
              </a>
            ) : dialog.product.available && !dialog.product.enabled && owner ? (
              <button
                className="button primary"
                disabled={busy}
                onClick={() =>
                  mutate(async () => {
                    await request(
                      `/workspaces/${workspace.id}/apps/${dialog.product!.slug}`,
                      "POST",
                      {},
                    );
                    const active = { ...dialog.product!, enabled: true };
                    await load(workspace.id);
                    setDialog({ type: "product", product: active });
                    flash(`${active.name} preview enabled.`);
                  })
                }
              >
                Enable preview
              </button>
            ) : (
              <span className="small-note">
                {dialog.product.enabled
                  ? "Preview URL pending"
                  : dialog.product.available
                    ? "Ask your workspace owner"
                    : "Coming soon"}
              </span>
            )}
          </div>
        </div>
      )}
      {dialog.type === "search" && (
        <div className="dialog-form">
          <label className="search-input dialog-search">
            <Search size={18} />
            <input
              autoFocus
              {...finder.input}
              aria-label="Search apps or console pages"
              value={search}
              onChange={event => {
                finder.reset();
                setSearch(event.target.value);
                document.getElementById("page-options")?.scrollTo(0,0);
              }}
              placeholder="Search apps or console pages"
            />
          </label>
          {!pages.length && !products.length && <p role="status">No matching pages or apps</p>}
          <div className="search-results" id="page-options" role="listbox" aria-label="Pages and apps">
            {pages.map((item,i) => (
                <button
                  {...finder.option(i)}
                  key={item.id}
                  onClick={() => {
                    setDialog(null);
                    navigate(item.id);
                  }}
                >
                  <item.icon size={18} />
                  <span>{item.label}</span>
                  <ArrowRight size={15} />
                </button>
              ))}
            {products.map((product,i) => (
                <button {...finder.option(pages.length+i)} key={product.slug} onClick={() => openDialog({ type: "product", product })}>
                  <ProductIcon product={product} />
                  <span>
                    {product.name}
                    <small>{product.category}</small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
          </div>
        </div>
      )}
    </Modal>
  );
}
