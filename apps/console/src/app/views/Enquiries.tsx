"use client";

import { useEffect, useState } from "react";
import { request } from "../request";
import {DataTable} from "../../../../../packages/ui/Panel";
import { Mail } from "lucide-react";


type Message = {id:string; name:string; company:string; email:string; description:string; topic:string; status:string; created_at:string};
const statuses = ["New","In progress","Closed"];

export function Enquiries({refresh}:{refresh:number}) {
  const [filter,select]=useState("All");
  const [page,go]=useState(1);
  const [version,reload]=useState(0);
  const [busy,save]=useState(false);
  const [error,report]=useState("");
  const [data,show]=useState<{items:Message[];more:boolean}>();
  useEffect(()=>{
    let current=true;
    report("");show(undefined);
    request<{items:Message[];more:boolean}>("/admin/enquiries?"+new URLSearchParams({page:String(page),status:filter}))
      .then(result=>{
        if(!current)return;
        if(!result.items.length && page>1)go(page-1);
        else show(result);
      }).catch(e=>{if(current)report(e.message)});
    return ()=>{current=false};
  },[filter,page,version,refresh]);

  async function update(id:string,status:string){
    save(true);report("");
    try{
      await request("/admin/enquiries/"+id,"POST",{status});
      reload(n=>n+1);
    }catch(e){report((e as Error).message)}
    finally{save(false)}
  }

  return <div className="platform-inbox">
    <div className="enquiry-bar">{["All",...statuses].map(s=>
      <button className={"button "+(s===filter?"primary":"secondary")} key={s} aria-pressed={filter===s}
        onClick={()=>{go(1);select(s)}}>{s}</button>)}</div>
    {error&&<p role="alert">{error}</p>}
    {!data&&!error&&<p role="status">Loading enquiries…</p>}
    {data&&!data.items.length&&<p>No enquiries in this view.</p>}

    {!!data?.items.length&&<div className="panel platform-ui-table">
     <DataTable columns={["Contact","Enquiry","Received","Status","Actions"]}>
      {data.items.map(m=><tr key={m.id}>
       <td><b>{m.name}</b>{m.company&&<small>{m.company}</small>}<small>{m.email}</small></td>
       <td><details className="enquiry-message"><summary>{m.topic}</summary><small>#{m.id.slice(0,8)}</small><p>{m.description}</p></details></td>
       <td><time dateTime={m.created_at}>{new Date(m.created_at).toLocaleDateString(undefined,{dateStyle:"medium"})}</time></td>
       <td><select aria-label={"Status for "+m.name} value={m.status} disabled={busy} onChange={e=>update(m.id,e.target.value)}>
        {statuses.map(s=><option key={s}>{s}</option>)}
       </select></td>
       <td><div className="enquiry-bar">
        <a className="button secondary" href={"mailto:"+m.email+"?subject="+encodeURIComponent("Dimarak · "+m.topic+" #"+m.id.slice(0,8))}><Mail size={15}/> Reply</a>
        <a href={"/admin?project="+m.id+"#projects"}>Project →</a>
       </div></td>
      </tr>)}
     </DataTable>
    </div>}
    {data&&(page>1||data.more)&&<div className="enquiry-bar">
      <button className="button secondary" disabled={page===1} onClick={()=>go(page-1)}>Previous</button>
      Page {page}
      <button className="button secondary" disabled={!data.more} onClick={()=>go(page+1)}>Next</button>
    </div>}
  </div>;
}
