import {useState,type FormEvent} from "react";
import {KeyRound, Terminal, ShieldCheck} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

type Proof={ticket:string;fingerprint:string};
type Props={address?:string;busy:boolean;manual:(ip:string)=>void;connected:(id:string,online:boolean)=>void};

export function SetupServer({address,busy,manual,connected}:Props){
  const [ip,setIp]=useState(address??"");
  const [mode,choose]=useState(address&&!/^\d+\.\d+\.\d+\.\d+$/.test(address)?"manual":"ssh");
  const [proof,setProof]=useState<Proof>();
  const [checked,verify]=useState(false);
  const [error,fail]=useState("");
  const [waiting,wait]=useState(false);
  const disabled=busy||waiting;
  function reset(){setProof(undefined);verify(false);fail("");}
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(disabled)return;
    if(mode==="manual"){manual(ip.trim());return;}
    if(location.protocol!=="https:"){fail("Open the HTTPS dashboard or choose manual setup.");return;}
    fail("");wait(true);
    try{
      if(!proof){
        const result=await request<Proof>("/api/agents/setup",{action:"inspect",address:ip.trim()});
        setProof(result);
      }else if(checked){
        const field=event.currentTarget.querySelector<HTMLInputElement>('input[type=password]')!;
        const response=request<{id:string;online:boolean}>("/api/agents/setup",{
          action:"install",address:ip.trim(),ticket:proof.ticket,confirmed:true,password:field.value
        });
        field.value="";
        const result=await response;
        connected(result.id,result.online);
      }
    }catch(e){
      reset();
      fail((e as Error).message);
    }finally{wait(false);}
  }
  return <form className="vps-setup" onSubmit={submit} autoComplete="off">
    <div className="setup-modes" role="group" aria-label="Connection method">
      <button type="button" disabled={disabled} aria-pressed={mode==="ssh"} onClick={()=>{reset();choose("ssh");}}><KeyRound size={17}/>One-time SSH</button>
      <button type="button" disabled={disabled} aria-pressed={mode==="manual"} onClick={()=>{reset();choose("manual");}}><Terminal size={17}/>Manual setup</button>
    </div>
    <label>{mode==="ssh"?"Public IPv4 address":"VPS IP or hostname"}
      <input required value={ip} readOnly={!!address||!!proof||disabled} onChange={e=>setIp(e.target.value)} placeholder="Server address"/>
    </label>
    {mode==="manual"?<p>Run the installer yourself with a one-time enrollment token. Use this for key-only SSH, custom ports or hostnames.</p>:<>
      {!proof?<p>Use a Debian or Ubuntu VPS you administer with Python 3, sudo, systemd and root password login on SSH port 22. We’ll check the server identity first.</p>:<>
        <div className="setup-key">
          <strong><ShieldCheck size={17}/>Verify this server</strong>
          <code>{proof.fingerprint}</code>
          <p>Compare this SHA256 fingerprint with the SSH host key in your hosting provider’s console. If it differs or you cannot verify it, stop and use manual setup.</p>
          <label><input type="checkbox" checked={checked} disabled={waiting} required onChange={e=>verify(e.target.checked)}/>
            <span>I verified the fingerprint for {ip} and authorize the agent installation.</span></label>
        </div>
        <label>Root password
          <input type="password" autoComplete="off" required maxLength={1024} disabled={!checked||waiting}/>
        </label>
        <small>VPS Pad receives the password over HTTPS for this login only. It won’t save it. Setup creates two service accounts and a privileged helper for signed jobs. SSH settings stay unchanged.</small>
      </>}
    </>}
    {error&&<p role="alert" className="form-error">{error}</p>}
    {waiting&&<p role="status">{proof?"Installing the agent and waiting for its first check-in…":"Checking the SSH host key…"}</p>}
    <div className="dialog-actions">
      {proof&&<button type="button" className="button secondary" disabled={disabled} onClick={reset}>Back</button>}
      <button className="button primary" disabled={disabled||!!proof&&!checked}>
        {mode==="manual"?"Generate install command":proof?"Install and connect":"Check server identity"}
      </button>
    </div>
  </form>
}
