import {useEffect,useState} from "react";
import {Bell} from "lucide-react";
import {request} from "../request";
type Notice={id:string;label:string;title:string;enquiry:string;internal:boolean;seen:boolean;created:string};
type Data={items:Notice[];unread:number;ready:boolean;prefs:{email:boolean;inbox:boolean};setup?:{sender:string;pending:string;failed:string}};
export function useAlerts(){
  const [data,set]=useState<Data>(),[error,report]=useState("");
  useEffect(()=>{
    let current=true;
    const load=()=>{if(!document.hidden)void request<Data>("/alerts").then(d=>{if(current&&d.items){set(d);report("")}}).catch(()=>{if(current)report("Could not load project alerts.")})};
    load();const timer=setInterval(load,60000);
    window.addEventListener("alerts-changed",load);document.addEventListener("visibilitychange",load);
    return ()=>{current=false;clearInterval(timer);window.removeEventListener("alerts-changed",load);document.removeEventListener("visibilitychange",load)};
  },[]);
  async function change(body:object){
    try{set(await request<Data>("/alerts","POST",body));report("");window.dispatchEvent(new Event("alerts-changed"));return true}
    catch(e){report((e as Error).message);return false}
  }
  return {data,error,change};
}
export function AlertsPanel({feed,compact=false}:{feed:ReturnType<typeof useAlerts>;compact?:boolean}){
  const {data,error,change}=feed;
  if(!data)return error?<p role="alert">{error}</p>:null;
  const {setup,prefs,items,unread}=data;
  return <div className="alerts-area">
    <div className="alerts-title"><strong>Project alerts · {unread} unread</strong>
      {unread>0&&<button type="button" onClick={()=>change({action:"read"})}>Mark alerts read</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {!compact&&<div className="alerts-prefs">
      <label><input type="checkbox" checked={prefs.inbox} onChange={e=>change({action:"preferences",...prefs,inbox:e.target.checked})}/> In-app alerts</label>
      <label><input type="checkbox" checked={prefs.email} onChange={e=>change({action:"preferences",...prefs,email:e.target.checked})}/> Email updates</label>
      {!data.ready&&<small>Email delivery awaits sender setup.</small>}
    </div>}
    {items.slice(0,compact?3:50).map(n=><a key={n.id} data-new={!n.seen} href={!n.enquiry?"/#overview":n.label==="Review a subscription in Billing"?"/client#billing":(n.internal?"/admin":"/client")+"?project="+n.enquiry+"#projects"} onClick={async e=>{
      if(n.seen||e.ctrlKey||e.metaKey)return;
      e.preventDefault();const link=e.currentTarget.href;await change({action:"read",id:n.id});window.location.assign(link);
    }}>{n.label}<small>{n.title} · {new Date(n.created).toLocaleString()}</small></a>)}
    {!items.length&&!compact&&<p>No project alerts yet.</p>}
    {compact&&<a href="/client?alerts=1#projects">All alerts & preferences →</a>}
    {!compact&&setup&&<details className="cp-box"><summary>EmailPad sender · {setup.sender||"Set up"}</summary>
      <p>For the platform owner only. Use a dedicated EmailPad key. New project updates and reminders use this sender for recipients with email enabled. {setup.pending} queued · {setup.failed} failed.</p>
      <form autoComplete="off" onSubmit={async e=>{
        e.preventDefault();const f=e.currentTarget;
        if(!window.confirm("Enable automatic project emails from this sender?"))return;
        const payload=Object.fromEntries(new FormData(f));f.reset();await change({...payload,action:"connect"});
      }}>
        <label>Verified @dimarak.com address<input name="sender" required type="email" defaultValue={setup.sender}/></label>
        <label>EmailPad API key<input type="password" name="key" required autoComplete="new-password" placeholder="ep_…"/></label>
        <button className="cp-primary">Save & enable email</button>
      </form>
      {setup.sender&&<button onClick={()=>{if(window.confirm("Stop automatic emails and cancel queued deliveries?"))void change({action:"disconnect"})}}>Disconnect sender</button>}
    </details>}
  </div>
}
export function AlertCentre(){
  const feed=useAlerts();
  const [expanded,show]=useState(false);
  useEffect(()=>{if(new URLSearchParams(location.search).has("alerts"))show(true)},[]);
  return <details className="cp-box alert-centre" open={expanded} onToggle={e=>show(e.currentTarget.open)}>
    <summary><Bell size={16}/> Alerts & preferences {feed.data?.unread? "· "+feed.data.unread+" new":""}</summary>
    {expanded&&<AlertsPanel feed={feed}/>}
  </details>
}
