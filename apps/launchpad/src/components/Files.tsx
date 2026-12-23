import {useState} from "react";
import {FolderOpen,File,Download,Save,ArrowUp,RefreshCw} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";
import type {Agent} from "./Servers";

const encode=(s:string)=>btoa(Array.from(new TextEncoder().encode(s),c=>String.fromCharCode(c)).join(""));
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const decode=(s:string)=>new TextDecoder("utf-8",{fatal:true}).decode(bytes(s));
export function fileScript(path:string,op:"list"|"read"|"save"|"upload",data="",digest=""){
  if(path.length>360||path.includes("\0")||path.includes("\n")||!path.startsWith("/")||path.split("/").includes(".."))throw Error("Use a short absolute container path.");
  if(!/^[A-Za-z0-9+/=]*$/.test(data)||data.length>3000)throw Error("Uploads and edits are limited to 2,250 bytes.");
  const start="set -eu\np=$(printf %s '"+encode(path)+"' | base64 -d)\n";
  if(op==="list")return start+`cd "$p"
awk -v p="$(pwd)" '$5 != "/" && ($5==p || index(p,$5 "/")==1) {print "MOUNT";exit}' /proc/self/mountinfo
for f in ./* ./.[!.]* ./..?*; do
  [ ! -L "$f" ] || continue
  if [ -d "$f" ]; then t=d; elif [ -f "$f" ]; then t=f; else continue; fi
  echo "$t $(printf %s "$f" | base64 | tr -d '\\n')"
done
echo END`;
  if(op==="read")return start+`[ -f "$p" ] && [ ! -L "$p" ] && [ "$(wc -c < "$p")" -le 11000 ] || { echo 'Choose a regular file up to 11 KB.'; exit 1; }
sha256sum < "$p" | cut -d ' ' -f1
base64 < "$p" | tr -d '\\n'`;
  if(op==="save"&&!/^[a-f0-9]{64}$/.test(digest))throw Error("Reopen the file first.");
  const guard=op==="save"?'[ ! -L "$p" ] && [ -f "$p" ] && [ "$(sha256sum < "$p" | cut -d " " -f1)" = "'+digest+'" ] || { echo "File changed. Reopen it."; exit 1; }':'[ ! -e "$p" ] && [ ! -L "$p" ] || { echo "File already exists."; exit 1; }';
  return start+guard+'\numask 077\nt=$(mktemp "$p.XXXXXX")\ntrap \'rm -f "$t"\' EXIT\n'+(op==="save"?'cp -p "$p" "$t"\n':'')+
    "printf %s '"+data+"' | base64 -d > \"$t\"\n"+(op==="save"?'mv -f "$t" "$p"':'ln "$t" "$p"');
}

export function Files({agent,online}:{agent:Agent;online:boolean}){
  const apps=agent.services?.filter(s=>s.managed&&s.state==="running"&&s.id)||[];
  const [container,choose]=useState(""),[path,setPath]=useState("/app"),[dir,open]=useState("");
  const [mounted,mount]=useState(false);
  const [entries,list]=useState<string[]>([]),[status,note]=useState(""),[busy,wait]=useState(false);
  const [file,show]=useState<{path:string;data:string;digest:string;text?:string}>(),[text,edit]=useState("");
  const disabled=busy||!online||!apps.some(s=>s.id===container);
  async function run(p:string,op:"list"|"read"|"save"|"upload",data=""){
    if(disabled)return;
    if((op==="save"||op==="upload")&&!confirm((op==="save"?"Replace ":"Create ")+p+" in this app container?"))return;
    wait(true);note("");
    try{
      const url="/api/agents/"+agent.id+"/console";
      const command=fileScript(p,op,data,file?.digest);
      const {id}=await request<{id:string}>(url,{command,container});
      for(let i=0;i<45;i++){
        await new Promise(resolve=>setTimeout(resolve,1500));
        const r=await request<{status:string;output:string}>(url,{id});
        if(["running","queued"].includes(r.status))continue;
        if(r.status!=="succeeded")throw Error(r.output||"File operation failed.");
        const lines=r.output.trim().split("\n");
        if(op==="list"){
          if(lines.pop()!=="END")throw Error("Incomplete directory listing.");
          mount(lines[0]==="MOUNT");if(lines[0]==="MOUNT")lines.shift();
          list(lines.map(l=>l[0]+decode(l.slice(2)).slice(2)));setPath(p);open(p);show(undefined);
        }else if(op==="read"){
          const [digest,raw=""]=lines;
          let value:string|undefined;
          try{value=decode(raw)}catch{}
          show({path:p,data:raw,digest,text:value});edit(value||"");
        }else{show(undefined);note("Saved. Refresh to see the updated directory.")}
        return;
      }
      note("No response. Check the directory before retrying.");
    }catch(e){note((e as Error).message)}finally{wait(false)}
  }
  const child=(name:string)=>dir.replace(/\/$/,"")+"/"+name;
  return <section className="px-card">
    <h2><FolderOpen size={18}/>Container files</h2>
    <p>Changes outside mounted volumes disappear on redeploy. Requires basic Unix tools. Links are hidden. Read up to 11 KB or write up to 2,250 bytes per file.</p>
    <label>Running app<select disabled={busy} value={container} onChange={e=>{choose(e.target.value);open("");show(undefined);list([]);note("")}}>
      <option value="">Select a container</option>{apps.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    <label>Directory<input value={path} disabled={busy} onChange={e=>setPath(e.target.value)}/></label>
    <div className="px-row">
      <button className="button secondary" disabled={disabled} onClick={()=>run(path,"list")}><RefreshCw size={15}/>Open directory</button>
      {dir&&dir!=="/"&&<button className="button secondary" disabled={disabled} onClick={()=>run(dir.slice(0,dir.lastIndexOf("/"))||"/","list")}><ArrowUp size={15}/>Parent</button>}
    </div>
    {busy&&<p role="status">Waiting for the agent…</p>}{status&&<p role="status">{status}</p>}
    {file&&<><strong>{file.path}</strong>
      {file.text!==undefined&&<textarea className="pad-console" rows={10} spellCheck={false} value={text} onChange={e=>edit(e.target.value)}/>}
      <div className="px-row"><a className="button secondary" download={file.path.split("/").pop()} href={"data:application/octet-stream;base64,"+file.data}><Download size={14}/>Download original</a>
      {file.text!==undefined&&<button className="button primary" disabled={disabled||text===file.text} onClick={()=>run(file.path,"save",encode(text))}><Save size={14}/>Save</button>}
      <button className="button secondary" disabled={busy} onClick={()=>show(undefined)}>Close</button></div></>}
    {dir&&!file&&<><strong>{dir}</strong><small>{mounted?"Mounted directory · verify retention with the volume owner":"Container filesystem · changes can be lost on redeploy"}</small>
      <label>Upload new file<input type="file" disabled={disabled} onChange={async e=>{
        const f=e.target.files?.[0];e.target.value="";if(!f)return;
        if(f.size>2250)return note("Choose a file up to 2,250 bytes.");
        void run(child(f.name),"upload",btoa(String.fromCharCode(...new Uint8Array(await f.arrayBuffer()))));
      }}/></label>
      {!entries.length&&<small>Empty directory</small>}
      {entries.map(entry=><div className="px-bar" key={entry}><button className="button secondary" disabled={disabled} onClick={()=>run(child(entry.slice(1)),entry[0]==="d"?"list":"read")}>
        {entry[0]==="d"?<FolderOpen size={15}/>:<File size={15}/>}{entry.slice(1)}</button></div>)}</>}
  </section>
}
