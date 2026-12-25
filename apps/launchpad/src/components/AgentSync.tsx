import {useState,type FormEvent} from "react";
import {RefreshCw,ShieldCheck} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

type Target={id:string;address:string;state:string;version?:string;ticket?:string;fingerprint?:string;error?:string};
type Fleet={release:string;targets:Target[]};
const api="/api/agents/sync";
const labels:Record<string,string>={current:"Up to date",available:"Check for update",offline:"Offline",busy:"Busy",unavailable:"Not connected",
  checking:"Checking SSH…",review:"Verify identity",updating:"Updating…",failed:"Needs attention",waiting:"Waiting"};
const message=(e:unknown)=>e instanceof Error?e.message:"Could not reach Launchpad.";

export function AgentSync(){
  const [open,show]=useState(false),[busy,lock]=useState(false),[fleet,set]=useState<Fleet>(),
    [selected,select]=useState<string[]>([]),[error,fail]=useState(""),[keyMode,mode]=useState(false);
  async function load(){
    lock(true);fail("");set(undefined);
    try{
      const data=await request<Fleet>(api);
      set(data);select(data.targets.filter(t=>t.state==="available").map(t=>t.id));
    }catch(e){fail(message(e))}finally{lock(false)}
  }
  function change(id:string,patch:Partial<Target>){
    set(f=>f&&({...f,targets:f.targets.map(t=>t.id===id?{...t,...patch}:t)}));
  }
  const targets=fleet?.targets||[],review=targets.filter(t=>t.state==="review");
  async function inspect(){
    lock(true);fail("");
    try{
      for(const t of targets.filter(t=>selected.includes(t.id)&&t.state==="available")){
        change(t.id,{state:"checking"});
        try{change(t.id,await request<Target>(api,{action:"inspect",id:t.id}))}
        catch(e){change(t.id,{state:"failed",error:message(e)})}
      }
    }finally{lock(false)}
  }
  async function sync(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const form=event.currentTarget,values=new FormData(form);
    lock(true);fail("");
    try{
      const file=values.get("key") as File|null;
      if(file&&file.size>16384)throw Error("Choose an SSH private key under 16 KB.");
      const login=file?{key:await file.text(),passphrase:String(values.get("passphrase")||"")}:null;
      form.reset();
      for(const t of review)change(t.id,{state:"waiting"});
      for(const t of review){
        change(t.id,{state:"updating"});
        try{
          const result=await request<Target>(api,{action:"sync",id:t.id,ticket:t.ticket,confirmed:true,
            ...(login||{password:values.get(t.id)})});
          change(t.id,result);
          if(result.state!=="current"&&result.state!=="busy")throw Error("Server no longer available.");
        }catch(e){
          change(t.id,{state:"failed",error:message(e)});
          fail("Sync paused. Refresh to review the remaining servers.");break;
        }
      }
    }catch(e){fail(message(e))}finally{lock(false)}
  }
  return <section className="project-page agent-sync">
    <div className="px-card">
      <div className="px-head">
        <h2><ShieldCheck size={18}/> Agent updates</h2>
        <button className="button secondary" disabled={busy} onClick={()=>{show(!open);if(!open)void load()}}>
          <RefreshCw size={15}/>{open?"Close":"Sync agents"}</button>
      </div>
      {open&&<>
        {error&&<p role="alert">{error}</p>}
        {!fleet&&busy&&<p role="status">Checking connected servers…</p>}
        {fleet&&<form onSubmit={sync} autoComplete="off">
          <p>Release <code>{fleet.release}</code> · {targets.filter(t=>t.state==="current").length} of {targets.length} current</p>
          <p>Updates restart the agent on one server at a time. Applications stay running. Busy and offline servers are skipped.</p>
          {review.length>0&&!busy&&<label>Root SSH login
            <select value={keyMode?"key":"password"} onChange={e=>mode(e.target.value==="key")}>
              <option value="password">Separate passwords</option>
              <option value="key">One SSH key for all selected servers</option>
            </select></label>}
          {targets.map(t=><div className="sync-target" key={t.id}>
            <div className="px-head"><label>
              {t.state==="available"&&<input type="checkbox" disabled={busy||!!review.length} checked={selected.includes(t.id)}
                onChange={e=>select(e.target.checked?[...selected,t.id]:selected.filter(id=>id!==t.id))}/>}
              {t.address}</label><span role="status">{labels[t.state]||t.state}</span></div>
            {t.error&&<small>{t.error}</small>}
            {t.state==="review"&&!busy&&<><code>{t.fingerprint}</code>
              {!keyMode&&<label>Root password for {t.address}<input name={t.id} type="password" autoComplete="new-password" maxLength={1024} required/></label>}</>}
          </div>)}
          {review.length>0&&!busy&&<>
            {keyMode&&<>
              <label>Private key<input type="file" name="key" required/></label>
              <label>Key passphrase, if set<input type="password" name="passphrase" autoComplete="new-password"/></label>
            </>}
            <p>Launchpad receives {keyMode?"your private key and passphrase":"the passwords"} over HTTPS for this sync only. Check each fingerprint against your provider before continuing.</p>
            <label><input type="checkbox" required/> I verified the SSH fingerprints for these servers.</label>
            <button className="button primary" type="submit">Sync {review.length} {review.length===1?"agent":"agents"}</button>
          </>}
          {!review.length&&targets.some(t=>t.state==="available")&&
            <button type="button" disabled={busy||!selected.length} className="button primary" onClick={()=>void inspect()}>Review selected servers</button>}
        </form>}
        <button className="button secondary" disabled={busy} onClick={()=>void load()}>Refresh status</button>
      </>}
    </div>
  </section>
}
