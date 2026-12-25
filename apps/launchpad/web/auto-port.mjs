// Only consider loopback ports outside the replica and preview pools.
export function availableCandidates(db,agent,plan){
  const used=new Set(plan.environments.map(e=>e.hostPort));
  const rows=db.prepare("SELECT config FROM plans WHERE workspace_id=? AND json_extract(config,'$.vps')=?")
    .all(agent.workspace_id,plan.vps);
  for(const row of rows)for(const env of JSON.parse(row.config).environments)used.add(env.hostPort);
  for(const {port} of db.prepare("SELECT json_extract(payload,'$.environment.hostPort') port FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running')").all(agent.id))
    used.add(port);
  const candidates=[];
  for(let i=13000;i<20000&&candidates.length<256;i++)if(!used.has(i))candidates.push(i);
  return candidates;
}

export function choosePort(db,agent,id,plan,env,options){
  if(options.handoff||typeof options.portCheck!=='string')throw Error('Changing ports requires a standard deployment.');
  const report=db.prepare(`SELECT payload,result FROM agent_jobs
    WHERE id=? AND agent_id=? AND workspace_id=? AND plan_id=? AND operation='doctor' AND status='succeeded' AND finished_at>?`)
    .get(options.portCheck,agent.id,agent.workspace_id,id,new Date(Date.now()-300000).toISOString());
  if(!report)throw Error('Run deployment checks again to find a free port.');
  const check=JSON.parse(report.payload);
  const port=Number(report.result.match(/^SUGGEST VPS port (1[3-9]\d{3})$/m)?.[1]);
  const row=db.prepare("SELECT version FROM plans WHERE id=? AND workspace_id=?").get(id,agent.workspace_id);
  if(!row||row.version!==options.version||check.portVersion!==row.version||check.environment.name!==env.name||
     check.environment.hostPort!==env.hostPort||!report.result.split('\n').some(l=>l.startsWith('FAIL VPS port '+env.hostPort+' is busy.'))||
     /^FAIL (?!VPS port \d+ is busy\.)/m.test(report.result)||!check.candidates?.includes(port)||port!==options.nextPort||
     !availableCandidates(db,agent,plan).includes(port))
    throw Error('Port availability changed. Run deployment checks again.');
  return port;
}

export function commitPort(db,row,payload){
  const saved=db.prepare('SELECT config FROM plans WHERE id=? AND workspace_id=? AND version=?')
    .get(row.plan_id,row.workspace_id,payload.portVersion);
  if(!saved)throw Error('The deployment plan changed during a port switch.');
  const plan=JSON.parse(saved.config);
  const target=plan.environments.find(e=>e.name===payload.environment.name);
  target.hostPort=payload.environment.hostPort;
  db.prepare('UPDATE plans SET config=?,version=version+1,updated_at=? WHERE id=?')
    .run(JSON.stringify(plan),new Date().toISOString(),row.plan_id);
}
