import {finishRestore} from './host-care.mjs';
import {availableCandidates,choosePort,commitPort} from './auto-port.mjs';
import {maintenance,guardLifecycle,finishLifecycle} from './lifecycle.mjs';
import {isIPv4} from "node:net";
import { randomBytes, randomUUID, createHash, timingSafeEqual, createCipheriv, createDecipheriv } from 'node:crypto';
import { teamFiles } from '../cli/deploy.mjs';
import { jobSigner } from './job-signing.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');
const now = () => new Date().toISOString();
const matches = (value, digest) => {
  if (!value || !digest) return false;
  return timingSafeEqual(Buffer.from(hash(value)), Buffer.from(digest));
};
function environmentSummary(success,result){
  if(!success)return 'Could not verify settings. Check the agent version, project ownership and file integrity.';
  try{
    const data=JSON.parse(result);
    const valid=k=>typeof k==='string'&&/^[A-Za-z_][A-Za-z0-9_]*$/.test(k);
    if(!Number.isInteger(data.replicas)||data.replicas<0||
      !(data.build===null||Array.isArray(data.build)&&data.build.every(valid))||
      !(data.runtime===null||typeof data.runtime==='object'&&!Array.isArray(data.runtime)&&
        Object.entries(data.runtime).every(([k,v])=>valid(k)&&['matched','changed','offline','missing'].includes(v))))throw Error();
    const empty={},revision={},history={};
    for(const file of ['app.env','build.env']){
      const names=new Set(file==='app.env'?Object.keys(data.runtime??{}):data.build??[]);
      const missing=data.empty[file],stamp=data.revision[file];
      if(!Array.isArray(missing)||!missing.every(k=>names.has(k))||
        typeof stamp!=='string'||!/^(absent|\d+:\d+:\d+:\d+)$/.test(stamp)) throw Error();
      const versions=data.history?.[file]??[];
      if(!Array.isArray(versions)||versions.length>10)throw Error();
      history[file]=versions.map(({id,count})=>{
        if(typeof id!=='string'||!/^\d{19}$/.test(id)||!Number.isSafeInteger(count)||count<0)throw Error();
        return {id,count};
      });
      empty[file]=missing;
      revision[file]=stamp;
    }
    return JSON.stringify({replicas:data.replicas,runtime:data.runtime,build:data.build,empty,revision,history});
  }catch{return 'Invalid environment check response. Update the agent and try again.';}
}
export function agentControl(db, serviceSecret) {
  const signer = jobSigner(serviceSecret);
  const key = createHash('sha256').update('dimarak-vps-job-v1:' + serviceSecret).digest();
  function seal(value) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
  }
  function unseal(value) {
    const data = Buffer.from(value, 'base64'), cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, address TEXT NOT NULL,
      enroll_hash TEXT, enroll_expires INTEGER, auth_hash TEXT, last_seen TEXT,
      UNIQUE(workspace_id,address)
    );
    CREATE TABLE IF NOT EXISTS stack_links(
      id TEXT PRIMARY KEY, agent TEXT NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
      name TEXT NOT NULL, release TEXT NOT NULL, linked TEXT NOT NULL, UNIQUE(agent,name)
    );
    CREATE TABLE IF NOT EXISTS samples(agent TEXT, tick INTEGER, data TEXT, PRIMARY KEY(agent,tick), FOREIGN KEY(agent) REFERENCES agents(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS agent_jobs (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, agent_id TEXT NOT NULL,
      plan_id TEXT NOT NULL, operation TEXT NOT NULL, payload TEXT NOT NULL,
      status TEXT NOT NULL, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT,
      result TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS deployment_notifications (
      job TEXT PRIMARY KEY, retry INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS agent_jobs_queue ON agent_jobs(agent_id,status,created_at);
  `);
  function sample(agent,input){
    if(!input)return;
    const data={};
    for(const key of ['cpu','memory','disk','memoryGiB','diskGiB','uptime','rx','tx']){
      const n=input[key];
      if(!Number.isFinite(n)||n<0||n>(['cpu','memory','disk'].includes(key)?100:1e16))return;
      data[key]=n;
    }
    const tick=Math.floor(Date.now()/15000)*15000;
    db.prepare('INSERT OR REPLACE INTO samples VALUES(?,?,?)').run(agent.id,tick,JSON.stringify(data));
    db.prepare('DELETE FROM samples WHERE agent=? AND tick<?').run(agent.id,tick-7*86400000);
  }
  function metrics(workspace,id,hours){
    if(![1,24,168].includes(hours)||!db.prepare("SELECT 1 FROM agents WHERE id=? AND workspace_id=?").get(id,workspace))
      throw new Error('Unknown server or time range.');
    const step=hours===1?60000:hours===24?600000:3600000;
    const rows=db.prepare(`SELECT max(tick) tick,count(*) n,
      avg(json_extract(data,'$.cpu')) cpu,avg(json_extract(data,'$.memory')) memory,avg(json_extract(data,'$.disk')) disk,
      avg(json_extract(data,'$.rx')) rx,avg(json_extract(data,'$.tx')) tx,
      max(json_extract(data,'$.cpu')) peakCpu,max(json_extract(data,'$.memory')) peakMemory,max(json_extract(data,'$.disk')) peakDisk,
      max(json_extract(data,'$.memoryGiB')) memoryGiB,max(json_extract(data,'$.diskGiB')) diskGiB,
      min(json_extract(data,'$.uptime')) uptime
      FROM samples WHERE agent=? AND tick>=? GROUP BY CAST(tick/? AS INTEGER) ORDER BY 1`).all(id,Date.now()-hours*3600000,step);
    return {samples:rows,step};
  }
  const connectionResults=new Map();
  function databaseRead(workspace,agentId,session,input){
    const {container,instance,action,query,prefix='',cursor='0'}=input;
    const agent=db.prepare('SELECT last_seen FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NOT NULL').get(workspace,agentId);
    if(!agent?.last_seen||Date.now()-Date.parse(agent.last_seen)>120000)throw Error('Server is offline.');
    if(db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running')").get(agentId))
      throw Error('Server busy. Wait for the current operation to finish.');
    const state=stackState(workspace,agentId);
    if(!state.checked||Date.now()-Date.parse(state.checked)>300000)throw Error('Scan the VPS again before browsing.');
    const rows=container?state.host?.projectDatabases?.filter(d=>d.id===container):state.host?.databases?.filter(d=>d.name===instance);
    if(rows?.length!==1||rows[0].state!=='running'||!!container===!!instance)throw Error('Select one verified running database.');
    const {id,app,repository,environment,engine,volume}=rows[0];
    let data;
    if(action==='test-connection'||action==='connection'&&input.confirm===true)data={action};
    else if(action==='details')data={action};
    else if(engine==='postgres'&&action==='tables')data={action};
    else if(engine==='postgres'&&action==='select'&&typeof query==='string'&&query.length<=1024&&/^\s*select\s/i.test(query)&&!/[\\\0]|;\s*\S/.test(query))data={action,query};
    else if(engine==='redis'&&action==='scan'&&typeof prefix==='string'&&/^[A-Za-z0-9:_.@/-]{0,100}$/.test(prefix)&&typeof cursor==='string'&&/^\d{1,20}$/.test(cursor))data={action,prefix,cursor};
    else throw Error('Choose a supported read-only query or Redis prefix.');
    const payload={session,engine,...(action==='connection'?{transient:true}:{}),...(container?{id,app,repository,environment,volume}:{instance}),sealedValue:seal(JSON.stringify(data))};
    const job=randomUUID();
    db.prepare("INSERT INTO agent_jobs(id,workspace_id,agent_id,plan_id,operation,payload,status,created_at) VALUES(?,?,?,'db-reader','database-read',?,'queued',?)")
      .run(job,workspace,agentId,JSON.stringify(payload),now());
    return job;
  }
  function databaseResult(workspace,agentId,session,id){
    const row=db.prepare("SELECT result,status FROM agent_jobs WHERE id=? AND workspace_id=? AND agent_id=? AND operation='database-read' AND json_extract(payload,'$.session')=? AND created_at>?")
      .get(id,workspace,agentId,session,new Date(Date.now()-120000).toISOString());
    if(!row)throw Error('Read expired. Refresh and try again.');
    if(['queued','running'].includes(row.status))return {status:row.status};
    db.prepare("DELETE FROM agent_jobs WHERE id=? AND operation='database-read'").run(id);
    if(row.status!=='succeeded')throw Error('Read failed. Check the database, supported syntax and scan freshness.');
    const sealed=connectionResults.get(id)??row.result;
    connectionResults.delete(id);
    if(!sealed)throw Error('Connection details expired. Request again.');
    return {status:row.status,data:JSON.parse(unseal(sealed))};
  }
  function consoleJob(workspace,agentId,session,{container,command,diagnostic}){
    const agent=db.prepare('SELECT last_seen FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NOT NULL').get(workspace,agentId);
    if(!agent?.last_seen||Date.now()-Date.parse(agent.last_seen)>120000)throw new Error('Server is offline.');
    if(db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running')").get(agentId))
      throw new Error('Server busy. Retry after the current operation.');
    const payload={session};
    if(diagnostic){
      if(!['uptime','disk','memory','containers','failed'].includes(diagnostic))throw new Error('Unknown diagnostic.');
      payload.diagnostic=diagnostic;
    }else{
      if(typeof command!=='string'||!command.trim()||command.includes('\0')||Buffer.byteLength(command)>4096||
        !stackState(workspace,agentId).services?.some(s=>s.id===container&&s.managed&&s.state==='running'))
        throw new Error('Select a running managed app and enter a command under 4 KB.');
      payload.container=container;
      payload.sealedValue=seal(command);
    }
    const id=randomUUID();
    db.prepare("INSERT INTO agent_jobs(id,workspace_id,agent_id,plan_id,operation,payload,status,created_at) VALUES(?,?,?,'console','console-run',?,'queued',?)")
      .run(id,workspace,agentId,JSON.stringify(payload),now());
    return id;
  }
  function consoleResult(workspace,agentId,session,id){
    const row=db.prepare("SELECT result,status FROM agent_jobs WHERE id=? AND workspace_id=? AND agent_id=? AND operation='console-run' AND json_extract(payload,'$.session')=? AND created_at>?")
      .get(id,workspace,agentId,session,new Date(Date.now()-120000).toISOString());
    if(!row)throw new Error('Session expired. Check the app before rerunning commands.');
    return {status:row.status,output:row.result?unseal(row.result):''};
  }
  function stackState(workspace, agentId) {
    const history = db.prepare("SELECT operation,status,created_at,result,json_extract(payload,'$.instance') AS instance FROM agent_jobs WHERE workspace_id=? AND agent_id=? AND plan_id='stacks' ORDER BY created_at DESC,rowid DESC LIMIT 8").all(workspace,agentId);
    const last = db.prepare("SELECT result,finished_at FROM agent_jobs WHERE workspace_id=? AND agent_id=? AND plan_id='stacks' AND status='succeeded' ORDER BY finished_at DESC LIMIT 1").get(workspace,agentId);
    let stacks = [], services, truncated=false, host;
    if (last) {
      try {
        const report=JSON.parse(last.result);
        const data=report.stacks??report;
        truncated=report.truncated===true;
        const names=v=>Array.isArray(v)?v.filter(s=>typeof s==='string').slice(0,50):[];
        const databases=Array.isArray(report.databases)?report.databases.filter(d=>d&&
          typeof d.name==='string'&&/^[a-z][a-z0-9-]{0,23}$/.test(d.name)&&['postgres','mysql','redis','mongo'].includes(d.engine)&&
          Number.isInteger(d.port)&&d.port>=1024&&d.port<=65535&&typeof d.state==='string')
          .slice(0,80).map(({name,engine,port,state,endpoint:e})=>({name,engine,port,state,
            ...(e&&typeof e.hostname==='string'&&Number.isInteger(e.port)&&Array.isArray(e.sources)&&e.sources.every(s=>typeof s==='string'&&isIPv4(s))?
              {endpoint:{hostname:e.hostname,port:e.port,sources:e.sources,active:e.active===true,expires:Number(e.expires)}}:{})})):undefined;
        const projectDatabases=Array.isArray(report.projectDatabases)?report.projectDatabases.filter(d=>
          d&&typeof d.id==='string'&&/^[a-f0-9]{64}$/.test(d.id)&&typeof d.app==='string'&&/^[a-z0-9][a-z0-9-]{0,39}$/.test(d.app)&&
          typeof d.repository==='string'&&/^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,100}$/i.test(d.repository)&&
          ['production','development'].includes(d.environment)&&['postgres','redis'].includes(d.engine)&&
          d.volume===d.app+'-'+d.environment+(d.engine==='redis'?'_redisdata':'_pgdata')&&
          ['running','exited','created','dead','restarting','paused','removing'].includes(d.state)&&
          ['healthy','unhealthy','starting','unknown'].includes(d.health))
          .map(({id,app,repository,environment,engine,state,health,volume,sizeKiB,endpoint:e})=>({id,app,repository,environment,engine,state,health,volume,
            ...(e&&typeof e.hostname==='string'&&Number.isInteger(e.port)&&Array.isArray(e.sources)&&e.sources.every(s=>typeof s==='string'&&isIPv4(s))?
              {endpoint:{hostname:e.hostname,port:e.port,sources:e.sources,active:e.active===true,expires:Number(e.expires)}}:{}),sizeKiB:Number.isSafeInteger(sizeKiB)&&sizeKiB>=0?sizeKiB:undefined})):undefined;
        const maintenance=report.maintenance;
        const grants=Array.isArray(maintenance?.grants)?maintenance.grants.filter(g=>g&&typeof g.id==='string'&&/^[a-f0-9]{16}$/.test(g.id)&&
          ['rule','key'].includes(g.kind)&&isIPv4(g.source)&&typeof g.label==='string')
          .slice(0,40).map(({id,kind,source,label})=>({id,kind,source,label:label.slice(0,64)})):undefined;
        host={projectDatabases,ageAvailable:report.ageAvailable===true,databaseScanFailed:report.databaseScanFailed===true,grants,updates:Number.isInteger(maintenance?.updates)?maintenance.updates:undefined,
          security:Number.isInteger(maintenance?.security)?maintenance.security:undefined,databases,volumes:names(report.volumes),backups:names(report.backups),reboot:report.reboot,
          firewall:['Active','Inactive'].includes(report.firewall)?report.firewall:'Unknown'};
        if(Array.isArray(report.services)&&!report.unavailable)
          services=report.services.filter(s=>s&&['System','Docker'].includes(s.kind)&&typeof s.name==='string'&&typeof s.state==='string')
            .map(({kind,name,state,id,group,detail,ports,managed,revision})=>({
              kind,name,state,id,group,detail,ports,revision:/^[a-f0-9]{40}$/.test(revision)?revision:undefined,managed:kind==='Docker'&&managed===true&&/^[a-f0-9]{64}$/.test(id)
            }));
        if (Array.isArray(data)) stacks = data.filter(s=>s && /^[a-z][a-z0-9-]{0,40}$/.test(s.name)
          && /^release\.[a-zA-Z0-9_-]+$/.test(s.release) && Array.isArray(s.services))
          .map(s=>({name:String(s.name),release:String(s.release),services:s.services.slice(0,80)
            .filter(v=>v && typeof v.name==='string' && typeof v.state==='string' && typeof v.health==='string')
            .map(({name,state,health,eligible,container,repository,branch,sha,rollback,suggestion})=>({name,state,health,
              ...(eligible===true&&/^[a-f0-9]{64}$/.test(container)?{eligible,container,repository,branch,sha,rollback,suggestion}:{})}))}));
      } catch { /* No usable snapshot. */ }
    }
    const samples=db.prepare('SELECT tick,data FROM samples WHERE agent=? ORDER BY tick DESC LIMIT 60').all(agentId)
      .reverse().map(s=>({tick:s.tick,...JSON.parse(s.data)}));
    return {stacks, services, samples, host, truncated, checked:last?.finished_at, history:history.map(({result,...job})=>({
      ...job,error:['failed','unknown'].includes(job.status)?result.slice(0,250):''
    }))};
  }
  function stackJob(workspace,agentId,{operation,name,release,container,template,instance,port,credential,recipient,kind,source,publicKey,remove,hostname,sources,confirm},revision) {
    const agent = db.prepare("SELECT * FROM agents WHERE id=? AND workspace_id=? AND auth_hash IS NOT NULL").get(agentId,workspace);
    if (!agent || !agent.last_seen || Date.now()-Date.parse(agent.last_seen)>120000)
      throw new Error('Connect the VPS and wait for it to come online.');
    if (!(revision && operation==='stack-release') && !['access-change','stack-status','stack-redeploy','project-db-start','project-db-stop','project-db-restart','project-db-backup','project-db-publish','project-db-unpublish','service-start','service-stop','service-restart','database-start','database-restart','database-stop','database-backup','database-publish','database-unpublish','database-rotate','template-install'].includes(operation)) throw new Error('Unsupported operation.');
    const state = stackState(workspace,agentId);
    if (state.history.some(j=>['queued','running'].includes(j.status))) throw new Error('A stack job is already in progress.');
    if (['stack-release','stack-redeploy'].includes(operation) && !state.stacks.some(s=>s.name===name && s.release===release))
      throw new Error('Refresh the server before selecting a release.');
    const service=operation.startsWith('service-');
    if(service&&!state.services?.some(s=>s.managed&&s.id===container&&
        (operation==='service-start'?['exited','created'].includes(s.state):s.state==='running')))
      throw new Error('Refresh the inventory and select a managed app container.');
    const installing=operation==='template-install';
    if(installing&&(!['wordpress','postgres','mysql','redis','mongo','n8n','directus','pocketbase','supabase'].includes(template)||
      typeof instance!=='string'||!/^[a-z][a-z0-9-]{0,23}$/.test(instance)||
      !Number.isInteger(port)||port<1024||port>65535))
      throw new Error('Enter a valid template, lowercase instance name and port between 1024 and 65535.');
    const projectAction=operation.startsWith('project-db-');
    let target;
    if(projectAction){
      const matches=state.host?.projectDatabases?.filter(d=>d.id===container)??[];
      if(matches.length!==1||!state.checked||Date.now()-Date.parse(state.checked)>300000)
        throw new Error('Scan the VPS to verify this project database.');
      const d=matches[0];
      if(operation!=='project-db-unpublish'&&(operation==='project-db-start'?!['exited','created'].includes(d.state):d.state!=='running'))
        throw new Error('Refresh the database state before continuing.');
      if(operation==='project-db-backup'&&!state.host.ageAvailable)throw new Error('Install age on the VPS before backing up.');
      const {id,app,repository,environment,engine,volume}=d;
      target={id,app,repository,environment,engine,volume,...(operation==='project-db-backup'?{recipient}:{})};
    }
    const dbAction=operation.startsWith('database-');
    if(dbAction&&!state.host?.databases?.some(d=>d.name===instance&&
      (operation==='database-unpublish'||(operation==='database-start'?['exited','created'].includes(d.state):d.state==='running'))))
      throw new Error('Scan the VPS and select an eligible managed database.');
    if(['database-publish','database-unpublish','database-rotate','project-db-publish','project-db-unpublish'].includes(operation)){
      const expected=projectAction?[target.app,target.environment,target.engine].join('-'):instance;
      if(confirm!==expected||!expected)throw Error('Type the service name to confirm.');
      target=projectAction?{...target,confirm}:{instance,confirm};
      if(operation.endsWith('-publish')){
        if(!Number.isInteger(port)||port<10000||port>65535||[11211,27017].includes(port)||
          state.host.databases?.some(d=>d.port===port||d.endpoint?.port===port||!projectAction&&d.name===instance&&d.endpoint)||
          state.host.projectDatabases?.some(d=>d.endpoint&&(d.endpoint.port===port||projectAction&&d.id===container)))
          throw Error('Choose an unused port. Disable existing external access first.');
        if(typeof hostname!=='string'||hostname.length>253||!hostname.includes('.')||
          !hostname.split('.').every(v=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v)))throw Error('Use the VPS IPv4 address or a DNS hostname.');
        if(!Array.isArray(sources)||!sources.length||sources.length>8||!sources.every(s=>typeof s==='string'&&isIPv4(s)&&
          !/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(s)&&Number(s.split('.')[0])<224))
          throw Error('Allow one to eight public client IPv4 addresses.');
        Object.assign(target,{port,sources,hostname});
      }
      if(operation==='database-rotate'){
        if(typeof credential!=='string'||!/^[a-f0-9]{64}$/.test(credential))throw Error('Generate a new password first.');
        target.sealedValue=seal(credential);
      }
    }
    if((operation==='database-backup'||operation==='project-db-backup')&&(typeof recipient!=='string'||!/^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(recipient)))
      throw new Error('Enter a public age recipient.');
    if(installing&&state.host?.databases?.some(d=>d.port===port||d.name===instance))
      throw new Error('Choose an unused instance name and port.');
    let grant;
    if(operation==='access-change'){
      if(!state.host?.grants)throw new Error('Scan with the current VPS agent first.');
      if(remove){
        if(typeof remove!=='string'||!state.host.grants.some(g=>g.id===remove))throw new Error('Select a managed grant.');
        grant={remove};
      }else{
        if(typeof source!=='string'||!isIPv4(source)||/^(0|127|169\.254)\./.test(source)||Number(source.split('.')[0])>=224)
          throw new Error('Enter a single unicast IPv4 address.');
        if(kind==='key'){
          if(typeof publicKey!=='string'||!/^ssh-ed25519 [a-zA-Z0-9+/]{68}$/.test(publicKey)||
            !Buffer.from(publicKey.slice(12),'base64').subarray(0,19).equals(Buffer.from('0000000b7373682d6564323535313900000020','hex')))
            throw new Error('Paste a valid Ed25519 public key.');
          grant={kind,source,publicKey};
        }else{
          if(kind!=='rule'||state.host.firewall!=='Active'||!Number.isInteger(port)||port<1024||port>65535||[2375,2376,3306,5432,6379,11211,27017].includes(port))
            throw new Error('Choose an unreserved application port on an active UFW firewall.');
          grant={kind,source,port};
        }
      }
    }
    const id=randomUUID(), payload=target?target:grant?grant:dbAction?{instance,...(operation==='database-backup'?{recipient}:{})}:installing?{template,instance,port}:service?{container}:operation==='stack-status'?{}:{name,release};
    if(operation==='stack-release')Object.assign(payload,revision);
    if(installing&&credential!==undefined){
      if(!['postgres','mysql','redis','mongo'].includes(template)||typeof credential!=='string'||!/^[a-f0-9]{64}$/.test(credential))
        throw new Error('Invalid generated database credential.');
      payload.sealedValue=seal(credential);
    }
    db.prepare("INSERT INTO agent_jobs(id,workspace_id,agent_id,plan_id,operation,payload,status,created_at) VALUES(?,?,?,'stacks',?,?,'queued',?)")
      .run(id,workspace,agentId,operation,JSON.stringify(payload),now());
    return id;
  }
  function list(workspace, details=false) {
    return db.prepare('SELECT id,address,last_seen,enroll_expires FROM agents WHERE workspace_id=? ORDER BY address').all(workspace)
      .map(a => ({ id: a.id, address: a.address, lastSeen: a.last_seen, pending: !a.last_seen && a.enroll_expires > Date.now(),
        ...(details ? {...stackState(workspace,a.id),links:db.prepare('SELECT * FROM stack_links WHERE agent=?').all(a.id)} : {}) }));
  }
  function enroll(workspace, address, automatic=false) {
    const existing = db.prepare('SELECT * FROM agents WHERE workspace_id=? AND address=?').get(workspace, address);
    if (existing) throw new Error('This VPS already has a registration. Revoke it before enrolling again.');
    const id = randomUUID(), enrollment = token();
    db.prepare('INSERT INTO agents(id,workspace_id,address,enroll_hash,enroll_expires) VALUES(?,?,?,?,?)')
      .run(id, workspace, address, hash(enrollment), Date.now() + (automatic ? 120 : 1800) * 1000);
    return { id, enrollment, expiresIn: automatic ? 120 : 1800 };
  }
  function installation(workspace,id,abort=false) {
    if(abort)db.prepare('DELETE FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NULL').run(workspace,id);
    return db.prepare('SELECT last_seen FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NOT NULL').get(workspace,id);
  }
  function redeem(enrollment, automatic=false) {
    if (typeof enrollment !== 'string' || enrollment.length > 100) return null;
    const a = db.prepare('SELECT * FROM agents WHERE enroll_hash=? AND enroll_expires>?').get(hash(enrollment), Date.now());
    if (!a || !matches(enrollment, a.enroll_hash)) return null;
    const credential = token();
    const changed = db.prepare('UPDATE agents SET auth_hash=?,enroll_hash=NULL,enroll_expires=NULL,last_seen=? WHERE id=? AND enroll_hash=?')
      .run(hash(credential), automatic ? null : now(), a.id, a.enroll_hash);
    if (!changed.changes) return null;
    return { id: a.id, credential, signingPublicKey: signer.publicKey, scripts: {
      deploy: teamFiles['deploy-remote.sh'], manage: teamFiles['manage-remote.sh'], backup: teamFiles['team-backup.py']
    } };
  }
  function authenticate(id, credential) {
    if (typeof id !== 'string' || typeof credential !== 'string' || credential.length > 100) return null;
    const a = db.prepare('SELECT * FROM agents WHERE id=?').get(id);
    if (!a || !matches(credential, a.auth_hash)) return null;
    db.prepare('UPDATE agents SET last_seen=? WHERE id=?').run(now(), id);
    return a;
  }
  function poll(agent) {
    db.prepare("DELETE FROM agent_jobs WHERE agent_id=? AND operation IN ('console-run','database-read') AND (created_at<? OR (status='queued' AND created_at<?))").run(agent.id,new Date(Date.now()-120000).toISOString(),new Date(Date.now()-30000).toISOString());
    // An interrupted execution is never automatically retried.
    db.prepare("UPDATE agent_jobs SET status='unknown',finished_at=?,result='Agent stopped reporting during execution. Inspect the VPS before retrying.' WHERE agent_id=? AND status='running' AND started_at<?")
      .run(now(), agent.id, new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString());
    db.prepare("DELETE FROM agent_jobs WHERE agent_id=? AND operation='autoscale' AND status='succeeded' AND result LIKE 'Stable%' AND finished_at<?")
      .run(agent.id,new Date(Date.now()-86400000).toISOString());
    const running = db.prepare("SELECT id FROM agent_jobs WHERE agent_id=? AND status='running' LIMIT 1").get(agent.id);
    if (running) return null;
    const job = db.prepare("SELECT * FROM agent_jobs WHERE agent_id=? AND status='queued' ORDER BY created_at,id LIMIT 1").get(agent.id);
    if (!job) return null;
    const changed = db.prepare("UPDATE agent_jobs SET status='running',started_at=? WHERE id=? AND status='queued'").run(now(), job.id);
    if (!changed.changes) return null;
    const payload = JSON.parse(job.payload);
    if (payload.sealedValue) { payload.value = unseal(payload.sealedValue); delete payload.sealedValue; }
    return { id: job.id, operation: job.operation, payload };
  }
  function finish(agent,id,success,result){
    db.exec('BEGIN IMMEDIATE');
    try{
      const accepted=complete(agent,id,success,result);
      if(accepted)db.prepare(`INSERT OR IGNORE INTO deployment_notifications(job)
        SELECT id FROM agent_jobs WHERE id=? AND operation='deploy' AND status IN ('succeeded','failed')`).run(id);
      db.exec('COMMIT');
      return accepted;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function complete(agent, id, success, result) {
    const row = db.prepare("SELECT payload,operation,plan_id,workspace_id FROM agent_jobs WHERE id=? AND agent_id=? AND status='running'").get(id, agent.id);
    if (!row) return false;
    const payload = JSON.parse(row.payload);
    delete payload.sealedValue;
    const transient=row.operation==='database-read'&&payload.transient===true;
    if(transient&&success===true){
      connectionResults.set(id,seal(String(result??'').slice(0,20000)));
      setTimeout(()=>connectionResults.delete(id),45000).unref();
    }
    const output = transient?'':['console-run','database-read'].includes(row.operation)?seal(String(result??'').slice(0,20000)):row.operation==='env-check'?environmentSummary(success,result):['env-set','env-bulk','build-env-set','build-env-bulk','env-replace','build-env-replace','env-copy','env-restore'].includes(row.operation) ? (success === true ? 'Environment saved. Redeploy to apply it.' : 'Could not save the variable.') : String(result ?? '').slice(0, 64000);
    if(row.operation==='deleted-restore'&&success===true)finishRestore(db,row.workspace_id,payload);
    if(row.operation==='deploy'&&payload.previousPort&&success===true)commitPort(db,row,payload);
    if(maintenance.has(row.operation)&&row.operation!=='project-preview'&&success===true)finishLifecycle(db,row,payload);
    if(row.operation==='routes' && success===true){
      const plan=db.prepare('SELECT config FROM plans WHERE id=? AND workspace_id=? AND version=?').get(row.plan_id,row.workspace_id,payload.version);
      if(!plan) throw new Error('Project changed during routing.');
      const config=JSON.parse(plan.config);
      const env=config.environments.find(e=>e.name===payload.environment.name);
      env.domain=payload.environment.domain;
      env.aliases=payload.environment.aliases||[];
      env.routed=true;
      env.redirect=payload.environment.redirect;
      env.rules=payload.environment.rules;
      db.prepare('UPDATE plans SET config=?,version=version+1,updated_at=? WHERE id=?').run(JSON.stringify(config),now(),row.plan_id);
    }
    return Boolean(db.prepare("UPDATE agent_jobs SET status=?,finished_at=?,result=?,payload=? WHERE id=? AND agent_id=? AND status='running'")
      .run(success === true ? 'succeeded' : row.operation==='deploy'&&payload.cancel&&output.startsWith('Cancelled before activation')?'cancelled':'failed', now(), output, JSON.stringify(payload), id, agent.id).changes);
  }
  function cancel(workspace,plan,id){
    const changed=db.prepare(`UPDATE agent_jobs SET
      payload=json_set(payload,'$.cancel',1),
      finished_at=CASE WHEN status='queued' THEN ? END,
      status=CASE WHEN status='queued' THEN 'cancelled' ELSE status END
      WHERE workspace_id=? AND plan_id=? AND operation='deploy' AND id=? AND status IN ('queued','running')`)
      .run(now(),workspace,plan,id);
    if(!changed.changes)throw new Error('This deployment is no longer active.');
  }
  function queue(workspace, planId, plan, operation, environment, email, options = {}, githubSource) {
    if (!maintenance.has(operation)&&!['autoscale','project-start','project-stop','project-restart','preview-cleanup','build-check','env-copy','env-restore','env-replace','build-env-replace','env-check','build-env-set','build-env-bulk','env-bulk','cleanup','routes','deploy','info','logs','doctor','monitor','scale','env-set','backup'].includes(operation)) throw new Error('Unsupported operation.');
    const env = plan.environments.find(e => e.name === environment);
    if (!env) throw new Error('Environment not found.');
    if (email && (email.length > 254 || !/^[a-z0-9][a-z0-9.!_+%-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email))) throw new Error('Enter a valid HTTPS certificate contact email.');
    const agent = db.prepare('SELECT * FROM agents WHERE workspace_id=? AND address=? AND auth_hash IS NOT NULL').get(workspace, plan.vps);
    if (!agent || !agent.last_seen || Date.now() - Date.parse(agent.last_seen) > 120000) throw new Error('Connect the VPS agent and wait for it to come online.');
    const id = randomUUID();
    if (operation === 'deploy' && db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND plan_id=? AND operation='deploy' AND status IN ('queued','running')").get(agent.id, planId)) {
      throw new Error('Deployment already queued or running. Check operation history.');
    }
    const payload = { app: plan.app, repository: plan.repository, appPort: plan.appPort, environment: env, email: email || '' };
    if(maintenance.has(operation)||db.prepare("SELECT 1 FROM sqlite_master WHERE name='plans'").get())
      Object.assign(payload,guardLifecycle(db,workspace,planId,plan,operation,env,options));
    if(operation==='deploy'&&options.handoff===true){
      if(env.internal||env.domain.endsWith('.internal.invalid'))throw Error('A handoff needs a public route.');
      payload.handoff=true;
    }
    // Older helpers reject an empty domain before doing any work.
    if (env.domain === plan.app + '-' + env.name + '.internal.invalid') {
      payload.environment = {...env, internal: true, domain: ''};
    }
    if(operation==='doctor'&&Number.isInteger(options.version)){
      payload.portVersion=options.version;
      payload.candidates=availableCandidates(db,agent,plan);
    }
    if(operation==='deploy'&&options.portCheck!==undefined){
      const next=choosePort(db,agent,planId,plan,env,options);
      payload.previousPort=env.hostPort;
      payload.portVersion=options.version;
      payload.environment={...payload.environment,hostPort:next};
    }
    if(operation==='env-copy'||operation==='env-restore'){
      const {scope,revision,snapshot,keys,sourcePlan,sourceEnvironment,sourceRevision}=options;
      const stamp=s=>typeof s==='string'&&/^(absent|\d+:\d+:\d+:\d+)$/.test(s);
      if(!['app.env','build.env'].includes(scope)||!stamp(revision)||options.confirm!==true)
        throw Error('Verify the destination and confirm the change.');
      Object.assign(payload,{scope,revision});
      if(operation==='env-restore'){
        if(typeof snapshot!=='string'||!/^\d{19}$/.test(snapshot))throw Error('Choose a saved version.');
        payload.snapshot=snapshot;
      }else{
        if(!stamp(sourceRevision)||sourceRevision==='absent'||typeof sourcePlan!=='string'||
          !Array.isArray(keys)||!keys.length||keys.length>100||new Set(keys).size!==keys.length||
          !keys.every(k=>typeof k==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(k)&&!['PORT','NODE_ENV'].includes(k)))
          throw Error('Select up to 100 keys from a verified source.');
        const row=db.prepare('SELECT config FROM plans WHERE workspace_id=? AND id=?').get(workspace,sourcePlan);
        const origin=row&&JSON.parse(row.config);
        const from=origin?.environments.find(e=>e.name===sourceEnvironment);
        if(!from||origin.vps!==plan.vps||(origin.app===plan.app&&from.name===environment))
          throw Error('Choose a different environment on this VPS in your workspace.');
        payload.source={app:origin.app,repository:origin.repository,appPort:origin.appPort,environment:from};
        Object.assign(payload,{sourceRevision,keys});
      }
    }
    if(operation==='logs'&&options.follow===true){
      if(db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running')").get(agent.id))
        throw new Error('Server busy. Try again when current jobs finish.');
      payload.follow=true;
      // Replace only the previous live snapshot. Keep manually requested logs.
      db.prepare("DELETE FROM agent_jobs WHERE agent_id=? AND plan_id=? AND operation='logs' AND json_extract(payload,'$.follow')=1 AND json_extract(payload,'$.environment.name')=? AND status IN ('succeeded','failed')").run(agent.id,planId,environment);
    }
    if(['deploy','build-check'].includes(operation)&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='runtime_policy'").get()){
      const row=db.prepare('SELECT settings FROM runtime_policy WHERE plan=? AND env=?').get(planId,environment);
      if(row){
        const {cpu,memory,root,script,database,cache,network}=JSON.parse(row.settings);
        if(network)payload.network='pad-private-'+hash(workspace).slice(0,16)+'-'+network;
        if(database&&operation==='deploy')payload.database=database;
        if(cache&&operation==='deploy')payload.cache=cache;
        payload.build={root,script};
        payload.limits={cpu,memory};
      }
    }
    if(operation==='routes')payload.version=options.version;
    if (githubSource) {
      const {sha,trigger,...github}=githubSource;
      payload.github=github;
      if(sha){
        if(!/^[a-f0-9]{40}$/.test(sha))throw new Error('Invalid revision.');
        payload.revision=sha;
        payload.trigger=trigger;
        // Older helpers use the branch field directly.
        payload.environment={...payload.environment,branch:sha};
        payload.sourceBranch=options.selectedCommit?options.selectedBranch:env.branch;
      }
    }
    if(operation==='autoscale'){
      const {minimum,maximum,threshold}=options;
      payload.capacity={minimum,maximum,threshold};
      payload.scheduledAt=Math.floor(Date.now()/1000);
    }
    if (operation === 'scale') {
      if (!Number.isInteger(options.count) || options.count < 1 || options.count > 8) throw new Error('Choose 1–8 replicas.');
      payload.count = options.count;
    }
    if (operation === 'backup') {
      if (typeof options.recipient !== 'string' || !/^age1[023456789acdefghjklmnpqrstuvwxyz]{58}$/.test(options.recipient)) {
        throw new Error('Enter a valid public age recipient.');
      }
      payload.recipient = options.recipient;
    }
    if(['env-bulk','build-env-bulk','env-replace','build-env-replace'].includes(operation)){
      if(operation.endsWith('env-replace')){
        if(typeof options.revision!=='string'||! /^(absent|\d+:\d+:\d+:\d+)$/.test(options.revision)||options.confirmReplace!==true)
          throw new Error('Verify the file and confirm replacement first.');
        payload.revision=options.revision;
      }
      const lines=options.lines;
      if(operation==='env-bulk'&&Array.isArray(lines)&&lines.some(pair=>Array.isArray(pair)&&
        ((env.postgres&&pair[0]==='DATABASE_URL')||(env.redis&&pair[0]==='REDIS_URL'))))
        throw Error('Launchpad supplies the connection URL for enabled managed services.');
      if(!Array.isArray(lines)||!lines.length||lines.length>100||Buffer.byteLength(JSON.stringify(lines))>24000)
        throw new Error('Import up to 100 variables and 24 KB at once.');
      const seen=new Set();
      for(const pair of lines){
        if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(pair[0])||
          ['PORT','NODE_ENV'].includes(pair[0])||seen.has(pair[0])||typeof pair[1]!=='string'||pair[1].includes('\0')||Buffer.byteLength(pair[1])>16000)
          throw new Error('Invalid, reserved or duplicate environment variable.');
        seen.add(pair[0]);
      }
      payload.sealedValue=seal(JSON.stringify(lines));
    }
    if (operation === 'env-set'||operation==='build-env-set') {
      if (typeof options.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(options.name) ||
          ['PORT','NODE_ENV'].includes(options.name) || typeof options.value !== 'string' || Buffer.byteLength(options.value) > 16000) {
        throw new Error('Enter a valid variable name and value. PORT and NODE_ENV are managed by Launchpad.');
      }
      payload.name = options.name;
      payload.sealedValue = seal(options.value);
    }
    db.prepare("INSERT INTO agent_jobs(id,workspace_id,agent_id,plan_id,operation,payload,status,created_at) VALUES(?,?,?,?,?,?,'queued',?)")
      .run(id, workspace, agent.id, planId, operation, JSON.stringify(payload), now());
    return id;
  }
  function discover(workspace, agentId) {
    const agent = db.prepare('SELECT * FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NOT NULL').get(workspace, agentId);
    if (!agent || !agent.last_seen || Date.now() - Date.parse(agent.last_seen) > 120000)
      throw new Error('Connect the VPS agent and wait for it to come online.');
    const id = randomUUID();
    db.prepare("INSERT INTO agent_jobs(id,workspace_id,agent_id,plan_id,operation,payload,status,created_at) VALUES(?,?,?,?,'discover','{}','queued',?)")
      .run(id, workspace, agent.id, 'discovery', now());
    return id;
  }
  function discovery(workspace, id) {
    const row = db.prepare("SELECT j.agent_id,j.status,j.result,a.address FROM agent_jobs j JOIN agents a ON a.id=j.agent_id WHERE j.workspace_id=? AND j.id=? AND j.operation='discover'").get(workspace, id);
    return row || null;
  }
  function jobs(workspace, planId, selected='') {
    return db.prepare(`WITH recent AS (
        SELECT id FROM agent_jobs WHERE workspace_id=? AND plan_id=? AND (operation<>'autoscale' OR status<>'succeeded' OR result NOT LIKE 'Stable%') ORDER BY created_at DESC,rowid DESC LIMIT 50
      ), releases AS (
        SELECT id FROM agent_jobs WHERE workspace_id=? AND plan_id=? AND operation='deploy' ORDER BY created_at DESC,rowid DESC LIMIT 25
      ) SELECT id,operation,status,created_at,started_at,finished_at,result,payload FROM agent_jobs
        WHERE id IN (SELECT id FROM recent UNION SELECT id FROM releases UNION
          SELECT id FROM agent_jobs WHERE workspace_id=? AND plan_id=? AND operation='deploy' AND id=?) ORDER BY created_at DESC,rowid DESC`)
      .all(workspace, planId,workspace,planId,workspace,planId,selected).map(({payload,...job})=>{
        const {environment,repository,app,appPort,sourceBranch,trigger,cancel,revision,handoff}=JSON.parse(payload);
        return {...job,...(job.operation==='deploy'?{revision,handoff}:{}),cancelling:!!cancel,environment:environment.name,branch:sourceBranch||environment.branch,trigger,domain:environment.domain,
          hostPort:environment.hostPort,appPort,app,repository};
      });
  }
  function revoke(workspace, id) {
    const a = db.prepare('SELECT id FROM agents WHERE workspace_id=? AND id=?').get(workspace, id);
    if (!a) return false;
    const active = db.prepare("SELECT id FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running') LIMIT 1").get(id);
    if (active) throw new Error('Wait for queued and running jobs to finish before revoking this agent.');
    return Boolean(db.prepare('DELETE FROM agents WHERE workspace_id=? AND id=?').run(workspace, id).changes);
  }
  return { stackState,installation,metrics,databaseRead,databaseResult,consoleJob,consoleResult,cancel, sample, list, stackJob, enroll, redeem, authenticate, poll, finish, queue, jobs, revoke, discover, discovery, signJob: signer.envelope };
}
