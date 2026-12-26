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
      path === '/repos/developer/app' ? {id:34,full_name:'developer/app',permissions:{admin:true},private:true,default_branch:'main'} :
      path === '/repos/developer/app/installation' ? {id:12} :
      path === '/repos/developer/app/branches/main' ? {name:'main',commit:{sha:'a'.repeat(40)}} :
      path === '/repos/developer/app/commits' ? [{sha:'a'.repeat(40),commit:{message:'test'}}] :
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
  assert.equal(await app.deploymentToken(12, 34, 'workspace-a', 'developer/app'), 'scoped-token');
  const request = calls.at(-1);
  assert.deepEqual(JSON.parse(request.options.body), { repository_ids: [34], permissions: { contents: 'read' } });
  assert.ok(request.options.headers.Authorization.startsWith('Bearer '));
  assert.equal(JSON.stringify(db.prepare('SELECT token FROM github_connections').get()).includes('user-token'), false);
  app.disconnect('workspace-a');
  assert.equal(app.status('workspace-a').connected, false);
  const projectState=new URL(app.start('workspace-b','session','project:')).searchParams.get('state');
  await assert.rejects(app.complete('workspace-b',projectState,'code','session'));
  const grant=await app.grantStack('workspace-b','session',projectState,'code','developer/app','project:');
  assert.equal(app.status('workspace-b').connected,false);
  const scoped=await app.stackSource('workspace-b','developer/app','main',grant);
  assert.equal(scoped.token,'scoped-token');
  assert.equal(scoped.source.id,34);
  const beforeScan=calls.length;
  const head=await app.stackSource('workspace-b','developer/app','main',grant,true);
  assert.equal(head.sha,'a'.repeat(40));
  assert.equal(calls.slice(beforeScan).some(c=>c.url.includes('/commits?')),false);
  await assert.rejects(app.stackSource('workspace-b','developer/app','main',{...grant,id:44},true));
  await assert.rejects(app.grantStack('workspace-b','session',projectState,'code','developer/app','project:'));
  db.close();
});

test('Shared GitHub App onboarding binds callbacks to the initiating owner session and keeps app credentials private',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs1',format:'pem'}});
  const origin='https://vps.example.com';
  const fetcher=async(url,options)=>{
    const path=new URL(url).pathname;
    if(path==='/app-manifests/registration-code/conversions'){
      assert.equal(options.method,'POST');
      return Response.json({id:123,slug:'vps-pad-test',client_id:'test-client',client_secret:'app-secret',
        pem:privateKey,permissions:{contents:'read',metadata:'read'}});
    }
    if(path==='/login/oauth/access_token'){
      assert.equal(JSON.parse(options.body).client_id,'test-client');
      return Response.json({access_token:JSON.parse(options.body).code==='another-code'?'bob-token':'sample-user-token'});
    }
    if(options.headers.Authorization==='Bearer bob-token'){
      if(path==='/user')return Response.json({login:'bob'});
      if(path==='/user/installations')return Response.json({installations:[]});
    }
    if(path==='/user')return Response.json({login:'alice'});
    if(path==='/user/installations')return Response.json({installations:[{id:12}]});
    if(path==='/user/installations/12/repositories')return Response.json({repositories:[{id:9,full_name:'alice/project'}]});
    if(path==='/app/installations/12/access_tokens'){
      assert.deepEqual(JSON.parse(options.body),{repository_ids:[9],permissions:{contents:'read'}});
      return Response.json({token:'sample-deploy-token'});
    }
    throw Error('Unexpected GitHub endpoint');
  };
  const load=()=>githubApp(db,'test-secret',origin,{configuration:null,fetcher});
  const app=load();
  const {state,manifest}=app.register('A','session1');
  assert.equal(manifest.url,origin+'/');
  assert.deepEqual(manifest.hook_attributes,{url:origin+'/github/events',active:false});
  assert.equal(manifest.redirect_url,origin+'/github/registered');
  assert.equal(manifest.setup_url,origin+'/github/installed');
  assert.deepEqual(manifest.callback_urls,[origin+'/github/callback']);
  assert.deepEqual(manifest.default_permissions,{contents:'read',metadata:'read'});
  assert.equal(manifest.public,true);
  await assert.rejects(app.registered('B','session1',state,'registration-code'));
  await assert.rejects(app.registered('A','session2',state,'registration-code'));
  await assert.rejects(app.complete('A',state,'oauth-code','session1'));
  const url=new URL(await app.registered('A','session1',state,'registration-code'));
  assert.equal(url.searchParams.get('client_id'),'test-client');
  await assert.rejects(app.registered('A','session1',state,'registration-code'));
  const saved=db.prepare('SELECT credentials FROM github_platform_app').get().credentials;
  assert.doesNotMatch(saved,/PRIVATE KEY|app-secret/);
  const restored=load();
  assert.equal(restored.status('A').configured,true);
  assert.equal(restored.status('B').configured,true);
  assert.throws(()=>restored.register('A','session1'));
  const oauthState=url.searchParams.get('state');
  await assert.rejects(restored.complete('A',oauthState,'oauth-code','session2'));
  await restored.complete('A',oauthState,'oauth-code','session1');
  assert.equal(restored.status('A').login,'alice');
  assert.equal(await restored.deploymentToken(12,9,'A','alice/project'),'sample-deploy-token');
  await assert.rejects(restored.deploymentToken(12,9,'B','alice/project'));
  assert.throws(()=>restored.register('B','session2'));
  const second=new URL(restored.start('B','session2'));
  assert.equal(second.searchParams.get('client_id'),'test-client');
  await restored.complete('B',second.searchParams.get('state'),'another-code','session2');
  assert.equal(restored.status('B').login,'bob');
  assert.deepEqual(await restored.repositories('B'),[]);
  await assert.rejects(restored.deploymentToken(12,9,'B','alice/project'));
  restored.disconnect('A');
  assert.equal(restored.status('B').connected,true);
  await assert.rejects(restored.deploymentToken(12,10,'B','alice/project'));
});
