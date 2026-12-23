export function buildProfile(files,pkg={}) {
  if(files.includes('Dockerfile'))return {framework:'Docker',build:'docker build',start:'Image entrypoint'};
  if(!files.includes('package.json'))throw new Error('A root package.json or Dockerfile is required.');
  const deps={...pkg.devDependencies,...pkg.dependencies};
  const manager=pkg.packageManager?.split('@')[0]||(files.includes('pnpm-lock.yaml')?'pnpm':'npm');
  const framework=Object.entries({next:'Next.js',nuxt:'Nuxt',astro:'Astro',vite:'Vite','@nestjs/core':'NestJS',express:'Express',fastify:'Fastify'}).find(([k])=>deps[k])?.[1]||'Node.js';
  return {framework,build:pkg.scripts?.build?manager+' run build':'No build script',
    start:pkg.scripts?.start?manager+' start':files.includes('server.js')?'node server.js':'Missing start script',
    warning:['npm','pnpm'].includes(manager)?'':'Provide a Dockerfile for '+manager};
}
export function rollbackCommit(jobs,id,plan,name){
  const prior=jobs.find(j=>j.id===id&&j.operation==='deploy'&&j.status==='succeeded'&&j.environment===name&&
    j.repository===plan.repository&&j.app===plan.app);
  const sha=prior?.result.match(/^Deployed commit ([a-f0-9]{40})\b/)?.[1];
  if(!sha)throw new Error('Choose a successful release of this project and environment.');
  return sha;
}
export function promotionCandidates(projects,id,plan,environment,history){
  if(environment!=='production')return [];
  const staging=plan.app.endsWith('-staging');
  const base=staging?plan.app.slice(0,-8):plan.app;
  const candidates=[];
  for(const project of projects){
    const source=project.plan;
    if(source.repository!==plan.repository||source.vps!==plan.vps)continue;
    const from=source.app===base&&(staging||project.id===id)?'development':
      !staging&&source.app===base+'-staging'?'production':null;
    if(!from||!source.environments.some(e=>e.name===from))continue;
    const jobs=history(project.id);
    const job=jobs.find(j=>j.operation==='deploy'&&j.environment===from&&j.status==='succeeded');
    if(!job)continue;
    try{
      const sha=rollbackCommit(jobs,job.id,source,from);
      candidates.push({id:job.id,source:project.id,stage:from==='development'?'Development':'Staging',app:source.app,sha,date:job.finished_at});
    }catch{/* No verified revision available. */}
  }
  return candidates;
}

export function automation(db,github,queue,access){
  db.exec(`CREATE TABLE IF NOT EXISTS watches(plan TEXT,env TEXT,repo INTEGER,branch TEXT,sha TEXT,checked TEXT,error TEXT,
    PRIMARY KEY(plan,env),FOREIGN KEY(plan) REFERENCES plans(id) ON DELETE CASCADE)`);
  const get=(id,name)=>db.prepare('SELECT * FROM watches WHERE plan=? AND env=?').get(id,name);
  const disable=(id,name)=>db.prepare('DELETE FROM watches WHERE plan=? AND env=?').run(id,name);
  async function enable(row,env){
    const plan=JSON.parse(row.config);
    const source=access?.get(row)?await access.inspect(row,env.branch):await github.source(row.workspace_id,plan.repository,env.branch);
    if(!db.prepare('SELECT id FROM plans WHERE id=? AND version=?').get(row.id,row.version))throw new Error('Project changed. Refresh first.');
    db.prepare('INSERT OR REPLACE INTO watches VALUES(?,?,?,?,?,?,?)').run(row.id,env.name,source.repo.id,env.branch,source.sha,new Date().toISOString(),'');
  }
  let running=false;
  async function tick(){
    if(running)return;
    running=true;
    try{
      for(const row of db.prepare('SELECT p.*,w.env,w.repo,w.branch,w.sha,w.checked FROM watches w JOIN plans p ON p.id=w.plan').all()){
        const plan=JSON.parse(row.config);
        const env=plan.environments.find(e=>e.name===row.env);
        let sha=row.sha,error='';
        try{
          if(access?.get(row)?.source.kind==='public'&&Date.now()-Date.parse(row.checked)<360000)continue;
          if(!env||env.branch!==row.branch)throw new Error('Branch changed. Re-enable automatic deployment.');
          const source=access?.get(row)?await access.inspect(row,env.branch):await github.source(row.workspace_id,plan.repository,env.branch);
          if(source.repo.id!==row.repo)throw new Error('Repository changed. Re-enable automatic deployment.');
          if(source.sha!==sha){
            await queue(row,plan,env,source,()=>get(row.id,row.env)?.sha===row.sha);
            sha=source.sha;
          }
        }catch(e){error=e.message;}
        db.prepare('UPDATE watches SET checked=?,error=?,sha=? WHERE plan=? AND env=? AND sha=?').run(new Date().toISOString(),error,sha,row.id,row.env,row.sha);
      }
    }finally{running=false;}
  }
  return {enable,disable,get,tick};
}
