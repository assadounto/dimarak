"use client";

import { useEffect, useState } from "react";
import { Camera, Plus } from "lucide-react";
import { MemberCard, type Member } from "../../../../../packages/ui/MemberCard";
import { request } from "../request";

type Row = {id:string; revision:number; draft:Member; live:boolean; changed:boolean};
const blank:Row = {id:"", revision:0, live:false, changed:false, draft:{
  name:"", role:"", bio:"", position:10, linkedin:"", github:"", photo:""
}};
const endpoint = "/admin/team";
const about = (process.env.NEXT_PUBLIC_SITE_URL || "https://dimarak.com/").replace(/\/$/,"")+"/about#team";
const status=(row:Row)=>row.live ? row.changed ? "Unpublished edits" : "Published" : "Draft";

// Fit a centre crop into the API's existing 100 KiB JSON request limit.
async function resize(file:File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>10*1024*1024)
    throw Error("Choose a JPEG, PNG or WebP up to 10 MB.");
  const image = await createImageBitmap(file);
  try {
    const canvas=document.createElement("canvas");
    const side=Math.min(image.width,image.height);
    if (side<120) throw Error("Choose a photo at least 120 pixels wide and tall.");
    for(const size of [640,512,384]){
      canvas.width=canvas.height=Math.min(size,side);
      const ctx=canvas.getContext("2d")!;
      ctx.fillStyle="#ecf3ff";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,canvas.width,canvas.height);
      for(const quality of [.88,.76,.62]){
        const result=canvas.toDataURL("image/jpeg",quality);
        if(result.length<=86000)return result;
      }
    }
    throw Error("Try a smaller portrait.");
  } finally { image.close(); }
}

export function TeamEditor({refresh}:{refresh:number}) {
  const [rows,setRows]=useState<Row[]>([]);
  const [row,setRow]=useState(blank);
  const [dirty,setDirty]=useState(false);
  const [photoChanged,setPhotoChanged]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [loading,setLoading]=useState(true);
  const person=row.draft;

  useEffect(()=>{
    let current=true;
    setLoading(true);
    request<Row[]>(endpoint).then(data=>{
      if(!current)return;
      setRows(data);
      setError("");
    }).catch(e=>{if(current)setError(e.message)}).finally(()=>{if(current)setLoading(false)});
    return ()=>{current=false};
  },[refresh]);

  useEffect(()=>{
    if (!dirty) return;
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=""};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);

  function open(item:Row) {
    if(dirty && !window.confirm("Discard the unsaved changes?"))return;
    setRow(item); setDirty(false); setPhotoChanged(false); setError(""); setNotice("");
  }
  function update(values:Partial<Member>){
    setRow(r=>({...r,draft:{...r.draft,...values}}));
    if("photo" in values)setPhotoChanged(true);
    setDirty(true); setError(""); setNotice("");
  }
  async function upload(file:File){
    setBusy(true);
    try {update({photo:await resize(file)})}
    catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  async function submit(action:"save"|"publish"|"unpublish"|"delete"){
    const prompts={save:"",publish:"Publish this profile on the About page?",unpublish:"Hide this profile from the About page and keep the draft?",delete:"Permanently delete this profile and photo?"};
    if(action!=="save"&&!window.confirm(prompts[action]))return;
    setBusy(true);setError("");setNotice("");
    try {
      const data=await request<{id:string;rows:Row[]}>(endpoint,"POST",{
        action,id:row.id,revision:row.revision,
        ...(action==="save"?{...person,photo:photoChanged?person.photo:undefined}:{})
      });
      setRows(data.rows);
      setRow(data.rows.find(r=>r.id===data.id)??blank);
      setDirty(false);setPhotoChanged(false);
      setNotice({save:"Draft saved. Publish when ready.",publish:"Published on the About page.",unpublish:"Profile hidden. Draft retained.",delete:"Profile deleted."}[action]);
    }catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  return <div className="team-editor">
    <div className="team-picker">
      <button className="button primary" disabled={busy||loading} onClick={()=>open({...blank,draft:{...blank.draft,position:Math.min(9999,(rows.at(-1)?.draft.position??0)+10)}})}>
        <Plus size={17}/>Add member
      </button>
      {rows.map(r=><button key={r.id} className="team-choice" disabled={busy||loading} aria-pressed={r.id===row.id} onClick={()=>open(r)}>
        {r.draft.photo && <img width="32" height="32" alt="" src={r.draft.photo}/>}
        <span>{r.draft.name}<small>{status(r)}</small></span>
      </button>)}
    </div>
    {loading && <p role="status">Loading profiles…</p>}
    <div className="team-workspace">
      <form onSubmit={e=>{e.preventDefault();void submit("save")}}>
        <fieldset disabled={busy||loading}>
          <legend>{row.id?"Edit profile":"New team member"}</legend>
          <div className="team-upload">
            <label className="button secondary"><Camera size={17}/>{person.photo?"Replace photo":"Upload photo"}
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
                const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void upload(file);
              }}/>
            </label>
            {person.photo && <button type="button" className="button secondary" onClick={()=>update({photo:""})}>Remove photo</button>}
            <small>Use a centred portrait up to 10 MB. Without a photo, initials appear.</small>
          </div>
          <div className="team-fields">
            <label>Full name<input required maxLength={80} autoComplete="off" value={person.name} onChange={e=>update({name:e.target.value})}/></label>
            <label>Role<input required maxLength={100} placeholder="e.g. Product designer" value={person.role} onChange={e=>update({role:e.target.value})}/></label>
          </div>
          <label>Short bio<textarea rows={4} maxLength={520} placeholder="What do they do at Dimarak?" value={person.bio} onChange={e=>update({bio:e.target.value})}/><small>{person.bio.length} / 520</small></label>
          <div className="team-fields">
            <label>LinkedIn<input type="url" maxLength={300} placeholder="https://linkedin.com/in/…" value={person.linkedin} onChange={e=>update({linkedin:e.target.value})}/></label>
            <label>GitHub<input type="url" maxLength={300} placeholder="https://github.com/…" value={person.github} onChange={e=>update({github:e.target.value})}/></label>
          </div>
          <label className="team-order">Display order<input type="number" min={0} max={9999} required value={Number.isNaN(person.position)?"":person.position} onChange={e=>update({position:e.target.valueAsNumber})}/><small>Lower numbers appear first.</small></label>
          <div className="team-actions">
            <button className={"button "+(dirty||!row.id?"primary":"secondary")} disabled={!dirty}>Save draft</button>
            {row.id && row.changed && <button type="button" className="button primary" disabled={dirty} onClick={()=>submit("publish")}>Publish draft</button>}
            {row.live && <button type="button" className="button secondary" disabled={dirty} onClick={()=>submit("unpublish")}>Unpublish</button>}
            {row.id && !row.live && <button type="button" className="button secondary" disabled={dirty} onClick={()=>submit("delete")}>Delete draft</button>}
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <p role="status">{busy?"Working…":dirty?"Unsaved changes":notice}</p>
      </form>
      <div className="team-preview">
        <div><b>Profile preview</b><small>{dirty?"Unsaved":status(row)}</small></div>
        <MemberCard person={person}/>
        {row.live?<a href={about} target="_blank" rel="noopener noreferrer">View team on About ↗</a>:<small>Only published profiles appear on the website.</small>}
      </div>
    </div>
  </div>;
}
