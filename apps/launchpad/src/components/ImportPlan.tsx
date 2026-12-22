import { useEffect, useRef, useState } from "react";
import { request } from "../../../../packages/ui/Dashboard";
import type { Project, Draft, Plan } from "./PlanForm";
export function ImportPlan({
  plans,
  review,
  close,
}: {
  plans: Project[];
  review: (draft: Draft) => void;
  close: () => void;
}) {
  const [agents, setAgents] = useState<{ id: string; address: string; lastSeen: string }[]>();
  const [server, pick] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [results, show] = useState<Draft[]>();
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    request<{ agents: NonNullable<typeof agents> }>("/api/agents")
      .then(({ agents }) => {
        const online = agents.filter((a) => a.lastSeen && Date.now() - Date.parse(a.lastSeen) < 120000);
        setAgents(online);
        pick(online[0]?.id || "");
      })
      .catch((e) => fail(e.message));
    return () => {
      active.current = false;
    };
  }, []);
  async function scan() {
    wait(true);
    fail("");
    show(undefined);
    try {
      const { id } = await request<{ id: string }>("/api/agents/" + server + "/discover", {});
      const deadline = Date.now() + 120000;
      while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (!active.current) return;
        const result = await request<{ status: string; plans: Plan[]; error: string }>(
          "/api/discoveries/" + id,
        );
        if (["queued", "running"].includes(result.status)) continue;
        if (result.status !== "succeeded") throw Error(result.error || "Could not scan this VPS.");
        show(result.plans.map((plan) => ({ plan, discoveryId: id })));
        return;
      }
      throw Error("Scan timed out. Check the VPS agent.");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!agents ? (
        !error && "Loading agents…"
      ) : !agents.length ? (
        <div className="empty">
          No online VPS agents.{" "}
          <a href="#agents" onClick={close}>
            View VPS servers
          </a>
        </div>
      ) : (
        <>
          <label>
            Connected VPS
            <select
              value={server}
              disabled={busy}
              onChange={(e) => {
                pick(e.target.value);
                show(undefined);
              }}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.address}
                </option>
              ))}
            </select>
          </label>
          <p>Read Launchpad deployment metadata from /opt/apps.</p>
          <button className="button primary" onClick={scan} disabled={busy}>
            {busy ? "Scanning VPS projects…" : "Scan server"}
          </button>
          {results?.length === 0 && <p>No supported deployments found.</p>}
          {results?.map((draft) => {
            const { plan } = draft,
              exists = plans.some((row) => row.plan.app === plan.app && row.plan.vps === plan.vps);
            return (
              <div className="server-row" key={plan.app}>
                <div>
                  <strong>{plan.app}</strong>
                  <p>
                    {plan.repository} · {plan.environments.length} environments
                  </p>
                </div>
                <button className="button secondary" disabled={exists} onClick={() => review(draft)}>
                  {exists ? "Already imported" : "Review"}
                </button>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
