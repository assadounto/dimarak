"use client";

import {useState,useEffect} from "react";

type Report={checked:string;services:{name:string;ok:boolean}[]};
export function ServiceStatus(){
  const [report,set]=useState<Report>();
  const [busy,wait]=useState(true);
  const [failed,fail]=useState(false);
  useEffect(()=>{
    if(!busy)return;
    const controller=new AbortController();
    fetch("/service-health",{cache:"no-store",signal:controller.signal})
      .then(r=>{if(!r.ok)throw Error();return r.json()})
      .then(data=>{if(!controller.signal.aborted){set(data);fail(false)}})
      .catch(()=>{if(!controller.signal.aborted)fail(true)})
      .finally(()=>{if(!controller.signal.aborted)wait(false)});
    return ()=>controller.abort();
  },[busy]);
  return <section className="status-page"><div>
    <small>Dimarak</small><h1>Service status</h1>
    <p>We check whether each service responds from our network. These checks don’t test email delivery, deployments or individual accounts.</p>
    <p role="status">{busy?"Checking services…":failed?"Couldn’t refresh the results. Try again.":report?"Checked "+new Date(report.checked).toLocaleString()+" · Results refresh at most once a minute.":""}</p>
    {report&&!failed&&<dl>{report.services.map(({name,ok})=><div key={name}><dt>{name}</dt><dd className={ok?"":"pending"}>{ok?"Responding":"Could not verify"}</dd></div>)}</dl>}
    <button className="pill" disabled={busy} onClick={()=>wait(true)}>Refresh status</button>
    <p>Having trouble? <a href="/contact?project=support#brief">Report a problem</a></p>
  </div></section>;
}
