import {randomUUID} from 'node:crypto';

// Bind access to a project id and immutable GitHub repository id across environments.
export function projectAccess(db,github){
  db.exec("CREATE TABLE IF NOT EXISTS project_sources(plan TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE,version TEXT,source TEXT)");
  const pending=new Map();
  function get(row){
    const record=db.prepare("SELECT * FROM project_sources WHERE plan=?").get(row.id);
    if(!record)return;
    const source=JSON.parse(record.source);
    if(source.repository.toLowerCase()!==JSON.parse(row.config).repository.toLowerCase())throw Error('Disconnect the old repository first.');
    return {...record,source};
  }
  function save(row,source){
    if(!db.prepare("SELECT id FROM plans WHERE id=? AND version=? AND workspace_id=?").get(row.id,row.version,row.workspace_id)||get(row))
      throw Error('Project changed during authorization.');
    db.prepare('INSERT INTO project_sources VALUES(?,?,?)').run(row.id,randomUUID(),JSON.stringify(source));
    db.prepare('DELETE FROM watches WHERE plan=?').run(row.id);
  }
  async function action(row,env,action,session){
    const wid=row.workspace_id,repo=JSON.parse(row.config).repository;
    if(action==='unlink-source'){
      db.prepare('DELETE FROM project_sources WHERE plan=?').run(row.id);
      db.prepare('DELETE FROM watches WHERE plan=?').run(row.id);
    }else if(action==='authorize-source'){
      if(get(row))throw Error('Disconnect the existing link first.');
      const url=github.start(wid,session,'project:');
      for(const [k,v] of pending)if(v.expires<Date.now())pending.delete(k);
      pending.set(new URL(url).searchParams.get('state'),{row,env,session,expires:Date.now()+900000});
      return {url};
    }else if(action==='link-source'){
      const {source}=await github.stackSource(wid,repo,env.branch);
      save(row,source);
    }
    return {kind:get(row)?.source.kind||'',install:github.status(wid).installUrl};
  }
  async function authorize(wid,session,state,code,check){
    const p=pending.get(state);
    if(!p)return;
    if(p.row.workspace_id!==wid||p.session!==session||p.expires<Date.now())throw Error('Authorization expired.');
    pending.delete(state);
    await check(p.row.id);
    const repo=JSON.parse(p.row.config).repository;
    const grant=await github.grantStack(wid,session,state,code,repo,'project:');
    const {source}=await github.stackSource(wid,repo,p.env.branch,grant);
    await check(p.row.id);
    save(p.row,source);
    return '/#projects/'+p.row.id+'/deployments';
  }
  async function inspect(row,branch){
    const entry=get(row);
    const repo=JSON.parse(row.config).repository;
    const result=await github.stackSource(row.workspace_id,repo,branch,entry.source);
    if(get(row)?.version!==entry.version)throw Error('Repository connection changed.');
    return {commits:result.commits,sha:result.commits[0].sha,repo:{id:entry.source.id,project:row.id,version:entry.version}};
  }
  async function prepare(agent,job){
    const p=job.payload;
    const row=db.prepare("SELECT p.* FROM plans p JOIN agent_jobs j ON j.plan_id=p.id WHERE j.id=? AND j.agent_id=? AND p.id=? AND p.workspace_id=?").get(job.id,agent.id,p.github.project,agent.workspace_id);
    const entry=row&&get(row);
    if(!entry||entry.version!==p.github.version||entry.source.repository.toLowerCase()!==p.repository.toLowerCase())throw Error('Project access revoked.');
    const result=await github.stackSource(row.workspace_id,p.repository,p.sourceBranch||p.environment.branch,entry.source);
    if(get(row)?.version!==entry.version)throw Error('Authorization changed.');
    if(result.token)p.githubToken=result.token;
    else p.publicSource=true;
  }
  return {get,inspect,action,authorize,prepare};
}
