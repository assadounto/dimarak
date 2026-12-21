const $ = selector => document.querySelector(selector);
const content = $('#content');
const modal = $('#modal');
let state, page = 'overview', filter = '';
const labels = { overview: 'Overview', emails: 'Emails', inboxes:'Inboxes', domains: 'Domains', keys: 'API keys', suppressions: 'Suppressions', docs: 'API reference' };
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = value => value ? new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
const badge = status => `<span class="badge ${escape(status)}">${escape(status)}</span>`;
const button = (action, label, type = '') => `<button class="${type}" data-action="${action}">${label}</button>`;
const heading = (title, description, actions = '') => `<div class="heading"><div><h1>${title}</h1><p>${description}</p></div><div class="actions">${actions}</div></div>`;
const empty = (icon, title, description, action = '') => `<div class="empty"><div class="empty-icon">${icon}</div><strong>${title}</strong><p>${description}</p>${action}</div>`;
const counts = () => state.counts || {};
const total = () => Object.values(counts()).reduce((a, b) => a + b, 0);
const count = status => counts()[status] || 0;

async function request(url, data) {
  const response = await fetch(url, data === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) { const error=new Error(result.error || 'Request failed'); error.status=response.status; throw error; }
  return result;
}
function notice(message, error = false) {
  const element = $('#notice');
  element.textContent = message;
  element.className = error ? 'notice error' : 'notice';
  element.hidden = false;
}
async function refresh(render = true) {
  state = await request('/api/dashboard');
  $('#workspace-name').textContent=state.workspace?.workspaceName||'EmailPad Workspace';
  $('#back-dimarak').hidden=!state.integrated;
  if(state.integrated)$('#back-dimarak').href=state.portal;
  $('#environment').textContent = state.mode === 'demo' ? '◉ Demo mode' : '◉ AWS mode';
  $('#workspace-mode').textContent = state.mode === 'demo' ? 'Development workspace' : state.region;
  if (render) renderPage();
}
function chart() {
  const days = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(Date.now() - (6 - index) * 86400000);
    return { label: day.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), count: state.days.find(row => row.day === day.toISOString().slice(0, 10))?.count || 0 };
  });
  const max = Math.max(4, ...days.map(day => day.count));
  return `<svg viewBox="0 0 620 190" role="img" aria-label="Messages submitted over the last seven days" width="100%" height="190" xmlns="http://www.w3.org/2000/svg">${Array.from({length:5},(_,i)=>`<line x1="38" y1="${15+i*35}" x2="610" y2="${15+i*35}" stroke="#edf1ed"/><text x="30" y="${19+i*35}" fill="#879388" font-size="10" text-anchor="end">${Math.round(max*(4-i)/4)}</text>`).join('')}${days.map((day,i)=>{const x=58+i*80,h=day.count?140*day.count/max:2;return `<rect x="${x}" y="${155-h}" width="40" height="${h}" rx="4" fill="#71a981"><title>${day.count} messages</title></rect><text x="${x+20}" y="177" text-anchor="middle" font-size="11" fill="#748078">${day.label}</text>`;}).join('')}</svg>`;
}
function emailTable(rows) {
  if (!rows.length) return empty('✉', 'No emails to show', 'Send an email to see its delivery status here.', button('send', 'Send an email', 'primary'));
  return `<div class="table-wrap"><table class="table"><thead><tr><th>Recipient</th><th>Subject</th><th>Status</th><th>Submitted</th><th></th></tr></thead><tbody>${rows.map(row => `<tr><td>${escape(row.recipient)}</td><td>${escape(row.subject)}</td><td>${badge(row.status)}</td><td>${date(row.created_at)}</td><td><button class="link" data-action="message" data-id="${row.id}">Details</button></td></tr>`).join('')}</tbody></table></div>`;
}
function overview() {
  const demo = state.mode === 'demo';
  const metrics = [['Emails submitted',total(),'↗','All time'],['Delivered',count('delivered'),'✓','Confirmed delivery'],['Bounced',count('bounced'),'↶','Delivery failures'],['Complaints',count('complained'),'!','Spam feedback']];
  return heading('Overview','Monitor email activity and delivery health.',button('send','＋ Send email','primary')) +
    (demo ? `<div class="banner"><div><strong>You’re in a demo workspace</strong><p>Emails and delivery events are simulated locally. No messages leave this application.</p></div><a href="#docs" class="link">Integration guide ↗</a></div>` : '') +
    `<div class="stats">${metrics.map(([title,value,icon,caption])=>`<article class="stat"><div class="stat-label">${title}<span class="stat-icon">${icon}</span></div><div class="stat-number">${value.toLocaleString()}</div><small>${caption}</small></article>`).join('')}</div>` +
    `<div class="overview-grid"><article class="panel"><div class="panel-title"><div><h2>Sending activity</h2><p>Messages submitted in the last 7 days</p></div></div>${chart()}</article><article class="panel"><div class="panel-title"><div><h2>Delivery breakdown</h2><p>Current message status</p></div></div>${[['Delivered','delivered'],['Accepted','accepted'],['Delayed','delayed'],['Bounced','bounced'],['Complaints','complained'],['Other','other']].map(([label,status])=>`<div class="status-row"><span><i class="${status}"></i>${label}</span><strong>${status==='other'?count('unknown')+count('failed')+count('submitting'):count(status)}</strong></div>`).join('')}</article></div>` +
    `<article class="panel"><div class="panel-title"><div><h2>Recent emails</h2><p>Track the latest messages sent through EmailPad.</p></div><a href="#emails" class="link">View all →</a></div>${emailTable(state.messages.slice(0,5))}</article>`;
}
function emails() {
  const rows=state.messages.filter(row=>`${row.recipient} ${row.subject} ${row.status}`.toLowerCase().includes(filter.toLowerCase()));
  return heading('Emails','Inspect transactional emails and their delivery events.',button('send','＋ Send email','primary'))+`<article class="panel"><div class="filter"><input id="email-filter" type="search" placeholder="Search recipient, subject or status" value="${escape(filter)}" aria-label="Search emails">${button('refresh','Refresh')}</div>${emailTable(rows)}</article>`;
}
function domains() {
  return heading('Domains','Verify sending identities and configure DKIM.',button('domain','＋ Add domain','primary')) + (state.domains.length ? state.domains.map(row=>`<article class="panel"><div class="domain-card"><div class="domain-info"><span class="domain-symbol">◎</span><div><h3>${escape(row.domain)}</h3><small>DKIM ${escape(row.dkim)}</small></div>${badge(row.verified?'verified':'pending')}</div><button data-action="verify" data-id="${escape(row.domain)}">Refresh verification</button></div>${row.records.length?`<div class="records"><table class="table"><thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead><tbody>${row.records.map(record=>`<tr><td>${record.type}</td><td title="${escape(record.name)}">${escape(record.name)}</td><td title="${escape(record.value)}">${escape(record.value)} <button class="link" data-action="copy" data-id="${escape(record.name+' '+record.value)}">Copy</button></td></tr>`).join('')}</tbody></table></div>`:''}</article>`).join('') : `<article class="panel">${empty('◎','Add your first domain','Add an identity in SES and publish the DNS records.',button('domain','Add domain','primary'))}</article>`);
}
function keys() {
  return heading('API keys','Authenticate applications that send email through EmailPad.',button('key','＋ Create API key','primary'))+`<article class="panel">${state.keys.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Key prefix</th><th>Status</th><th>Last used</th><th>Action</th></tr></thead><tbody>${state.keys.map(row=>`<tr><td>${escape(row.name)}</td><td><code>${escape(row.prefix)}…</code></td><td>${badge(row.revoked_at?'revoked':'active')}</td><td>${date(row.last_used)}</td><td>${row.revoked_at?'—':`<button class="danger" data-action="revoke" data-id="${row.id}">Revoke</button>`}</td></tr>`).join('')}</tbody></table></div>`:empty('⌘','No API keys yet','Create an API key to integrate your application.',button('key','Create API key','primary'))}</article>`;
}
function suppressions() {
  return heading('Suppressions','Recipients blocked after a permanent bounce or complaint.')+`<article class="panel">${state.suppressions.length?`<div class="table-wrap"><table class="table"><thead><tr><th>Email address</th><th>Reason</th><th>Added</th></tr></thead><tbody>${state.suppressions.map(row=>`<tr><td>${escape(row.email)}</td><td>${escape(row.reason)}</td><td>${date(row.created_at)}</td></tr>`).join('')}</tbody></table></div>`:empty('⊘','No suppressed recipients','Hard bounces and complaint events will appear here.')}</article>`;
}
function inboxes(){
  const owner=!state.integrated||state.workspace?.role==='owner';
  const mailboxes=state.inboxes||[],messages=state.incoming||[];
  const setup=state.mode==='demo'?'Simulated incoming mail is available in the development workspace.':'For receiving mail, configure your inbound MX record and SES receipt routing. Sending-domain verification alone does not route incoming mail.';
  return heading('Inboxes','Receive, read and reply to messages in your business mailboxes.',owner?button('inbox','＋ Create inbox','primary'):'')+`<div class="banner"><div><strong>${state.inboundEnabled?'Inbound email':'Inbound setup required'}</strong><p>${escape(setup)}</p></div></div><article class="panel"><div class="panel-title"><div><h2>Mailboxes</h2><p>Addresses belonging to this workspace.</p></div></div>${mailboxes.length?mailboxes.map(row=>`<div class="status-row"><strong>${escape(row.address)}</strong>${state.mode==='demo'?`<button class="link" data-action="simulate" data-id="${row.id}">Simulate incoming email</button>`:''}</div>`).join(''):empty('▣','No inboxes yet','Create a mailbox using a verified sending domain.',owner?button('inbox','Create inbox','primary'):'')}</article><article class="panel"><div class="panel-title"><div><h2>Incoming messages</h2><p>${messages.filter(row=>!row.read_at).length} unread</p></div>${button('refresh','Refresh')}</div>${messages.length?`<div class="table-wrap"><table class="table"><thead><tr><th>From</th><th>Subject</th><th>Mailbox</th><th>Received</th><th></th></tr></thead><tbody>${messages.map(row=>`<tr><td>${escape(row.sender)}</td><td>${row.read_at?'':`<span class="badge active">New</span> `}${escape(row.subject)}</td><td>${escape(row.address)}</td><td>${date(row.received_at)}</td><td><button class="link" data-action="incoming" data-id="${row.id}">Read</button></td></tr>`).join('')}</tbody></table></div>`:empty('✉','No incoming messages','Received messages will appear here.')}</article>`;
}
function docs() {
  return heading('API reference','Send transactional emails from your application.')+`<article class="panel"><div class="panel-title"><h2>Send email</h2><a href="#keys" class="link">Manage keys →</a></div><p><strong>POST /v1/emails</strong></p><p class="muted">Use a verified sender domain and a generated EmailPad API key. The response contains an EmailPad ID and the SES message ID.</p><div class="code">${escape(`curl -X POST ${location.origin}/v1/emails \\\n  -H "Authorization: Bearer ep_YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -H "Idempotency-Key: unique-order-id" \\\n  -d '{"from":"hello@emailpad.test","to":"success@example.com","subject":"Hello","text":"Welcome to EmailPad"}'`)}</div><h3>Response · 202</h3><div class="code">{\n  "id": "emailpad-message-id",\n  "ses_id": "provider-message-id",\n  "status": "accepted"\n}</div><h3>Delivery tracking</h3><p class="muted">EmailPad processes SES notifications from an SNS topic through an SQS subscription. Accepted means SES received the email for processing. Delivered means the recipient’s mail server accepted it.</p></article>`;
}
const views = { overview, emails, inboxes, domains, keys, suppressions, docs };
function renderPage() {
  page = location.hash.slice(1) in views ? location.hash.slice(1) : 'overview';
  document.title = `${labels[page]} | EmailPad`;
  $('#crumb').textContent = labels[page];
  document.querySelectorAll('[data-page]').forEach(link=>link.classList.toggle('active',link.dataset.page===page));
  content.innerHTML = views[page]();
  $('#email-filter')?.addEventListener('input', event => { const position=event.target.selectionStart; filter=event.target.value; renderPage(); $('#email-filter').focus(); if(position!==null) $('#email-filter').setSelectionRange(position,position); });
}
function openForm(title, description, fields, submit, actionLabel) {
  $('#modal-content').innerHTML = `<h2>${title}</h2><p>${description}</p><form id="dialog-form">${fields}<div class="error" id="form-error" role="alert"></div><div class="form-actions"><button type="button" data-action="close">Cancel</button><button class="primary">${actionLabel}</button></div></form>`;
  modal.showModal();
  $('#dialog-form').addEventListener('submit',async event=>{event.preventDefault();const submitButton=event.target.querySelector('button.primary');submitButton.disabled=true;try{await submit(Object.fromEntries(new FormData(event.target)));}catch(error){$('#form-error').textContent=error.message;}finally{submitButton.disabled=false;}});
}
function closeModal(){modal.close();}
async function handleAction(action,id) {
  if (action==='close') return closeModal();
  if (action==='refresh') return refresh();
  if (action==='copy') { await navigator.clipboard.writeText(id); return notice('Copied to clipboard.'); }
  if(action==='inbox') {
    const domain=state.domains.find(row=>row.verified&&!row.domain.includes('@'))?.domain;
    return openForm('Create inbox','Use an address under your verified domain.',`<label>Mailbox address<input name="address" type="email" required value="${domain?'support@'+escape(domain):''}"></label>`,async input=>{await request('/api/inboxes',input);closeModal();await refresh();notice('Inbox created.');},'Create inbox');
  }
  if(action==='simulate'){await request('/api/inboxes/simulate',{id});await refresh();return notice('Simulated incoming email received.');}
  if(action==='incoming'){
    const item=await request(`/api/incoming/${id}`);await request(`/api/incoming/${id}`,{});
    $('#modal-content').innerHTML=`<h2>${escape(item.subject)}</h2><p>From ${escape(item.sender)} · To ${escape(item.address)}</p><div class="incoming-body">${escape(item.body)}</div><div class="form-actions"><button data-action="close">Close</button><button class="primary" data-action="reply" data-id="${item.id}">Reply</button></div>`;modal.showModal();await refresh();return;
  }
  if(action==='reply'){
    const item=await request(`/api/incoming/${id}`);closeModal();return openForm('Reply to email','Reply from this workspace mailbox.',`<label>From<input name="from" type="email" required value="${escape(item.address)}"></label><label>To<input name="to" type="email" required value="${escape(item.sender)}"></label><label>Subject<input name="subject" required value="${escape(item.subject.startsWith('Re:')?item.subject:'Re: '+item.subject)}"></label><label>Message<textarea name="text" required></textarea></label>`,async input=>{await request('/api/send',input);closeModal();notice('Reply submitted.');await refresh();},'Send reply');
  }
  if (action==='send') {
    const domain=state.domains.find(row=>row.verified)?.domain;
    const example=state.mode==='demo'?'Try success@example.com, bounce@example.com or complaint@example.com.':'Use an authorized sender and recipient allowed by your SES account.';
    const sender=domain?(domain.includes('@')?domain:'hello@'+domain):'';
    return openForm('Send an email',example,`<label>From<input name="from" type="email" required value="${escape(sender)}"></label><label>To<input name="to" type="email" required placeholder="recipient@example.com"></label><label>Subject<input name="subject" required placeholder="Your email subject"></label><label>Message<textarea name="text" required placeholder="Write your message…"></textarea></label>`,async input=>{await request('/api/send',input);closeModal();notice('Email submitted. Delivery events will update shortly.');location.hash='emails';await refresh();},'Send email');
  }
  if (action==='domain') return openForm('Add a sending identity','Add a domain for DKIM setup or a single email address for inbox verification.',`<label>Domain or email address<input name="domain" required placeholder="example.com or hello@example.com"></label>`,async input=>{await request('/api/domains',input);closeModal();notice('Identity added. Review its verification status.');await refresh();},'Add identity');
  if (action==='verify') {await request('/api/domains/refresh',{domain:id});await refresh();return notice('Domain verification refreshed.');}
  if (action==='key') return openForm('Create API key','The full key will be shown once. Save it securely.',`<label>Name<input name="name" required placeholder="Production app" maxlength="80"></label>`,async input=>{const result=await request('/api/keys',input);$('#modal-content').innerHTML=`<h2>Your API key</h2><p>Copy this key now. It is stored as a hash and cannot be retrieved later.</p><div class="secret">${escape(result.key)}</div><div class="form-actions"><button data-action="copy" data-id="${escape(result.key)}">Copy key</button><button class="primary" data-action="close">Done</button></div>`;await refresh();},'Create key');
  if (action==='revoke') return openForm('Revoke API key','Applications using this key will lose access immediately.','',async()=>{await request('/api/keys/revoke',{id});closeModal();notice('API key revoked.');await refresh();},'Revoke key');
  if (action==='message') {const row=state.messages.find(item=>item.id===id);const events=await request(`/api/messages/${id}`);$('#modal-content').innerHTML=`<h2>Message details</h2><p>${escape(row.subject)}</p><div class="status-row"><span>Recipient</span><strong>${escape(row.recipient)}</strong></div><div class="status-row"><span>Status</span>${badge(row.status)}</div><div class="status-row"><span>Sender</span><strong>${escape(row.sender)}</strong></div><p>SES ID</p><div class="secret">${escape(row.ses_id||'Pending')}</div><h3>Delivery events</h3>${events.length?events.map(event=>`<div class="status-row"><strong>${escape(event.kind)}</strong><span>${date(event.occurred_at)}</span></div>`).join(''):'<p>Waiting for provider events.</p>'}<div class="form-actions"><button data-action="close">Close</button></div>`;modal.showModal();}
}
document.addEventListener('click',event=>{const target=event.target.closest('[data-action]');if(target) handleAction(target.dataset.action,target.dataset.id).catch(error=>notice(error.message,true));});
window.addEventListener('hashchange',()=>{filter='';renderPage();});
async function start(){const session=await request('/api/session');if(!session.authenticated){state=null;$('#shell').hidden=true;$('#login').hidden=session.integrated;$('#platform-login').hidden=!session.integrated;if(session.integrated){const url=new URL(session.portal,location.href);url.searchParams.set('open','emailpad');$('#platform-signin').href=url.href;}return;}$('#login').hidden=true;$('#platform-login').hidden=true;$('#shell').hidden=false;await refresh();}
$('#login-form').addEventListener('submit',async event=>{event.preventDefault();try{await request('/api/session',Object.fromEntries(new FormData(event.target)));await start();}catch(error){$('#login-error').textContent=error.message;}});
start().catch(error=>{document.body.textContent=error.message;}).finally(()=>$('#boot-loading')?.remove());
setInterval(()=>{if(state&&!modal.open&&document.activeElement?.id!=='email-filter')refresh().catch(error=>{if(error.status===401)start().catch(()=>{});});},4000);
