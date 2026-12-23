import {useState} from "react";
import {FileUp} from "lucide-react";
import {request} from "../../../../packages/ui/Dashboard";

export function parseEnv(source:string){
  const pairs=new Map<string,string>();
  for(const [i,raw] of source.split(/\r?\n/).entries()){
    const line=raw.trim();
    if(!line||line.startsWith("#"))continue;
    const match=line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]{0,127})\s*=\s*(.*)$/);
    if(!match||pairs.has(match[1])||["PORT","NODE_ENV"].includes(match[1]))
      throw new Error("Invalid, repeated or reserved key on line "+(i+1));
    let value=match[2];
    if(/^['"]/.test(value)){
      const quoted=value.match(/^(?:"([^"]*)"|'([^']*)')\s*(?:#.*)?$/);
      if(!quoted)throw new Error("Use single-line values without escaped quotes on line "+(i+1));
      value=quoted[1]??quoted[2];
    }else value=value.replace(/\s+#.*$/,"").trim();
    pairs.set(match[1],value);
  }
  if(!pairs.size)throw new Error("No variables found.");
  return [...pairs];
}

export function ImportEnv({url,environment,refresh}:{url:string;environment:string;refresh:()=>void}){
  const [lines,set]=useState<string[][]>([]),[note,tell]=useState(""),[busy,wait]=useState(false);
  async function choose(file?:File){
    set([]);tell("");
    if(!file)return;
    if(file.size>24000)return tell("Choose a file under 24 KB.");
    wait(true);
    try{set(parseEnv(await file.text()))}catch(error){tell((error as Error).message)}finally{wait(false)}
  }
  async function save(){
    if(!confirm("Merge "+lines.length+" variables into "+environment+"? Matching keys will be overwritten."))return;
    wait(true);
    try{
      await request(url,{operation:"env-bulk",environment,lines});
      set([]);tell("Import queued. Check Logs before redeploying.");refresh();
    }catch(error){tell((error as Error).message)}finally{wait(false)}
  }
  return <div className="px-stack">
    <h2><FileUp size={17}/>Import .env</h2>
    <p>One KEY=value per line. Values stay literal. Omit PORT and NODE_ENV. Redeploy to apply changes.</p>
    <input aria-label="Choose environment file" type="file" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value=""}}/>
    {!!lines.length&&<><p>{lines.map(([name])=>name).join(", ")}</p><div className="px-row">
      <button className="button" disabled={busy} onClick={save}>Import {lines.length} keys</button>
      <button className="button secondary" disabled={busy} onClick={()=>set([])}>Clear</button></div></>}
    {note&&<p role="status">{note}</p>}
  </div>
}
