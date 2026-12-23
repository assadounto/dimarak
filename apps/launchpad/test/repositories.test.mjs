import test from 'node:test';
import assert from 'node:assert/strict';
import { appName, repositoryList, suggestedPorts } from '../src/components/repositories.ts';

test('GitHub account filters combine with search and recover when access changes', () => {
  const repos = ['amy/api','amy-dev/api','amy/site'].map(fullName => ({fullName}));
  const filtered = repositoryList(repos,'amy',' API ');
  assert.deepEqual(filtered.accounts,[['amy',2],['amy-dev',1]]);
  assert.deepEqual(filtered.matches,[repos[0]]);
  assert.equal(repositoryList(repos,'','api').matches.length,2);
  assert.equal(repositoryList(repos,'missing').active,'');
  assert.deepEqual(repositoryList(repos,'amy-dev','site').matches,[]);
});

test('New project defaults normalize GitHub names and skip assigned ports', () => {
  assert.equal(appName('user/.My_Web..App-'),'my-web-app');
  assert.equal(appName('user/'+'x'.repeat(39)+'-more'),'x'.repeat(39));
  assert.deepEqual(suggestedPorts([13000,13002]),[13001,13003]);
});
