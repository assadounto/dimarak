import { useEffect, useState } from "react";
import { request } from "../../../../packages/ui/Dashboard";
import type { Project } from "./PlanForm";

type Status = {
  domain:string;
  mode:"managed"|"custom"|"internal";
  records:{type:string;name:string;value:string}[];
  pointsHere:boolean;
  verified:boolean;
  ready:boolean;
  expires:string|null;
};

function Hostname({id,env,owner}:{id:string;env:Project["plan"]["environments"][number];owner:boolean}) {
  const [result,setResult]=useState<Status>();
  const [error,fail]=useState("");
  const [revision,retry]=useState(0);
  const internal=env.domain.endsWith(".internal.invalid");
  const managed=env.domain.endsWith(".deploy.dimarak.com");
  useEffect(()=>{
    if (!owner || internal) return;
    let alive=true;
    setResult(undefined);
    fail("");
    request<Status>("/api/plans/"+id+"/domains",{environment:env.name})
      .then(data=>{if(alive)setResult(data);})
      .catch(e=>{if(alive)fail(e.message);});
    return ()=>{alive=false;};
  },[id,env.name,internal,owner,revision]);
  return <section className="panel github-settings domain-status">
    <small>{env.name==="production"?"Production":"Development"} · {internal?"Internal only":managed?"Dimarak subdomain":"Custom domain"}</small>
    <strong>{internal?"127.0.0.1:"+env.hostPort:env.domain}</strong>
    {internal && <p>This app is private. Select a domain in Edit plan, then redeploy to publish it.</p>}
    {owner && !internal && <>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Checking DNS and HTTPS…</p>}
      {result && <>
        <div className="github-actions" role="status">
          <span className="chip">{result.pointsHere?"DNS matches VPS":"DNS pending"}</span>
          {!managed && <span className="chip">{result.verified?"Ownership verified":"TXT pending"}</span>}
          <span className="chip">{result.expires?"HTTPS valid until "+new Date(result.expires).toLocaleDateString():"HTTPS pending"}</span>
        </div>
        {result.records.length>0 && <>
          <p>Add these records at your DNS provider. Keep the TXT record for future deployments.</p>
          {result.records.map(record=><div key={record.type}><strong>{record.type}</strong> · {record.name}<br/><code>{record.value}</code></div>)}
        </>}
        <p>{!result.ready ? managed?"Waiting for the platform DNS record.":"Verify both records before deploying.":
          "DNS is ready. Deploy to apply any changes. The VPS proxy requests HTTPS automatically."}</p>
      </>}
      <div className="github-actions">
        <button className="button secondary" disabled={!error&&!result} onClick={()=>retry(n=>n+1)}>Check DNS and HTTPS</button>
        {result?.expires && <a className="button primary" href={"https://"+env.domain} target="_blank" rel="noreferrer">Open site ↗</a>}
      </div>
    </>}
  </section>;
}

export function Domains({project,owner,edit}:{project:Project;owner:boolean;edit:()=>void}) {
  return <>
    <div className="github-row"><h3>Domains</h3>{owner && <button className="button secondary" onClick={edit}>Edit plan</button>}</div>
    <p>Choose one primary hostname for each environment. Changing the saved hostname takes effect on redeployment.</p>
    {project.plan.environments.map(env=><Hostname key={env.name+env.domain} env={env} owner={owner} id={project.id}/>)}
  </>;
}
