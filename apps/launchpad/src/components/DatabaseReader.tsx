import {useEffect,useRef,useState} from "react";
import {Table2,Search,Play,X,ShieldCheck} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

type Props={agent:string;engine:string;container?:string;instance?:string;label:string;disabled:boolean};
type Table={schema:string;name:string;estimate:number};
type Data={tables?:Table[];columns?:string[];types?:string[];rows?:(string|number|null)[][];available?:string[];
  more?:boolean;cursor?:string;total?:number;offset?:number;limit?:number};
type Job={status:string;data?:Data};

export function DatabaseReader(props:Props){
  const [opened,set]=useState(false);
  if(!["redis","postgres"].includes(props.engine))return null;
  return <>
    <button type="button" className="button secondary" disabled={props.disabled} onClick={()=>set(true)}>
      <Table2 size={15}/>{props.engine==="postgres"?"Browse tables":"Inspect keys"}
    </button>
    {opened&&<Reader {...props} close={()=>set(false)}/>}
  </>
}

function Reader({agent,engine,container,instance,label,close}:Props&{close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const live=useRef(false);
  const [busy,wait]=useState(false),[error,tell]=useState("");
  const [tables,list]=useState<Table[]>([]),[truncated,cut]=useState(false);
  const [data,display]=useState<Data>(),[sql,edit]=useState(""),[prefix,filter]=useState("");
  const [selected,select]=useState(""),[executed,remember]=useState("");
  const pg=engine==="postgres";
  const url="/api/agents/"+agent+"/database-read";
  useEffect(()=>{
    const el=dialog.current!;
    live.current=true;el.showModal();
    const start=setTimeout(()=>void run(pg?"tables":"scan"),0);
    return ()=>{live.current=false;clearTimeout(start)};
  },[]);
  async function run(action:string,query="",cursor="0"){
    wait(true);tell("");display(undefined);remember(query);
    try{
      const {id}=await request<{id:string}>(url,{container,instance,action,query,prefix,cursor});
      for(let i=0;i<50;i++){
        await new Promise(resolve=>setTimeout(resolve,1600));
        if(!live.current)return;
        const result=await request<Job>(url,{id});
        if(!live.current)return;
        if(result.status==="succeeded"&&result.data){
          if(result.data.tables){list(result.data.tables);cut(!!result.data.more)}
          else display(result.data);
          return;
        }
        if(!["running","queued"].includes(result.status))throw Error("Read failed. Scan the VPS again.");
      }
      tell("Read timed out. Check the agent and refresh the inventory.");
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  function pick(value:string){
    select(value);
    const t=tables[Number(value)];
    if(!value||!t)return;
    const query='SELECT * FROM "' +t.schema+ '"."' +t.name+ '" LIMIT 15';
    edit(query);void run("select",query);
  }
  function page(offset:number){
    const query=executed.replace(/\s*;?\s*$/,"").replace(/\s+offset\s+\d+$/i,"")+" OFFSET "+offset;
    edit(query);void run("select",query);
  }
  return <dialog ref={dialog} className="db-reader" aria-label={label+" database browser"} onClose={close}>
    <div className="px-stack dialog-body">
      <div className="px-bar"><h2><Table2 size={18}/>{pg?"PostgreSQL tables":"Redis keys"}</h2>
        <button type="button" className="button secondary" onClick={close}><X size={15}/>Close</button></div>
      <div className="px-bar"><strong>{label}</strong><span className="px-tag"><ShieldCheck size={14}/> Read only</span></div>
      {pg?<><label>Table · app database<select disabled={busy} value={selected} onChange={e=>pick(e.target.value)}>
        <option value="">{tables.length?"Choose a table":"No tables loaded"}</option>
        {tables.map((t,i)=><option key={i} value={i}>{t.schema}.{t.name} · ~{t.estimate} rows</option>)}
      </select></label>
      {truncated&&<small>Showing the first 100 tables.</small>}
      <label>SQL editor<textarea spellCheck={false} value={sql} maxLength={1024} rows={3} disabled={busy}
        placeholder="SELECT id, name FROM products WHERE id = 1 ORDER BY id LIMIT 15" onChange={e=>{edit(e.target.value);display(undefined)}}/></label>
      <small>One SELECT with up to 16 columns. Optional equality filter, ORDER BY, LIMIT 1–25 and OFFSET up to 10,000. Use ORDER BY for consistent pages. No joins or functions.</small>
      <div className="px-row"><button className="button primary" disabled={!sql.trim()||busy} onClick={()=>run("select",sql)}><Play size={14}/>Run SELECT</button>
        <button className="button secondary" disabled={busy} onClick={()=>{select("");void run("tables")}}>Reload tables</button></div>
      <small>Rows can contain private data. Common credential columns are masked by name. Cells show up to 120 characters.</small>
      </>:<>
        <label>Key prefix · database 0<input placeholder="cache:" value={prefix} disabled={busy} maxLength={100} onChange={e=>{filter(e.target.value);display(undefined)}}/></label>
        <div className="px-row"><button className="button primary" disabled={busy} onClick={()=>run("scan")}><Search size={15}/>Scan keys</button>
        {data?.total!==undefined&&<strong>{data.total.toLocaleString()} total keys</strong>}</div>
        <small>Values stay hidden. Names show up to 150 characters. TTL −1 means no expiry. A scan may have empty pages.</small>
      </>}
      {busy&&<p role="status">Reading from the VPS…</p>}
      {error&&<p role="alert">{error}</p>}
      {data?.available&&<details><summary>Available columns · {data.available.length}</summary><code>{data.available.join(", ")}</code></details>}
      {data?.rows&&<>
        <div className="db-results"><table><thead><tr>{data.columns?.map((c,i)=><th key={i}>{c} <small>{data.types?.[i]}</small></th>)}</tr></thead>
        <tbody>{data.rows.map((row,i)=><tr key={i}>{row.map((cell,n)=><td key={n}>{cell===null?<em>NULL</em>:cell}</td>)}</tr>)}</tbody></table></div>
        <div className="px-bar"><small>{data.rows.length} {pg?"rows":"keys"} on this page</small>
          <div className="px-row">
          {pg&&!!data.offset&&<button className="button secondary" onClick={()=>page(Math.max(0,(data.offset??0)-(data.limit??15)))}>Previous</button>}
          {pg&&data.more&&<button className="button secondary" onClick={()=>page((data.offset??0)+data.rows!.length)}>Next rows</button>}
          {!pg&&data.cursor&&data.cursor!=="0"&&<button className="button secondary" onClick={()=>run("scan","",data.cursor)}>Next scan</button>}
          </div>
        </div>
      </>}
    </div>
  </dialog>
}
