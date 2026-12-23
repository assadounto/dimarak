import {useState,useEffect,useRef} from "react";
import {Activity,TerminalSquare,Play,Trash2} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent} from "./Servers";

export function Terminal({agent,online}:{agent:Agent;online:boolean}){
  const apps=agent.services?.filter(s=>s.managed&&s.state==="running"&&s.id)||[];
  const [target,select]=useState(""),[command,set]=useState(""),[busy,wait]=useState(false),[text,print]=useState("");
  const active=useRef(true);
  const app=apps.find(s=>s.id===target);
  useEffect(()=>{active.current=true;return ()=>{active.current=false}},[]);
  async function run(diagnostic?:string){
    if(busy||!online)return;
    if(!diagnostic&&(!app||!command.trim()||!confirm("Execute this command in "+app.name+"? Commands can change files, interrupt service or expose secrets.")))return;
    const url="/api/agents/"+agent.id+"/console";
    wait(true);
    print(diagnostic?"Checking server…":"Running in "+app?.name+"…");
    try{
      const {id}=await request<{id:string}>(url,diagnostic?{diagnostic}:{container:target,command});
      if(!diagnostic)set("");
      for(let i=0;i<50&&active.current;i++){
        await new Promise(resolve=>setTimeout(resolve,1500));
        if(!active.current)return;
        const result=await request<{status:string;output:string}>(url,{id});
        if(["queued","running"].includes(result.status))continue;
        print(result.status+"\n"+result.output);return;
      }
      print("No response. Check the container before running the command again.");
    }catch(e){print((e as Error).message)}finally{wait(false)}
  }
  return <div className="px-stack">
    <section className="px-card">
      <h2><Activity size={18}/>Server diagnostics</h2>
      <p>Read-only checks for {agent.address}</p>
      <div className="px-row">{Object.entries({uptime:"Uptime",disk:"Disk space",memory:"Memory",containers:"Container usage",failed:"Failed units"}).map(([key,label])=>
        <button className="button secondary" key={key} disabled={busy||!online} onClick={()=>run(key)}>{label}</button>)}</div>
    </section>
    <section className="px-card">
      <div className="px-bar"><h2><TerminalSquare size={18}/>Application shell</h2>
        <a className="px-link" href={"#agents/"+agent.id+"/services"}>Refresh services →</a></div>
      <p>Owners only. Each run starts a fresh shell inside the app. Requires sh and timeout. Limit of 20 seconds and 16 KB output.</p>
      <label>Running container<select disabled={busy} value={target} onChange={e=>{select(e.target.value);set("");print("")}}>
        <option value="">{apps.length?"Select an app":"No running managed apps in the last scan"}</option>
        {apps.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <label>Command<textarea className="pad-console" rows={4} placeholder="pwd" value={command} disabled={!app||busy} onChange={e=>set(e.target.value)} spellCheck={false} maxLength={4096}/></label>
      <div className="px-row"><button className="button primary" disabled={!app||!online||busy||!command.trim()} onClick={()=>run()}><Play size={14}/>Run command</button>
        <button className="button secondary" disabled={busy} onClick={()=>{set("");print("")}}><Trash2 size={14}/>Clear</button></div>
      <pre className="pad-console" role="status">{text||"Output will appear here."}</pre>
    </section>
  </div>
}
