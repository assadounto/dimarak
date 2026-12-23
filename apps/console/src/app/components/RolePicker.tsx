import {useEffect,useState} from "react";
import type {Dashboard} from "../types";
import {request} from "../request";

const definitions=[
 ["member","Member","Use enabled apps and see workspace projects. This role is workspace-wide."],
 ["contributor","Repository Contributor","Authorize GitHub for selected projects. No deployments, credentials or server controls."],
 ["viewer","Viewer","View selected projects and release status."],
 ["deployer","Deployer","View, deploy and roll back selected projects. Running code can access app secrets."],
 ["developer","Developer","Authorize repositories, deploy releases and manage project domains. No server controls."],
 ["billing","Billing Manager","Manage the billing contact without project or app access."],
 ["admin","Admin","Manage servers, credentials, projects and teammates. Cannot assign owners or admins."],
 ["owner","Owner","Full workspace access, including credentials, teammates and custom roles."]
];
export const scoped=(role:string)=>!["owner","admin","member","billing"].includes(role);
const options=(data:Dashboard)=>[...definitions,...(data.roles||[]).map(r=>[r.id,r.name,"Project permissions · "+r.permissions.join(", ")])];
export const label=(data:Dashboard,id:string)=>options(data).find(r=>r[0]===id)?.[1]||"Custom role";
export function RolePicker({data,role,set,selected,select}:{data:Dashboard;role:string;set:(s:string)=>void;selected:string[];select:(s:string[])=>void}){
 const [projects,list]=useState<{id:string;name:string}[]>(),[error,fail]=useState("");
 const limited=scoped(role),workspace=data.workspace;
 useEffect(()=>{
   if(!limited)return;
   let live=true;fail("");list(undefined);
   request<{id:string;name:string}[]>("/workspaces/"+workspace.id+"/projects").then(p=>{if(live)list(p)}).catch(e=>{if(live)fail(e.message)});
   return ()=>{live=false};
 },[workspace.id,limited]);
 const roles=options(data).filter(r=>workspace.role==="owner"||!["owner","admin"].includes(r[0]));
 return <>
  <label>Workspace role<select name="role" value={role} onChange={e=>{set(e.target.value);if(!scoped(e.target.value))select([])}}>
    {roles.map(([id,name])=><option key={id} value={id}>{name}</option>)}
  </select></label>
  <div className="role-info">{roles.find(r=>r[0]===role)?.[2]}</div>
  {limited&&<fieldset style={{display:"grid",gap:10,minWidth:0,maxHeight:225,overflow:"auto",border:"1px solid var(--line)",borderRadius:10,padding:14}}>
    <legend>Assigned projects · {selected.length}</legend>
    {error?<p role="alert">{error}</p>:!projects?"Loading projects…":!projects.length?"Create or import a project in VPS Pad first.":projects.map(p=>
      <label key={p.id} style={{display:"flex",alignItems:"center",gap:10,overflowWrap:"anywhere"}}>
        <input style={{width:17,height:17,minHeight:0,flexShrink:0,margin:0}} type="checkbox" checked={selected.includes(p.id)}
          onChange={e=>select(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/>{p.name}
      </label>)}
    {projects&&selected.some(id=>!projects.some(p=>p.id===id))&&<button className="button secondary" type="button" onClick={()=>select(selected.filter(id=>projects.some(p=>p.id===id)))}>Clear unavailable projects</button>}
  </fieldset>}
 </>
}
