export const maintenance=new Set(['project-preview','project-archive','project-unarchive','project-delete']);

export function guardLifecycle(db,workspace,id,plan,op,env,options){
  const changing=maintenance.has(op);
  const row=db.prepare('SELECT version,config FROM plans WHERE workspace_id=? AND id=?').get(workspace,id);
  if(!row)throw Error('Project not found.');
  if(db.prepare("SELECT 1 FROM agent_jobs WHERE operation='deleted-restore' AND status IN ('queued','running') AND json_extract(payload,'$.restore.id')=?").get(id))
    throw Error('Wait for project recovery to finish.');
  const saved=JSON.parse(row.config);
  const target=saved.environments.find(item=>item.name===env.name);
  if(!target||saved.app!==plan.app||saved.vps!==plan.vps||saved.repository!==plan.repository)
    throw Error('Project changed. Refresh first.');
  if(target.archived&&!['project-preview','project-unarchive','project-delete','logs','info'].includes(op))
    throw Error('Restore this archived environment first.');
  if(db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND status IN ('queued','running') AND (? OR operation IN ('project-archive','project-unarchive','project-delete'))")
    .get(id,changing?1:0))throw Error('Wait for active operations to finish.');
  if(!changing)return {};
  if(options.version!==row.version||JSON.stringify(target)!==JSON.stringify(env))throw Error('Refresh your project first.');
  if(op==='project-preview')return {version:row.version};
  const confirm=plan.app+'/'+env.name;
  if(options.confirm!==confirm)throw Error('Type '+confirm+' to confirm.');
  if(op==='project-unarchive'&&!target.archived)throw Error('Environment is not archived.');
  if(op==='project-archive'&&target.archived)throw Error('Environment already archived.');
  const preview=db.prepare(`SELECT payload,result FROM agent_jobs WHERE workspace_id=? AND plan_id=? AND id=?
    AND operation='project-preview' AND status='succeeded' AND finished_at>?`)
    .get(workspace,id,String(options.preview||''),new Date(Date.now()-300000).toISOString());
  if(!preview)throw Error('Run a new preview first.');
  const details=JSON.parse(preview.result),request=JSON.parse(preview.payload);
  if(request.version!==row.version||request.environment.name!==env.name||Boolean(target.archived)!==details.archived||
    !/^[a-f0-9]{64}$/.test(details.proof))throw Error('Preview no longer matches this environment.');
  if(db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND json_extract(payload,'$.preview')=?").get(id,options.preview))
    throw Error('Preview already used. Review again.');
  const removeData=op==='project-delete'&&options.removeData===true;
  if(removeData&&(!details.volumes?.length||options.dataConfirm!=='DELETE DATA'))throw Error('Confirm volume deletion separately.');
  return {version:row.version,proof:details.proof,confirm,preview:options.preview,removeData,approved:Math.floor(Date.now()/1000)};
}

// Called inside the same transaction that records a successful agent result.
export function finishLifecycle(db,row,payload){
  const saved=db.prepare('SELECT config FROM plans WHERE id=? AND workspace_id=? AND version=?')
    .get(row.plan_id,row.workspace_id,payload.version);
  if(!saved)throw Error('Plan changed during maintenance.');
  const plan=JSON.parse(saved.config),name=payload.environment.name;
  const target=plan.environments.find(e=>e.name===name);
  if(row.operation==='project-delete'){
    plan.environments=plan.environments.filter(e=>e.name!==name);
    for(const table of ['watches','observations','runtime_policy']){
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE name=?").get(table))
        db.prepare('DELETE FROM '+table+' WHERE plan=? AND env=?').run(row.plan_id,name);
    }
  }else if(row.operation==='project-archive')target.archived=true;
  else {delete target.archived;delete target.routed;}
  if(!plan.environments.length)db.prepare('DELETE FROM plans WHERE id=?').run(row.plan_id);
  else db.prepare('UPDATE plans SET config=?,version=version+1,updated_at=? WHERE id=?')
    .run(JSON.stringify(plan),new Date().toISOString(),row.plan_id);
}
