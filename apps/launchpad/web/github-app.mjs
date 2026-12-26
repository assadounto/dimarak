// Only key names and explicit per-key annotations leave the server.
export function templateKeys(body){
  const keys=new Map();
  let hint;
  for(const line of body.split(/\r?\n/)){
    const pair=line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]{0,127})\s*=(.*)$/);
    if(pair){
      const hash=pair[2].lastIndexOf('#');
      const value=pair[2].slice(0,hash).trim();
      const tag=hash>0&&/\s/.test(pair[2][hash-1])&&/^(?:"[^"]*"|'[^']*'|[^#'"]*)$/.test(value)
        ?pair[2].slice(hash+1).trim().match(/^@?(required|optional)$/i)?.[1]:undefined;
      const kind=(tag||hint||'').toLowerCase();
      keys.set(pair[1],keys.has(pair[1])&&keys.get(pair[1])!==kind?'':kind);
    }
    hint=line.match(/^\s*#\s*@?(required|optional)\s*$/i)?.[1];
  }
  if(!keys.size||keys.size>1000)throw Error('Expected 1 to 1000 template keys.');
  const byKind=kind=>[...keys.keys()].filter(name=>keys.get(name)===kind);
  return {names:[...keys.keys()],required:byKind('required'),optional:byKind('optional')};
}

import {archiveScan,scanCache} from './env-scan.mjs';
import { createHash, createCipheriv, createDecipheriv, createSign, createPrivateKey, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function githubApp(db, secret, origin, { configuration, fetcher = fetch } = {}) {
  let config = configuration ?? null;
  if (configuration === undefined) {
    try { config = JSON.parse(readFileSync(new URL('../data/github-app.local.json', import.meta.url), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const fileConfig = config?.appId && config?.clientId && config?.clientSecret && config?.privateKey && config?.slug ? config : null;
  const key = createHash('sha256').update('dimarak-github-v1:' + secret).digest();
  const digest = value => createHash('sha256').update(value).digest('hex');
  function seal(value) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
  }
  function open(value) {
    const bytes = Buffer.from(value, 'base64'), cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
  }
  db.exec(`CREATE TABLE IF NOT EXISTS github_connections(workspace_id TEXT PRIMARY KEY, token TEXT NOT NULL, login TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS github_states(hash TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS github_platform_app(id INTEGER PRIMARY KEY CHECK(id=1), credentials TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS github_apps(workspace_id TEXT PRIMARY KEY, credentials TEXT NOT NULL);`);
  const callback = origin + '/github/callback';
  function platformApp() {
    const row = db.prepare('SELECT credentials FROM github_platform_app WHERE id=1').get();
    return row ? open(row.credentials) : fileConfig;
  }
  function credentials(workspace) {
    const row = db.prepare('SELECT credentials FROM github_apps WHERE workspace_id=?').get(workspace);
    if (row) {
      const connection = db.prepare('SELECT token FROM github_connections WHERE workspace_id=?').get(workspace);
      if (connection && !open(connection.token).platform) return open(row.credentials);
    }
    return platformApp();

  }
  function issue(workspace, session, purpose) {
    const state = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM github_states WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO github_states VALUES(?,?,?)').run(
      digest(JSON.stringify([purpose,session,state])), workspace, Date.now() + 15 * 60000);
    return state;
  }
  function consume(workspace, session, purpose, state, code) {
    if (!state || state.length > 100 || !code || code.length > 256) throw new Error('Invalid GitHub callback.');
    const row = db.prepare('DELETE FROM github_states WHERE hash=? AND workspace_id=? AND expires>?')
      .run(digest(JSON.stringify([purpose,session,state])),workspace,Date.now());
    if (!row.changes) throw new Error('GitHub connection expired. Try again.');
  }
  function register(workspace, session) {
    if (platformApp()) throw new Error('A GitHub App is already configured.');
    const state = issue(workspace,session,'platform-register');
    return {
      state,
      manifest: {
        name: 'Dimarak VPS Pad',
        description: 'Allow VPS Pad to read selected repositories and deploy them to your connected server.',
        url: origin + '/', public: true,
        // GitHub validates the webhook URL even when delivery is disabled.
        hook_attributes: { url: origin + '/github/events', active: false },
        redirect_url: origin + '/github/registered', callback_urls: [callback],
        setup_url: origin + '/github/installed', setup_on_update: true,
        default_permissions: { contents: 'read', metadata: 'read' }, default_events: []
      }
    };
  }
  async function registered(workspace, session, state, code) {
    consume(workspace,session,'platform-register',state,code);
    if (platformApp()) throw new Error('A GitHub App is already configured.');
    const response = await fetcher('https://api.github.com/app-manifests/' + encodeURIComponent(code) + '/conversions', {
      method:'POST', headers:{Accept:'application/vnd.github+json','User-Agent':'Dimarak-VPS-Launchpad'},
      redirect:'error',signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error('GitHub could not finish registration.');
    const app = await response.json();
    if (!Number.isSafeInteger(app.id) || !app.client_id || !app.client_secret || !app.pem ||
        !/^[a-z0-9-]+$/i.test(app.slug || '') || app.permissions?.contents !== 'read' ||
        Object.values(app.permissions).some(level=>level !== 'read') ||
        createPrivateKey(app.pem).asymmetricKeyType !== 'rsa') throw new Error('Unexpected GitHub App settings.');
    const value = {appId:app.id,clientId:app.client_id,clientSecret:app.client_secret,slug:app.slug,privateKey:app.pem};
    db.prepare('INSERT INTO github_platform_app(id,credentials) VALUES(1,?)').run(seal(value));
    return start(workspace,session);
  }
  const headers = token => ({ Accept: 'application/vnd.github+json', ...(token?{Authorization:'Bearer '+token}:{}),
    'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Dimarak-VPS-Launchpad' });
  async function api(path, token, body) {
    const res = await fetcher('https://api.github.com' + path, { method: body ? 'POST' : 'GET',
      headers: { ...headers(token), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!res.ok) throw new Error('GitHub API request failed (' + res.status + '). Reconnect GitHub if needed.');
    return res.json();
  }
  async function exchange(config,fields) {
    const res = await fetcher('https://github.com/login/oauth/access_token', { method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, ...fields }),
      signal: AbortSignal.timeout(15000), redirect: 'error' });
    const data = await res.json();
    if (!res.ok || !data.access_token) throw new Error('GitHub authorization failed. Connect again.');
    return { access: data.access_token, refresh: data.refresh_token,
      expires: data.expires_in ? Date.now() + data.expires_in * 1000 : null };
  }
  function status(workspace) {
    const config = credentials(workspace);
    const enabled = Boolean(config);
    const row = db.prepare('SELECT login FROM github_connections WHERE workspace_id=?').get(workspace);
    return { platformReady: Boolean(platformApp()), legacy: enabled && config.clientId !== platformApp()?.clientId, configured: enabled, connected: Boolean(row), login: row?.login,
      installUrl: enabled ? 'https://github.com/apps/' + encodeURIComponent(config.slug) + '/installations/new' : null };
  }
  function start(workspace,session,purpose='connect:') {
    const config = platformApp();
    if (!config) throw new Error('Set up the GitHub App first.');
    const state = issue(workspace,session,purpose+config.clientId);
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', callback);
    url.searchParams.set('state', state);
    return url.href;
  }
  async function complete(workspace, state, code,session) {
    const config = platformApp();
    consume(workspace,session,'connect:'+config.clientId,state,code);
    const token = await exchange(config,{ code, redirect_uri: callback });
    const user = await api('/user', token.access);
    db.prepare('INSERT OR REPLACE INTO github_connections VALUES(?,?,?)').run(workspace, seal({...token,platform:true}), user.login);
  }
  const refreshing = new Map();
  async function userToken(workspace) {
    if (refreshing.has(workspace)) return refreshing.get(workspace);
    const task = (async () => {
      const row = db.prepare('SELECT token FROM github_connections WHERE workspace_id=?').get(workspace);
      if (!row) throw new Error('Connect GitHub first.');
      let token = open(row.token);
      if (token.expires && token.expires < Date.now() + 60000) {
        if (!token.refresh) throw new Error('Reconnect GitHub to refresh access.');
        token = { ...await exchange(credentials(workspace),{ grant_type: 'refresh_token', refresh_token: token.refresh }), platform: token.platform };
        const changed = db.prepare('UPDATE github_connections SET token=? WHERE workspace_id=? AND token=?').run(seal(token), workspace,row.token);
        if (!changed.changes) throw new Error('GitHub connection changed. Refresh and try again.');
      }
      return token.access;
    })();
    refreshing.set(workspace, task);
    try { return await task; } finally { refreshing.delete(workspace); }
  }
  async function pages(path, token, field) {
    const values = [];
    for (let page = 1; page <= 20; page++) {
      const result = await api(path + (path.includes('?') ? '&' : '?') + 'per_page=100&page=' + page, token);
      const items = field ? result[field] : result;
      values.push(...items);
      if (items.length < 100) break;
    }
    return values;
  }
  async function installations(workspace) {
    const token = await userToken(workspace);
    return (await pages('/user/installations', token, 'installations')).filter(item => !item.suspended_at);
  }
  async function repositoryManagers(workspace) {
    return (await installations(workspace)).map(item => {
      const login = item.account?.login;
      if (!login || !/^[a-z0-9-]+$/i.test(login) || !Number.isSafeInteger(item.id)) return null;
      const base = item.account.type === 'Organization'
        ? 'https://github.com/organizations/' + encodeURIComponent(login) + '/settings/installations/'
        : 'https://github.com/settings/installations/';
      return { id: item.id, login, url: base + item.id };
    }).filter(Boolean);
  }
  async function repositories(workspace) {
    const token = await userToken(workspace);
    const installed = await installations(workspace);
    const repos = [];
    for (const installation of installed) {
      for (const repo of await pages('/user/installations/' + installation.id + '/repositories', token, 'repositories')) {
        if (repo.permissions?.pull !== false) repos.push({ id: repo.id, fullName: repo.full_name,
          defaultBranch: repo.default_branch, private: repo.private, installationId: installation.id });
      }
    }
    return repos;
  }
  async function branches(workspace, name) {
    const repo = (await repositories(workspace)).find(r => r.fullName.toLowerCase() === name.toLowerCase());
    if (!repo) throw new Error('Repository is not accessible through the connected GitHub App.');
    return (await pages('/repos/' + repo.fullName + '/branches', await userToken(workspace))).map(b => b.name);
  }
  async function commits(workspace,name,branch){
    if(typeof branch!=='string'||!(await branches(workspace,name)).includes(branch))throw Error('Choose an accessible branch.');
    const rows=await api('/repos/'+name+'/commits?per_page=20&sha='+encodeURIComponent(branch),await userToken(workspace));
    return rows.filter(r=>/^[a-f0-9]{40}$/.test(r.sha)).map(r=>({
      sha:r.sha,title:String(r.commit.message).split('\n')[0].slice(0,120),date:r.commit.committer?.date
    }));
  }
  async function source(workspace,name,branch,inspect=false,root=''){
    const repo=(await repositories(workspace)).find(r=>r.fullName.toLowerCase()===name.toLowerCase());
    if(!repo)throw new Error('Connect this repository to GitHub first.');
    const token=await userToken(workspace),base='/repos/'+repo.fullName;
    const {sha}=await api(base+'/commits/'+encodeURIComponent(branch),token);
    if(!/^[a-f0-9]{40}$/.test(sha))throw new Error('GitHub returned an invalid revision.');
    if(!inspect)return {repo,sha};
    return inspectSource(repo,sha,token,inspect,root);
  }
  async function inspectSource(repo,sha,token,inspect,root){
    const base='/repos/'+repo.fullName;
    const folder=base+'/contents'+(root?'/'+root:'');
    const files=(await api(folder+'?ref='+sha,token)).filter(f=>f.type==='file').map(f=>f.name);
    if(inspect==='env-template'){
      const template=['.env.example','.env.sample','.env.template'].find(name=>files.includes(name));
      if(!template)throw Error('No environment template found in the project folder.');
      const file=await api(folder+'/'+template+'?ref='+sha,token);
      if(file.type!=='file'||file.encoding!=='base64'||file.size>262144)throw Error('Unsupported template file.');
      const body=Buffer.from(file.content,'base64').toString('utf8');
      return {sha,template,...templateKeys(body)};
    }
    let pkg={};
    if(files.includes('package.json')&&!files.includes('Dockerfile')){
      const file=await api(folder+'/package.json?ref='+sha,token);
      pkg=JSON.parse(Buffer.from(file.content,'base64').toString());
    }
    let python;
    const entry=['main.py','app.py','server.py'].find(f=>files.includes(f));
    if(entry&&!files.includes('Dockerfile')&&!files.includes('manage.py')){
      const file=await api(folder+'/'+entry+'?ref='+sha,token);
      if(file.type==='file'&&file.encoding==='base64'&&file.size<=262144){
        python=Buffer.from(file.content,'base64').toString('utf8').match(/\b(FastAPI|Starlette|Flask)\s*\(/)?.[1];
      }
    }
    return {repo,sha,files,pkg,python};
  }
  function appJwt(config) {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const time = Math.floor(Date.now() / 1000);
    const content = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iat: time - 60, exp: time + 540, iss: String(config.appId) });
    const signature = createSign('RSA-SHA256').update(content).sign(config.privateKey, 'base64url');
    return content + '.' + signature;
  }
  async function deploymentToken(installationId, repositoryId, workspace, name) {
    const permitted = (await repositories(workspace)).some(repo =>
      repo.id === repositoryId && repo.installationId === installationId &&
      repo.fullName.toLowerCase() === name.toLowerCase());
    if (!permitted) throw new Error('Repository access was removed.');
    const config = credentials(workspace);
    if (!config || !Number.isSafeInteger(installationId) || !Number.isSafeInteger(repositoryId)) throw new Error('Invalid GitHub installation.');
    const result = await api('/app/installations/' + installationId + '/access_tokens', appJwt(config),
      { repository_ids: [repositoryId], permissions: { contents: 'read' } });
    return result.token;
  }
  function disconnect(workspace) {
    db.prepare('DELETE FROM github_states WHERE workspace_id=?').run(workspace);
    db.prepare('DELETE FROM github_connections WHERE workspace_id=?').run(workspace);
  }
  async function pullState(workspace,repo,pr,repoId){
    const result=await api('/repos/'+repo+'/pulls/'+pr,await userToken(workspace));
    if(result.number!==pr||result.base?.repo?.id!==repoId)throw new Error('Unexpected pull request.');
    return result.state;
  }
  // Dedicated stack grants use the App installation. Never save a contributor's
  // personal OAuth token or replace the workspace's normal GitHub connection.
  async function grantStack(workspace,session,state,code,name,purpose='stack:'){
    const config=platformApp();
    consume(workspace,session,purpose+config.clientId,state,code);
    const token=await exchange(config,{code,redirect_uri:callback});
    const repo=await api('/repos/'+name,token.access);
    if(repo.full_name.toLowerCase()!==name.toLowerCase()||!repo.permissions?.admin)
      throw Error('A repository administrator must approve access.');
    const installation=await api('/repos/'+name+'/installation',appJwt(config));
    return {kind:'grant',app:config.appId,id:repo.id,installation:installation.id,repository:repo.full_name};
  }
  async function stackToken(workspace,source){
    if(source.kind==='workspace')return deploymentToken(source.installation,source.id,workspace,source.repository);
    if(source.kind==='public')return null;
    const app=platformApp();
    if(source.kind!=='grant'||!app||app.appId!==source.app)throw Error('Authorize this repository again.');
    const response=await api('/app/installations/'+source.installation+'/access_tokens',appJwt(app),
      {repository_ids:[source.id],permissions:{contents:'read'}});
    if(!response.token)throw Error('GitHub grant unavailable.');
    return response.token;
  }
  async function stackSource(workspace,repository,branch,source,headOnly=false){
    if(!source){
      try{
        const r=await api('/repos/'+repository,null);
        if(r.private===false)source={kind:'public',id:r.id,repository:r.full_name};
      }catch{}
      if(!source){
        const r=(await repositories(workspace)).find(r=>r.fullName.toLowerCase()===repository.toLowerCase());
        if(!r)throw Error('Install the GitHub App for this repository and authorize access.');
        source={kind:'workspace',id:r.id,installation:r.installationId,repository:r.fullName};
      }
    }
    const token=await stackToken(workspace,source);
    const path='/repos/'+repository;
    const info=await api(path,token);
    if(!Number.isSafeInteger(source.id)||info.id!==source.id||info.full_name.toLowerCase()!==repository.toLowerCase()||
        source.repository.toLowerCase()!==repository.toLowerCase()||(!token&&info.private!==false))
      throw Error('Repository identity or access changed.');
    branch=branch||info.default_branch;
    if(!/^[A-Za-z0-9_./-]{1,200}$/.test(branch)||branch.includes('..'))throw Error('Invalid branch.');
    const ref=await api(path+'/branches/'+encodeURIComponent(branch),token);
    if(ref.name!==branch||!/^([a-f0-9]{40})$/.test(ref.commit.sha))throw Error('Branch unavailable.');
    if(headOnly)return {sha:ref.commit.sha,token,source};
    const rows=await api(path+'/commits?per_page=20&sha='+ref.commit.sha,token);
    const commits=rows.filter(r=>/^[a-f0-9]{40}$/.test(r.sha)).map(r=>({sha:r.sha,title:String(r.commit.message).split('\n')[0].slice(0,120),date:r.commit.committer?.date}));
    if(commits[0]?.sha!==ref.commit.sha)throw Error('Refresh the branch.');
    return {source:{...source,branch},commits,token};
  }
  // Coalesce overlapping checks only. Every later scan resolves fresh authorization and branch state.
  const resolving=new Map();
  function environmentRevision(workspace,repository,branch,entry){
    const key=JSON.stringify([workspace,repository,branch,entry]);
    if(!resolving.has(key)){
      const task=entry?stackSource(workspace,repository,branch,entry,true).then(({sha,token,source})=>
        ({id:source.id,sha,token})):
        source(workspace,repository,branch).then(async({repo,sha})=>({id:repo.id,sha,token:await userToken(workspace)}));
      resolving.set(key,task.finally(()=>resolving.delete(key)));
    }
    return resolving.get(key);
  }
  async function linkedTemplate(workspace,repository,branch,source,root){
    const {sha,token}=await environmentRevision(workspace,repository,branch,source);
    return inspectSource({fullName:repository},sha,token,'env-template',root);
  }
  const scans=scanCache();
  async function scanEnvironment(workspace,repository,branch,entry,root=''){
    const {id,sha,token}=await environmentRevision(workspace,repository,branch,entry);
    return scans(workspace,id,sha,root,async()=>{
      const res=await fetcher('https://api.github.com/repos/'+repository+'/tarball/'+sha,
        {headers:headers(token),redirect:'manual',signal:AbortSignal.timeout(8000)});
      await res.body?.cancel();
      if(res.status!==302)throw Error('Archive unavailable.');
      return archiveScan(res.headers.get('location'),root);
    });
  }
  return { scanEnvironment,linkedTemplate,stackSource,grantStack, commits, pullState, source, status, register, registered, start, complete, repositories, repositoryManagers, branches, deploymentToken, disconnect };
}
