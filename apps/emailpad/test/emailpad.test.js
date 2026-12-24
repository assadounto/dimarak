import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { openStore, now } from '../src/store.js';
import { decodeNotification } from '../src/provider.js';

test('SES validation notification is acknowledged without parsing as a delivery event', () => {
  const topic = 'arn:aws:sns:eu-west-1:123456789012:emailpad-events';
  const envelope = { TopicArn: topic, Type: 'Notification', MessageId: 'test', Message: 'Successfully validated SNS topic for Amazon SES event publishing.' };
  assert.equal(decodeNotification(JSON.stringify(envelope), topic), null);
  assert.throws(() => decodeNotification(JSON.stringify(envelope), 'wrong-topic'), /Unexpected SNS envelope/);
  assert.equal(decodeNotification(JSON.stringify({ ...envelope, Message: JSON.stringify({ eventType: 'Delivery' }) }), topic).event.eventType, 'Delivery');
});

test('SES events are deduplicated, correlated and processed monotonically', () => {
  const store = openStore(':memory:', 'demo');
  store.db.prepare('INSERT INTO messages (id,sender,recipient,subject,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run('msg','hello@emailpad.test','recipient@example.com','Test','submitting',now(),now());
  const mail = { messageId: 'ses-1', tags: { emailpad_id: ['msg'] } };
  assert.equal(store.applyEvent({ eventType:'Complaint', mail, complaint:{} },'sns-1'),'processed');
  assert.equal(store.applyEvent({ eventType:'Complaint', mail, complaint:{} },'sns-1'),'duplicate');
  store.applyEvent({ eventType:'Send',mail },'sns-2');
  store.applyEvent({ eventType:'Delivery',mail,delivery:{} },'sns-3');
  assert.equal(store.snapshot().messages[0].status,'complained');
  assert.equal(store.snapshot().suppressions[0].email,'recipient@example.com');
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM events').get().n,3);
  store.db.close();
});

test('dashboard and API send, idempotency, suppression and key revocation', async t => {
  const child = spawn(process.execPath, ['src/server.js'], { cwd: new URL('..',import.meta.url), env: { ...process.env, EMAILPAD_MODE:'demo', HOST:'127.0.0.1', PORT:'0', DATA_PATH:':memory:', ADMIN_TOKEN:'', HOURLY_SEND_LIMIT:'100' }, stdio:['ignore','pipe','pipe'] });
  t.after(() => child.kill());
  const listening = new Promise((resolve,reject) => {
    child.stdout.on('data', buffer=>{const url=String(buffer).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];if(url)resolve(url);});
    child.on('exit',code=>reject(new Error(`Server exited: ${code}`)));
    child.on('error',reject);
  });
  const url = await listening;
  const post = (path,data,headers={}) => fetch(url+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data)});
  const home = await fetch(url);
  assert.equal(home.status,200);
  const policy = home.headers.get('content-security-policy');
  assert.match(policy, /script-src 'self' 'sha256-/);
  assert.doesNotMatch(policy, /unsafe-inline/);
  const html = await home.text();
  assert.match(html,/EmailPad/);
  assert.match(html,/href="\/dashboard"/);
  const dashboard = await fetch(url+"/dashboard");
  assert.equal(dashboard.status,200);
  assert.match(dashboard.headers.get("x-robots-tag"),/noindex/);
  const chunk = (await dashboard.text()).match(/src="(\/_next\/static\/chunks\/app\/page-[^"]+\.js)"/);
  assert.ok(chunk);
  assert.equal((await fetch(url+chunk[1])).status,200);
  const key=await (await post('/api/keys',{name:'Test'})).json();
  const headers={Authorization:`Bearer ${key.key}`,'Idempotency-Key':'first'};
  const message={from:'hello@emailpad.test',to:'bounce@example.com',subject:'Hello',text:'Message'};
  assert.equal((await post('/v1/emails',message)).status,401);
  const response=await post('/v1/emails',message,headers);
  assert.equal(response.status,202);
  const original=await response.json();
  const repeat=await (await post('/v1/emails',message,headers)).json();
  assert.equal(repeat.id,original.id);
  assert.equal((await post('/v1/emails',{...message,subject:'Different'},headers)).status,409);
  await delay(1000);
  const state=await (await fetch(url+'/api/dashboard')).json();
  assert.equal(state.messages.length,1);
  assert.equal(state.days.length,1);
  assert.equal(state.days[0].count,1);
  assert.equal(state.days[0].issues,1);
  assert.equal(state.days[0].delivered,0);
  assert.equal(state.messages[0].status,'bounced');
  assert.equal(state.suppressions[0].email,message.to);
  assert.equal((await post('/v1/emails',message,{...headers,'Idempotency-Key':'next'})).status,409);
  assert.equal((await post('/api/send',{...message,to:'success@example.com',from:'hello@unverified.net'})).status,403);
  assert.equal((await post('/api/send',{...message,to:'success@example.com'})).status,202);
  assert.equal((await post('/api/keys/revoke',{id:key.id})).status,200);
  assert.equal((await post('/v1/emails',message,headers)).status,401);
});
