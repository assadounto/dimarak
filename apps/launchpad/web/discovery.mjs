import { normalizeWebPlan } from '../cli/web-plan.mjs';

// Treat agent output as untrusted and expose only validated, non-secret fields.
export function discoveredPlans(result, address) {
  const data = JSON.parse(result);
  const raw = data?.version === 2 ? data.projects : data;
  if (!Array.isArray(raw) || raw.length > 30) throw new Error('Invalid VPS discovery response.');
  const plans = [];
  for (const candidate of raw) {
    try {
      const plan = normalizeWebPlan({
        app: candidate.app, repository: candidate.repository, appPort: candidate.appPort,
        vps: address, sshPort: 22,
        environments: candidate.environments.map(env => ({ ...env, branch: env.name === 'production' ? 'main' : 'dev' }))
      });
      for (const env of plan.environments) {
        const branch = candidate.environments.find(item=>item.name===env.name)?.branch;
        env.branch = data.version===2 && typeof branch==='string' && /^[a-z0-9._/-]{1,200}$/i.test(branch) ? branch : '';
      }
      plans.push(plan);
    } catch { /* Skip unsupported deployments. */ }
  }
  return plans;
}

export function discoveredStacks(result) {
  const data=JSON.parse(result);
  if(data?.version!==2 || !Array.isArray(data.stacks)) return [];
  const stacks=new Map();
  for(const item of data.stacks.slice(0,30)){
    if(typeof item?.name==='string' && /^[a-z][a-z0-9-]{0,40}$/.test(item.name)
      && typeof item.release==='string' && /^release\.[a-zA-Z0-9_-]{1,247}$/.test(item.release))
      stacks.set(item.name,{name:item.name, release:item.release});
  }
  return [...stacks.values()];
}
