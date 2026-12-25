"use client";

import { useEffect, useState } from "react";
import { request } from "../request";

const empty={name:"",category:"",url:"",summary:"",challenge:"",solution:"",image:"engineering"};
type Row={slug:string;revision:number;live:boolean;changed:boolean;draft:typeof empty};
const initial:Row={slug:"",revision:0,live:false,changed:false,draft:empty};
const address=(slug:string)=>"/portfolio/"+(["xonbay","homeland-fund"].includes(slug)?slug:"project?slug="+slug);
const fields=[
  ["name","Project name",80],["category","Category",80],["url","Public HTTPS website",360],
  ["summary","Overview",400],["challenge","Challenge",1200],["solution","Solution",1200]
] as const;

export function PortfolioEditor({refresh}:{refresh:number}) {
  const [rows,list]=useState<Row[]>([]);
  const [row,select]=useState<Row>(initial);
  const [dirty,change]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,report]=useState("");
  const [notice,tell]=useState("");
  useEffect(()=>{
    let active=true;
    request<Row[]>("/admin/portfolio").then(data=>{if(active)list(data)}).catch(e=>{if(active)report(e.message)});
    return ()=>{active=false};
  },[refresh]);
  function open(item:Row) {
    if(dirty&&!window.confirm("Discard unsaved changes?"))return;
    select(item);change(false);report("");tell("");
  }
  async function submit(action:"save"|"publish"|"unpublish") {
    if(action!=="save"&&!window.confirm((action==="publish"?"Publish ":"Remove from public view: ")+row.draft.name+"?"))return;
    setBusy(true);report("");tell("");
    try {
      const {revision}=await request<{revision:number}>("/admin/portfolio","POST",{action,slug:row.slug,revision:row.revision,...row.draft});
      const next={...row,revision,live:action==="save"?row.live:action==="publish",changed:action!=="publish"};
      list(old=>[next,...old.filter(item=>item.slug!==row.slug)]);
      select(next);change(false);tell(action==="save"?"Draft saved.":action==="publish"?"Published.":"Removed from public view.");
    }catch(e){report((e as Error).message)}
    finally{setBusy(false)}
  }
  return <div className="portfolio-admin">
    <div className="enquiry-bar">
      <button className="button secondary" disabled={busy} onClick={()=>open(initial)}>+ New project</button>
      {rows.map(item=><button key={item.slug} aria-pressed={row.slug===item.slug} disabled={busy} className="button secondary" onClick={()=>open(item)}>
        {item.draft.name} · {item.live?item.changed?"Changes pending":"Live":"Draft"}</button>)}
    </div>
    <form onSubmit={e=>{e.preventDefault();void submit("save")}}>
      <fieldset disabled={busy}>
        <label>Project address<input required pattern="[a-z0-9]+(-[a-z0-9]+)*" readOnly={row.revision>0} maxLength={60}
          placeholder="example-project" value={row.slug} onChange={e=>{select({...row,slug:e.target.value});change(true)}}/></label>
        {fields.map(([key,title,maxLength])=>{
          const props={required:true,maxLength,value:row.draft[key],onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>{
            select({...row,draft:{...row.draft,[key]:e.target.value}});change(true);
          }};
          return <label key={key}>{title}{maxLength>=400?<textarea rows={4} {...props}/>:<input type={key==="url"?"url":"text"} {...props}/>}</label>;
        })}
        <label>Preview artwork<select value={row.draft.image} onChange={e=>{select({...row,draft:{...row.draft,image:e.target.value}});change(true)}}>
          {["engineering","data","board","team","studio","xonbay","homeland"].map(v=><option key={v}>{v}</option>)}
        </select></label>
        <div className="enquiry-bar">
          <button className="button primary" disabled={!dirty}>Save draft</button>
          {row.revision>0&&<button className="button secondary" type="button" disabled={dirty||!row.changed} onClick={()=>submit("publish")}>Publish draft</button>}
          {row.live&&<>
            <button className="button secondary" type="button" disabled={dirty} onClick={()=>submit("unpublish")}>Unpublish</button>
            <a href={(process.env.NEXT_PUBLIC_SITE_URL||"https://dimarak.com/").replace(/\/$/,"")+address(row.slug)}>View live ↗</a>
          </>}
        </div>
      </fieldset>
      {error&&<p role="alert">{error}</p>}<p role="status">{dirty?"Unsaved changes":notice}</p>
    </form>
  </div>;
}
