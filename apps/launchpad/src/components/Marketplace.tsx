import {useState} from "react";
import {Blocks,Database,Workflow,Globe2,Code2} from "lucide-react";
import {Heading,request} from "../../../../packages/ui/Dashboard";
import {serverState,type Agent} from "./Servers";

const templates=[
 ["wordpress","WordPress","WordPress 6 with a private MySQL database",18080,Globe2],
 ["postgres","PostgreSQL","PostgreSQL 16 with a persistent data volume",15432,Database],
 ["mysql","MySQL","MySQL 8.4 with persistent storage",13306,Database],
 ["mongo","MongoDB","MongoDB 8 with persistent storage",27018,Database],
 ["redis","Redis","Redis 7 with append-only persistence",16379,Blocks],
 ["n8n","n8n","Automation workflows and encrypted credentials",15678,Workflow],
 ["supabase","Supabase","Postgres, Auth, Storage, Studio and API gateway",18000,Database],
 ["pocketbase","PocketBase","Portable backend with persistent SQLite storage",18090,Database],
 ["directus","Directus","Data studio with persistent database and uploads",18055,Blocks],
 ["next","GitHub project","Detect frontend, backend and Docker builds",0,Code2],
] as const;
export function Marketplace({agents,owner,refresh}:{agents:Agent[];owner:boolean;refresh:()=>Promise<void>}){
 const [choice,set]=useState(""),[id,select]=useState(agents[0]?.id||""),[error,fail]=useState(""),[busy,wait]=useState(false);
 const agent=agents.find(a=>a.id===id);
 async function install(form:FormData){
   const instance=String(form.get("instance")),port=Number(form.get("port"));
   if(!agent||!confirm("Install "+choice+" as "+instance+" on "+agent.address+" at 127.0.0.1:"+port+"? This downloads Docker images and creates persistent storage."))return;
   fail("");wait(true);
   try{
     await request("/api/agents/"+id+"/stacks",{operation:"template-install",template:choice,instance,port});
     await refresh();location.hash="#agents/"+id+ (["postgres","mysql","mongo","redis"].includes(choice)?"/databases":"/services");
   }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 return <article className="project-page px-stack">
   <Heading title="Marketplace" description="Choose a private service or start a project from GitHub."/>
   {owner&&!agents.length&&<a href="#agents">Connect a VPS first →</a>}
   {owner&&!!agents.length&&<label>Destination server<select value={id} onChange={e=>select(e.target.value)}>{agents.map(a=><option key={a.id} value={a.id}>{a.address} · {serverState(a)}</option>)}</select></label>}
   <div className="host-charts">{templates.map(([key,title,description,port,Icon])=>
     <section key={key} className="px-card"><div className="px-bar"><span className="px-icon"><Icon/></span><span className="px-tag">{port?"Private":"GitHub"}</span></div>
       <h2>{title}</h2><p>{description}</p>
       {owner&&(key==="next"?<button className="button secondary" data-action="create">Select repository</button>:
         choice===key?<form onSubmit={e=>{e.preventDefault();void install(new FormData(e.currentTarget))}}>
           <label>Instance name<input name="instance" required maxLength={24} pattern="[a-z][a-z0-9\-]*" defaultValue={key}/></label>
           <label>Local port<input name="port" type="number" required min={1024} max={65535} defaultValue={port}/></label>
           <p>Connect over an SSH tunnel. Credentials stay on the VPS.</p>
           {choice==="supabase"&&<small>Requires Git and OpenSSL. Install one Supabase stack per VPS. Studio credentials are in the instance’s docker/.env file.</small>}
           {choice==="directus"&&<small>Sign in as admin@example.com using ADMIN_PASSWORD from the instance’s compose.json. Change both after setup.</small>}
           {choice==="pocketbase"&&<small>Use the first superuser setup link in the container logs through your SSH tunnel.</small>}
           {["supabase","directus"].includes(choice)&&<small>Instance folder · /opt/dimarak-vps-agent/marketplace/&lt;instance name&gt;/</small>}
           {error&&<p role="alert">{error}</p>}
           <button disabled={busy||!agent||serverState(agent)!=="Online"} className="button primary">Install {title}</button>
           <button type="button" disabled={busy} className="button secondary" onClick={()=>set("")}>Cancel</button>
         </form>:<button className="button secondary" disabled={!agent||busy} onClick={()=>{set(key);fail("")}}>Configure</button>)}
     </section>)}</div>
 </article>
}
