import { serverState, type Agent } from "./Servers";
import { useState, useEffect, useRef, type MouseEvent } from "react";
import { request } from "../../../../packages/ui/Dashboard";
import { PlanForm, change, type Draft, type Project } from "./PlanForm";
import { Operations } from "./Operations";
import { ImportPlan } from "./ImportPlan";
type Panel =
  | { screen: "create"; repository?: string; project?: Project; draft?: Draft }
  | { screen: "details"; project: Project }
  | { screen: "import" | "server" }
  | { screen: "agent"; project?: Project; origin: string; enrollment: string };
function title(panel: Panel) {
  switch (panel.screen) {
    case "create":
      return panel.project ? "Edit project" : panel.draft ? "Review imported project" : "Create project";
    case "details":
      return panel.project.plan.app;
    case "import":
      return "Import from server";
    case "server":
      return "Add VPS";
    case "agent":
      return "Connect VPS agent";
  }
}
export function useWorkflows(
  plans: Project[] | undefined,
  owner: boolean,
  refresh: () => Promise<void>,
  reload: () => void,
  agents: Agent[],
  platformOwner:boolean,
) {
  const [panel, show] = useState<Panel>(),
    [notice, notify] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  function close() {
    show(undefined);
    fail("");
  }
  useEffect(() => {
    if (!plans) close();
  }, [!!plans]);
  useEffect(() => {
    if (panel && dialog.current) {
      if (!dialog.current.open) dialog.current.showModal();
      dialog.current.scrollTop = 0;
    }
  }, [panel]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    wait(true);
    fail("");
    notify("");
    try {
      await action();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function details(id: string) {
    const project = await request<Project>("/api/plans/" + id);
    show({ screen: "details", project });
  }
  async function register(project?: Project, address?: string) {
    const { origin, enrollment } = await request<{ origin: string; enrollment: string }>(
      "/api/agents",
      project ? { planId: project.id } : { address },
    );
    show({ screen: "agent", project, origin, enrollment });
    await refresh();
    reload();
  }
  function onClick(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>("button[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "details" && id) {
      void run(() => details(id));
      return;
    }
    if (!owner) return;
    void run(async () => {
      switch (action) {
        case "create":
          show({ screen: "create", repository:button.dataset.repository });
          break;
        case "import":
          show({ screen: "import" });
          break;
        case "add-server":
          show({ screen: "server" });
          break;
        case "github-connect": {
          const result = await request<{ url: string }>("/api/github/connect", {});
          location.assign(result.url);
          break;
        }
        case "github-disconnect":
          if (confirm("Disconnect GitHub from this workspace?")) {
            await change("/api/github", "DELETE");
            reload();
            notify("GitHub disconnected.");
          }
          break;
        case "revoke":
          if (id && confirm("Revoke this VPS agent? It will lose access to the console.")) {
            await change("/api/agents/" + id, "DELETE");
              await refresh();
            reload();
            notify("VPS agent revoked.");
          }
      }
    });
  }
  const agent = panel?.screen === "details" ? agents.find(a=>a.address===panel.project.plan.vps) : undefined;
  const modal = panel && plans && (
    <dialog id="dialog" ref={dialog} onCancel={close} aria-labelledby="workflow-title">
      <div className="dialog-body" id="dialog-body">
        <div className="dialog-heading">
          <h2 id="workflow-title">{title(panel)}</h2>
          <button className="button icon" aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {panel.screen === "create" && owner && (
          <PlanForm
            platformOwner={platformOwner}
            repository={panel.repository}
            servers={agents.filter(a=>a.lastSeen).map(a=>a.address)}
            plans={plans}
            project={panel.project}
            draft={panel.draft}
            close={close}
            saved={(id) => {
              close();
              void run(async () => {
                await refresh();
                await details(id);
                notify("Deployment plan saved.");
              });
            }}
          />
        )}
        {panel.screen === "import" && owner && (
          <ImportPlan
            plans={plans}
            close={close}
            review={(draft) => show({ screen: "create", draft })}
          />
        )}
        {panel.screen === "details" && (
          <Operations
            server={agent ? serverState(agent) : "Not connected"}
            key={panel.project.id}
            project={panel.project}
            owner={owner}
            connect={() => run(() => register(panel.project))}
            edit={() => show({ screen: "create", project: panel.project })}
            remove={() =>
              run(async () => {
                const { plan, id, version } = panel.project;
                if (
                  !confirm(
                    "Delete the saved plan for " +
                      plan.app +
                      "? Existing VPS deployments and local CLI plans are unaffected.",
                  )
                )
                  return;
                await change("/api/plans/" + id, "DELETE", { version });
                close();
                await refresh();
                notify("Deployment plan deleted.");
              })
            }
          />
        )}
        {panel.screen === "server" && owner && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const address = String(new FormData(e.currentTarget).get("address"));
              void run(() => register(undefined, address));
            }}
          >
            <label>
              VPS IP or hostname
              <input required name="address" />
            </label>
            <div className="dialog-actions">
              <button disabled={busy} className="button primary">
                Generate install command
              </button>
            </div>
          </form>
        )}
        {panel.screen === "agent" && owner && (
          <>
            <p>
              Run the installer on a server you control. Paste the one-time token when prompted. It
              expires in 30 minutes.
            </p>
            <pre>{`curl -fsS '${panel.origin}/agent.py' -o vps-agent.py\nsudo python3 vps-agent.py install --url '${panel.origin}'`}</pre>
            <h3>One-time enrollment token</h3>
            <pre>{panel.enrollment}</pre>
            <p>
              Use a publicly reachable HTTPS console address. New installations use a dedicated agent
              account and a root helper that verifies signed jobs.
            </p>
            {panel.project && (
              <button
                className="button secondary"
                onClick={() => panel.project && show({ screen: "details", project: panel.project })}
              >
                Back to project
              </button>
            )}
          </>
        )}
      </div>
    </dialog>
  );
  return { modal, onClick, notice: panel ? notice : error || notice };
}
