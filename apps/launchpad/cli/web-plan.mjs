import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { isHostname, normalizeHostname } from './dns.mjs';
import { readSharedPlan } from './server-projects.mjs';
import { listProjects, saveProject } from './projects.mjs';

export function normalizeWebPlan(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Enter a project plan.');
  const repository = String(input.repository ?? '').trim();
  const app = String(input.app ?? '').trim();
  const vps = normalizeHostname(String(input.vps ?? '').trim());
  const appPort = Number(input.appPort);
  const sshPort = Number(input.sshPort ?? 22);
  if (!/^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,100}$/i.test(repository)) throw new Error('Enter a GitHub repository as owner/repository.');
  if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(app)) throw new Error('Use 1–40 lowercase letters, numbers, and hyphens for the app name.');
  if ((!isIP(vps) && !isHostname(vps)) || vps.includes('%')) throw new Error('Enter a VPS IP address or hostname.');
  if (!Number.isInteger(sshPort) || sshPort < 1 || sshPort > 65535) throw new Error('SSH port must be between 1 and 65535.');
  if (!Array.isArray(input.environments) || !input.environments.some(env => env?.name === 'production')) throw new Error('A production environment is required.');
  const environments = input.environments.map(env => {
    if (!env || typeof env !== 'object') throw new Error('Invalid environment.');
    const domain = env.internal === true ? app + '-' + env.name + '.internal.invalid' : normalizeHostname(String(env.domain ?? '').trim());
    if (domain.endsWith('.internal.invalid') && domain !== app + '-' + env.name + '.internal.invalid') throw new Error("Invalid internal address.");
    if (domain === vps) throw new Error('Use an app hostname different from the VPS address.');
    return {
      name: env.name, branch: String(env.branch ?? '').trim(), domain,
      hostPort: Number(env.hostPort), appPort,
      postgres: env.postgres === true, redis: env.redis === true,
      prisma: env.postgres === true && env.prisma === true,
      actions: env.actions === true,
    };
  });
  try {
    const { ssh, ...plan } = readSharedPlan(JSON.stringify({ repository, app, appPort, environments }), vps);
    for (const env of plan.environments) {
      if (input.environments.find(item=>item.name===env.name)?.homepageCheck === true || env.domain.endsWith('.internal.invalid')) env.homepageCheck = true;
    }
    return { ...plan, sshPort };
  } catch {
    throw new Error('Check branch names, hostnames and ports. Each environment needs a distinct branch, domain and VPS port (1024–65535).');
  }
}

export function exportWebPlan(id, plan) {
  return { format: 'dimarak-vps-plan', version: 1, id, plan: normalizeWebPlan(plan) };
}

export function importWebPlan(document) {
  if (document?.format !== 'dimarak-vps-plan' || document.version !== 1 || !/^[a-f0-9-]{36}$/.test(document.id)) {
    throw new Error('Invalid Dimarak VPS plan file. Export a plan from the console first.');
  }
  const plan = normalizeWebPlan(document.plan);
  const revision = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
  const existing = listProjects().find(project => project.importedPlan?.id === document.id && project.importedPlan.revision === revision);
  if (existing) return existing;
  const defaults = {
    repository: plan.repository, app: plan.app, vps: plan.vps, appPort: plan.appPort,
    'ssh.port': plan.sshPort, addDevelopment: plan.environments.some(env => env.name === 'development'),
    aliasDevelopment: false,
  };
  for (const env of plan.environments) {
    for (const field of ['branch', 'domain', 'hostPort', 'postgres', 'redis', 'prisma', 'actions']) {
      defaults[`${env.name}.${field}`] = env[field];
    }
  }
  const project = { answers: {}, defaults, releases: {}, ready: false, importedPlan: { id: document.id, revision } };
  saveProject(project);
  return project;
}
