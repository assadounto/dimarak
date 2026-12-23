import {Connections} from "./Connections";
import {useEffect,useRef,useState} from "react";
import {Globe,KeyRound,Lock,Network,Activity} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {DatabaseInfo} from "./Databases";
import type {Agent} from "./Servers";

type Details={cpu:string;memory:string;network:string;peers:string[];certificate?:string};
type Props={container?:string;service:DatabaseInfo;agent:Agent;disabled:boolean;run:(action:string,input:Record<string,unknown>)=>Promise<void>};
const schemes={postgres:"postgresql",mysql:"mysql",mongo:"mongodb",redis:"redis"};
const ports={postgres:5432,mysql:3306,mongo:27017,redis:6379};

export function ServiceAccess({service:d,agent,disabled,run,container}:Props){
  const [details,show]=useState<Details>(),[busy,wait]=useState(false),[note,tell]=useState("");
  const [password,generate]=useState("");
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false}},[]);
  const external=d.endpoint,offline=d.state!=="running",locked=disabled||busy;
  const url="/api/agents/"+agent.id+"/database-read";
  const internal=container?(d.engine==="postgres"?"db":"redis"):"pad-db-"+d.name;
  const target=container?{container}:{instance:d.name};
  const uri=(host:string,port:number,tls=false)=>(tls&&d.engine==="redis"?"rediss":schemes[d.engine])+"://"+
    (d.engine==="redis"?"":"app")+":<password>@"+host+":"+port+(d.engine==="redis"?"/0":"/app")+
    (tls&&d.engine==="mongo"?"?tls=true&directConnection=true":tls&&d.engine==="postgres"?"?sslmode=verify-full&sslnegotiation=direct":"");
  async function inspect(){
    wait(true);tell("");show(undefined);
    try{
      const {id}=await request<{id:string}>(url,{...target,action:"details"});
      for(let i=0;i<50;i++){
        await new Promise(resolve=>setTimeout(resolve,1600));
        if(!active.current)return;
        const job=await request<{status:string;data?:Details}>(url,{id});
        if(job.data){show(job.data);return}
        if(!["running","queued"].includes(job.status))throw Error("Refresh the inventory first.");
      }
      tell("Service check timed out.");
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  function change(action:string,form:FormData){
    const input={...target,confirm:String(form.get("confirm"))};
    if(input.confirm!==d.name){tell("Enter the exact service name.");return}
    const sources=String(form.get("sources")||"").trim().split(/[,\s]+/);
    const port=Number(form.get("port"));
    const hostname=String(form.get("hostname")||"").trim().toLowerCase();
    const message=action==="publish"?"Open TLS port "+port+" on "+agent.address+" for "+sources.join(", ")+"? This creates a gateway and publishes a new TCP port.":
      action==="unpublish"?"Remove the TLS gateway and immediately disconnect external clients?":
      "Replace the application password for "+d.name+"? Existing clients may lose access. Redeploy attached projects and update external clients.";
    if(!confirm(message))return;
    tell("");show(undefined);
    void run((container?"project-db-":"database-")+action,{...input,...(action==="publish"?{sources,hostname,port}:action==="rotate"?{credential:password}:{})});
  }
  const confirmation=<label>Type {d.name} to confirm<input name="confirm" required autoComplete="off"/></label>;
  function download(text:string,suffix:string){
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([text],{type:"text/plain"}));
    link.download=d.name+suffix;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  }
  const cert=details?.certificate;
  const tunnel=external?["client = yes","foreground = yes","["+d.name+"]","accept = 127.0.0.1:"+d.port,
    "connect = "+external.hostname+":"+external.port,"verifyPeer = yes","CAfile = "+d.name+".pem",
    (/^[0-9.]+$/.test(external.hostname)?"checkIP = ":"checkHost = ")+external.hostname,""].join("\n"):"";
  return <div className="px-stack service-access">
    <section className="px-stack">
      <div className="px-bar"><h2><Network size={16}/>Private connection</h2><span className="px-tag">{d.engine==="redis"?"REDIS_URL":"DATABASE_URL"}</span></div>
      <code>{uri(internal,ports[d.engine])}</code>
      <p>{container?"Use the internal address only from this project's Docker network. Disable the gateway before removing the project.":"Attach in Project settings → Runtime and access. Save and deploy each environment."}</p>
      <Connections key={d.name+String(external?.expires)+String(offline)} agent={agent.id} {...target} label={d.name} disabled={locked||offline}/>
      <div className="px-bar"><h2><Activity size={16}/>Usage and connections</h2>
        <button className="button secondary" disabled={locked||offline} onClick={inspect}>{busy?"Checking…":"Load service details"}</button></div>
      {details&&<><div className="px-checks"><div>CPU<strong>{details.cpu}</strong></div><div>Memory<strong>{details.memory}</strong></div><div>Network I/O<strong>{details.network}</strong></div></div>
        <small>Attached app containers · {details.peers.join(", ")||"None running"}</small></>}
      {note&&<p role="alert">{note}</p>}
    </section>
    <section className="px-stack">
      <div className="px-bar"><h2><Globe size={16}/>External access</h2><span className="px-tag">{external?external.active?"TLS gateway running":"Gateway offline":"Private only"}</span></div>
      {external?<><strong>{external.hostname}:{external.port}</strong>
        <small>Allowed clients · {external.sources.join(", ")}</small>
        <small>Certificate expires {new Date(external.expires*1000).toLocaleDateString()}. Disable and enable again to renew or change addresses. Download the new certificate afterwards.</small>
        {d.engine!=="mysql"&&<><code>{uri(external.hostname,external.port,true)}</code>
        <p>Trust the downloaded certificate and verify the server name. {d.engine==="postgres"?"Direct TLS needs a compatible PostgreSQL client. Use the tunnel for other clients.":""}</p></>}
        <p>For MySQL or other clients, save both files in one directory and run stunnel there using the configuration below. Connect your app to this local endpoint.</p>
        <code>{uri("127.0.0.1",d.port)}</code>
        <div className="px-row">{cert?<><button className="button secondary" onClick={()=>download(cert,".pem")}>Download certificate</button>
          <button className="button secondary" onClick={()=>download(tunnel,".conf")}>Download stunnel config</button></>:
          <button className="button secondary" disabled={locked||offline} onClick={inspect}>Load certificate</button>}</div>
        <details><summary>Disable external access</summary><form onSubmit={e=>{e.preventDefault();change("unpublish",new FormData(e.currentTarget))}}>
          {confirmation}<button className="button danger" disabled={locked}>Remove TLS gateway</button></form></details>
      </>:<details><summary>Enable external TLS</summary>
        <form onSubmit={e=>{e.preventDefault();change("publish",new FormData(e.currentTarget))}}>
          <p>Only enable for clients with fixed public IPv4 addresses. A dedicated gateway checks client IPs. The service password is still required. DNS and provider firewall rules are managed separately.</p>
          <div className="field-pair"><label>Hostname or VPS IPv4<input name="hostname" required defaultValue={agent.address}/></label>
          <label>External port<input name="port" type="number" min="10000" max="65535" required placeholder="Choose a free port"/></label></div>
          <label>Allowed client IPv4 addresses<input name="sources" required placeholder="One to eight addresses, comma separated"/></label>
          {confirmation}<button disabled={locked||offline} className="button primary"><Lock size={14}/>Enable TLS gateway</button>
        </form></details>}
    </section>
    {!container&&<><details><summary>Recent service activity</summary>
      {!agent.history?.some(h=>h.instance===d.name)&&<p>No changes in recent server jobs.</p>}
      {agent.history?.filter(h=>h.instance===d.name).map(h=><div key={h.created_at} className="px-bar">
        <small>{new Date(h.created_at).toLocaleString()}</small><span>{h.operation.replace("database-","")}</span><strong>{h.status}</strong>
      </div>)}
    </details>
    <details><summary>Rotate service password</summary>
      <form onSubmit={e=>{e.preventDefault();change("rotate",new FormData(e.currentTarget))}}>
        <p>Save the new password in your password manager before applying. Update external clients and redeploy attached apps after the operation succeeds. Current sessions may stay connected.</p>
        {!password?<button type="button" className="button secondary" disabled={locked||offline} onClick={()=>generate(Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join(""))}><KeyRound size={14}/>Generate password</button>:
        <><input aria-label="Replacement password" type="password" autoComplete="off" value={password} readOnly onFocus={e=>e.currentTarget.select()}/>
        <div className="px-row"><button type="button" className="button secondary" onClick={()=>navigator.clipboard.writeText(password).then(()=>tell("Password copied."),()=>tell("Select and copy manually."))}>Copy password</button>
          <button type="button" className="button secondary" onClick={()=>generate("")}>Clear</button></div>
        {confirmation}<label className="px-row"><input type="checkbox" required style={{width:16}}/>I saved the new password</label>
        <button className="button danger" disabled={locked||offline}>Rotate password</button></>}
      </form>
    </details></>}
  </div>
}
