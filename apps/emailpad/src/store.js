import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const now = () => new Date().toISOString();
export const hash = value => createHash('sha256').update(value).digest('hex');
export const LEGACY = 'legacy';

export function openStore(path, mode, integrated = false) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  const domainSchema = `CREATE TABLE domains (
    workspace_id TEXT NOT NULL DEFAULT 'legacy', domain TEXT NOT NULL, verified INTEGER NOT NULL,
    dkim TEXT NOT NULL, records TEXT NOT NULL, created_at TEXT NOT NULL,
    ownership_token TEXT, ownership_verified INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(workspace_id,domain))`;
  const suppressionSchema = `CREATE TABLE suppressions (
    workspace_id TEXT NOT NULL DEFAULT 'legacy', email TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(workspace_id,email))`;
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY,value TEXT NOT NULL);
    ${domainSchema.replace('CREATE TABLE','CREATE TABLE IF NOT EXISTS')};
    ${suppressionSchema.replace('CREATE TABLE','CREATE TABLE IF NOT EXISTS')};
    CREATE TABLE IF NOT EXISTS api_keys (id TEXT PRIMARY KEY,name TEXT NOT NULL,prefix TEXT NOT NULL,digest TEXT UNIQUE NOT NULL,created_at TEXT NOT NULL,last_used TEXT,revoked_at TEXT,workspace_id TEXT NOT NULL DEFAULT 'legacy');
    CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY,ses_id TEXT UNIQUE,sender TEXT NOT NULL,recipient TEXT NOT NULL,subject TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,error TEXT,request_key TEXT UNIQUE,request_hash TEXT,workspace_id TEXT NOT NULL DEFAULT 'legacy');
    CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,message_id TEXT REFERENCES messages(id),kind TEXT NOT NULL,occurred_at TEXT NOT NULL,received_at TEXT NOT NULL,details TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS events_message ON events(message_id);
    CREATE TABLE IF NOT EXISTS inboxes(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,address TEXT UNIQUE NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS incoming_messages(id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,inbox_id TEXT NOT NULL REFERENCES inboxes(id),provider_id TEXT NOT NULL,sender TEXT NOT NULL,subject TEXT NOT NULL,body TEXT NOT NULL,received_at TEXT NOT NULL,read_at TEXT,UNIQUE(inbox_id,provider_id));`);
  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try { const result=action(); db.exec('COMMIT'); return result; }
    catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  const hasColumn=(table,name)=>db.prepare(`PRAGMA table_info(${table})`).all().some(column=>column.name===name);
  transaction(()=>{
    if(!hasColumn('domains','workspace_id')) db.exec(`ALTER TABLE domains RENAME TO old_domains; ${domainSchema}; INSERT INTO domains(domain,verified,dkim,records,created_at) SELECT domain,verified,dkim,records,created_at FROM old_domains; DROP TABLE old_domains;`);
    if(!hasColumn('suppressions','workspace_id')) db.exec(`ALTER TABLE suppressions RENAME TO old_suppressions; ${suppressionSchema}; INSERT INTO suppressions(email,reason,created_at) SELECT email,reason,created_at FROM old_suppressions; DROP TABLE old_suppressions;`);
    for(const table of ['messages','api_keys']) if(!hasColumn(table,'workspace_id')) db.exec(`ALTER TABLE ${table} ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'legacy'`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS domains_owned ON domains(domain) WHERE ownership_verified=1; CREATE INDEX IF NOT EXISTS messages_workspace ON messages(workspace_id,created_at); CREATE INDEX IF NOT EXISTS api_keys_workspace ON api_keys(workspace_id)');
  });
  const previousMode=db.prepare("SELECT value FROM settings WHERE name='mode'").get()?.value;
  if(previousMode && previousMode!==mode) throw new Error('Database mode mismatch. Use a separate database for AWS mode.');
  db.prepare("INSERT OR IGNORE INTO settings VALUES ('mode',?)").run(mode);
  function seedDomain(workspaceId,domain) {
    db.prepare('INSERT OR IGNORE INTO domains(workspace_id,domain,verified,dkim,records,created_at) VALUES (?,?,1,?,?,?)').run(workspaceId,domain,'Demo','[]',now());
  }
  if(mode==='demo'&&!integrated) seedDomain(LEGACY,'emailpad.test');
  function ensureWorkspace(workspaceId) {
    if(mode==='demo'&&integrated) seedDomain(workspaceId,`workspace-${workspaceId.replace(/[^a-z0-9]/gi,'').toLowerCase()}.emailpad.test`);
  }
  function domainRecords(workspaceId=LEGACY) {
    return db.prepare('SELECT * FROM domains WHERE workspace_id=? ORDER BY created_at DESC').all(workspaceId).map(row=>({...row,verified:Boolean(row.verified),ownership_verified:Boolean(row.ownership_verified),records:JSON.parse(row.records)}));
  }
  function domainRecord(workspaceId,domain){return domainRecords(workspaceId).find(row=>row.domain===domain);}
  function requestOwnership(workspaceId,domain) {
    const prior=domainRecord(workspaceId,domain);if(prior)return prior;
    const token=`emailpad-verification=${randomBytes(24).toString('hex')}`;
    db.prepare('INSERT INTO domains(workspace_id,domain,verified,dkim,records,created_at,ownership_token,ownership_verified) VALUES (?,?,0,?,?,?,?,0)').run(workspaceId,domain,'Ownership pending',JSON.stringify([{type:'TXT',name:`_emailpad.${domain}`,value:token}]),now(),token);
    return domainRecord(workspaceId,domain);
  }
  function claimDomain(workspaceId,domain) {
    try { db.prepare('UPDATE domains SET ownership_verified=1 WHERE workspace_id=? AND domain=?').run(workspaceId,domain); }
    catch(error) { if(String(error.message).includes('UNIQUE constraint')) { const conflict=new Error('This domain is already assigned to another workspace'); conflict.code=409; throw conflict; } throw error; }
  }
  function saveDomain(domain,identity,workspaceId=LEGACY) {
    const current=domainRecord(workspaceId,domain),dkim=identity.DkimAttributes||{},zone=dkim.SigningHostedZone||'dkim.amazonses.com';
    const records=current?.ownership_token?[{type:'TXT',name:`_emailpad.${domain}`,value:current.ownership_token}]:[];
    if(!domain.includes('@')) {
      records.push(...(dkim.Tokens||[]).map(token=>({type:'CNAME',name:`${token}._domainkey.${domain}`,value:`${token}.${zone}`})));
      const mailFrom=identity.MailFromAttributes?.MailFromDomain;
      if(mailFrom) records.push({type:'MX',name:mailFrom,value:`10 feedback-smtp.${process.env.AWS_REGION||'eu-west-1'}.amazonses.com`},{type:'TXT',name:mailFrom,value:'v=spf1 include:amazonses.com ~all'});
    }
    const verified=Boolean(identity.VerifiedForSendingStatus)&&(current?current.ownership_verified:true);
    db.prepare(`INSERT INTO domains(workspace_id,domain,verified,dkim,records,created_at) VALUES (?,?,?,?,?,?) ON CONFLICT(workspace_id,domain) DO UPDATE SET verified=excluded.verified,dkim=excluded.dkim,records=excluded.records`).run(workspaceId,domain,Number(verified),domain.includes('@')?'Email verification':dkim.Status||'PENDING',JSON.stringify(records),now());
    return domainRecord(workspaceId,domain);
  }
  function createKey(name,workspaceId=LEGACY) {
    const key=`ep_${randomBytes(32).toString('base64url')}`,id=randomUUID();
    db.prepare('INSERT INTO api_keys(id,name,prefix,digest,created_at,workspace_id) VALUES (?,?,?,?,?,?)').run(id,name,key.slice(0,12),hash(key),now(),workspaceId);
    return {id,key};
  }
  function useKey(key) {
    if(!key?.startsWith('ep_')) return null;
    const row=db.prepare('SELECT id,workspace_id FROM api_keys WHERE digest=? AND revoked_at IS NULL').get(hash(key));
    if(row)db.prepare('UPDATE api_keys SET last_used=? WHERE id=?').run(now(),row.id);
    return row||null;
  }
  function verifiedSender(workspaceId,sender) {
    return db.prepare('SELECT domain FROM domains WHERE workspace_id=? AND domain IN (?,?) AND verified=1 AND ownership_verified=1 ORDER BY (domain=?) DESC').get(workspaceId,sender,sender.split('@')[1],sender)?.domain;
  }
  const priority={submitting:0,unknown:0,accepted:1,delayed:2,delivered:3,failed:4,bounced:4,complained:5};
  const eventStatus={Send:'accepted',Delivery:'delivered',DeliveryDelay:'delayed',Reject:'failed','Rendering Failure':'failed',RenderingFailure:'failed',Bounce:'bounced',Complaint:'complained'};
  function applyEvent(event,eventId) {
    const kind=event.eventType||event.notificationType,sesId=event.mail?.messageId;
    if(!kind||!sesId)throw new Error('Malformed SES event');
    return transaction(()=>{
      if(db.prepare('SELECT id FROM events WHERE id=?').get(eventId))return 'duplicate';
      const tag=event.mail?.tags?.emailpad_id?.[0];
      const row=db.prepare('SELECT * FROM messages WHERE ses_id=?').get(sesId)||(tag&&db.prepare('SELECT * FROM messages WHERE id=? AND (ses_id IS NULL OR ses_id=?)').get(tag,sesId));
      if(!row)return 'unmatched';
      const payload=event.bounce||event.complaint||event.delivery||event.deliveryDelay||event.reject||event.failure||{};
      db.prepare('INSERT INTO events VALUES (?,?,?,?,?,?)').run(eventId,row.id,kind,payload.timestamp||event.mail.timestamp||now(),now(),JSON.stringify(payload));
      const status=eventStatus[kind];
      db.prepare('UPDATE messages SET ses_id=COALESCE(ses_id,?),status=?,updated_at=? WHERE id=?').run(sesId,status&&priority[status]>priority[row.status]?status:row.status,now(),row.id);
      if(kind==='Complaint'||(kind==='Bounce'&&event.bounce?.bounceType==='Permanent'))db.prepare('INSERT OR IGNORE INTO suppressions(workspace_id,email,reason,created_at) VALUES (?,?,?,?)').run(row.workspace_id,row.recipient,kind==='Complaint'?'Complaint':'Hard bounce',now());
      return 'processed';
    });
  }
  function createInbox(workspaceId,address) {
    if(!verifiedSender(workspaceId,address))return null;
    const id=randomUUID();db.prepare('INSERT INTO inboxes VALUES (?,?,?,?)').run(id,workspaceId,address,now());return {id,address};
  }
  function receiveIncoming({providerId,recipients,sender,subject,body,receivedAt}) {
    return transaction(()=>{
      let count=0;
      for(const address of new Set(recipients.map(value=>value.toLowerCase()))) {
        const inbox=db.prepare('SELECT id,workspace_id FROM inboxes WHERE address=?').get(address);if(!inbox)continue;
        const result=db.prepare('INSERT OR IGNORE INTO incoming_messages(id,workspace_id,inbox_id,provider_id,sender,subject,body,received_at) VALUES (?,?,?,?,?,?,?,?)').run(randomUUID(),inbox.workspace_id,inbox.id,providerId,sender,subject,body,receivedAt||now());count+=Number(result.changes);
      }
      return count;
    });
  }
  function snapshot(workspaceId=LEGACY) {
    ensureWorkspace(workspaceId);
    const messages=db.prepare('SELECT id,ses_id,sender,recipient,subject,status,created_at,updated_at,error FROM messages WHERE workspace_id=? ORDER BY created_at DESC LIMIT 200').all(workspaceId);
    const groups=db.prepare('SELECT status,COUNT(*) AS count FROM messages WHERE workspace_id=? GROUP BY status').all(workspaceId);
    return {messages,counts:Object.fromEntries(groups.map(row=>[row.status,row.count])),days:db.prepare(`SELECT substr(created_at,1,10) AS day, COUNT(*) AS count,
      SUM(status='delivered') AS delivered,
      SUM(status IN ('bounced','complained','failed')) AS issues
      FROM messages WHERE workspace_id=? AND created_at>=? GROUP BY day`)
      .all(workspaceId,new Date(Date.now()-29*86400000).toISOString().slice(0,10)),domains:domainRecords(workspaceId),keys:db.prepare('SELECT id,name,prefix,created_at,last_used,revoked_at FROM api_keys WHERE workspace_id=? ORDER BY created_at DESC').all(workspaceId),suppressions:db.prepare('SELECT email,reason,created_at FROM suppressions WHERE workspace_id=? ORDER BY created_at DESC').all(workspaceId),inboxes:db.prepare('SELECT * FROM inboxes WHERE workspace_id=? ORDER BY created_at DESC').all(workspaceId),incoming:db.prepare('SELECT m.id,m.sender,m.subject,m.received_at,m.read_at,i.address FROM incoming_messages m JOIN inboxes i ON i.id=m.inbox_id WHERE m.workspace_id=? ORDER BY received_at DESC LIMIT 200').all(workspaceId)};
  }
  return {db,transaction,ensureWorkspace,domainRecords,domainRecord,requestOwnership,claimDomain,saveDomain,createKey,useKey,verifiedSender,applyEvent,createInbox,receiveIncoming,snapshot};
}
