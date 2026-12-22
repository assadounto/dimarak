import { normalizeWebPlan } from '../cli/web-plan.mjs';

// Treat agent output as untrusted and expose only validated, non-secret fields.
export function discoveredPlans(result, address) {
  const raw = JSON.parse(result);
  if (!Array.isArray(raw) || raw.length > 30) throw new Error('Invalid VPS discovery response.');
  const plans = [];
  for (const candidate of raw) {
    try {
      const plan = normalizeWebPlan({
        app: candidate.app, repository: candidate.repository, appPort: candidate.appPort,
        vps: address, sshPort: 22,
        environments: candidate.environments.map(env => ({ ...env, branch: env.name === 'production' ? 'main' : 'dev' }))
      });
      for (const env of plan.environments) env.branch = '';
      plans.push(plan);
    } catch { /* Skip unsupported deployments. */ }
  }
  return plans;
}
