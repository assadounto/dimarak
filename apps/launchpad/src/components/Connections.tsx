import {useEffect,useRef,useState} from "react";
import {Copy,Eye,EyeOff,KeyRound,Plug,Lock} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

type Info={engine:"postgres"|"mysql"|"mongo"|"redis";password:string;host:string;port:number;local:number;
  external?:{hostname:string;port:number}; certificate?:string};
type Route="internal"|"external"|"tunnel";
const scheme={postgres:"postgresql",mysql:"mysql",mongo:"mongodb",redis:"redis"};
export function formatConnection(d:Info,route:Route,format:string){
  const direct=route==="external",redis=d.engine==="redis";
  if(direct&&(!d.external||d.engine==="mysql"))return "";
  const host=direct?d.external!.hostname:route==="internal"?d.host:"127.0.0.1";
  const port=direct?d.external!.port:route==="internal"?d.port:d.local;
  const password=encodeURIComponent(d.password);
  const key=redis?"REDIS_URL":"DATABASE_URL";
  const query=!direct?"":d.engine==="postgres"?"?sslmode=verify-full&sslnegotiation=direct&sslrootcert=service.pem":
    d.engine==="mongo"?"?tls=true&directConnection=true&tlsCAFile=service.pem":"";
  const url=(redis&&direct?"rediss":scheme[d.engine])+"://"+(redis?"":"app")+":"+password+"@"+host+":"+port+(redis?"/0":"/app")+query;
  if(format==="env")return key+'="'+url+'"';
  if(format==="node")return "process.env."+key+" = "+JSON.stringify(url)+";";
  if(format==="python")return "import os\nos.environ["+JSON.stringify(key)+"] = "+JSON.stringify(url);
  return url;
}

export function Connections({agent,container,instance,label,disabled}:{agent:string;container?:string;instance?:string;label:string;disabled:boolean}){
  const [info,set]=useState<Info>(),[visible,reveal]=useState(false),[busy,wait]=useState(false);
  const [format,select]=useState("url"),[note,tell]=useState("");
  const version=useRef(0);
  function clear(){
    version.current++;set(undefined);reveal(false);wait(false);tell("");
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden)clear()};
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",clear);
    return ()=>{version.current++;document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",clear)};
  },[]);
  useEffect(()=>{
    if(!info)return;
    const timer=setTimeout(clear,60000);
    return ()=>clearTimeout(timer);
  },[info]);
  async function read(test:boolean){
    if(!test&&!confirm("Load the application password and connection URLs for "+label+" in this owner session? Only copy them to trusted destinations."))return;
    clear();wait(true);
    const idVersion=version.current;
    const endpoint="/api/agents/"+agent+"/database-read";
    try{
      const {id}=await request<{id:string}>(endpoint,{container,instance,action:test?"test-connection":"connection",confirm:!test});
      for(let i=0;i<50;i++){
        await new Promise(resolve=>setTimeout(resolve,1500));
        if(version.current!==idVersion)return;
        const result=await request<{status:string;data?:Info&{connected?:boolean}}>(endpoint,{id});
        if(version.current!==idVersion)return;
        if(result.status==="succeeded"&&result.data){
          if(test&&result.data.connected)tell("The VPS connected to the database. External DNS, firewall and client access were not tested.");
          else if(!test&&result.data.password)set(result.data);
          else throw Error("Refresh the inventory and try again.");
          return;
        }
        if(!["running","queued"].includes(result.status))throw Error("Unable to connect.");
      }
      tell("Request expired. Try again.");
    }catch(e){if(version.current===idVersion)tell((e as Error).message)}
    finally{if(version.current===idVersion)wait(false)}
  }
  async function copy(text:string){
    try{await navigator.clipboard.writeText(text);tell("Copied. Your clipboard may retain the password after the panel locks.")}
    catch{tell("Clipboard permission denied. Reveal and select the text to copy manually.")}
  }
  function line(name:string,value:string){
    return <div className="px-stack"><div className="px-bar"><strong>{name}</strong>
      <button type="button" className="button secondary" onClick={()=>copy(value)}><Copy size={14}/>Copy {name.toLowerCase()}</button></div>
      {visible?<code style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",userSelect:"all"}}>{value}</code>:<small>••••••••••••••••••</small>}</div>
  }
  function download(){
    if(!info?.certificate)return;
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([info.certificate],{type:"application/x-pem-file"}));
    a.download="service.pem";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  return <section className="px-stack connection-box">
    <div className="px-bar"><strong><KeyRound size={15}/> Connection strings</strong><small>Owner only</small></div>
    <div className="px-row">
      {!info&&<><button type="button" disabled={disabled||busy} className="button primary" onClick={()=>read(false)}>Load connection URLs</button>
      <button type="button" className="button secondary" disabled={disabled||busy} onClick={()=>read(true)}><Plug size={14}/>Test connection</button></>}
      {info&&<><button type="button" className="button secondary" onClick={()=>reveal(!visible)}>{visible?<EyeOff size={14}/>:<Eye size={14}/>}{visible?"Hide secrets":"Show secrets"}</button>
        <button type="button" className="button secondary" onClick={clear}><Lock size={14}/>Clear now</button></>}
    </div>
    {busy&&<small role="status">Checking the verified service…</small>}
    {info&&<>
      <small>Clears after 60 seconds or when the browser tab is hidden. Use a secret store for application settings.</small>
      <label>Format<select value={format} onChange={e=>select(e.target.value)}>
        <option value="url">Connection URL</option><option value="env">.env · Node, Prisma or Django</option>
        <option value="node">Node.js · process.env</option><option value="python">Python · os.environ</option>
      </select></label>
      {line("Internal URL",formatConnection(info,"internal",format))}
      {info.external&&info.engine!=="mysql"&&line("External URL",formatConnection(info,"external",format))}
      {info.external?<><small>Verify the hostname and use service.pem as the trusted certificate. {info.engine==="postgres"?"Use a direct TLS client such as libpq 17+ or use the tunnel.":info.engine==="mysql"?"MySQL needs the stunnel configuration below.":"Configure certificate trust in the client."}</small>
        <div><button type="button" className="button secondary" onClick={download}>Download service.pem</button></div>
      </>:<small>External URL unavailable. Enable a TLS gateway for this service to allow external clients.</small>}
      {(!container||info.external)&&line("Local tunnel URL",formatConnection(info,"tunnel",format))}
      {line("Password",info.password)}
    </>}
    {note&&<p role="status">{note}</p>}
  </section>
}
