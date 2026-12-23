import {rollbackCommit} from './releases.mjs';

export function allows(ws,id,permission){
  return !!ws && (['owner','admin'].includes(ws.role) ||
    (Array.isArray(ws.projects)&&ws.projects.includes(id)&&Array.isArray(ws.permissions)&&ws.permissions.includes(permission)));
}

export function assignedProjects(ws,plans,agents,restricted){
  const rows=plans.filter(p=>allows(ws,p.id,'view')&&!restricted(p.id)).map(({id,plan,version})=>({
    id,version,name:plan.app,repository:plan.repository,
    targets:plan.environments.map(({name,branch,domain,aliases})=>({name,branch,domain,aliases}))
  }));
  for(const agent of agents)for(const link of agent.links||[]){
    if(!allows(ws,link.id,'view'))continue;
    const stack=agent.stacks?.find(s=>s.name===link.name);
    rows.push({id:link.id,name:link.name,stack:true,targets:(stack?.services||[]).filter(s=>s.eligible)
      .map(({name,repository,branch,sha})=>({name,repository,branch,sha}))});
  }
  return rows;
}

export async function assignedAction(ws,input,session,{getPlan,agents,db,projectGit,stackGit,watches,verifyTarget,pendingRoute,restricted}){
  const {id,target,action}=input,wid=ws.workspaceId;
  const needed=action==='status'?'view':action==='authorize'?'authorize':['commits','deploy','rollback'].includes(action)?'deploy':null;
  if(!needed||!allows(ws,id,needed)||restricted(id))throw Error('Project access denied.');
  const row=getPlan(wid,id);
  if(!row){
    const link=db.prepare("SELECT l.* FROM stack_links l JOIN agents a ON l.agent=a.id WHERE a.workspace_id=? AND l.id=?").get(wid,id);
    if(!link)throw Error('Unknown project.');
    const stack=agents.stackState(wid,link.agent).stacks.find(s=>s.name===link.name);
    const service=stack?.services.find(s=>s.eligible&&s.name===target);
    if(!service)throw Error('Unavailable service.');
    const state=await stackGit.action(wid,id,{action:'status',service:target},session);
    if(action==='status')return {...state,rollback:service.rollback};
    if(input.version!==state.version)throw Error('Refresh the service.');
    return stackGit.action(wid,id,{action:action==='commits'?'inspect':action,service:target,version:state.version,
      repository:service.repository||input.repository,branch:input.branch||service.branch,release:stack.release,container:service.container,
      sha:input.sha,rollback:input.rollback,latest:input.latest},session);
  }
  const plan=JSON.parse(row.config),env=plan.environments.find(e=>e.name===target);
  if(!env||input.version!==row.version)throw Error('Refresh your project.');
  if(action==='authorize')return projectGit.action(row,env,'authorize-source',session);
  const history=agents.jobs(wid,id).filter(j=>j.operation==='deploy'&&j.environment===target);
  if(action==='status'){
    const state=await projectGit.action(row,env,'access',session);
    const releases=history.flatMap(j=>{
      try{return [{id:j.id,sha:rollbackCommit(history,j.id,plan,target)}]}catch{return []}
    });
    return {...state,automatic:!!watches.get(id,target),last:history[0]?.status,releases:releases.slice(0,8)};
  }
  if(!projectGit.get(row))throw Error('Ask an owner or repository administrator to link this project first.');
  const result=await projectGit.inspect(row,env.branch);
  if(action==='commits')return {commits:result.commits};
  const sha=action==='rollback'?rollbackCommit(history,input.rollback,plan,target):input.sha;
  if(action==='deploy'&&(!result.commits.some(c=>c.sha===sha)||input.latest&&result.sha!==sha))throw Error('Refresh the commit list.');
  await verifyTarget(row,plan,env);
  if(watches.get(id,target)||pendingRoute(id)||getPlan(wid,id)?.version!==row.version||projectGit.get(row)?.version!==result.repo.version)
    throw Error('Settings changed or auto-deploy is active.');
  return {job:agents.queue(wid,id,plan,'deploy',target,'',{}, {...result.repo,sha,trigger:action==='rollback'?'Rollback':'Manual commit'})};
}
