import {homepage,renderPreview} from './home-preview.mjs';
import {maintenance} from './lifecycle.mjs';
import {agentSync,release as agentRelease} from './agent-sync.mjs';
import {sshSetup} from './ssh-setup.mjs';
import {monitor} from './monitor.mjs';
import {policies} from './policy.mjs';
import { automation,buildProfile,rollbackCommit,promotionCandidates } from './releases.mjs';
import { deploymentDns, providerFor, createRecords, routeChange, validateDomains, domainInfo, checkDomain } from './domains.mjs';
import { serveProduct } from '../web-dist/static.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dnsRecords } from '../cli/dns.mjs';
import {queueCare,careResult} from './host-care.mjs';
import { exportWebPlan, normalizeWebPlan } from '../cli/web-plan.mjs';
import {allows,assignedProjects,assignedAction} from './assigned.mjs';
import {projectAccess} from './project-access.mjs';
import {stackReleases} from './stack-releases.mjs';
import { agentControl } from './agent-control.mjs';
import { githubApp } from './github-app.mjs';
import { discoveredPlans, discoveredStacks } from './discovery.mjs';
import { isIP } from 'node:net';
import { isHostname, normalizeHostname } from '../cli/dns.mjs';

const env = process.env;
const host = env.HOST || '127.0.0.1';
const port = Number(env.PORT || 3044);
const portal = env.DIMARAK_PORTAL_URL || 'http://127.0.0.1:3040/#apps';
const accountApi = (env.DIMARAK_API_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');
const secret = env.DIMARAK_SERVICE_SECRET || '';
const origin = env.PUBLIC_ORIGIN || `http://${host}:${port}`;
if (secret.length < 32) throw new Error('Set a distinct DIMARAK_SERVICE_SECRET of at least 32 characters.');
const database = env.DATA_PATH || './data/platform.sqlite';
const packageName = 'vps-launchpad-0.21.0.tgz';
const cliPackage = env.CLI_PACKAGE_PATH || `./data/${packageName}`;
if (database !== ':memory:') mkdirSync(dirname(resolve(database)), { recursive: true });
const db = new DatabaseSync(database);
db.exec(`CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, config TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1
); CREATE INDEX IF NOT EXISTS plans_workspace ON plans(workspace_id, updated_at);`);

const agents = agentControl(db, secret);
const sync=agentSync(db);
const setup=sshSetup(agents,origin);
const policy=policies(db,agents);
const health=monitor(db);
const healthTimer=setInterval(()=>health.tick().catch(()=>console.error('Monitor check failed')),300000);
healthTimer.unref();
const schedule=setInterval(()=>{
  try{policy.tick();}catch{console.error('Schedule check failed');}
},20000);
schedule.unref();
const github = githubApp(db, secret, origin);
const projectGit=projectAccess(db,github);
const stackGit=stackReleases(db,agents,github);
const stackTimer=setInterval(()=>stackGit.tick().catch(()=>console.error('Stack watch unavailable')),360000);
stackTimer.unref();
// A redeploy of the console itself must not discard a valid central session.
// Store only a hash of the random cookie and an encrypted grant on the data volume.
db.exec('CREATE TABLE IF NOT EXISTS web_sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data BLOB NOT NULL)');
const sessionId = key => createHash('sha256').update(key).digest('hex');
const sessionSecret = createHash('sha256').update('launchpad-session-v1:' + secret).digest();
const sessions = {
  set(key, session) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm',sessionSecret,nonce);
    cipher.setAAD(Buffer.from(key));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(session)),cipher.final()]);
    db.prepare('DELETE FROM web_sessions WHERE expires<=?').run(Date.now());
    db.prepare('INSERT INTO web_sessions(id,expires,data) VALUES(?,?,?)')
      .run(sessionId(key),session.expires,Buffer.concat([nonce,cipher.getAuthTag(),encrypted]));
  },
  get(key) {
    if (!key) return null;
    const row = db.prepare('SELECT data FROM web_sessions WHERE id=? AND expires>?').get(sessionId(key),Date.now());
    if (!row) return null;
    try {
      const decipher = createDecipheriv('aes-256-gcm',sessionSecret,row.data.subarray(0,12));
      decipher.setAAD(Buffer.from(key));
      decipher.setAuthTag(row.data.subarray(12,28));
      return JSON.parse(Buffer.concat([decipher.update(row.data.subarray(28)),decipher.final()]).toString());
    } catch { return null; }
  },
  delete(key) {
    if (key) db.prepare('DELETE FROM web_sessions WHERE id=?').run(sessionId(key));
  }
};
const timestamp = () => new Date().toISOString();
const cookieName = 'vps_launchpad_session';
const sessionKey = req => (req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function accountCall(operation, data) {
  const response = await fetch(`${accountApi}/api/internal/vpspad/${operation}`, {
    method: 'POST', headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(data), signal: AbortSignal.timeout(10000),
  });
  if ([401, 403].includes(response.status)) return null;
  if (!response.ok) throw new Error('Dimarak Accounts temporarily unavailable.');
  return response.json();
}
// Commit the notice with the job, then deliver outside the agent request.
let delivering=false;
async function deliverDeployments(){
  if(delivering)return;
  delivering=true;
  try{
    const rows=db.prepare(`SELECT n.job,n.attempts,j.workspace_id,j.plan_id,j.status,
      json_extract(j.payload,'$.app') AS app,json_extract(j.payload,'$.environment.name') AS environment
      FROM deployment_notifications n JOIN agent_jobs j ON j.id=n.job WHERE n.retry<=? ORDER BY n.retry LIMIT 10`).all(Date.now());
    for(const row of rows){
      try{
        const result=await accountCall('deployment',{workspace:row.workspace_id,plan:row.plan_id,job:row.job,
          status:row.status,app:row.app,environment:row.environment});
        if(result?.accepted){db.prepare('DELETE FROM deployment_notifications WHERE job=?').run(row.job);continue}
      }catch{/* Retry after Accounts recovers. */}
      db.prepare('UPDATE deployment_notifications SET retry=?,attempts=attempts+1 WHERE job=?')
        .run(Date.now()+Math.min(3600000,15000*2**row.attempts),row.job);
    }
  }finally{delivering=false}
}
const noticeTimer=setInterval(()=>deliverDeployments().catch(()=>console.error('Deployment alerts delayed')),10000);
noticeTimer.unref();
async function access(req) {
  const key = sessionKey(req);
  const session = sessions.get(key);
  if (!session || session.expires <= Date.now()) { sessions.delete(key); return null; }
  const context = await accountCall('access', { grant: session.grant });
  if (!context) sessions.delete(key);
  return context;
}
async function readBody(req,limit=64000) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new Error('JSON input required.');
  let input = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    input += chunk;
    if (Buffer.byteLength(input) > limit) throw new Error('Request is too large.');
  }
  return JSON.parse(input);
}
const pendingRoute=id=>db.prepare("SELECT 1 FROM agent_jobs WHERE operation='deleted-restore' AND status IN ('queued','running') AND json_extract(payload,'$.restore.id')=?").get(id)||db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND (operation IN ('routes','preview-cleanup','project-delete','project-archive','project-unarchive') OR (operation='deploy' AND json_extract(payload,'$.previousPort') IS NOT NULL)) AND status IN ('queued','running')").get(id);
function validateRoutes(plan,id,workspace){
  const restoring=db.prepare("SELECT payload FROM agent_jobs WHERE operation='deleted-restore' AND status IN ('queued','running')").all();
  for(const row of restoring){
    const {restore}=JSON.parse(row.payload);
    if(restore.plan.vps===plan.vps||restore.id===id)throw Error('Wait for project recovery to finish.');
  }
  const others=db.prepare('SELECT config FROM plans WHERE id<>?').all(id).map(row=>JSON.parse(row.config));
  const pending=db.prepare("SELECT payload FROM agent_jobs WHERE operation IN ('routes','deleted-restore') AND status IN ('queued','running') AND plan_id<>?").all(id);
  for(const row of pending)others.push({environments:[JSON.parse(row.payload).environment]});
  validateDomains(plan,workspace.platformOwner===true,others);
}
async function verifyTarget(row,plan,target) {
  const failed=(await deploymentDns(target,plan.vps)).find(s=>!s.ready);
  if(failed)throw new Error(failed.issues.join(' '));
}
const capacityTimer=setInterval(()=>policy.autoscale(verifyTarget).catch(()=>console.error('Capacity check failed')),300000);
capacityTimer.unref();
const watches=automation(db,github,async(row,plan,target,{repo,sha},stillEnabled)=>{
  await verifyTarget(row,plan,target);
  if(!stillEnabled()||getPlan(row.workspace_id,row.id)?.version!==row.version||pendingRoute(row.id))
    throw new Error('Settings changed while checking GitHub.');
  agents.queue(row.workspace_id,row.id,plan,'deploy',target.name,'',{},{
    ...repo.project?repo:{installationId:repo.installationId,repositoryId:repo.id},sha,trigger:'Push'});
},projectGit);
const watchTimer=setInterval(()=>watches.tick().catch(()=>console.error('Branch check failed')),90000);
watchTimer.unref();
db.exec(`CREATE TABLE IF NOT EXISTS preview_expiry(
  plan TEXT PRIMARY KEY REFERENCES plans(id) ON DELETE CASCADE, repo INTEGER, pr INTEGER, deployment TEXT)`);
let checkingPreviews=false;
async function expirePreviews(){
  if(checkingPreviews)return;
  checkingPreviews=true;
  try{
    const rows=db.prepare(`SELECT p.*,x.repo,x.pr,x.deployment FROM preview_expiry x JOIN plans p ON p.id=x.plan
      JOIN agent_jobs j ON j.id=x.deployment WHERE p.version=1 AND j.status='succeeded'`).all();
    for(const row of rows){
      try{
        const plan=JSON.parse(row.config),wid=row.workspace_id;
        if(await github.pullState(wid,plan.repository,row.pr,row.repo)!=='closed')continue;
        if(getPlan(wid,row.id)?.version!==1||watches.get(row.id,'production')||
          db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND (status IN ('queued','running') OR (operation='deploy' AND id<>?))").get(row.id,row.deployment))continue;
        agents.queue(wid,row.id,plan,'preview-cleanup','production','');
        db.prepare('DELETE FROM preview_expiry WHERE plan=?').run(row.id);
      }catch{console.warn('Could not retire preview',row.id)}
    }
  }finally{checkingPreviews=false}
}
const previewTimer=setInterval(()=>expirePreviews().catch(()=>console.warn('Preview check failed')),300000);
previewTimer.unref();
const rowView = row => ({ id: row.id, plan: JSON.parse(row.config), createdAt: row.created_at, updatedAt: row.updated_at, version: row.version });
const getPlan = (workspaceId, id) => db.prepare('SELECT * FROM plans WHERE workspace_id=? AND id=?').get(workspaceId, id);
const listPlans = workspaceId => db.prepare('SELECT * FROM plans WHERE workspace_id=? ORDER BY updated_at DESC').all(workspaceId).map(rowView);

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://github.com");
  const path = new URL(req.url, origin).pathname;
  try {
    if(path==='/internal/project-list'&&req.method==='POST'){
      if(req.headers.authorization!=='Bearer '+secret)return json(res,403,{error:'Service authorization required.'});
      const {workspaceId}=await readBody(req);
      const projects=listPlans(workspaceId).filter(p=>!policy.restricted(p.id)).map(p=>({id:p.id,name:p.plan.app+' · '+p.plan.repository}));
      const stacks=db.prepare("SELECT l.id,l.name FROM stack_links l JOIN agents a ON a.id=l.agent WHERE a.workspace_id=?").all(workspaceId);
      return json(res,200,[...projects,...stacks.map(s=>({id:s.id,name:s.name+' · CLI stack'}))]);
    }
    if (req.method === 'GET' && path === '/health') return json(res, 200, { status: 'ok', service: 'vps-launchpad' });
    if (req.method === 'GET' && path === '/agent.py') {
      res.writeHead(200, { 'Content-Type': 'text/x-python; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(readFileSync(new URL('../server/vps-agent.py', import.meta.url)));
    }
    if (req.method === 'GET' && path === '/github/installed') {
      res.writeHead(303,{Location:'/dashboard#github','Cache-Control':'no-store'}); return res.end();
    }
    if (req.method === 'GET' && ['/github/callback','/github/registered'].includes(path)) {
      const workspace = await access(req), query = new URL(req.url, origin).searchParams;
      let location = '/dashboard#github';
      try {
        const manager=['owner','admin'].includes(workspace?.role);
        if(!workspace||(!manager&&(path!=='/github/callback'||!workspace.permissions?.includes('authorize'))))throw Error('Access denied.');
        const authorize=async id=>{
          const current=await access(req);
          if(current?.workspaceId!==workspace.workspaceId||!allows(current,id,'authorize')||(!manager&&policy.restricted(id)))throw Error('Access changed.');
        };
        if (path === '/github/registered') {
          if (workspace.platformOwner !== true) throw new Error('Platform owner required.');
          location = await github.registered(workspace.workspaceId,sessionKey(req),query.get('state'),query.get('code'));
        } else {
          const project=await projectGit.authorize(workspace.workspaceId,sessionKey(req),query.get('state'),query.get('code'),authorize)||
            await stackGit.authorize(workspace.workspaceId,sessionKey(req),query.get('state'),query.get('code'),authorize);
          if(project)location=project.startsWith('/#') ? '/dashboard'+project.slice(1) : project;
          else if(manager)await github.complete(workspace.workspaceId,query.get('state'),query.get('code'),sessionKey(req));
        }
      } catch {
        location = '/dashboard?github=' + (path === '/github/registered' ? 'registration' : 'authorization') + '#github';
      }
      res.writeHead(303,{Location:location,'Cache-Control':'no-store'});return res.end();
    }
    if (req.method === 'POST' && path.startsWith('/agent/')) {
      let input;
      try { input = await readBody(req,path==='/agent/finish'?196608:64000); } catch { return json(res, 400, { error: 'Invalid request.' }); }
      if (path === '/agent/enroll') {
        const registration = agents.redeem(input.token,input.automatic===true);
        return registration ? json(res, 200, registration) : json(res, 401, { error: 'Invalid or expired enrollment.' });
      }
      const agent = agents.authenticate(input.id, req.headers.authorization?.replace(/^Bearer /, ''));
      if (!agent) return json(res, 401, { error: 'Invalid agent credential.' });
      if (path === '/agent/poll') {
        agents.sample(agent,input.sample);
        if(sync.report(agent.id,input.agentRelease))return json(res,200,{job:null});
        const job = agents.poll(agent);
        if(job?.operation==="deploy"&&job.payload.environment?.workers?.length&&input.workers!==true){
          agents.finish(agent,job.id,false,"Update the VPS agent to deploy background processes.");
          return json(res,200,{job:null});
        }
        if(job?.payload.handoff&&input.handoff!==true){
          agents.finish(agent,job.id,false,'Update the VPS agent before requesting a protected handoff.');
          return json(res,200,{job:null});
        }
        if(job?.operation==='stack-release'){
          try{await stackGit.prepare(agent.workspace_id,job);}
          catch{agents.finish(agent,job.id,false,'Repository access or revision changed. Refresh the project.');return json(res,200,{job:null});}
        }
        if (job?.payload.github) {
          try {
            const { installationId, repositoryId } = job.payload.github;
            if(job.payload.github.project)await projectGit.prepare(agent,job);
            else job.payload.githubToken = await github.deploymentToken(installationId, repositoryId, agent.workspace_id, job.payload.repository);
            delete job.payload.github;
          } catch {
            agents.finish(agent, job.id, false, 'GitHub access failed. Check the app installation and retry.');
            return json(res, 200, { job: null });
          }
        }
        if (job) job.envelope = agents.signJob(agent.id, job);
        return json(res, 200, { job });
      }
      if(path==='/agent/progress'&&typeof input.progress==='string'){
        const changed=db.prepare("UPDATE agent_jobs SET result=? WHERE id=? AND agent_id=? AND status='running' AND (operation IN ('deploy','build-check','project-archive','project-delete','project-unarchive') OR (operation='logs' AND json_extract(payload,'$.follow')=1))").run(input.progress.slice(-12000),input.jobId,agent.id);
        return json(res,changed.changes?200:409,{accepted:!!changed.changes,cancel:!!db.prepare("SELECT 1 FROM agent_jobs WHERE id=? AND agent_id=? AND json_extract(payload,'$.cancel')=1").get(input.jobId,agent.id)});
      }
      if (path === '/agent/finish') {
        const accepted = agents.finish(agent, input.jobId, input.success, input.result);
        if(accepted)void deliverDeployments().catch(()=>console.error('Deployment alerts delayed'));
        return json(res, accepted ? 200 : 409, { accepted });
      }
      return json(res, 404, { error: 'Not found.' });
    }
    if (req.method === 'GET' && path === '/sso/consume') {
      const code = new URL(req.url, origin).searchParams.get('code');
      const grant = code && await accountCall('redeem', { code });
      if (grant) {
        const key = randomBytes(32).toString('base64url');
        sessions.set(key, { grant: grant.grant, expires: Date.parse(grant.expiresAt) });
        res.setHeader('Set-Cookie', `${cookieName}=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`);
      }
      res.writeHead(303, { Location: grant ? '/dashboard' : portal, 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (serveProduct(req,res,path)) return;
    if (!path.startsWith('/api/')) return json(res, 404, { error: 'Not found.' });
    const workspace = await access(req);
    if (req.method === 'GET' && path === '/api/session') return json(res, 200, { authenticated: Boolean(workspace), workspace, portal });
    if (!workspace) return json(res, 401, { error: 'Open VPS Launchpad from Dimarak Accounts.' });
    if (!['GET', 'HEAD'].includes(req.method) && (req.headers['sec-fetch-site'] === 'cross-site' || (req.headers.origin && req.headers.origin !== origin))) {
      return json(res, 403, { error: 'Cross-site request blocked.' });
    }
    if(path==='/api/agents/sync'){
      if(workspace.role!=='owner'||!origin.startsWith('https://'))return json(res,403,{error:'Use the workspace owner account over HTTPS.'});
      const wid=workspace.workspaceId;
      if(req.method==='GET')return json(res,200,{release:agentRelease.slice(0,12),
        targets:agents.list(wid).map(a=>({id:a.id,address:a.address,...sync.status(wid,a.id)}))});
      if(req.method!=='POST'||req.headers.origin!==origin||
         (req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin'))
        return json(res,403,{error:'Use the HTTPS dashboard.'});
      try{return json(res,200,await sync.update(wid,sessionId(sessionKey(req)),await readBody(req,24576)));}
      catch(error){return json(res,400,{error:/^(Review the server|Check your SSH|Enter root credentials|Registration mismatch|Update failed|No matching heartbeat|SSH host key changed|SSH login failed|Sync limit reached|Sync interrupted)/.test(error.message)?error.message:'Could not verify the VPS. Check SSH on port 22.'});}
    }
    const care=path.match(/^\/api\/agents\/([a-f0-9-]{36})\/care(?:\/([a-f0-9-]{36}))?$/);
    if(care){
      if(workspace.role!=='owner'||!origin.startsWith('https://'))return json(res,403,{error:'Use the owner account over HTTPS.'});
      try{
        const wid=workspace.workspaceId;
        if(req.method==='GET'&&care[2])return json(res,200,careResult(db,wid,care[1],care[2]));
        if(req.method!=='POST'||care[2]||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))
          return json(res,403,{error:'Use the dashboard.'});
        const input=await readBody(req,4096);
        if(sync.status(wid,care[1]).state!=='current')throw Error('Sync the VPS agent first.');
        return json(res,202,queueCare(db,workspace,care[1],input,validateRoutes));
      }catch(error){return json(res,400,{error:error.message});}
    }
    const membershipRole=workspace.role;
    if(workspace.role==='admin'){workspace.role='owner';workspace.platformOwner=false;}
    const limited=!['owner','member'].includes(workspace.role);
    if(limited){
      workspace.platformOwner=false;
      const wid=workspace.workspaceId;
      if(path==='/api/plans'&&req.method==='GET')return json(res,200,{workspace,plans:[],agents:[],portal,
        assigned:assignedProjects(workspace,listPlans(wid),agents.list(wid,true),id=>policy.restricted(id))});
      if(path==='/api/assigned'&&req.method==='POST'&&req.headers.origin===origin){
        try{return json(res,200,await assignedAction(workspace,await readBody(req),sessionKey(req),
          {getPlan,agents,db,projectGit,stackGit,watches,verifyTarget,pendingRoute,restricted:id=>policy.restricted(id)}));}
        catch(e){return json(res,400,{error:e.message});}
      }
      const domains=path.match(/^\/api\/plans\/([a-f0-9-]{36})\/domains$/);
      if(!['/api/navigation','/api/logout'].includes(path)&&!(domains&&req.method==='POST'&&allows(workspace,domains[1],'domains')))
        return json(res,403,{error:'This role cannot access that resource.'});
    }
    const scoped=path.match(/^\/api\/plans\/([a-f0-9-]{36})(?:\/|$)/);
    if(scoped&&workspace.role!=='owner'&&policy.restricted(scoped[1]))return json(res,404,{error:'Project not found.'});
    if(scoped&&path==='/api/plans/'+scoped[1]+'/homepage'&&req.method==='GET'){
      const row=getPlan(workspace.workspaceId,scoped[1]);
      if(!row)return json(res,404,{error:'Project not found.'});
      const query=new URL(req.url,origin).searchParams,plan=JSON.parse(row.config);
      const env=plan.environments.find(e=>e.name===query.get('environment'));
      if(!env||query.get('version')!==String(row.version))return renderPreview(res,null);
      const preview=await homepage(plan,env).catch(()=>null);
      return renderPreview(res,preview);
    }
    if(scoped&&path.endsWith('/policy')&&req.method==='POST'){
      if(workspace.role!=='owner')return json(res,403,{error:'Owner required.'});
      const row=getPlan(workspace.workspaceId,scoped[1]);
      if(!row)return json(res,404,{error:'Unknown project.'});
      try{
        const {environment,settings,version}=await readBody(req);
        if(row.version!==version||!JSON.parse(row.config).environments.some(e=>e.name===environment))throw new Error('Refresh the project first.');
        const project=JSON.parse(row.config);
        const databases=agents.list(workspace.workspaceId,true).find(a=>a.address===project.vps)?.host?.databases||[];
        if(settings){
          if(settings.autoscale===true&&project.environments.find(e=>e.name===environment).domain.endsWith('.internal.invalid'))
            throw new Error('Automatic scaling requires a public deployment.');
          if(settings.cache){
            const cache=databases.find(d=>d.name===settings.cache);
            if(cache?.engine!=='redis'||project.environments.find(e=>e.name===environment).redis||
              databases.some(d=>d.name===settings.database&&d.engine==='redis'))throw Error('Choose one Redis service and avoid built-in Redis conflicts.');
          }
          if(settings.database){
            const database=databases.find(d=>d.name===settings.database);
            if(!database)throw new Error('Refresh database inventory on this VPS first.');
            const target=project.environments.find(e=>e.name===environment);
            if(database.engine==='redis'?target.redis:target.postgres)throw new Error('Disable the conflicting built-in dependency first.');
          }
          if(settings.email&&(!workspace.email||!health.ready))throw new Error('Email delivery is not configured.');
          if(db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND operation='autoscale' AND status='running'").get(row.id))
            throw new Error('Wait for the capacity check to finish before changing settings.');
          policy.save(row.id,environment,{...settings,email:settings.email&&settings.monitor?workspace.email:''});
        }
        if(settings)db.prepare("DELETE FROM agent_jobs WHERE plan_id=? AND operation='autoscale' AND status='queued' AND json_extract(payload,'$.environment.name')=?").run(row.id,environment);
        return json(res,200,{...policy.read(row.id,environment),databases,mailReady:health.ready});
      }catch(e){return json(res,400,{error:e.message});}
    }
    if (path === '/api/navigation' && req.method === 'GET') {
      const result = await accountCall('navigation', { grant: sessions.get(sessionKey(req)).grant });
      return json(res, result ? 200 : 401, result ? { ...result, portal } : { error: 'Session expired.' });
    }
    if (path === '/api/switch' && req.method === 'POST') {
      try {
        const input = await readBody(req);
        const result = await accountCall('switch', { grant: sessions.get(sessionKey(req)).grant, target: input.target });
        return json(res, result ? 200 : 403, result || { error: 'Application access unavailable.' });
      } catch { return json(res, 400, { error: 'Unable to switch applications.' }); }
    }
    if (path === '/api/github' && req.method === 'GET') return json(res, 200, { ...github.status(workspace.workspaceId), canRegister: workspace.platformOwner === true && workspace.role === 'owner' });
    if (path === '/api/github/register' && req.method === 'POST') {
      if (workspace.platformOwner !== true || workspace.role !== 'owner') return json(res,403,{error:'Only the platform owner may register a GitHub App.'});
      try {
        await readBody(req);
        return json(res,200,github.register(workspace.workspaceId,sessionKey(req)));
      } catch (error) {return json(res,400,{error:error.message});}
    }
    if (path === '/api/github/connect' && req.method === 'POST') {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only owners may connect GitHub.' });
      try { return json(res, 200, { url: github.start(workspace.workspaceId,sessionKey(req)) }); }
      catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (path === '/api/github' && req.method === 'DELETE') {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only owners may disconnect GitHub.' });
      github.disconnect(workspace.workspaceId); return json(res, 200, { disconnected: true });
    }
    if (path === '/api/github/repositories' && req.method === 'GET') {
      try { return json(res, 200, { repositories: await github.repositories(workspace.workspaceId) }); }
      catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (path === '/api/github/installations' && req.method === 'GET') {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only owners may manage GitHub access.' });
      try { return json(res, 200, { installations: await github.repositoryManagers(workspace.workspaceId) }); }
      catch (error) { return json(res, 400, { error: error.message }); }
    }
    if(path==='/api/github/profile'&&req.method==='POST'){
      if(workspace.role!=='owner')return json(res,403,{error:'Owner required.'});
      try{
        const {repository,branch}=await readBody(req);
        if(typeof repository!=='string'||typeof branch!=='string'||!branch||branch.length>200)throw Error('Choose a repository and branch.');
        const {files,pkg,sha,python}=await github.source(workspace.workspaceId,repository,branch,true);
        return json(res,200,{...buildProfile(files,pkg,python),sha});
      }catch(e){return json(res,400,{error:e.message})}
    }
    if (path === '/api/github/branches' && req.method === 'GET') {
      try {
        const repository = new URL(req.url, origin).searchParams.get('repository') || '';
        return json(res, 200, { branches: await github.branches(workspace.workspaceId, repository) });
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (req.method === 'GET' && path === '/api/plans') return json(res, 200, {
      observations:workspace.role==='owner'?health.list(workspace.workspaceId):[],
      plans: listPlans(workspace.workspaceId).filter(p=>workspace.role==='owner'||!policy.restricted(p.id)), agents: agents.list(workspace.workspaceId,workspace.role==='owner'), workspace:{...workspace,role:membershipRole}, portal });
    const infra=path.match(/^\/api\/agents\/([a-f0-9-]{36})\/infrastructure$/);
    if(infra&&req.method==='POST'){
      if(workspace.role!=='owner')return json(res,403,{error:'Owner access required.'});
      try{
        const {action,source,version,environment,domain}=await readBody(req);
        const wid=workspace.workspaceId,server=agents.list(wid).find(a=>a.id===infra[1]&&!a.pending);
        const row=getPlan(wid,source);
        if(!row||!server||version!==row.version)throw new Error('Refresh the server and project first.');
        const plan=JSON.parse(row.config),target=plan.environments.find(e=>e.name===environment);
        if(!target)throw new Error('Invalid environment.');
        if(action==='certificate'){
          if(plan.vps!==server.address||![target.domain,...(target.aliases||[])].includes(domain)||domain.endsWith('.internal.invalid'))
            throw new Error('Select a published hostname on this VPS.');
          const result=await checkDomain(domainInfo({...target,domain},plan.vps),plan.vps,true);
          return json(res,200,{ready:result.ready,expires:result.expires||null});
        }
        if(action!=='migrate'||plan.vps===server.address||!server.lastSeen||Date.now()-Date.parse(server.lastSeen)>120000)
          throw new Error('Select a different online destination.');
        const peers=listPlans(wid).filter(p=>p.plan.vps===server.address);
        if(peers.some(p=>p.plan.app===plan.app))throw new Error('This app already has a destination plan.');
        const reserved=new Set(peers.flatMap(p=>p.plan.environments.map(e=>e.hostPort)));
        let hostPort=24000;
        while(reserved.has(hostPort))hostPort++;
        const last=agents.jobs(wid,row.id).find(j=>j.operation==='deploy'&&j.environment===environment&&j.status==='succeeded'&&j.repository===plan.repository&&j.app===plan.app);
        const revision=last?.result.match(/^Deployed commit ([a-f0-9]{40})\b/)?.[1];
        const replica=normalizeWebPlan({...plan,vps:server.address,sshPort:22,environments:[{name:environment,internal:true,
          hostPort,branch:revision||target.branch,homepageCheck:true}]});
        const id=randomUUID(),date=timestamp(),build=policy.read(row.id,environment);
        validateRoutes(replica,id,workspace);
        db.exec('BEGIN IMMEDIATE');
        try{
          db.prepare('INSERT INTO plans(id,workspace_id,config,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,wid,JSON.stringify(replica),date,date);
          policy.save(id,environment,{root:build.root,script:build.script,cpu:build.cpu??0,memory:build.memory??0,
            operation:'off',hour:0,minute:0,privateProject:true});
          db.exec('COMMIT');
        }catch(e){db.exec('ROLLBACK');throw e}
        return json(res,201,{id});
      }catch(error){return json(res,400,{error:error.message})}
    }
    const telemetry=path.match(/^\/api\/agents\/([a-f0-9-]{36})\/metrics$/);
    if(telemetry&&req.method==='POST'){
      if(workspace.role!=='owner')return json(res,403,{error:'Owner access required.'});
      try{return json(res,200,agents.metrics(workspace.workspaceId,telemetry[1],(await readBody(req)).hours))}
      catch(error){return json(res,400,{error:error.message})}
    }
    const reader=path.match(/^\/api\/agents\/([a-f0-9-]{36})\/database-read$/);
    if(reader&&req.method==='POST'){
      res.setHeader('Cache-Control','no-store');
      if(workspace.role!=='owner'||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))
        return json(res,403,{error:'Use the owner dashboard.'});
      try{
        const input=await readBody(req),key=sessionId(sessionKey(req)),wid=workspace.workspaceId;
        if(input.action==='connection'&&!origin.startsWith('https://'))throw Error('Use HTTPS for connection details.');
        if(input.id)return json(res,200,agents.databaseResult(wid,reader[1],key,input.id));
        return json(res,202,{id:agents.databaseRead(wid,reader[1],key,input)});
      }catch(error){return json(res,400,{error:error.message})}
    }
    const terminal=path.match(/^\/api\/agents\/([a-f0-9-]{36})\/console$/);
    if(terminal&&req.method==='POST'){
      if(workspace.role!=='owner')return json(res,403,{error:'Owner access required.'});
      if(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))return json(res,403,{error:'Use the VPS Pad dashboard.'});
      try{
        const input=await readBody(req),key=sessionId(sessionKey(req)),wid=workspace.workspaceId;
        if(input.id)return json(res,200,agents.consoleResult(wid,terminal[1],key,input.id));
        return json(res,202,{id:agents.consoleJob(wid,terminal[1],key,input)});
      }catch(error){return json(res,400,{error:error.message})}
    }
    const sourceRoute=path.match(/^\/api\/stack-links\/([a-f0-9-]{36})\/source$/);
    if(sourceRoute&&req.method==='POST'){
      if(workspace.role!=='owner'||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))
        return json(res,403,{error:'Only workspace owners can manage repository access.'});
      try{return json(res,200,await stackGit.action(workspace.workspaceId,sourceRoute[1],await readBody(req),sessionKey(req)));}
      catch(e){return json(res,400,{error:e.message});}
    }
    const stackJob = path.match(/^\/api\/agents\/([a-f0-9-]{36})\/stacks$/);
    if (stackJob && req.method === 'POST') {
      if (workspace.role !== 'owner') return json(res,403,{error:'Only workspace owners may manage stacks.'});
      try {
        const input = await readBody(req);
        if(['access-change','project-db-publish','project-db-unpublish','database-publish','database-rotate','database-unpublish'].includes(input.operation)&&(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json')))
          return json(res,403,{error:'Use the VPS Pad dashboard.'});
        return json(res,202,{id:agents.stackJob(workspace.workspaceId,stackJob[1],input)});
      } catch (error) { return json(res,400,{error:error.message}); }
    }
    if (req.method === 'GET' && path === '/api/agents') return json(res, 200, { agents: agents.list(workspace.workspaceId) });
    const discoverStart = path.match(/^\/api\/agents\/([a-f0-9-]{36})\/discover$/);
    const discoverRead = path.match(/^\/api\/discoveries\/([a-f0-9-]{36})$/);
    const link = path.match(/^\/api\/stack-links\/([a-f0-9-]{36})$/);
    if ((discoverStart || discoverRead || link) && workspace.role !== 'owner')
      return json(res, 403, { error: 'Only owners may import server projects.' });
    if (link && req.method==='POST') {
      try {
        const {name,unlink}=await readBody(req);
        if(unlink===true){
          const change=db.prepare('DELETE FROM stack_links WHERE id=? AND agent IN (SELECT id FROM agents WHERE workspace_id=?)').run(link[1],workspace.workspaceId);
          return change.changes ? json(res,200,{removed:true}) : json(res,404,{error:'Project not found.'});
        }
        const job=agents.discovery(workspace.workspaceId,link[1]);
        const stack=job?.status==='succeeded' && discoveredStacks(job.result).find(s=>s.name===name);
        if(!stack)return json(res,400,{error:'Choose a CLI stack from a successful scan.'});
        db.prepare('INSERT INTO stack_links VALUES(?,?,?,?,?) ON CONFLICT(agent,name) DO NOTHING')
          .run(randomUUID(),job.agent_id,stack.name,stack.release,timestamp());
        return json(res,200,db.prepare('SELECT id FROM stack_links WHERE agent=? AND name=?').get(job.agent_id,name));
      } catch {return json(res,400,{error:'Could not link this CLI stack.'});}
    }
    if (discoverStart && req.method === 'POST') {
      try {
        await readBody(req);
        return json(res, 202, { id: agents.discover(workspace.workspaceId, discoverStart[1]) });
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (discoverRead && req.method === 'GET') {
      const job = agents.discovery(workspace.workspaceId, discoverRead[1]);
      if (!job) return json(res, 404, { error: 'Discovery not found.' });
      try {
        const plans = job.status === 'succeeded' ? discoveredPlans(job.result, job.address) : [];
        const stacks=job.status==='succeeded'?discoveredStacks(job.result).map(s=>({...s,
          id:db.prepare('SELECT id FROM stack_links WHERE agent=? AND name=?').get(job.agent_id,s.name)?.id})):[];
        const meta=job.status==='succeeded'?JSON.parse(job.result):{};
        return json(res, 200, { status: job.status, plans, stacks, legacy:Array.isArray(meta), truncated:meta.truncated===true, error: job.status === 'failed' ? 'Discovery failed. Check that the VPS agent is up to date.' : '' });
      } catch { return json(res, 400, { error: 'The VPS returned an invalid discovery response.' }); }
    }
    if(req.method==='POST' && path==='/api/agents/setup'){
      if(workspace.role!=='owner'||req.headers.origin!==origin||!origin.startsWith('https://')||
          req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin')
        return json(res,403,{error:'Use an owner account on the HTTPS dashboard.'});
      try{
        const result=await setup(workspace.workspaceId,sessionId(sessionKey(req)),await readBody(req,8192));
        return json(res,result.error?400:200,result);
      }catch{return json(res,400,{error:'Invalid setup request.'});}
    }
    if (req.method === 'POST' && path === '/api/agents') {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only owners may connect a VPS.' });
      try {
        const input = await readBody(req);
        const row = typeof input.planId === 'string' ? getPlan(workspace.workspaceId, input.planId) : null;
        if (input.planId && !row) return json(res, 404, { error: 'Project not found.' });
        const address = row ? JSON.parse(row.config).vps : normalizeHostname(String(input.address ?? '').trim());
        if ((!isIP(address) && !isHostname(address)) || address.includes('%'))
          return json(res, 400, { error: 'Enter a valid VPS IP address or hostname.' });
        return json(res, 201, { ...agents.enroll(workspace.workspaceId, address), origin });
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    const agentMatch = path.match(/^\/api\/agents\/([a-f0-9-]{36})$/);
    if (req.method === 'DELETE' && agentMatch) {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only owners may revoke an agent.' });
      try { return json(res, agents.revoke(workspace.workspaceId, agentMatch[1]) ? 200 : 404, { revoked: true }); }
      catch (error) { return json(res, 409, { error: error.message }); }
    }
    const releases=path.match(/^\/api\/plans\/([a-f0-9-]{36})\/releases$/);
    if(releases&&req.method==='POST'){
      if(workspace.role!=='owner')return json(res,403,{error:'Owner access required.'});
      const wid=workspace.workspaceId,row=getPlan(wid,releases[1]);
      if(!row)return json(res,404,{error:'Unknown project.'});
      try{
        const {environment,action,pr,version,expire,branch}=await readBody(req);
        const plan=JSON.parse(row.config),target=plan.environments.find(e=>e.name===environment);
        if(!target||row.version!==version)throw new Error('Refresh your project and try again.');
        if(['access','authorize-source','link-source','unlink-source'].includes(action)){
          if(req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))throw Error('Use the dashboard.');
          const result=await projectGit.action(row,target,action,sessionKey(req));
          const agent=agents.list(wid,true).find(a=>a.address===plan.vps);
          const apps=agent?.services?.filter(s=>s.managed&&s.state==='running'&&s.group===plan.app+'-'+target.name)||[];
          const running=apps.length&&apps.every(s=>s.revision===apps[0].revision)?apps[0].revision:undefined;
          return json(res,200,{...result,running,checked:agent?.checked});
        }
        if(action==='pipeline'){
          const projects=listPlans(wid);
          const staging=projects.find(p=>p.plan.app===plan.app+'-staging'&&p.plan.repository===plan.repository&&p.plan.vps===plan.vps);
          return json(res,200,{staging:staging?.id,candidates:promotionCandidates(projects,row.id,plan,environment,id=>agents.jobs(wid,id))});
        }
        if(action==='stage'){
          if(environment!=='production'||plan.app.endsWith('-staging')||plan.app.length>32)throw new Error('Use a production project with a name up to 32 characters.');
          const projects=listPlans(wid),app=plan.app+'-staging';
          if(projects.some(p=>p.plan.app===app&&p.plan.vps===plan.vps))throw new Error('A staging project with that name already exists.');
          const used=new Set(projects.filter(p=>p.plan.vps===plan.vps).flatMap(p=>p.plan.environments.map(e=>e.hostPort)));
          let hostPort=23000;
          while(used.has(hostPort))hostPort++;
          const stage=normalizeWebPlan({...plan,app,environments:[{name:'production',internal:true,hostPort,branch:target.branch,homepageCheck:true}]});
          const id=randomUUID(),date=timestamp(),build=policy.read(row.id,environment);
          validateRoutes(stage,id,workspace);
          db.exec('BEGIN IMMEDIATE');
          try{
            db.prepare('INSERT INTO plans(id,workspace_id,config,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,wid,JSON.stringify(stage),date,date);
            policy.save(id,'production',{root:build.root,script:build.script,cpu:0,memory:0,operation:'off',hour:0,minute:0,privateProject:true});
            db.exec('COMMIT');
          }catch(e){db.exec('ROLLBACK');throw e}
          return json(res,201,{id});
        }
        if(action==='commits')return json(res,200,{commits:projectGit.get(row)?(await projectGit.inspect(row,branch)).commits:await github.commits(wid,plan.repository,branch)});
        if(action==='env-scan'){
          const entry=projectGit.get(row),root=policy.read(row.id,environment).root;
          try{
            const result=await github.scanEnvironment(wid,plan.repository,target.branch,entry?.source,root);
            if(projectGit.get(row)?.version!==entry?.version||getPlan(wid,row.id)?.version!==version||
                policy.read(row.id,environment).root!==root)throw Error();
            return json(res,200,result);
          }catch{return json(res,503,{error:'Source scan unavailable. Template and VPS checks still apply.'});}
        }
        if(action==='env-template'){
          const entry=projectGit.get(row),root=policy.read(row.id,environment).root;
          const result=await github.linkedTemplate(wid,plan.repository,target.branch,entry?.source,root);
          if(entry&&projectGit.get(row)?.version!==entry.version)throw Error('Repository connection changed.');
          return json(res,200,result);
        }
        if(action==='inspect'){
          const {files,pkg,sha,python}=await github.source(wid,plan.repository,target.branch,true,policy.read(row.id,environment).root);
          const profile=buildProfile(files,pkg,python),script=policy.read(row.id,environment).script;
          if(script)profile.build=files.includes('Dockerfile')?'Clear the script override for Docker':pkg.scripts?.[script]?'Run '+script:'Missing script '+script;
          return json(res,200,{...profile,sha});
        }
        if(action==='preview'){
          if(!workspace.platformOwner||plan.vps!=='187.7.23.201'||!Number.isSafeInteger(pr)||pr<1||pr>99999999)
            throw new Error('PR previews require a valid pull request on the shared Dimarak server.');
          const ref='refs/pull/'+pr+'/head';
          const {repo,sha}=await github.source(wid,plan.repository,ref);
          if(expire===true){
            const state=await github.pullState(wid,plan.repository,pr,repo.id).catch(()=>null);
            if(state!=='open')throw new Error('Automatic cleanup requires an open PR and GitHub Pull requests read access. Check permissions or disable cleanup.');
          }
          const app=plan.app.slice(0,20)+'-pr'+pr+'-'+randomBytes(4).toString('hex');
          const domain=app+'.deploy.dimarak.com';
          const all=listPlans(wid);
          const used=new Set(all.flatMap(p=>p.plan.environments.map(e=>e.hostPort)));
          let hostPort=20000;
          while(used.has(hostPort))hostPort++;
          const preview=normalizeWebPlan({...plan,app,environments:[{name:'production',domain,hostPort,branch:sha,homepageCheck:true}]});
          const id=randomUUID(),date=timestamp();
          await verifyTarget({id},preview,preview.environments[0]);
          validateRoutes(preview,id,workspace);
          if(listPlans(wid).some(p=>p.plan.environments.some(e=>e.hostPort===hostPort)))throw new Error('Port was just reserved. Retry.');
          db.exec('BEGIN IMMEDIATE');
          try{
            db.prepare('INSERT INTO plans(id,workspace_id,config,created_at,updated_at) VALUES(?,?,?,?,?)').run(id,wid,JSON.stringify(preview),date,date);
            const build=policy.read(row.id,environment);
            if(build.root||build.script)policy.save(id,'production',{root:build.root,script:build.script,cpu:0,memory:0,operation:'off',hour:0,minute:0});
            const deployment=agents.queue(wid,id,preview,'deploy','production','',{},{
              installationId:repo.installationId,repositoryId:repo.id,sha,trigger:'PR #'+pr});
            if(expire===true)db.prepare('INSERT INTO preview_expiry VALUES(?,?,?,?)').run(id,repo.id,pr,deployment);
            db.exec('COMMIT');
          }catch(e){db.exec('ROLLBACK');throw e;}
          return json(res,202,{id});
        }
        if(action==='enable'){
          validateDomains(plan,workspace.platformOwner===true,[]);
          await watches.enable(row,target);
        }else if(action==='disable')watches.disable(row.id,environment);
        else if(action!=='status')throw new Error('Unknown release action.');
        return json(res,200,{watch:watches.get(row.id,environment)||null});
      }catch(e){return json(res,400,{error:e.message});}
    }
    const domainMatch = path.match(/^\/api\/plans\/([a-f0-9-]{36})\/domains$/);
    if (domainMatch && req.method==='POST') {
      if (!allows(workspace,domainMatch[1],'domains')) return json(res,403,{error:'Domain access required.'});
      const row=getPlan(workspace.workspaceId,domainMatch[1]);
      if (!row) return json(res,404,{error:'Project not found.'});
      try {
        const {environment,domain,action,version,redirect,rules}=await readBody(req);
        if(limited&&action==='dns')throw Error('Only a workspace administrator may create DNS records.');
        const plan=JSON.parse(row.config), env=plan.environments.find(e=>e.name===environment);
        if(!env) return json(res,400,{error:'Environment not found.'});
        if(action==='preflight'){
          if(version!==row.version)throw Error('Project settings changed. Refresh the project.');
          return json(res,200,{checks:await deploymentDns(env,plan.vps)});
        }
        if(!action) {
          const name=domain??env.domain;
          if(![env.domain,...(env.aliases||[])].includes(name)) throw new Error('Unknown hostname.');
          return json(res,200,await checkDomain(domainInfo({...env,domain:name},plan.vps),plan.vps,true));
        }
        if(version!==row.version) throw new Error('Refresh the project before editing domains.');
        const next=routeChange(plan,environment,action==='dns'?'preview':action,domain,{redirect,rules});
        validateRoutes(next,row.id,workspace);
        if(action!=='remove'){
          const info=domainInfo({...env,domain},plan.vps);
          if(action==='dns')await createRecords(workspace.workspaceId,info);
          const status=await checkDomain(info,plan.vps);
          if(action==='preview'||action==='dns')return json(res,200,{...status,provider:!!providerFor(workspace.workspaceId,info)});
          if(!status.ready)throw new Error('Check that all DNS addresses point to this VPS.');
        }
        if(getPlan(workspace.workspaceId,row.id)?.version!==version || db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND operation IN ('deploy','scale','autoscale','routes','preview-cleanup') AND status IN ('queued','running')").get(row.id))
          throw new Error('Wait for pending changes and refresh the project.');
        validateRoutes(next,row.id,workspace);
        const id=agents.queue(workspace.workspaceId,row.id,next,'routes',environment,'',{version});
        return json(res,202,{id});
      } catch(error){return json(res,400,{error:error.code?'DNS lookup failed. Check your records and retry.':error.message});}
    }
    if(path==='/api/maintenance'&&req.method==='GET'&&membershipRole==='owner'){
      const jobs=db.prepare(`SELECT id,operation,status,result,created_at,
        json_extract(payload,'$.app') app,json_extract(payload,'$.environment.name') environment
        FROM agent_jobs WHERE workspace_id=? AND operation IN ('project-archive','project-unarchive','project-delete')
        ORDER BY created_at DESC LIMIT 20`).all(workspace.workspaceId);
      return json(res,200,{jobs});
    }
    const lifecycleJob=path.match(/^\/api\/maintenance\/([a-f0-9-]{36})$/);
    if(lifecycleJob&&req.method==='GET'&&membershipRole==='owner'){
      const job=db.prepare("SELECT operation,status,result FROM agent_jobs WHERE workspace_id=? AND id=?").get(workspace.workspaceId,lifecycleJob[1]);
      if(job&&maintenance.has(job.operation))return json(res,200,job);
      return json(res,404,{error:'Operation not found.'});
    }
    const jobMatch = path.match(/^\/api\/plans\/([a-f0-9-]{36})\/jobs$/);
    if (jobMatch && ['GET', 'POST'].includes(req.method)) {
      const row = getPlan(workspace.workspaceId, jobMatch[1]);
      if (!row) return json(res, 404, { error: 'Project not found.' });
      if (req.method === 'GET') {
        const jobs = agents.jobs(workspace.workspaceId, row.id,new URL(req.url,origin).searchParams.get('deployment')||'');
        const address = JSON.parse(row.config).vps;
        const agent = agents.list(workspace.workspaceId).find(item=>item.address===address);
        return json(res, 200, { agent: agent ? {lastSeen:agent.lastSeen,pending:agent.pending} : null, jobs: workspace.role === 'owner' ? jobs : jobs.map(job => ({ ...job, result: '' })) });
      }
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only owners may run VPS operations.' });
      try {
        const input = await readBody(req);
        const plan = JSON.parse(row.config);
        if(maintenance.has(input.operation)){
          if(membershipRole!=='owner'||req.headers.origin!==origin||!req.headers['content-type']?.startsWith('application/json'))
            return json(res,403,{error:'Use the workspace owner account in the dashboard.'});
          const agent=agents.list(workspace.workspaceId).find(a=>a.address===plan.vps);
          if(!agent||sync.status(workspace.workspaceId,agent.id).state!=='current')
            throw Error('Wait for an idle, up-to-date agent. Check Sync agents in VPS servers.');
          const id=agents.queue(workspace.workspaceId,row.id,plan,input.operation,input.environment,'',input);
          return json(res,202,{id});
        }
        if(input.operation==='cancel'){
          agents.cancel(workspace.workspaceId,row.id,input.jobId);
          return json(res,202,{accepted:true});
        }
        if(['env-bulk','build-env-bulk'].includes(input.operation)&&input.version!==undefined&&input.version!==row.version)
          throw Error('Project settings changed. Refresh before saving variables.');
        if(input.operation==='autoscale')throw new Error('Use runtime settings for automatic scaling.');
        if(input.operation==='preview-cleanup')throw new Error('Reserved for closed previews.');
        if(input.operation==='routes')throw new Error('Use domain controls.');
        let githubSource;
        if (input.operation === 'deploy' || input.operation === 'scale') {
          const target=plan.environments.find(e=>e.name===input.environment);
          if (!target) throw new Error('Environment not found.');
          validateDomains(plan,workspace.platformOwner===true,[]);
          await verifyTarget(row,plan,target);
        }
        if(input.operation==='build-check'&&!input.selectedCommit)throw Error('Choose a commit first.');
        const linked=projectGit.get(row);
        if(input.selectedCommit&&(!['build-check','deploy'].includes(input.operation)||input.promote||input.rollback||
          input.version!==row.version||input.approval!==plan.app||(!linked&&!github.status(workspace.workspaceId).configured)))
          throw Error('Refresh the project and confirm a GitHub revision.');
        if (['deploy','build-check'].includes(input.operation) && (linked||github.status(workspace.workspaceId).configured)) {
          const revision=linked?await projectGit.inspect(row,input.selectedCommit?input.selectedBranch:plan.environments.find(e=>e.name===input.environment)?.branch):null;
          const repository=revision?.repo|| (await github.repositories(workspace.workspaceId)).find(r => r.fullName.toLowerCase() === plan.repository.toLowerCase());
          if (!repository) throw new Error('Connect and select a repository accessible to the Dimarak GitHub App.');
          githubSource = revision?{...revision.repo,sha:revision.sha,trigger:'Manual'}:{ installationId: repository.installationId, repositoryId: repository.id };
          if(input.selectedCommit){
            if(input.operation==='deploy'&&watches.get(row.id,input.environment))throw Error('Disable automatic deployments before deploying a selected commit.');
            const commits=revision?.commits||await github.commits(workspace.workspaceId,plan.repository,input.selectedBranch);
            if((input.latest&&commits[0]?.sha!==input.selectedCommit)||!commits.some(c=>c.sha===input.selectedCommit))throw Error('Refresh the recent commits and select again.');
            githubSource.sha=input.selectedCommit;
            githubSource.trigger=input.operation==='deploy'?'Manual commit':'Test build';
          }
          if(input.promote){
            const wid=workspace.workspaceId;
            const candidate=promotionCandidates(listPlans(wid),row.id,plan,input.environment,id=>agents.jobs(wid,id)).find(c=>c.id===input.promote);
            if(!candidate||input.rollback||input.approval!==plan.app||input.sha!==candidate.sha||input.version!==row.version)
              throw new Error('Refresh the pipeline and approve a current successful release.');
            if(watches.get(row.id,input.environment))throw new Error('Disable automatic deployments on the destination before promoting.');
            githubSource.sha=candidate.sha;
            githubSource.trigger='Approved from '+candidate.stage+' · '+candidate.app;
          }
          if(input.rollback){
            githubSource.sha=rollbackCommit(agents.jobs(workspace.workspaceId,row.id),input.rollback,plan,input.environment);
            githubSource.trigger='Rollback';
          }
        }
        if((input.promote||input.rollback)&&!githubSource)throw new Error('Connect GitHub before restoring a release.');
        if(pendingRoute(row.id)||getPlan(workspace.workspaceId,row.id)?.version!==row.version)throw new Error('Refresh after routing changes finish.');
        const id = agents.queue(workspace.workspaceId, row.id, plan, input.operation, input.environment, input.email, input, githubSource);
        return json(res, 202, { id });
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (req.method === 'GET' && path === '/api/cli/download') {
      let file;
      try { file = readFileSync(cliPackage); }
      catch { return json(res, 503, { error: 'The CLI package is not available yet.' }); }
      res.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Disposition': `attachment; filename="${packageName}"`, 'Cache-Control': 'no-store' });
      return res.end(file);
    }
    const match = path.match(/^\/api\/plans\/([a-f0-9-]{36})(\/export)?$/);
    if (match && req.method === 'GET') {
      const row = getPlan(workspace.workspaceId, match[1]);
      if (!row) return json(res, 404, { error: 'Project plan not found.' });
      const project = rowView(row);
      if (match[2]) {
        res.setHeader('Content-Disposition', `attachment; filename="${project.plan.app}.dimarak-vps.json"`);
        return json(res, 200, exportWebPlan(project.id, project.plan));
      }
      return json(res, 200, { ...project, dns: dnsRecords(project.plan).filter(row=>!row.domain.endsWith('.internal.invalid')) });
    }
    if (match && !match[2] && req.method === 'DELETE') {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only workspace owners may delete deployment plans.' });
      if (!getPlan(workspace.workspaceId, match[1])) return json(res, 404, { error: 'Project plan not found.' });
      let input;
      try { input = await readBody(req); } catch (error) { return json(res, 400, { error: error.message }); }
      if(db.prepare("SELECT 1 FROM agent_jobs WHERE plan_id=? AND status IN ('queued','running')").get(match[1]))
        return json(res,409,{error:'Wait for pending project operations before removing this plan.'});
      if(JSON.parse(getPlan(workspace.workspaceId,match[1]).config).environments.some(e=>e.archived))
        return json(res,409,{error:'Restore or delete archived environments before removing the plan.'});
      if(pendingRoute(match[1]))return json(res,409,{error:'Wait for routing to finish.'});
      const changed = db.prepare('DELETE FROM plans WHERE workspace_id=? AND id=? AND version=?').run(workspace.workspaceId, match[1], Number(input.version));
      if (!changed.changes) return json(res, 409, { error: 'This plan changed. Refresh and try again.' });
      return json(res, 200, { deleted: true });
    }
    if ((req.method === 'POST' && path === '/api/plans') || (req.method === 'PATCH' && match && !match[2])) {
      if (workspace.role !== 'owner') return json(res, 403, { error: 'Only workspace owners may edit deployment plans.' });
      let input, plan;
      try {
        input = await readBody(req);
        plan = normalizeWebPlan(input.plan);
        if(match){
          if(pendingRoute(match[1]))throw new Error('Wait for routing to finish.');
          const old=getPlan(workspace.workspaceId,match[1]);
          if(old){
            const saved=JSON.parse(old.config);
            if(saved.environments.some(e=>e.archived))throw Error('Restore archived environments before editing the project.');
            for(const prev of saved.environments){
              if(!prev.routed&&!prev.aliases?.length)continue;
              const env=plan.environments.find(e=>e.name===prev.name);
              if(!env||env.domain!==prev.domain||plan.app!==saved.app||plan.vps!==saved.vps||plan.repository!==saved.repository)
                throw new Error('Manage live hostnames in Domains. Keep the same VPS, repository and project name.');
              env.aliases=prev.aliases;
              env.redirect=prev.redirect;env.rules=prev.rules;
              env.routed=true;
            }
          }
        }
        if(req.method==='POST'&&input.discoveryId&&listPlans(workspace.workspaceId).some(p=>p.plan.app===plan.app&&p.plan.vps===plan.vps))
          return json(res,409,{error:'This project is already in the workspace.'});
        validateRoutes(plan,match?.[1]||'',workspace);
      }
      catch (error) { return json(res, 400, { error: error.message }); }
      if (req.method === 'POST') {
        if (input.discoveryId) {
          if (typeof input.discoveryId !== 'string' || !/^[a-f0-9-]{36}$/.test(input.discoveryId))
            return json(res, 400, { error: 'Invalid discovery ID.' });
          const discovery = agents.discovery(workspace.workspaceId, input.discoveryId);
          let candidates = [];
          try { if (discovery?.status === 'succeeded') candidates = discoveredPlans(discovery.result, discovery.address); } catch {}
          if (!candidates.some(p => p.app === plan.app && p.repository === plan.repository && p.vps === plan.vps &&
            p.appPort===plan.appPort && p.environments.length===plan.environments.length &&
            p.environments.every(e=>plan.environments.some(v=>v.name===e.name && v.domain===e.domain && v.hostPort===e.hostPort))))
            return json(res, 400, { error: 'Select a project from a successful server scan.' });
          if (listPlans(workspace.workspaceId).some(p => p.plan.app === plan.app && p.plan.vps === plan.vps))
            return json(res, 409, { error: 'This project is already in the workspace.' });
        }
        const id = randomUUID(), date = timestamp();
        db.prepare('INSERT INTO plans(id,workspace_id,config,created_at,updated_at) VALUES(?,?,?,?,?)').run(id, workspace.workspaceId, JSON.stringify(plan), date, date);
        return json(res, 201, rowView(getPlan(workspace.workspaceId, id)));
      }
      if (!getPlan(workspace.workspaceId, match[1])) return json(res, 404, { error: 'Project plan not found.' });
      const changed = db.prepare('UPDATE plans SET config=?,updated_at=?,version=version+1 WHERE workspace_id=? AND id=? AND version=?').run(JSON.stringify(plan), timestamp(), workspace.workspaceId, match[1], Number(input.version));
      if (!changed.changes) return json(res, 409, { error: 'This plan changed. Refresh and try again.' });
      db.prepare('DELETE FROM runtime_policy WHERE plan=? AND env NOT IN (SELECT value FROM json_each(?))').run(match[1],JSON.stringify(plan.environments.map(e=>e.name)));
      db.prepare("DELETE FROM project_sources WHERE plan=? AND lower(json_extract(source,'$.repository'))<>lower(?)").run(match[1],plan.repository);
      db.prepare('DELETE FROM watches WHERE plan=?').run(match[1]);
      db.prepare("DELETE FROM agent_jobs WHERE plan_id=? AND operation='autoscale' AND status='queued'").run(match[1]);
      db.prepare("UPDATE runtime_policy SET settings=json_set(settings,'$.autoscale',json('false')) WHERE plan=?").run(match[1]);
      return json(res, 200, rowView(getPlan(workspace.workspaceId, match[1])));
    }
    return json(res, 404, { error: 'Not found.' });
  } catch (error) {
    console.error(error.name, error.message);
    if (!res.headersSent) json(res, 503, { error: 'VPS Launchpad is temporarily unavailable.' });
    else res.end();
  }
});
server.listen(port, host, () => console.log(`VPS Launchpad at http://${host}:${server.address().port}`));
function stop() { clearInterval(stackTimer); clearInterval(capacityTimer); clearInterval(watchTimer); clearInterval(schedule);clearInterval(healthTimer); server.close(() => { db.close(); process.exit(0); }); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
