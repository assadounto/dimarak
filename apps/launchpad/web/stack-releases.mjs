import {randomUUID} from 'node:crypto';

export function stackReleases(db,agents,github){
  db.exec("CREATE TABLE IF NOT EXISTS stack_sources(link TEXT REFERENCES stack_links(id) ON DELETE CASCADE,service TEXT,version TEXT,source TEXT,watch TEXT,PRIMARY KEY(link,service))");
  const pending=new Map();
  const load=(id,svc)=>db.prepare('SELECT * FROM stack_sources WHERE link=? AND service=?').get(id,svc);
  function context(wid,id,service){
    const link=db.prepare('SELECT l.* FROM stack_links l JOIN agents a ON l.agent=a.id WHERE l.id=? AND a.workspace_id=?').get(id,wid);
    if(!link)throw Error('Imported project unavailable.');
    const state=agents.stackState(wid,link.agent);
    const stack=state.stacks.find(s=>s.name===link.name);
    const row=stack?.services.find(s=>s.name===service&&s.eligible);
    const saved=load(id,service);
    return {link,stack,row,saved,busy:state.history.some(j=>['queued','running'].includes(j.status))};
  }
  function assertCurrent(wid,id,input){
    const ctx=context(wid,id,input.service);
    if((ctx.saved?.version||'')!==input.version||ctx.busy||!ctx.row||ctx.stack.release!==input.release||ctx.row.container!==input.container)
      throw Error('Refresh services and wait for any server job to finish.');
    return ctx;
  }
  function save(id,service,source,watch=''){
    db.prepare('INSERT OR REPLACE INTO stack_sources VALUES(?,?,?,?,?)').run(id,service,randomUUID(),JSON.stringify(source),watch);
  }
  function summary(saved){
    if(!saved)return {version:''};
    const {repository,branch,kind}=JSON.parse(saved.source);
    return {repository,branch,kind,automatic:!!saved.watch,version:saved.version};
  }
  async function action(wid,id,input,session){
    const {action,service}=input;
    const {link,stack,row,saved,busy}=context(wid,id,service);
    if(action==='status')return {...summary(saved),install:github.status(wid).installUrl};
    if(action==='disconnect'||action==='disable'){
      if(!saved||input.version!==saved.version||busy)throw Error('Refresh before editing access.');
      if(action==='disconnect')db.prepare('DELETE FROM stack_sources WHERE link=? AND service=?').run(id,service);
      else save(id,service,JSON.parse(saved.source));
      return summary(load(id,service));
    }
    assertCurrent(wid,id,input);
    const source=saved&&JSON.parse(saved.source);
    const repository=source?.repository||String(input.repository||'').trim();
    if(action==='rollback'){
      if(!row.rollback||row.rollback!==input.rollback||saved?.watch)throw Error('Disable auto-deploy and check recovery availability.');
      return {job:agents.stackJob(wid,link.agent,{operation:'stack-release',name:link.name,release:stack.release},
        {service,container:row.container,rollback:row.rollback})};
    }
    if(!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repository)||repository.split('/')[1].startsWith('.')||
        !row.suggestion&&row.repository&&row.repository.toLowerCase()!==repository.toLowerCase())throw Error('Enter the matching owner/repository.');
    if(action==='authorize'&&!saved){
      const url=github.start(wid,session,'stack:');
      for(const [key,val] of pending)if(val.expires<Date.now())pending.delete(key);
      pending.set(new URL(url).searchParams.get('state'),{wid,id,session,input,repository,expires:Date.now()+900000});
      return {url};
    }
    if(!saved&&action!=='link')throw Error('Connect the repository first.');
    if(saved&&action==='link')throw Error('Disconnect the existing link first.');
    const result=await github.stackSource(wid,repository,source?.branch||input.branch,source);
    assertCurrent(wid,id,input);
    const {commits}=result,head=commits[0].sha;
    if(action==='link'||action==='enable'){
      save(id,service,result.source,action==='enable'?JSON.stringify({head,release:stack.release}):'');
    }else if(action==='deploy'){
      if(saved.watch||!commits.some(c=>c.sha===input.sha)||input.latest&&head!==input.sha)
        throw Error('Disable auto-deploy and refresh the commit list.');
      return {job:enqueue(wid,link,stack,row,saved,input.sha)};
    }else if(action!=='inspect')throw Error('Unknown repository action.');
    return {...summary(load(id,service)),commits};
  }
  function enqueue(wid,link,stack,row,saved,sha){
    const {repository,branch}=JSON.parse(saved.source);
    return agents.stackJob(wid,link.agent,{operation:'stack-release',name:link.name,release:stack.release},
      {link:link.id,version:saved.version,service:row.name,container:row.container,repository,branch,sha});
  }
  async function authorize(wid,session,state,code,check){
    const p=pending.get(state);
    if(!p)return;
    if(p.wid!==wid||p.session!==session||p.expires<Date.now())throw Error('Authorization expired.');
    pending.delete(state);
    await check(p.id);
    const grant=await github.grantStack(wid,session,state,code,p.repository);
    const {source}=await github.stackSource(wid,p.repository,p.input.branch,grant);
    await check(p.id);
    assertCurrent(wid,p.id,p.input);
    save(p.id,p.input.service,source);
    return '/#projects/'+p.id;
  }
  async function prepare(wid,job){
    const p=job.payload;
    if(job.operation!=='stack-release'||p.rollback)return;
    const {saved,stack,row}=context(wid,p.link,p.service);
    if(!saved||saved.version!==p.version||row?.container!==p.container||stack?.release!==p.release)throw Error('Source changed.');
    const source=JSON.parse(saved.source);
    const {commits,token}=await github.stackSource(wid,p.repository,p.branch,source);
    if(!commits.some(c=>c.sha===p.sha)||load(p.link,p.service)?.version!==p.version)throw Error('Commit unavailable.');
    if(token)p.githubToken=token;
  }
  let running=false;
  async function tick(){
    if(running)return;
    running=true;
    try{
      const rows=db.prepare("SELECT s.*,a.workspace_id wid FROM stack_sources s JOIN stack_links l ON l.id=s.link JOIN agents a ON a.id=l.agent WHERE s.watch<>''").all();
      for(const s of rows)try{
        const source=JSON.parse(s.source),watch=JSON.parse(s.watch);
        const {commits}=await github.stackSource(s.wid,source.repository,source.branch,source);
        const {link,stack,row,saved,busy}=context(s.wid,s.link,s.service);
        const sha=commits[0].sha;
        if(saved?.version!==s.version||!row||busy||stack.release!==watch.release||sha===watch.head)continue;
        if(row.sha!==sha)enqueue(s.wid,link,stack,row,saved,sha);
        db.prepare('UPDATE stack_sources SET watch=? WHERE version=?').run(JSON.stringify({...watch,head:sha}),s.version);
      }catch{/* An offline agent or revoked grant never triggers a fallback deployment. */}
    }finally{running=false;}
  }
  return {action,authorize,prepare,tick};
}
