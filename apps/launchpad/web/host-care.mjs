import {randomUUID} from 'node:crypto';
import {normalizeWebPlan} from '../cli/web-plan.mjs';

const actions=['host-review','host-cleanup','host-harden','deleted-restore','deleted-purge'];
const fresh=()=>new Date(Date.now()-300000).toISOString();

function restorePlan(db,workspace,address,payload,validateRoutes){
  const {app,repository,appPort,environment}=payload;
  const rows=db.prepare("SELECT * FROM plans WHERE json_extract(config,'$.vps')=?").all(address);
  const matches=rows.filter(row=>JSON.parse(row.config).app===app);
  const row=matches[0], saved=row&&JSON.parse(row.config);
  if(matches.length>1||row&&(row.workspace_id!==workspace.workspaceId||saved.repository!==repository||
     saved.appPort!==appPort||saved.environments.some(e=>e.name===environment.name)))
    throw Error('An existing project conflicts with this backup. Nothing was overwritten.');
  if(rows.some(r=>JSON.parse(r.config).environments.some(e=>e.hostPort===environment.hostPort)))
    throw Error('The original VPS port is reserved by another environment.');
  const siblings=saved?.environments||[];
  const config=normalizeWebPlan({app,repository,appPort,vps:address,sshPort:saved?.sshPort,
    environments:[...siblings,environment]});
  const restored=config.environments.find(e=>e.name===environment.name);
  const plan={...(saved||config),environments:[...siblings,restored]};
  const id=row?.id||randomUUID();
  validateRoutes(plan,id,workspace);
  return {id,version:row?.version||0,plan};
}

export function finishRestore(db,wid,{restore:{id,version,plan}}){
  const date=new Date().toISOString(),config=JSON.stringify(plan);
  if(version){
    if(!db.prepare('UPDATE plans SET config=?,version=version+1,updated_at=? WHERE id=? AND workspace_id=? AND version=?')
      .run(config,date,id,wid,version).changes)throw Error('Plan changed during restore.');
  }else{
    db.prepare('INSERT INTO plans(id,workspace_id,config,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,wid,config,date,date);
    db.prepare('INSERT INTO restricted_projects VALUES(?)').run(id);
  }
}

function source(db,wid,agent,file){
  const row=db.prepare("SELECT payload FROM agent_jobs WHERE workspace_id=? AND agent_id=? AND operation='project-delete' AND status='succeeded' AND id=?")
    .get(wid,agent,file.id);
  if(!row)return;
  const p=JSON.parse(row.payload);
  if(file.name===p.app+'-'+p.environment.name+'-'+file.id+'.tar.gz')return p;
}

export function careResult(db,wid,agent,id){
  const row=db.prepare("SELECT operation,status,result,payload FROM agent_jobs WHERE workspace_id=? AND agent_id=? AND plan_id='care' AND id=?").get(wid,agent,id);
  if(!row)throw Error('Review unavailable.');
  const {operation,status,result}=row;
  if(status!=='succeeded')return {status,message:status==='unknown'?'Check the VPS before retrying.':status==='failed'?result:''};
  if(operation!=='host-review')return {status,message:result,project:JSON.parse(row.payload).restore?.id};
  const report=JSON.parse(result);
  report.files=report.files.flatMap(file=>{
    const p=source(db,wid,agent,file);
    return p?[{...file,app:p.app,env:p.environment.name,domain:p.environment.domain,branch:p.environment.branch,
      port:p.environment.hostPort,removed:p.removeData===true}]:[];
  });
  return {status,report};
}

export function queueCare(db,workspace,agent,input,validateRoutes){
  const wid=workspace.workspaceId,operation=input.operation;
  const target=db.prepare('SELECT address,last_seen FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NOT NULL').get(wid,agent);
  if(workspace.role!=='owner'||!target||!actions.includes(operation))throw Error('Owner access required.');
  if(!(Date.parse(target.last_seen)>Date.now()-120000))throw Error('Connect the VPS first.');
  if(db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running')").get(agent))
    throw Error('Wait for the current VPS operation to finish.');
  const payload={approved:Math.floor(Date.now()/1000)};
  if(operation==='host-review'){
    if(!['backups','security','cleanup'].includes(input.section))throw Error('Choose a section.');
    payload.section=input.section;
    payload.page=Number.isSafeInteger(input.page)&&input.page>0?input.page:0;
    if(input.section==='cleanup'){
      payload.projects=db.prepare("SELECT config FROM plans WHERE workspace_id=? AND json_extract(config,'$.vps')=?").all(wid,target.address)
        .flatMap(({config})=>{const p=JSON.parse(config);return p.environments.map(e=>[p.app,e.name,p.repository]);});
    }
  }else{
    const row=db.prepare("SELECT id,payload,result FROM agent_jobs WHERE workspace_id=? AND agent_id=? AND operation='host-review' AND status='succeeded' AND finished_at>? ORDER BY rowid DESC LIMIT 1").get(wid,agent,fresh());
    if(!row||row.id!==input.review||db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND plan_id='care' AND json_extract(payload,'$.review')=?").get(agent,row.id))
      throw Error('Run a fresh review first.');
    const review=JSON.parse(row.payload),report=JSON.parse(row.result);
    payload.review=row.id;
    let phrase;
    if(operation.startsWith('deleted-')&&review.section==='backups'){
      const file=report.files.find(f=>f.id===input.backup);
      const p=file&&source(db,wid,agent,file);
      if(!p)throw Error('Backup no longer available.');
      const restore=operation==='deleted-restore';
      phrase=(restore?'RESTORE ':'DELETE ')+p.app+'/'+p.environment.name+' '+file.id.slice(0,8);
      Object.assign(payload,{file,app:p.app,environment:p.environment,repository:p.repository,appPort:p.appPort,removeData:p.removeData});
      if(restore){
        // A later deletion can leave different credentials and data under the same volume name.
        const newer=db.prepare(`SELECT 1 FROM agent_jobs WHERE workspace_id=? AND agent_id=?
          AND operation='project-delete' AND status='succeeded' AND rowid>(SELECT rowid FROM agent_jobs WHERE id=?)
          AND json_extract(payload,'$.app')=? AND json_extract(payload,'$.environment.name')=?`)
          .get(wid,agent,file.id,p.app,p.environment.name);
        payload.removeData=!!newer||p.removeData===true;
        payload.restore=restorePlan(db,workspace,target.address,p,validateRoutes);
      }
    }else if(operation==='host-cleanup'&&review.section==='cleanup'&&report.images.length){
      phrase='CLEAN '+target.address;
      Object.assign(payload,{projects:review.projects,images:report.images});
    }else if(operation==='host-harden'&&review.section==='security'&&report.changes.length){
      phrase='HARDEN '+target.address;
      payload.changes=report.changes;
    }
    if(!phrase||input.confirm!==phrase)throw Error('Check the confirmation text.');
  }
  const id=randomUUID();
  db.prepare("INSERT INTO agent_jobs(id,workspace_id,agent_id,plan_id,operation,payload,status,created_at) VALUES(?,?,?,'care',?,?,'queued',?)")
    .run(id,wid,agent,operation,JSON.stringify(payload),new Date().toISOString());
  return {id};
}
