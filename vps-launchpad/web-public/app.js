const $ = selector => document.querySelector(selector);
const loadingView = '<div class="view-skeleton" role="status" aria-label="Loading"><i></i><i></i><i></i></div>';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dialog = $('#dialog');
const labels = { overview: 'Overview', projects: 'Projects', agents: 'VPS servers', github: 'GitHub', guide: 'Setup guide' };
let state;
let page = 'overview';

async function request(path, method = 'GET', body) {
  const response = await fetch(path, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await response.json();
  if (!response.ok) { const error = new Error(data.error || 'Request failed.'); error.status = response.status; throw error; }
  return data;
}
function message(text, error = false) {
  const notice = $('#notice'); notice.textContent = text; notice.className = `notice${error ? ' error' : ''}`; notice.hidden = false;
}
const owner = () => state.workspace.role === 'owner';
const action = (name, text, kind = 'secondary', id = '') => `<button class="button ${kind}" data-action="${name}"${id ? ` data-id="${escape(id)}"` : ''}>${text}</button>`;
const title = (name, description, buttons = '') => `<div class="heading"><div><h1>${name}</h1><p>${description}</p></div><div class="actions">${buttons}</div></div>`;
const date = value => new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const serviceChips = plan => [...new Set(plan.environments.flatMap(env => [env.postgres && 'PostgreSQL', env.redis && 'Redis', env.prisma && 'Prisma', env.actions && 'GitHub Actions'].filter(Boolean)))].map(service => `<span class="chip">${service}</span>`).join(' ') || '<span class="muted">Application only</span>';
function projectTable(plans) {
  if (!plans.length) return `<div class="empty"><div class="empty-icon">▤</div><h3>No deployment plans yet</h3><p>Connect a GitHub project, set its environment and prepare it for your VPS.</p>${owner() ? action('create', 'Create project', 'primary') : ''}</div>`;
  return `<div class="table-wrap"><table><thead><tr><th>Project</th><th>VPS</th><th>Environments</th><th>Status</th><th>Updated</th><th></th></tr></thead><tbody>${plans.map(project => `<tr><td><strong>${escape(project.plan.app)}</strong><small>${escape(project.plan.repository)}</small></td><td>${escape(project.plan.vps)}<small>SSH port ${project.plan.sshPort}</small></td><td>${project.plan.environments.length}</td><td><span class="badge">● Plan ready</span></td><td>${date(project.updatedAt)}</td><td>${action('details', 'View plan →', 'link', project.id)}</td></tr>`).join('')}</tbody></table></div>`;
}
function overview() {
  const count = state.plans.length;
  const servers = new Set(state.plans.map(item => `${item.plan.vps}:${item.plan.sshPort}`)).size;
  const environments = state.plans.reduce((sum, item) => sum + item.plan.environments.length, 0);
  return title('Overview', 'Plan and deploy your GitHub applications to a VPS you control.', owner() ? action('create', '＋ Create project', 'primary') : '') +
    `<div class="welcome"><div><h2>Your deployment workspace</h2><p>Connect your VPS agent and deploy production and development environments from this console.</p><a href="#guide" class="text-link">How to deploy →</a></div><div class="welcome-side"><span class="server-icon">▥</span><div><strong>Bring your own VPS</strong><small>Ubuntu or Debian · Docker · HTTPS</small></div></div></div>` +
    `<div class="metrics"><article><span class="metric-icon">▣</span><div><small>Project plans</small><strong>${count}</strong></div></article><article><span class="metric-icon blue">▥</span><div><small>VPS addresses</small><strong>${servers}</strong></div></article><article><span class="metric-icon violet">⌘</span><div><small>Environments</small><strong>${environments}</strong></div></article></div>` +
    `<section class="panel"><div class="panel-heading"><div><h2>Recent projects</h2><p>Deployment plans saved in this workspace.</p></div><a href="#projects" class="text-link">View all projects →</a></div>${projectTable(state.plans.slice(0,5))}</section>` +
    `<section class="panel"><div class="panel-heading"><h2>Get started</h2></div><div class="steps"><div><span>1</span><div><strong>Create a deployment plan</strong><p>Set the repository, VPS, domains and services.</p></div></div><div><span>2</span><div><strong>Connect your VPS</strong><p>Install the agent using the one-time enrollment token.</p></div></div><div><span>3</span><div><strong>Deploy your app</strong><p>Run checks, deploy and view status and logs in project details.</p></div></div></div></section>`;
}
function projects() {
  return title('Projects', 'Manage your workspace deployment plans.', owner() ? action('import', 'Import from server') + action('create', '＋ Create project', 'primary') : '') + `<section class="panel"><div class="panel-heading"><h2>Project plans <span class="count">${state.plans.length}</span></h2></div>${projectTable(state.plans)}</section>`;
}
async function agentsPage() {
  const { agents } = await request('/api/agents');
  return title('VPS servers', 'Connect your own VPS to run deployments from the console.', owner() ? action('add-server', '＋ Add VPS', 'primary') : '') +
    `<section class="panel"><div class="panel-heading"><h2>Registered servers</h2></div>${agents.length ? agents.map(agent =>
      `<div class="server-row"><div><strong>${escape(agent.address)}</strong><p>${agent.pending ? 'Waiting for enrollment' : agent.lastSeen && Date.now() - Date.parse(agent.lastSeen) < 120000 ? 'Online' : 'Offline'}</p></div>${owner() ? action('revoke','Revoke','danger',agent.id) : ''}</div>`).join('') :
      `<div class="empty"><h3>No connected servers</h3><p>Add a VPS and install the Launchpad agent to connect it.</p>${owner() ? action('add-server','Add VPS','primary') : ''}</div>`}</section>`;
}
async function renderAgents() {
  const view = $('#view');
  view.innerHTML = loadingView;
  try { const content = await agentsPage(); if (page === 'agents') view.innerHTML = content; }
  catch (error) { if (page === 'agents') { view.innerHTML = ''; message(error.message, true); } }
}
async function githubPage() {
  const status = await request('/api/github');
  return title('GitHub integration', 'Connect repositories to your workspace for deployment.') +
    `<section class="panel guide"><h2>GitHub App</h2><p>${!status.configured ? 'The Dimarak GitHub App needs to be configured by the platform administrator.' : status.connected ? 'Connected as ' + escape(status.login) + '.' : 'Connect a GitHub account to select repositories.'}</p>
    ${owner() && status.configured ? status.connected ? action('github-disconnect','Disconnect','secondary') + ` <a class="button primary" href="${escape(status.installUrl)}" target="_blank" rel="noopener noreferrer">Install or manage app ↗</a>` : action('github-connect','Connect GitHub','primary') : ''}
    ${!status.configured ? '<h2>Administrator setup</h2><p>Create a GitHub App with Contents read-only and Metadata read-only permissions. Configure its callback URL as <code>' + escape(location.origin + '/github/callback') + '</code>. Add its credentials to the server as described in WEB-DEPLOYMENT.md.</p>' : ''}
    ${status.connected ? '<h2>Repositories</h2><div id="github-repos"><p>Loading repositories…</p></div><p>Install the app on your GitHub account or organization and grant access to the repositories you want to deploy.</p>' : ''}</section>`;
}
async function renderGithub() {
  const view = $('#view'); view.innerHTML = loadingView;
  try {
    const content = await githubPage(); if (page !== 'github') return;
    view.innerHTML = content;
    const target = $('#github-repos');
    if (target) {
      const { repositories } = await request('/api/github/repositories');
      target.innerHTML = repositories.length ? repositories.map(repo => `<div class="server-row"><strong>${escape(repo.fullName)}</strong><span class="chip">${repo.private ? 'Private' : 'Public'}</span></div>`).join('') : '<p>No repositories available yet. Install the app and grant repository access.</p>';
    }
  } catch (error) { if (page === 'github') { if (view.querySelector('.view-skeleton')) view.innerHTML = ''; message(error.message, true); } }
}
function guide() {
  return title('Setup guide', 'Connect a VPS and deploy from the Dimarak console.') + `<section class="panel guide"><h2>1. Prepare your VPS</h2><p>Use a dedicated Ubuntu or Debian server with root or sudo access, systemd, Python 3, curl, SSH and outbound HTTPS. Point your app domain’s DNS record to the VPS. The Launchpad console must have a public HTTPS address for remote agents.</p><h2>2. Connect the agent</h2><p>Create a project with the VPS address. Open the project and select Connect VPS. Run the displayed installer on your VPS and paste the one-time token when prompted. The agent runs as root to manage Docker and the reverse proxy.</p><h2>3. Deploy</h2><p>Choose an environment, run checks and deploy. Enter an HTTPS certificate contact email if your proxy setup requires one. Public GitHub repositories work without a token. Private repositories require GitHub CLI and a repository-scoped token entered during installation.</p><h2>4. Operate</h2><p>Open project details to view status and logs, scale replicas, set environment variables and create encrypted local backups. Redeploy to apply variable changes. Operations appear in the history.</p><h2>CLI fallback</h2><p>The original CLI remains available for advanced operations, including backups and team SSH access.</p><a class="button secondary" href="/api/cli/download" download="vps-launchpad-0.20.0.tgz">Download CLI</a><pre>npm install -g ./vps-launchpad-0.20.0.tgz</pre></section>`;
}
function render() {
  const candidate = location.hash.slice(1);
  page = Object.hasOwn(labels, candidate) ? candidate : 'overview';
  $('#crumb').textContent = labels[page];
  document.querySelectorAll('[data-page]').forEach(link => link.classList.toggle('active', link.dataset.page === page));
  if (page === 'agents') { renderAgents(); return; }
  if (page === 'github') { renderGithub(); return; }
  $('#view').innerHTML = ({ overview, projects, guide })[page]();
}
async function refresh() {
  state = await request('/api/plans');
  $('#workspace-name').textContent = state.workspace.workspaceName;
  $('#workspace-role').textContent = owner() ? 'Workspace owner' : 'Workspace member';
  render();
}
function envFields(name, env = {}) {
  return `<fieldset class="environment" id="${name}-fields"><legend>${name === 'production' ? 'Production' : 'Development'} environment</legend><div class="field-grid"><label>Git branch<input name="${name}.branch" value="${escape(env.branch || (name === 'production' ? 'main' : 'dev'))}" required></label><label>Application hostname<input name="${name}.domain" placeholder="${name === 'production' ? 'api.example.com' : 'dev-api.example.com'}" value="${escape(env.domain || '')}" required></label><label>VPS loopback port<input name="${name}.hostPort" type="number" min="1024" max="65535" value="${env.hostPort || (name === 'production' ? 13000 : 13001)}" required></label></div><div class="checks">${['postgres','redis','prisma','actions'].map((key,index) => `<label><input type="checkbox" name="${name}.${key}" ${env[key] ? 'checked' : ''}> ${['PostgreSQL','Redis','Prisma migrations','GitHub Actions'][index]}</label>`).join('')}</div></fieldset>`;
}
function openForm(project, imported) {
  const plan = project?.plan || imported?.plan || { repository: '', app: '', vps: '', appPort: 3000, sshPort: 22, environments: [] };
  const production = plan.environments.find(env => env.name === 'production');
  const development = plan.environments.find(env => env.name === 'development');
  $('#dialog-body').innerHTML = `<div class="dialog-heading"><div><h2>${project ? 'Edit project' : 'Create project'}</h2><p>Set up a deployment plan for your own VPS.</p></div>${action('close','×','icon')}</div><form id="project-form"><div class="field-grid"><label>GitHub repository<input name="repository" placeholder="owner/repository" value="${escape(plan.repository)}" required maxlength="201"></label><label>App name<input name="app" placeholder="my-app" value="${escape(plan.app)}" required maxlength="40"></label><label>VPS IP or hostname<input name="vps" placeholder="203.0.113.10" value="${escape(plan.vps)}" required></label><label>SSH port<input name="sshPort" type="number" min="1" max="65535" value="${plan.sshPort}" required></label><label>App container port<input name="appPort" type="number" min="1" max="65535" value="${plan.appPort}" required></label></div>${envFields('production', production)}<label class="toggle"><input type="checkbox" id="add-development" ${development ? 'checked' : ''}> Add a separate development environment</label>${envFields('development', development)}<p class="form-error" id="form-error" role="alert"></p><div class="dialog-actions">${action('close','Cancel')}<button type="submit" class="button primary">${project ? 'Save changes' : 'Create project'}</button></div></form>`;
  const dev = $('#development-fields');
  if (imported) {
    $('#dialog-body h2').textContent = 'Review imported project';
    $('#project-form [type=submit]').textContent = 'Import project';
  }
  if (imported) $('#project-form').insertAdjacentHTML('afterbegin', '<p class="notice">Review the imported settings and enter the actual Git branches before saving. No deployment will run.</p>');
  if (imported) {
    for (const env of plan.environments) $('#project-form').elements[`${env.name}.branch`].value = '';
    for (const key of ['repository','app','vps']) $('#project-form').elements[key].readOnly = true;
  }
  function toggleDevelopment() { const enabled = $('#add-development').checked; dev.hidden = !enabled; dev.disabled = !enabled; }
  $('#add-development').addEventListener('change', toggleDevelopment); toggleDevelopment();
  $('#project-form').addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const plan = { repository: data.get('repository'), app: data.get('app'), vps: data.get('vps'), sshPort: Number(data.get('sshPort')), appPort: Number(data.get('appPort')), environments: [] };
    for (const name of ['production', ...($('#add-development').checked ? ['development'] : [])]) {
      plan.environments.push({ name, branch: data.get(`${name}.branch`), domain: data.get(`${name}.domain`), hostPort: Number(data.get(`${name}.hostPort`)), postgres: data.has(`${name}.postgres`), redis: data.has(`${name}.redis`), prisma: data.has(`${name}.prisma`), actions: data.has(`${name}.actions`) });
    }
    const submit = event.currentTarget.querySelector('[type=submit]'); submit.disabled = true;
    try {
      const saved = await request(project ? `/api/plans/${project.id}` : '/api/plans', project ? 'PATCH' : 'POST', { plan, version: project?.version, discoveryId: imported?.discoveryId });
      dialog.close(); await refresh(); message('Deployment plan saved.'); await showDetails(saved.id);
    } catch (error) { $('#form-error').textContent = error.message; } finally { submit.disabled = false; }
  });
  dialog.showModal();
  if (!imported) void hydrateGithubForm(plan);
}
async function importFromServer() {
  $('#dialog-body').innerHTML = `<div class="dialog-heading"><div><h2>Import from server</h2><p>Find existing Launchpad deployments on a connected VPS.</p></div>${action('close','×','icon')}</div><div id="import-content">${loadingView}</div>`;
  if (!dialog.open) dialog.showModal();
  const target = $('#import-content');
  try {
    const { agents } = await request('/api/agents');
    if (!target.isConnected || !dialog.open) return;
    const online = agents.filter(a => a.lastSeen && Date.now() - Date.parse(a.lastSeen) < 120000);
    if (!online.length) {
      target.innerHTML = '<div class="empty"><strong>No online VPS agents</strong><p>Connect a VPS agent first, then return to import.</p><a class="button secondary" href="#agents" id="import-servers">View VPS servers</a></div>';
      $('#import-servers').addEventListener('click', () => dialog.close());
      return;
    }
    target.innerHTML = `<label>Connected VPS<select id="import-agent">${online.map(a => `<option value="${escape(a.id)}">${escape(a.address)}</option>`).join('')}</select></label><p class="muted">Scans Launchpad deployment metadata under /opt/apps. Existing services remain untouched.</p><div class="dialog-actions"><button class="button primary" id="scan-server">Scan server</button></div><div id="scan-results" aria-live="polite"></div>`;
    const results = $('#scan-results'), scan = $('#scan-server'), select = $('#import-agent');
    select.addEventListener('change', () => { results.innerHTML = ''; });
    scan.addEventListener('click', async () => {
      scan.disabled = select.disabled = true;
      results.innerHTML = '<div class="fetch-feedback"><span class="fetch-spinner" aria-hidden="true"></span> Scanning VPS projects…</div>';
      try {
        const { id } = await request(`/api/agents/${select.value}/discover`, 'POST', {});
        const deadline = Date.now() + 120000;
        let result;
        do {
          await new Promise(resolve => setTimeout(resolve, 2000));
          if (!results.isConnected || !dialog.open) return;
          result = await request(`/api/discoveries/${id}`);
        } while (['queued','running'].includes(result.status) && Date.now() < deadline);
        if (!results.isConnected || !dialog.open) return;
        if (result.status !== 'succeeded') throw new Error(result.error || 'Scan timed out. Check the VPS agent.');
        if (!result.plans.length) {
          results.innerHTML = '<p class="notice">No supported Launchpad deployments found on this VPS.</p>';
          return;
        }
        results.innerHTML = '<h3>Discovered projects</h3>' + result.plans.map((p, i) => {
          const exists = state.plans.some(existing => existing.plan.app === p.app && existing.plan.vps === p.vps);
          return `<div class="server-row"><div><strong>${escape(p.app)}</strong><p>${escape(p.repository)} · ${p.environments.length} environment(s)</p></div><button class="button secondary" data-import-index="${i}" ${exists ? 'disabled' : ''}>${exists ? 'Already imported' : 'Review'}</button></div>`;
        }).join('');
        results.querySelectorAll('[data-import-index]').forEach(button => button.addEventListener('click', () => {
          const plan = result.plans[Number(button.dataset.importIndex)];
          dialog.close(); openForm(undefined, { plan, discoveryId: id });
        }));
      } catch (error) {
        if (results.isConnected) {
          results.replaceChildren();
          const notice = document.createElement('p'); notice.className = 'notice error'; notice.textContent = error.message; results.append(notice);
        }
      } finally { scan.disabled = select.disabled = false; }
    });
  } catch (error) {
    if (target.isConnected) { target.textContent = error.message; }
  }
}
async function hydrateGithubForm(plan, imported = false) {
  const form = $('#project-form'); if (!form) return;
  const input = form.elements.repository;
  const submit = form.querySelector('[type=submit]');
  const feedback = document.createElement('div');
  feedback.className = 'fetch-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  form.querySelector('.field-grid').after(feedback);
  function progress(label) {
    feedback.className = 'fetch-feedback is-loading';
    feedback.innerHTML = '<span class="fetch-spinner" aria-hidden="true"></span><span></span>';
    feedback.lastElementChild.textContent = label;
    submit.disabled = true;
  }
  function done() { feedback.className = 'fetch-feedback'; feedback.textContent = ''; submit.disabled = false; }
  function failed(message, retry, blockSubmit = false) {
    feedback.className = 'fetch-feedback fetch-error';
    feedback.replaceChildren();
    const text = document.createElement('span'); text.textContent = message;
    const button = document.createElement('button'); button.type = 'button';
    button.className = 'button secondary'; button.textContent = 'Retry';
    button.addEventListener('click', () => void retry());
    feedback.append(text, button); submit.disabled = blockSubmit;
  }
  let status, repositories;
  async function initialize() {
    progress('Connecting to GitHub…');
    try {
      status = await request('/api/github'); if (!form.isConnected) return;
      if (!status.configured) { done(); return; }
      if (status.connected) {
        progress('Fetching repositories from GitHub…');
        ({ repositories } = await request('/api/github/repositories'));
        if (!form.isConnected) return;
      }
      done();
    } catch (error) {
      if (form.isConnected) failed('Could not fetch GitHub repositories: ' + error.message, () => {
        feedback.remove();
        return hydrateGithubForm(plan, imported);
      });
    }
  }
  await initialize();
  if (!form.isConnected || !status?.configured || (status.connected && !repositories)) return;
  if (!status.connected) {
    input.insertAdjacentHTML('afterend', '<small><a href="#github" class="text-link" id="form-github-link">Connect GitHub to select a repository</a></small>');
    $('#form-github-link').addEventListener('click', () => dialog.close()); return;
  }
  const select = document.createElement('select'); select.name = 'repository'; select.required = true;
  function fillRepositories(selected) {
    select.innerHTML = '<option value="">Select a repository</option>' + repositories.map(repo => `<option value="${escape(repo.fullName)}">${escape(repo.fullName)}${repo.private ? ' · Private' : ''}</option>`).join('');
    select.value = repositories.some(repo => repo.fullName === selected) ? selected : '';
  }
  fillRepositories(plan.repository || '');
  input.replaceWith(select); select.value = plan.repository || '';
  const controls = document.createElement('div');
  controls.className = 'repo-controls';
  select.closest('.field-grid').insertAdjacentElement('afterend', controls);
  controls.innerHTML = '<details><summary>Add GitHub repositories</summary><p>Grant the Dimarak GitHub App access on GitHub, then refresh this list. Your project draft stays here.</p><div class="repo-links">Loading installation settings…</div><div class="dialog-actions"><button type="button" class="button secondary" data-refresh-repos>Refresh repositories</button></div><p class="repo-feedback" role="status"></p></details>';
  const links = controls.querySelector('.repo-links'), repoFeedback = controls.querySelector('.repo-feedback');
  request('/api/github/installations').then(({ installations }) => {
    if (!form.isConnected) return;
    links.innerHTML = installations.map(item => `<a class="text-link" href="${escape(item.url)}" target="_blank" rel="noopener noreferrer">Manage ${escape(item.login)} repositories ↗</a>`).join('') +
      ' <a class="text-link" href="' + escape(status.installUrl) + '" target="_blank" rel="noopener noreferrer">Install on another account ↗</a>' +
      ' <a class="text-link" href="https://github.com/new" target="_blank" rel="noopener noreferrer">Create a repository on GitHub ↗</a>';
  }).catch(error => { links.textContent = error.message; });
  controls.querySelector('[data-refresh-repos]').addEventListener('click', async event => {
    const button = event.currentTarget; button.disabled = true; repoFeedback.innerHTML = '<span class="fetch-spinner" aria-hidden="true"></span> Refreshing repositories…';
    try {
      const result = await request('/api/github/repositories');
      if (!form.isConnected) return;
      const selected = select.value;
      repositories = result.repositories; fillRepositories(selected);
      repoFeedback.textContent = `${repositories.length} repositories available.`;
    } catch (error) { repoFeedback.textContent = error.message; }
    finally { button.disabled = false; }
  });
  let branchRequest = 0;
  async function loadBranches(initial) {
    const requestId = ++branchRequest;
    const name = select.value;
    if (!name) { done(); return; }
    progress('Fetching branches for ' + name + '…');
    try {
      const { branches } = await request('/api/github/branches?repository=' + encodeURIComponent(name));
      if (!form.isConnected || select.value !== name || requestId !== branchRequest) return;
      const repo = repositories.find(item => item.fullName === name);
      if (!repo) { done(); return; }
    for (const env of ['production','development']) {
      const old = form.elements[`${env}.branch`]; if (!old) continue;
      const previous = initial ? old.value : env === 'production' ? repo.defaultBranch : 'dev';
      const field = document.createElement('select'); field.name = old.name; field.required = true;
      field.innerHTML = branches.map(branch => `<option value="${escape(branch)}">${escape(branch)}</option>`).join('');
      if (imported && initial && !previous) {
        field.insertAdjacentHTML('afterbegin', '<option value="">Confirm deployed branch</option>');
        field.value = '';
      } else if (branches.includes(previous)) field.value = previous;
      else if (branches.includes(repo.defaultBranch)) field.value = repo.defaultBranch;
      old.replaceWith(field);
    }
      done();
      feedback.className = 'fetch-feedback fetch-success';
      feedback.textContent = branches.length + ' branches loaded.';
    } catch (error) {
      if (form.isConnected && requestId === branchRequest)
        failed('Could not fetch branches: ' + error.message, () => loadBranches(initial), true);
    }
  }
  select.addEventListener('change', () => void loadBranches(false));
  if (select.value) await loadBranches(true);
}
async function showDetails(id) {
  const project = await request(`/api/plans/${id}`), plan = project.plan;
  const name = `${plan.app}.dimarak-vps.json`;
  $('#dialog-body').innerHTML = `<div class="dialog-heading"><div><h2>${escape(plan.app)}</h2><p>${escape(plan.repository)} · ${escape(plan.vps)}</p></div>${action('close','×','icon')}</div><div class="detail-grid"><div><small>App port</small><strong>${plan.appPort}</strong></div><div><small>SSH port</small><strong>${plan.sshPort}</strong></div><div><small>Services</small>${serviceChips(plan)}</div></div><h3>Environments</h3><div class="table-wrap"><table><thead><tr><th>Environment</th><th>Branch</th><th>Hostname</th><th>VPS port</th></tr></thead><tbody>${plan.environments.map(env => `<tr><td>${escape(env.name)}</td><td>${escape(env.branch)}</td><td>${escape(env.domain)}</td><td>${env.hostPort}</td></tr>`).join('')}</tbody></table></div><h3>DNS records</h3><div class="table-wrap"><table><thead><tr><th>Name</th><th>Type</th><th>Value</th></tr></thead><tbody>${project.dns.map(record => `<tr><td>${escape(record.domain)}</td><td>${escape(record.type)}</td><td>${escape(record.value)}</td></tr>`).join('')}</tbody></table></div><div class="dialog-actions">${owner() ? action('delete','Delete plan','danger',id) + action('edit','Edit plan','secondary',id) : ''}<a class="button primary" href="/api/plans/${id}/export" download="${escape(name)}">↓ Download deployment plan</a></div>`;
  $('#dialog-body').insertAdjacentHTML('beforeend', `<section class="operations" data-project="${escape(id)}"><h3>Web deployment</h3><p>Connect the VPS agent to run operations from this console.</p><div class="field-grid"><label>Environment<select id="job-env">${plan.environments.map(e => `<option value="${escape(e.name)}">${escape(e.name)}</option>`).join('')}</select></label><label>HTTPS certificate email<input id="tls-email" type="email" placeholder="admin@example.com"></label></div><div class="dialog-actions">${owner() ? action('connect-agent','Connect VPS','secondary',id) + action('doctor','Run checks','secondary',id) + action('info','Status','secondary',id) + action('logs','Logs','secondary',id) + action('monitor','Resources','secondary',id) + action('scale-form','Scale','secondary',id) + action('env-form','Set variable','secondary',id) + action('backup-form','Backup','secondary',id) + action('deploy','Deploy','primary',id) : ''}</div><div id="job-history"></div></section>`);
  if (!dialog.open) dialog.showModal();
  await showJobs(id);
}
async function showJobs(id) {
  const { jobs } = await request(`/api/plans/${id}/jobs`);
  const target = $('#job-history'); if (!target) return;
  target.innerHTML = '<h3>Operation history</h3>' + (jobs.length ? jobs.map(job =>
    `<details class="job"><summary>${escape(job.operation)} · ${escape(job.environment)} · <strong>${escape(job.status)}</strong> · ${escape(new Date(job.created_at).toLocaleString())}</summary><pre>${escape(job.result || 'Waiting for the VPS agent.')}</pre></details>`).join('') : '<p>No operations yet.</p>');
}
function operationForm(id, kind) {
  const environment = $('#job-env').value;
  const scale = kind === 'scale';
  const backup = kind === 'backup';
  const fields = scale ? '<label>Replicas<input name="count" type="number" min="1" max="8" value="2" required></label>' : backup ? '<label>Public age recipient<input name="recipient" required placeholder="age1…"></label><p>Install age on the VPS. Keep the matching recovery key outside the VPS. The encrypted archive stays on the server.</p>' : '<label>Variable name<input name="name" required placeholder="DATABASE_URL" autocomplete="off"></label><label>Value<input name="value" type="password" autocomplete="new-password"></label><p>Redeploy after saving to apply the variable.</p>';
  $('#dialog-body').innerHTML = `<div class="dialog-heading"><div><h2>${scale ? 'Scale replicas' : backup ? 'Encrypted backup' : 'Set environment variable'}</h2><p>${escape(environment)}</p></div>${action('close','×','icon')}</div><form id="operation-form">${fields}<p id="operation-error" class="form-error"></p><div class="dialog-actions"><button type="button" class="button secondary" data-action="details" data-id="${escape(id)}">Cancel</button><button class="button primary" type="submit">Queue operation</button></div></form>`;
  $('#operation-form').addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = scale ? { count: Number(data.get('count')) } : backup ? { recipient: data.get('recipient') } : { name: data.get('name'), value: data.get('value') };
    try {
      await request(`/api/plans/${id}/jobs`, 'POST', { operation: kind, environment, ...input });
      await showDetails(id); message('Operation queued.');
    } catch (error) { $('#operation-error').textContent = error.message; }
  });
}
function addServer() {
  $('#dialog-body').innerHTML = `<div class="dialog-heading"><div><h2>Add VPS</h2><p>Register a server you administer, then install its agent.</p></div>${action('close','×','icon')}</div><form id="server-form"><label>VPS public IP or hostname<input name="address" placeholder="203.0.113.10" required maxlength="253"></label><p class="muted">The agent connects outbound to Launchpad. No SSH password is needed.</p><p class="form-error" id="server-error" role="alert"></p><div class="dialog-actions">${action('close','Cancel')}<button class="button primary" type="submit">Generate install command</button></div></form>`;
  if (!dialog.open) dialog.showModal();
  $('#server-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget, submit = form.querySelector('[type=submit]');
    submit.disabled = true; submit.textContent = 'Registering…';
    try { await connectAgent(undefined, new FormData(form).get('address')); }
    catch (error) { $('#server-error').textContent = error.message; }
    finally { submit.disabled = false; submit.textContent = 'Generate install command'; }
  });
}
async function connectAgent(planId, address) {
  const registration = await request('/api/agents', 'POST', planId ? { planId } : { address });
  const url = registration.origin;
  $('#dialog-body').innerHTML = `<div class="dialog-heading"><div><h2>Connect VPS agent</h2><p>Install on the VPS as an administrator. This token works once and expires in 30 minutes.</p></div>${action('close','×','icon')}</div><p>On the VPS, download the agent and run the installer. Paste the token when prompted. Use a publicly reachable HTTPS console address for remote servers.</p><pre>curl -fsS '${escape(url)}/agent.py' -o vps-agent.py\nsudo python3 vps-agent.py install --url '${escape(url)}'</pre><h3>One-time enrollment token</h3><pre>${escape(registration.enrollment)}</pre><p>New installations use a dedicated agent account and a root helper that verifies signed jobs. Install only on a server you control. Private repositories require GitHub access.</p><div class="dialog-actions">${planId ? action('details','Back to project','secondary',planId) : action('close','Done','primary')}</div>`;
}
document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]'); if (!button) return;
  try {
    const { action, id } = button.dataset;
    if (action === 'close') dialog.close();
    if (action === 'create') openForm();
    if (action === 'import') await importFromServer();
    if (action === 'add-server') addServer();
    if (action === 'details') await showDetails(id);
    if (action === 'edit') { const project = await request(`/api/plans/${id}`); dialog.close(); openForm(project); }
    if (action === 'delete') {
      const project = await request(`/api/plans/${id}`);
      if (window.confirm(`Delete the saved plan for ${project.plan.app}? Existing VPS deployments and local CLI plans are unaffected.`)) {
        await request(`/api/plans/${id}`, 'DELETE', { version: project.version });
        dialog.close(); await refresh(); message('Deployment plan deleted.');
      }
    }
    if (action === 'connect-agent') await connectAgent(id);
    if (action === 'github-connect') {
      const result = await request('/api/github/connect', 'POST', {}); location.assign(result.url);
    }
    if (action === 'github-disconnect' && window.confirm('Disconnect GitHub from this workspace?')) {
      await request('/api/github', 'DELETE', {}); await renderGithub(); message('GitHub disconnected.');
    }
    if (action === 'scale-form') operationForm(id, 'scale');
    if (action === 'env-form') operationForm(id, 'env-set');
    if (action === 'backup-form') operationForm(id, 'backup');
    if (action === 'revoke' && window.confirm('Revoke this VPS agent? It will lose access to the console.')) {
      await request(`/api/agents/${id}`, 'DELETE', {}); await renderAgents(); message('VPS agent revoked.');
    }
    if (['deploy','doctor','info','logs','monitor'].includes(action)) {
      const environment = $('#job-env').value, email = $('#tls-email').value.trim();
      if (action === 'deploy' && !window.confirm(`Deploy ${environment} to this VPS? This can change running services and install server software.`)) return;
      await request(`/api/plans/${id}/jobs`, 'POST', { operation: action, environment, email });
      await showJobs(id); message('Operation queued for the VPS agent.');
    }
  } catch (error) { message(error.message, true); }
});
window.addEventListener('hashchange', () => { if (state) render(); });
async function start() {
  const session = await request('/api/session');
  $('#signin').hidden = session.authenticated; $('#shell').hidden = !session.authenticated;
  const signIn = new URL(session.portal, location.href);
  signIn.searchParams.set('open', 'vpspad');
  $('#continue').href = signIn.href;
  if (session.authenticated) await refresh();
}
start().catch(error => { $('#signin').hidden = false; $('#signin p').textContent = error.message; }).finally(() => $('#boot-loading')?.remove());
setInterval(async () => { if (!state) return; try { const session = await request('/api/session'); if (!session.authenticated) { state = null; if (dialog.open) dialog.close(); await start(); } } catch {} }, 10000);
setInterval(() => {
  const id = dialog.open && $('.operations')?.dataset.project;
  if (id && !$('#job-history details[open]')) showJobs(id).catch(() => {});
}, 5000);
