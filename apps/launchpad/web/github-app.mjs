import { createHash, createCipheriv, createDecipheriv, createSign, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

export function githubApp(db, secret, origin, { configuration, fetcher = fetch } = {}) {
  let config = configuration ?? null;
  if (configuration === undefined) {
    try { config = JSON.parse(readFileSync(new URL('../data/github-app.local.json', import.meta.url), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const enabled = Boolean(config?.appId && config?.clientId && config?.clientSecret && config?.privateKey && config?.slug);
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
    CREATE TABLE IF NOT EXISTS github_states(hash TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, expires INTEGER NOT NULL);`);
  const callback = origin + '/github/callback';
  const headers = token => ({ Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'Dimarak-VPS-Launchpad' });
  async function api(path, token, body) {
    const res = await fetcher('https://api.github.com' + path, { method: body ? 'POST' : 'GET',
      headers: { ...headers(token), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!res.ok) throw new Error('GitHub API request failed (' + res.status + '). Reconnect GitHub if needed.');
    return res.json();
  }
  async function exchange(fields) {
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
    const row = db.prepare('SELECT login FROM github_connections WHERE workspace_id=?').get(workspace);
    return { configured: enabled, connected: Boolean(row), login: row?.login,
      installUrl: enabled ? 'https://github.com/apps/' + encodeURIComponent(config.slug) + '/installations/new' : null };
  }
  function start(workspace) {
    if (!enabled) throw new Error('GitHub App is not configured on the server.');
    const state = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM github_states WHERE expires<?').run(Date.now());
    db.prepare('INSERT INTO github_states VALUES(?,?,?)').run(digest(state), workspace, Date.now() + 600000);
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', config.clientId);
    url.searchParams.set('redirect_uri', callback);
    url.searchParams.set('state', state);
    return url.href;
  }
  async function complete(workspace, state, code) {
    if (!enabled || !state || !code || state.length > 100) throw new Error('Invalid GitHub callback.');
    const consumed = db.prepare('DELETE FROM github_states WHERE hash=? AND workspace_id=? AND expires>?')
      .run(digest(state), workspace, Date.now());
    if (!consumed.changes) throw new Error('GitHub connection expired. Try again.');
    const token = await exchange({ code, redirect_uri: callback });
    const user = await api('/user', token.access);
    db.prepare('INSERT OR REPLACE INTO github_connections VALUES(?,?,?)').run(workspace, seal(token), user.login);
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
        token = await exchange({ grant_type: 'refresh_token', refresh_token: token.refresh });
        db.prepare('UPDATE github_connections SET token=? WHERE workspace_id=?').run(seal(token), workspace);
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
  function appJwt() {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const time = Math.floor(Date.now() / 1000);
    const content = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iat: time - 60, exp: time + 540, iss: String(config.appId) });
    const signature = createSign('RSA-SHA256').update(content).sign(config.privateKey, 'base64url');
    return content + '.' + signature;
  }
  async function deploymentToken(installationId, repositoryId) {
    if (!enabled || !Number.isSafeInteger(installationId) || !Number.isSafeInteger(repositoryId)) throw new Error('Invalid GitHub installation.');
    const result = await api('/app/installations/' + installationId + '/access_tokens', appJwt(),
      { repository_ids: [repositoryId], permissions: { contents: 'read' } });
    return result.token;
  }
  function disconnect(workspace) { db.prepare('DELETE FROM github_connections WHERE workspace_id=?').run(workspace); }
  return { status, start, complete, repositories, repositoryManagers, branches, deploymentToken, disconnect };
}
