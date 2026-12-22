import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { githubApp } from '../web/github-app.mjs';

test('GitHub App authorization, repository access and scoped deployment token', async () => {
  const db = new DatabaseSync(':memory:');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } });
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push({ url, options });
    const path = new URL(url).pathname;
    const data = path === '/login/oauth/access_token' ? { access_token: 'user-token', refresh_token: 'refresh', expires_in: 3600 } :
      path === '/user' ? { login: 'developer' } :
      path === '/user/installations' ? { installations: [{ id: 12, account: { login: 'developer', type: 'User' } },
        { id: 13, account: { login: 'example-org', type: 'Organization' } }, { id: 14, suspended_at: '2026-01-01' }] } :
      path === '/user/installations/12/repositories' ? { repositories: [{ id: 34, full_name: 'developer/app', default_branch: 'main', private: true }] } :
      path === '/user/installations/13/repositories' ? { repositories: [] } :
      path === '/repos/developer/app/branches' ? [{ name: 'main' }] :
      path === '/app/installations/12/access_tokens' ? { token: 'scoped-token' } : null;
    assert.ok(data, path);
    return new Response(JSON.stringify(data), { status: 200 });
  };
  const app = githubApp(db, 'test-service-secret-with-at-least-32-characters', 'http://127.0.0.1:3044', {
    configuration: { appId: '123', clientId: 'client', clientSecret: 'secret', slug: 'dimarak', privateKey }, fetcher
  });
  const url = new URL(app.start('workspace-a'));
  const state = url.searchParams.get('state');
  await assert.rejects(app.complete('workspace-b', state, 'code'));
  await app.complete('workspace-a', state, 'code');
  await assert.rejects(app.complete('workspace-a', state, 'code'));
  assert.equal(app.status('workspace-a').connected, true);
  assert.equal(app.status('workspace-b').connected, false);
  assert.equal((await app.repositories('workspace-a'))[0].private, true);
  assert.deepEqual(await app.repositoryManagers('workspace-a'), [
    { id: 12, login: 'developer', url: 'https://github.com/settings/installations/12' },
    { id: 13, login: 'example-org', url: 'https://github.com/organizations/example-org/settings/installations/13' }
  ]);
  assert.deepEqual(await app.branches('workspace-a', 'developer/app'), ['main']);
  await assert.rejects(app.branches('workspace-a', 'other/app'));
  assert.equal(await app.deploymentToken(12, 34), 'scoped-token');
  const request = calls.at(-1);
  assert.deepEqual(JSON.parse(request.options.body), { repository_ids: [34], permissions: { contents: 'read' } });
  assert.ok(request.options.headers.Authorization.startsWith('Bearer '));
  assert.equal(JSON.stringify(db.prepare('SELECT token FROM github_connections').get()).includes('user-token'), false);
  app.disconnect('workspace-a');
  assert.equal(app.status('workspace-a').connected, false);
  db.close();
});
