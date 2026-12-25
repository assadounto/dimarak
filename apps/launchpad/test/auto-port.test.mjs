import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {agentControl} from '../web/agent-control.mjs';
import {teamFiles} from '../cli/deploy.mjs';

test('automatic app ports use a verified check and persist only after a successful deploy',()=>{
  const db=new DatabaseSync(':memory:');
  const agents=agentControl(db,'test');
  db.exec('CREATE TABLE plans(id TEXT,workspace_id TEXT,version INTEGER,config TEXT,updated_at TEXT)');
  const plan={app:'shop',vps:'203.0.113.20',repository:'studio/shop',appPort:3000,
    environments:[{name:'production',branch:'main',hostPort:13001,domain:'shop.example.org'}]};
  const save=db.prepare("INSERT INTO plans VALUES(?,'w',1,?,'')");
  save.run('p',JSON.stringify(plan));
  save.run('other',JSON.stringify({...plan,environments:[{hostPort:13000}]}));
  const {id}=agents.redeem(agents.enroll('w',plan.vps).enrollment);
  const read=()=>JSON.parse(db.prepare("SELECT config FROM plans WHERE id='p'").get().config).environments[0].hostPort;
  const queue=(op,opts={})=>agents.queue('w','p',plan,op,'production','',{version:1,...opts});
  const report=(extra='')=>{
    const portCheck=queue('doctor');
    const job=agents.poll({id});
    assert.equal(job.payload.candidates[0],13002);
    agents.finish({id},portCheck,true,'FAIL VPS port 13001 is busy.\nSUGGEST VPS port 13002\n'+extra);
    return {portCheck,nextPort:13002};
  };
  assert.throws(()=>queue('deploy',report('FAIL Port 80 or 443 is occupied')),/availability/);
  const opts=report('PASS Docker Caddy detected.');
  assert.throws(()=>queue('deploy',{...opts,nextPort:13003}),/availability/);
  assert.throws(()=>queue('deploy',{...opts,handoff:true}),/standard/);
  for(const success of [false,true]){
    const job=queue('deploy',opts);
    assert.equal(agents.poll({id}).payload.environment.hostPort,13002);
    assert.equal(read(),13001);
    agents.finish({id},job,success,'complete');
    assert.equal(read(),success?13002:13001);
  }
  assert.throws(()=>queue('deploy',opts),/availability/);
  assert.ok(teamFiles['manage-remote.sh'].includes('discover_caddy_container()'));
  db.close();
});
