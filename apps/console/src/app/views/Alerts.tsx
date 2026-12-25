import {useEffect,useRef,useState} from "react";
import {Bell, X, Settings2} from "lucide-react";
import {request} from "../request";
type Notice={task?:boolean;id:string;label:string;title:string;enquiry:string;internal:boolean;seen:boolean;created:string};
type Data={items:Notice[];unread:number;ready:boolean;prefs:{email:boolean;inbox:boolean};setup?:{sender:string;pending:string;failed:string}};
let pending:Promise<Data>|undefined;
function fetchFeed(){
  return pending??=request<Data>("/alerts").finally(()=>{pending=undefined});
}
function destination(n:Notice){
  if(n.task)return "/staff#tasks";
  if(!n.enquiry)return "/#overview";
  if(n.label==="Review a subscription in Billing")return "/client#billing";
  return (n.internal?"/admin":"/client")+"?project="+encodeURIComponent(n.enquiry)+"#projects";
}
export function useAlerts(){
  const [data,set]=useState<Data>(),[error,report]=useState("");
  useEffect(()=>{
    let current=true,revision=0;
    const sync=(e:Event)=>{revision++;set((e as CustomEvent<Data>).detail);report("")};
    window.addEventListener("alerts-synced",sync);
    const load=()=>{const token=++revision;if(!document.hidden)void fetchFeed().then(d=>{if(current&&token===revision&&d.items){set(d);report("")}}).catch(()=>{if(current&&token===revision)report("Could not load project alerts.")})};
    load();const timer=setInterval(load,60000);
    window.addEventListener("alerts-changed",load);document.addEventListener("visibilitychange",load);
    return ()=>{current=false;window.removeEventListener("alerts-synced",sync);clearInterval(timer);window.removeEventListener("alerts-changed",load);document.removeEventListener("visibilitychange",load)};
  },[]);
  async function change(body:object){
    try{const result=await request<Data>("/alerts","POST",body);pending=undefined;report("");window.dispatchEvent(new CustomEvent("alerts-synced",{detail:result}));return true}
    catch(e){report((e as Error).message);return false}
  }
  return {data,error,change};
}
export function AlertsPanel({feed,compact=false,settings=false}:{settings?:boolean;feed:ReturnType<typeof useAlerts>;compact?:boolean}){
  const {data,error,change}=feed;
  const [saving,setSaving]=useState<Data["prefs"]>();
  async function savePreferences(next:Data["prefs"]){
    setSaving(next);
    try{await change({action:"preferences",...next})}
    finally{setSaving(undefined)}
  }
  if(!data)return error?<p role="alert">{error}</p>:null;
  const {setup,items,unread}=data;
  const prefs=saving||data.prefs;
  return <div className="alerts-area">
    {!settings&&<div className="alerts-title"><strong>Project alerts · {unread} unread</strong>
      {unread>0&&<button type="button" onClick={()=>change({action:"read"})}>Mark alerts read</button>}
    </div>}
    {error&&<p role="alert">{error}</p>}
    {!compact&&<div className="alerts-prefs">
      <label><input type="checkbox" disabled={!!saving} checked={prefs.inbox} onChange={e=>savePreferences({...prefs,inbox:e.target.checked})}/> In-app alerts</label>
      <label><input type="checkbox" disabled={!!saving} checked={prefs.email} onChange={e=>savePreferences({...prefs,email:e.target.checked})}/> Email updates</label>
      {saving&&<small role="status">Saving preferences…</small>}
      {!data.ready&&<small>Email delivery awaits sender setup.</small>}
    </div>}
    {!settings&&items.slice(0,compact?3:50).map(n=><a key={n.id} data-new={!n.seen} href={destination(n)} onClick={async e=>{
      if(n.seen||e.ctrlKey||e.metaKey)return;
      e.preventDefault();const link=e.currentTarget.href;await change({action:"read",id:n.id});window.location.assign(link);
    }}>{n.label}<small>{n.title} · {new Date(n.created).toLocaleString()}</small></a>)}
    {!settings&&!items.length&&!compact&&<p>No project alerts yet.</p>}
    {compact&&<a href="/client?inbox=1#overview">All alerts & preferences →</a>}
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

export function NotificationCentre(){
  const dialog=useRef<HTMLDialogElement>(null);
  const feed=useAlerts();
  const [tab,select]=useState<"All"|"Unread"|"Preferences">("All");
  const [busy,wait]=useState(false);
  const {data,error,change}=feed;
  const count=data?.unread||0;
  const items=data?.items.filter(n=>tab!=="Unread"||!n.seen);
  function open(){
    select("All");
    dialog.current?.showModal();
    window.dispatchEvent(new Event("alerts-changed"));
  }
  useEffect(()=>{
    const url=new URL(location.href);
    if(url.searchParams.get("inbox")==="1"){
      url.searchParams.delete("inbox");
      history.replaceState(history.state,"",url.href);
      open();
    }
  },[]);
  async function read(id?:string){
    wait(true);
    try{await change({action:"read",id})}finally{wait(false)}
  }
  return <>
    <button type="button" aria-haspopup="dialog" className="inbox-bell" aria-label={"Notifications, "+count+" unread"} onClick={open}>
      <Bell size={18}/>{count>0&&<span>{count>99?"99+":count}</span>}
    </button>
    <dialog className="notice-centre cp" aria-label="Notifications" ref={dialog}>
      <header><h2>Notifications</h2><button type="button" aria-label="Close notifications" onClick={()=>dialog.current?.close()}><X size={17}/></button></header>
      <nav aria-label="Notification filters">{(["All","Unread","Preferences"] as const).map(t=>
        <button key={t} aria-pressed={tab===t} onClick={()=>select(t)}>{t==="Preferences"&&<Settings2 size={14}/>}{t}{t==="Unread"?" ("+count+")":""}</button>)}</nav>
      {error&&<p role="alert">{error} <button onClick={()=>window.dispatchEvent(new Event("alerts-changed"))}>Retry</button></p>}
      {!data&&!error&&<p role="status">Loading notifications…</p>}
      {tab==="Preferences"&&data?<AlertsPanel feed={feed} settings/>:data&&<>
        <div className="notice-line"><small>Up to 50 updates · Unread first</small>
          {!!count&&<button disabled={busy} onClick={()=>read()}>Mark all read</button>}</div>
        {!items?.length&&<p className="notice-empty">{tab==="Unread"?"You’re all caught up.":"No notifications yet."}</p>}
        {items?.map(n=><div className="notice-item" data-new={!n.seen} key={n.id}>
          <a href={destination(n)} onClick={async e=>{
            if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;
            e.preventDefault();const href=e.currentTarget.href;
            if(!n.seen)await read(n.id);
            dialog.current?.close();location.assign(href);
          }}><strong>{n.label}</strong><span>{n.title}</span><small>{new Date(n.created).toLocaleString()}</small></a>
          {!n.seen&&<button disabled={busy} onClick={()=>read(n.id)}>Mark read</button>}
        </div>)}
      </>}
    </dialog>
  </>
}
