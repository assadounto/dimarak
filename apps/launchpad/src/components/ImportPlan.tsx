import { useEffect, useRef, useState } from "react";
import { request } from "../../../../packages/ui/Dashboard";
import type { Project, Draft, Plan } from "./PlanForm";
type Scan = {status:string; plans:Plan[]; stacks:{name:string;release:string;id?:string}[]; error:string; truncated?:boolean; legacy?:boolean};
export function ImportPlan({
  initial, refresh,
  plans,
  review,
  close,
}: {
  initial?:string;
  refresh:()=>Promise<void>;
  plans: Project[];
  review: (draft: Draft) => void;
  close: () => void;
}) {
  const [agents, setAgents] = useState<{ id: string; address: string; lastSeen: string }[]>();
  const [server, pick] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [results, show] = useState<Scan & {scanId:string}>();
  const open=(id:string)=>{close();location.hash="projects/"+id;};
  async function link(name:string){
    if(!results)return;
    wait(true);fail("");
    try{
      const row=await request<{id:string}>("/api/stack-links/"+results.scanId,{name});
      await refresh();
      if(active.current)open(row.id);
    }catch(e){fail((e as Error).message);}finally{wait(false);}
  }
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    request<{ agents: NonNullable<typeof agents> }>("/api/agents")
      .then(({ agents }) => {
        const online = agents.filter((a) => a.lastSeen && Date.now() - Date.parse(a.lastSeen) < 120000);
        setAgents(online);
        pick(online.find(a=>a.id===initial)?.id || online[0]?.id || "");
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
        const result = await request<Scan>(
          "/api/discoveries/" + id,
        );
        if (["queued", "running"].includes(result.status)) continue;
        if (result.status !== "succeeded") throw Error(result.error || "Could not scan this VPS.");
        show({...result,scanId:id});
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
          <p>Find Launchpad apps and CLI stacks. Importing keeps services, domains and traffic unchanged.</p>
          <button className="button primary" onClick={scan} disabled={busy}>
            {busy ? "Scanning VPS projects…" : "Scan server"}
          </button>
          {results?.legacy && <p>Update the VPS agent to discover CLI stacks.</p>}
          {results?.truncated && <p>Showing a partial scan due to the agent response limit.</p>}
          {results && !results.plans.length && !results.stacks.length && <p>No supported Launchpad installations found.</p>}
          {results?.stacks.map(s=><div className="server-row" key={s.name}>
            <div><strong>{s.name}</strong><p>CLI stack · {s.release}</p></div>
            <button className="button secondary" disabled={busy} onClick={()=>s.id?open(s.id):link(s.name)}>{s.id?"Open project":"Import stack"}</button>
          </div>)}
          {results?.plans.map((plan) => {
            const draft={plan,discoveryId:results.scanId},
              exists = plans.find((row) => row.plan.app === plan.app && row.plan.vps === plan.vps);
            return (
              <div className="server-row" key={plan.app}>
                <div>
                  <strong>{plan.app}</strong>
                  <p>
                    {plan.repository} · {plan.environments.length} environments
                  </p>
                </div>
                <button className="button secondary" disabled={busy} onClick={() => exists?open(exists.id):review(draft)}>
                  {exists ? "Open project" : "Review"}
                </button>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
