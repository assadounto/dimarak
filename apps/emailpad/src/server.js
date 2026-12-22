import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes, timingSafeEqual } from 'node:crypto';
import { resolveTxt } from 'node:dns/promises';
import { openStore, now, hash, LEGACY } from './store.js';
import { createProvider } from './provider.js';
import { createPlatformAccess } from './platform.js';
import { startInboundWorker } from './inbound.js';

const env = process.env;
const mode = env.EMAILPAD_MODE || 'demo';
const host = env.HOST || '127.0.0.1';
const port = Number(env.PORT || 3030);
const adminToken = env.ADMIN_TOKEN || '';
const platform = createPlatformAccess(env);
if (!['demo', 'aws'].includes(mode)) throw new Error('EMAILPAD_MODE must be demo or aws');
if (mode === 'aws' && (!env.AWS_REGION || !env.SES_CONFIGURATION_SET || !env.SNS_TOPIC_ARN || !env.SQS_QUEUE_URL)) throw new Error('Configure the AWS region, SES configuration set, SNS topic and SQS queue');
if (!platform.enabled && (mode === 'aws' || host !== '127.0.0.1') && adminToken.length < 32) throw new Error('Set ADMIN_TOKEN to at least 32 random characters');
if (platform.enabled && mode === 'demo' && host !== '127.0.0.1') throw new Error('Integrated demo must bind to loopback');
const store = openStore(env.DATA_PATH || `./data/${platform.enabled?'platform-':''}${mode}.sqlite`, mode, platform.enabled);
const provider = await createProvider(mode, store, env);
const inbound = mode === 'aws' ? await startInboundWorker(store,env) : {stop(){}};
const sessions = new Map();
const staticFiles = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/shell.js': ['shell.js', 'text/javascript'], '/shell.css': ['shell.css', 'text/css'] };
const domainPattern = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const emailPattern = /^[^\s<>@,;]+@[^\s<>@,;]+$/;
class ApiError extends Error { constructor(code, message) { super(message); this.code = code; } }
const fail = (code, message) => { throw new ApiError(code, message); };
const validEmail = value => typeof value === 'string' && value.length <= 254 && emailPattern.test(value) && domainPattern.test(value.split('@')[1]);
const bearer = req => (req.headers.authorization || '').match(/^Bearer (.+)$/i)?.[1];

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
async function body(req) {
  if (!req.headers['content-type']?.toLowerCase().startsWith('application/json')) fail(415, 'Content-Type must be application/json');
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 512000) fail(413, 'Request body too large');
    parts.push(chunk);
  }
  let parsed;
  try { parsed = JSON.parse(Buffer.concat(parts).toString()); } catch { fail(400, 'Invalid JSON'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) fail(400, 'JSON object required');
  return parsed;
}
function isAdmin(req) {
  if (!adminToken) return true;
  const cookie = (req.headers.cookie || '').split(';').map(value => value.trim()).find(value => value.startsWith('ep_session='))?.slice(11);
  const expiration = sessions.get(cookie);
  if (expiration && expiration > Date.now()) return true;
  if (cookie) sessions.delete(cookie);
  return false;
}

async function sendEmail(input, requestKey, workspaceId=LEGACY) {
  const { from, to, subject, text, html } = input;
  if (!validEmail(from) || !validEmail(to)) fail(400, 'Provide one valid sender and one valid recipient email address');
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 998 || /[\r\n]/.test(subject)) fail(400, 'Provide a valid subject');
  if ((text !== undefined && typeof text !== 'string') || (html !== undefined && typeof html !== 'string') || (!text?.trim() && !html?.trim())) fail(400, 'Provide text or HTML content');
  const sender = from.toLowerCase(), recipient = to.toLowerCase();
  const requestHash = hash(JSON.stringify({ sender, recipient, subject, text, html }));
  const previous = requestKey && store.db.prepare('SELECT id,ses_id,status,request_hash FROM messages WHERE workspace_id=? AND request_key=?').get(workspaceId,requestKey);
  if (previous) {
    if (previous.request_hash !== requestHash) fail(409, 'Idempotency key already used for a different message');
    return { id: previous.id, ses_id: previous.ses_id, status: previous.status };
  }
  const verified = store.verifiedSender(workspaceId,sender);
  if (!verified) fail(403, 'Sender email address or domain must be verified');
  if (store.db.prepare('SELECT email FROM suppressions WHERE workspace_id=? AND email=?').get(workspaceId,recipient)) fail(409, 'Recipient is on the suppression list');
  const volume = store.db.prepare('SELECT COUNT(*) AS count FROM messages WHERE workspace_id=? AND created_at>=?').get(workspaceId,new Date(Date.now() - 3600000).toISOString()).count;
  if (volume >= Number(env.HOURLY_SEND_LIMIT || 100)) fail(429, 'Hourly sending limit reached');
  const daily = store.db.prepare('SELECT COUNT(*) AS count FROM messages WHERE workspace_id=? AND created_at>=?').get(workspaceId,new Date(Date.now()-86400000).toISOString()).count;
  if(daily>=Number(env.DAILY_SEND_LIMIT||1000))fail(429,'Daily workspace sending limit reached');
  const accountVolume=store.db.prepare('SELECT COUNT(*) AS count FROM messages WHERE created_at>=?').get(new Date(Date.now()-86400000).toISOString()).count;
  if(accountVolume>=Number(env.ACCOUNT_DAILY_SEND_LIMIT||1000))fail(429,'Account daily sending limit reached');
  const message = { id: randomUUID(), sender, recipient, subject, workspaceId };
  store.db.prepare('INSERT INTO messages (id,sender,recipient,subject,status,created_at,updated_at,request_key,request_hash,workspace_id) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(message.id, sender, recipient, subject, 'submitting', now(), now(), requestKey || null, requestHash,workspaceId);
  try {
    const sesId = await provider.send(message, { text, html });
    store.db.prepare("UPDATE messages SET ses_id=?,status=CASE WHEN status='submitting' THEN 'accepted' ELSE status END,updated_at=? WHERE id=?").run(sesId, now(), message.id);
    return { id: message.id, ses_id: sesId, status: store.db.prepare('SELECT status FROM messages WHERE id=?').get(message.id).status };
  } catch (error) {
    const rejected = error.$metadata?.httpStatusCode >= 400 && error.$metadata?.httpStatusCode < 500;
    const status = rejected ? 'failed' : 'unknown';
    store.db.prepare("UPDATE messages SET status=?,error=?,updated_at=? WHERE id=? AND status='submitting'").run(status, error.name, now(), message.id);
    throw new ApiError(502, `Email submission ${status}. Check the message history before retrying.`);
  }
}

async function refreshDomain(workspaceId,domain) {
  const record=store.domainRecord(workspaceId,domain);
  if(!record)fail(404,'Domain not found');
  if(platform.enabled&&mode==='aws') {
    if(!record.ownership_verified) {
      let txt=[];try{txt=await resolveTxt(`_emailpad.${domain}`);}catch(error){if(!['ENOTFOUND','ENODATA'].includes(error.code))throw error;}
      if(!txt.some(parts=>parts.join('')===record.ownership_token))fail(409,'Domain ownership TXT record has not been found yet');
      store.claimDomain(workspaceId,domain);
    }
    const identity=await provider.identity(domain,true,true);
    if(identity.VerifiedForSendingStatus)await provider.ensureTenant(workspaceId,domain);
    return store.saveDomain(domain,identity,workspaceId);
  }
  return store.saveDomain(domain,await provider.identity(domain),workspaceId);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  try {
    const url = new URL(req.url,'http://localhost');
    const path = url.pathname;
    const method = req.method;
    if(platform.enabled && method==='GET' && path==='/sso/consume') {
      const code=url.searchParams.get('code');
      const valid=typeof code==='string'&&await platform.consume(code,res);
      res.writeHead(303,{Location:valid?'/':platform.portal,'Cache-Control':'no-store'});return res.end();
    }
    if (method === 'GET' && staticFiles[path]) {
      const [file, contentType] = staticFiles[path];
      res.writeHead(200, { 'Content-Type': `${contentType}; charset=utf-8`, 'Cache-Control': 'no-store' });
      return res.end(readFileSync(new URL(`../public/${file}`, import.meta.url)));
    }
    if (path === '/api/session' && method === 'GET') {
      const access=platform.enabled?await platform.context(req):null;
      return json(res,200,{authenticated:platform.enabled?Boolean(access):isAdmin(req),mode,integrated:platform.enabled,portal:platform.portal,workspace:access});
    }
    if (path === '/api/session' && method === 'POST') {
      if(platform.enabled)fail(403,'Sign in through Dimarak Accounts');
      const input = await body(req);
      if (typeof input.token !== 'string' || !timingSafeEqual(Buffer.from(hash(input.token)), Buffer.from(hash(adminToken)))) fail(401, 'Invalid admin token');
      const session = randomBytes(32).toString('hex');
      sessions.set(session, Date.now() + 12 * 3600000);
      res.setHeader('Set-Cookie', `ep_session=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`);
      return json(res, 200, { authenticated: true, mode });
    }
    if (path === '/v1/emails' && method === 'POST') {
      const key = store.useKey(bearer(req));
      if (!key) fail(401, 'Valid API key required');
      if(platform.enabled && !await platform.workspaceEnabled(key.workspace_id))fail(403,'Workspace access is unavailable');
      const idem = req.headers['idempotency-key'];
      if (idem && (typeof idem !== 'string' || idem.length > 128)) fail(400, 'Invalid idempotency key');
      return json(res, 202, await sendEmail(await body(req), idem && `${key.id}:${idem}`,key.workspace_id));
    }
    if (!path.startsWith('/api/')) fail(404, 'Not found');
    const access=platform.enabled?await platform.context(req):null;
    if(platform.enabled?!access:!isAdmin(req))fail(401,'Sign in through Dimarak Accounts');
    const workspaceId=access?.workspaceId||LEGACY;
    const owner=!platform.enabled||access.role==='owner';
    const requireOwner=()=>{if(!owner)fail(403,'Workspace owner access is required');};
    if (method !== 'GET' && req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Cross-site request blocked');
    if (path === '/api/navigation' && method === 'GET' && platform.enabled) {
      const navigation = await platform.navigation(req);
      return navigation ? json(res, 200, navigation) : fail(401, 'Session expired');
    }
    if (path === '/api/switch' && method === 'POST' && platform.enabled) {
      const result = await platform.switchApp(req, (await body(req)).target);
      return result ? json(res, 200, result) : fail(403, 'Application access unavailable');
    }
    if (path === '/api/dashboard' && method === 'GET') return json(res,200,{mode,region:env.AWS_REGION||'us-east-1',integrated:platform.enabled,workspace:access,portal:platform.portal,hourlyLimit:Number(env.HOURLY_SEND_LIMIT||100),dailyLimit:Number(env.DAILY_SEND_LIMIT||1000),inboundEnabled:mode==='demo'||Boolean(env.INBOUND_QUEUE_URL),...store.snapshot(workspaceId)});
    if (path === '/api/send' && method === 'POST') return json(res,202,await sendEmail(await body(req),undefined,workspaceId));
    if (path === '/api/domains' && method === 'POST') {
      requireOwner();
      const input = await body(req);
      const domain = typeof input.domain === 'string' && input.domain.trim().toLowerCase();
      if (!domain || (!domainPattern.test(domain) && !validEmail(domain))) fail(400, 'Enter a valid domain or email address');
      if(platform.enabled && !domainPattern.test(domain))fail(400,'Use a domain you control');
      if(platform.enabled && mode==='aws')return json(res,201,store.requestOwnership(workspaceId,domain));
      if(platform.enabled && mode==='demo' && store.db.prepare('SELECT workspace_id FROM domains WHERE domain=? AND workspace_id<>? AND ownership_verified=1').get(domain,workspaceId))fail(409,'Domain belongs to another workspace');
      return json(res,201,store.saveDomain(domain,await provider.identity(domain,true),workspaceId));
    }
    if (path === '/api/domains/refresh' && method === 'POST') {
      requireOwner();
      const { domain } = await body(req);
      return json(res,200,await refreshDomain(workspaceId,String(domain)));
    }
    if (path === '/api/keys' && method === 'POST') {
      requireOwner();
      const { name } = await body(req);
      if (typeof name !== 'string' || !name.trim() || name.length > 80) fail(400, 'Enter a key name (up to 80 characters)');
      return json(res,201,store.createKey(name.trim(),workspaceId));
    }
    if (path === '/api/keys/revoke' && method === 'POST') {
      requireOwner();
      const { id } = await body(req);
      const result = store.db.prepare('UPDATE api_keys SET revoked_at=? WHERE id=? AND workspace_id=? AND revoked_at IS NULL').run(now(),String(id),workspaceId);
      if (!result.changes) fail(404, 'Active key not found');
      return json(res, 200, { revoked: true });
    }
    if (path.startsWith('/api/messages/') && method === 'GET') {
      const id = path.split('/').at(-1);
      if(!store.db.prepare('SELECT 1 FROM messages WHERE id=? AND workspace_id=?').get(id,workspaceId))fail(404,'Message not found');
      return json(res,200,store.db.prepare('SELECT kind,occurred_at,details FROM events WHERE message_id=? ORDER BY occurred_at DESC').all(id));
    }
    if(path==='/api/inboxes'&&method==='POST') {
      requireOwner();const {address}=await body(req);if(!validEmail(address))fail(400,'Enter a valid inbox address');
      const normalized=address.toLowerCase();if(store.db.prepare('SELECT id FROM inboxes WHERE address=?').get(normalized))fail(409,'This inbox already exists');
      const inbox=store.createInbox(workspaceId,normalized);if(!inbox)fail(403,'Inbox domain must be verified');return json(res,201,inbox);
    }
    if(path==='/api/inboxes/simulate'&&method==='POST') {
      if(mode!=='demo')fail(403,'Simulation is available only in demo mode');
      const {id}=await body(req);const inbox=store.db.prepare('SELECT address FROM inboxes WHERE id=? AND workspace_id=?').get(String(id),workspaceId);if(!inbox)fail(404,'Inbox not found');
      const count=store.receiveIncoming({providerId:randomUUID(),recipients:[inbox.address],sender:'customer@example.com',subject:'Hello from a customer',body:'This is a simulated inbound email. You can read it in your workspace inbox.'});return json(res,201,{received:count});
    }
    if(path.startsWith('/api/incoming/')&&method==='GET') {
      const id=path.split('/').at(-1);const item=store.db.prepare('SELECT m.*,i.address FROM incoming_messages m JOIN inboxes i ON i.id=m.inbox_id WHERE m.id=? AND m.workspace_id=?').get(id,workspaceId);if(!item)fail(404,'Incoming message not found');return json(res,200,item);
    }
    if(path.startsWith('/api/incoming/')&&method==='POST') {
      const id=path.split('/').at(-1);const read=store.db.prepare('UPDATE incoming_messages SET read_at=COALESCE(read_at,?) WHERE id=? AND workspace_id=?').run(now(),id,workspaceId);if(!read.changes)fail(404,'Incoming message not found');return json(res,200,{read:true});
    }
    fail(404, 'Not found');
  } catch (error) {
    if (!error.code || typeof error.code !== 'number') console.error(error.name, error.message);
    if (!res.headersSent) json(res, typeof error.code === 'number' ? error.code : 500, { error: typeof error.code === 'number' ? error.message : 'Request failed. Check server logs.' });
  }
});
server.listen(port, host, () => console.log(`EmailPad (${mode}) at http://${host}:${server.address().port}`));
function stop() { provider.stop(); inbound.stop(); server.close(() => { store.db.close(); process.exit(0); }); }
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
