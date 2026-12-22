import test from 'node:test';
import assert from 'node:assert/strict';
import {installerLogin,passwordWindow} from '../cli/server-projects.mjs';
test('password window uses strict host verification and a single SSH prompt',()=>{
  const before=process.env.SSH_ASKPASS;
  const login=installerLogin({client:'git-ssh',known:'C:\\Test User\\.ssh\\known_hosts',helper:'C:\\Program Files\\Git\\git-askpass.exe'});
  assert.equal(login.client,'git-ssh');
  assert.equal(login.env.SSH_ASKPASS_REQUIRE,'force');
  assert.equal(login.env.SSH_ASKPASS,'C:/Program Files/Git/git-askpass.exe');
  assert.equal(process.env.SSH_ASKPASS,before);
  for(const arg of ['StrictHostKeyChecking=yes','NumberOfPasswordPrompts=1','PreferredAuthentications=password','UserKnownHostsFile="C:/Test User/.ssh/known_hosts"'])assert(login.args.includes(arg));
});
test('SSH aliases and regular key sessions retain native SSH',()=>{
  assert.equal(passwordWindow('my-server',22),undefined);
  assert.equal(installerLogin().client,'ssh');
  assert.deepEqual(installerLogin().args,[]);
});
