export function validatePolicy(input){
  const {network='',minimum=1,maximum=3,threshold=75}=input;
  if(typeof network!=='string'||network&&!/^[a-z][a-z0-9-]{0,23}$/.test(network))
    throw new Error('Choose a lowercase private network name, up to 24 characters.');
  if(![minimum,maximum,threshold].every(Number.isInteger)||minimum<1||maximum>8||minimum>maximum||threshold<30||threshold>95)
    throw new Error('Use 1–8 replicas, minimum at most maximum and a CPU target of 30–95%.');
  const {root='',script='',database='',cache=''}=input;
  if(typeof cache!=='string'||cache&&(!/^[a-z][a-z0-9-]{0,23}$/.test(cache)||cache===database))throw new Error('Invalid Redis instance.');
  if(typeof database!=='string'||database&&!/^[a-z][a-z0-9-]{0,23}$/.test(database))throw new Error('Invalid database name.');
  if(typeof root!=='string'||root.length>180||root&&!root.split('/').every(p=>/^[a-zA-Z0-9_@-][a-zA-Z0-9_@.-]*$/.test(p)))
    throw new Error('Use a relative directory such as apps/web.');
  if(typeof script!=='string'||script&&!/^[A-Za-z0-9_][A-Za-z0-9_:.\-]{0,79}$/.test(script))
    throw new Error('Enter a package script name such as build:prod.');
  const {cpu,memory,operation,minute,hour,recipient,privateProject}=input;
  if(!Number.isInteger(memory)||memory!==0&&(memory<128||memory>65536)||
      !Number.isInteger(cpu)||cpu<0||cpu>64)throw new Error('Choose 1–64 CPUs and 128–65536 MiB, or zero for no limit.');
  if(!['off','backup','doctor','monitor','cleanup'].includes(operation)||!Number.isInteger(minute)||minute<0||minute>59||
     !Number.isInteger(hour)||hour< -1||hour>23)throw new Error('Choose a valid UTC schedule.');
  if(operation==='backup'&&!/^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(recipient||''))throw new Error('A public age backup recipient is required.');
  if(operation==='cleanup'&&hour===-1)throw new Error('Choose a daily hour for image cleanup.');
  return {network,autoscale:input.autoscale===true,minimum,maximum,threshold,root,script,database,...(cache?{cache}:{}),monitor:input.monitor===true,email:input.email||'',cpu,memory,operation,minute,hour,recipient:operation==='backup'?recipient:'',privateProject:privateProject===true};
}

export function policies(db,agents){
  db.exec(`CREATE TABLE IF NOT EXISTS runtime_policy(plan TEXT,env TEXT,settings TEXT,last TEXT,PRIMARY KEY(plan,env),
    FOREIGN KEY(plan) REFERENCES plans(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS restricted_projects(plan TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE)`);
  const restricted=id=>!!db.prepare('SELECT 1 FROM restricted_projects WHERE plan=?').get(id);
  function read(id,name){
    const row=db.prepare('SELECT settings,last FROM runtime_policy WHERE plan=? AND env=?').get(id,name);
    return {...JSON.parse(row?.settings||'{}'),last:row?.last,privateProject:restricted(id)};
  }
  function save(id,name,input){
    const settings=validatePolicy(input);
    if(!settings.monitor&&db.prepare("SELECT 1 FROM sqlite_master WHERE name='observations'").get())db.prepare('DELETE FROM observations WHERE plan=? AND env=?').run(id,name);
    db.prepare('INSERT INTO runtime_policy(plan,env,settings) VALUES(?,?,?) ON CONFLICT(plan,env) DO UPDATE SET settings=excluded.settings')
      .run(id,name,JSON.stringify(settings));
    db.prepare(settings.privateProject?'INSERT OR IGNORE INTO restricted_projects VALUES(?)':'DELETE FROM restricted_projects WHERE plan=?').run(id);
  }
  function tick(date=new Date()){
    const slot=date.toISOString().slice(0,16);
    for(const row of db.prepare('SELECT p.*,r.env,r.settings,r.last FROM runtime_policy r JOIN plans p ON p.id=r.plan').all()){
      const s=JSON.parse(row.settings);
      if(row.last===slot||s.operation==='off'||date.getUTCMinutes()!==s.minute||s.hour!==-1&&date.getUTCHours()!==s.hour)continue;
      if(db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND status IN ('queued','running')").get(row.id))continue;
      db.exec('BEGIN IMMEDIATE');
      try{
        agents.queue(row.workspace_id,row.id,JSON.parse(row.config),s.operation,row.env,'',{recipient:s.recipient});
        db.prepare('UPDATE runtime_policy SET last=? WHERE plan=? AND env=?').run(slot,row.id,row.env);
        db.exec('COMMIT');
      }catch{db.exec('ROLLBACK');}
    }
  }
  let checking=false;
  async function autoscale(verify){
    if(checking)return;
    checking=true;
    try{
      const rows=db.prepare("SELECT p.*,r.settings,r.env FROM runtime_policy r JOIN plans p ON p.id=r.plan WHERE json_extract(settings,'$.autoscale')=1").all();
      for(const row of rows){
        try{
          const plan=JSON.parse(row.config),target=plan.environments.find(e=>e.name===row.env);
          if(!target||target.domain.endsWith('.internal.invalid'))continue;
          const current=()=>db.prepare(`SELECT 1 FROM plans p JOIN runtime_policy r ON p.id=r.plan WHERE p.id=? AND p.version=? AND r.env=? AND r.settings=?
            AND NOT EXISTS(SELECT 1 FROM agent_jobs WHERE plan_id=p.id AND (status IN ('queued','running') OR
              (operation IN ('scale','autoscale','deploy','routes','project-start','project-stop','project-restart') AND json_extract(payload,'$.environment.name')=r.env AND created_at>?)))`)
            .get(row.id,row.version,row.env,row.settings,new Date(Date.now()-285000).toISOString());
          if(!current())continue;
          await verify(row,plan,target);
          if(!current())continue;
          agents.queue(row.workspace_id,row.id,plan,'autoscale',row.env,'',JSON.parse(row.settings));
        }catch{/* A failed DNS or connectivity check must never change capacity. */}
      }
    }finally{checking=false}
  }
  return {read,save,restricted,tick,autoscale};
}
