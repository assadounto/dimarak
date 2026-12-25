import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {agentControl} from '../web/agent-control.mjs';
import {teamFiles} from '../cli/deploy.mjs';
import {normalizeWebPlan} from '../cli/web-plan.mjs';

test('environment maintenance needs a fresh preview, separate data consent and successful agent acknowledgement',()=>{
  const db=new DatabaseSync(':memory:');
  const control=agentControl(db,'local-test');
  db.exec('CREATE TABLE plans(id TEXT PRIMARY KEY,workspace_id TEXT,version INTEGER,config TEXT,updated_at TEXT)');
  const plan=normalizeWebPlan({app:'demo',vps:'203.0.113.12',repository:'owner/demo',appPort:3000,
    environments:['production','development'].map((name,i)=>({name,branch:i?'dev':'main',domain:name+'.example.org',hostPort:12000+i}))});
  db.prepare("INSERT INTO plans VALUES('p','w',1,?,'')").run(JSON.stringify(plan));
  const {id}=control.redeem(control.enroll('w',plan.vps).enrollment);
  const read=()=>db.prepare('SELECT * FROM plans').get();
  const queue=(action,opts={},env='production')=>control.queue('w','p',JSON.parse(read().config),'project-'+action,env,'',{version:read().version,...opts});
  function complete(job,result,success=true){
    assert.equal(control.poll({id}).id,job);
    assert.equal(control.finish({id},job,success,result),true);
    assert.equal(control.finish({id},job,success,result),false);
  }
  function review(archived=false,env='production'){
    const preview=queue('preview',{},env);
    complete(preview,JSON.stringify({proof:'a'.repeat(64),archived,volumes:['demo-production_pgdata']}));
    return {preview,confirm:'demo/'+env};
  }
  assert.throws(()=>queue('delete',{confirm:'demo/production'}),/preview/);
  const options=review();
  assert.throws(()=>queue('delete',{...options,confirm:'demo'}),/confirm/);
  assert.throws(()=>queue('delete',{...options,confirm:'demo/development'},'development'),/matches/);
  assert.throws(()=>queue('delete',{...options,removeData:true}),/separately/);
  const job=queue('archive',options);
  assert.throws(()=>queue('start'),/active/);
  complete(job,'archived');
  assert.throws(()=>queue('start'),/Restore/);
  complete(queue('unarchive',review(true)),'restored');
  const remove=review();
  complete(queue('delete',remove),'failure',false);
  assert.equal(read().version,3);
  assert.throws(()=>queue('delete',remove),/used/);
  complete(queue('delete',{...review(),removeData:true,dataConfirm:'DELETE DATA'}),'backup');
  assert.deepEqual(normalizeWebPlan(JSON.parse(read().config)).environments.map(e=>e.name),['development']);
  complete(queue('delete',review(false,'development'),'development'),'backup');
  assert.equal(read(),undefined);
  assert.match(teamFiles['deploy-remote.sh'],/LP_PREVIEW/);
  db.close();
});
