import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync} from 'node:crypto';
import ssh2 from 'ssh2';
import {agentSync,release} from '../web/agent-sync.mjs';
import {session} from '../web/ssh-setup.mjs';

test('sync binds approval to server, workspace and session, suppresses jobs and checks heartbeat',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec("CREATE TABLE agents(id,address,workspace_id,last_seen,auth_hash);CREATE TABLE agent_jobs(agent_id,status)");
  db.prepare("INSERT INTO agents VALUES('one','8.8.8.8','w',?,'present')").run(new Date().toISOString());
  let count=0;
  const sync=agentSync(db,async(address,proof,credentials,payload)=>{
    if(!proof)return 'fingerprint';
    assert.equal(proof,'fingerprint');
    assert.equal(credentials.password,'fixture');
    assert.equal(payload().id,'one');
    assert.equal(payload().release,release);
    assert.equal(sync.report('one',release),true);
    count++;
    return true;
  });
  const id='one';
  assert.equal(sync.status('other',id).state,'unavailable');
  db.exec("INSERT INTO agent_jobs VALUES('one','running')");
  assert.equal(sync.status('w',id).state,'busy');
  db.exec('DELETE FROM agent_jobs');
  const {ticket}=await sync.update('w','s',{id,action:'inspect'});
  const input={action:'sync',id,ticket,confirmed:true,password:'fixture'};
  await assert.rejects(sync.update('w','other',{...input}),/fingerprint/);
  assert.equal((await sync.update('w','s',input)).state,'current');
  assert.equal(input.password,undefined);
  assert.equal(sync.report(id,''),false);
  await assert.rejects(sync.update('w','s',input),/fingerprint/);
  assert.equal(count,1);
  db.close();
});

test('one encrypted SSH key works with pinned hosts and stays out of remote input',async t=>{
  const pair=generateKeyPairSync('rsa',{modulusLength:2048});
  const key=pair.privateKey.export({format:'pem',type:'pkcs1'});
  const encrypted=pair.privateKey.export({format:'pem',type:'pkcs1',cipher:'aes-256-cbc',passphrase:'test-passphrase'});
  const server=new ssh2.Server({hostKeys:[key]},client=>{
    client.on('error',()=>{});
    client.on('authentication',ctx=>{
      if(ctx.method==='publickey'&&ctx.username==='root'&&(!ctx.signature||
        ssh2.utils.parseKey(key).verify(ctx.blob,ctx.signature,ctx.hashAlgo)))ctx.accept();
      else ctx.reject(['publickey']);
    });
    client.on('session',accept=>accept().on('exec',(open,reject,info)=>{
      assert.ok(!info.command.includes('test-passphrase'));
      const channel=open();
      let data='';
      channel.on('data',chunk=>data+=chunk);
      channel.on('end',()=>{
        assert.deepEqual(JSON.parse(data),{id:'fixture'});
        channel.exit(0);channel.end();
      });
    }));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const create=()=>{
    const client=new ssh2.Client(),connect=client.connect.bind(client);
    client.connect=opts=>connect({...opts,port:server.address().port});
    return client;
  };
  const check=(proof,credentials)=>session('127.0.0.1',proof,credentials,()=>({id:'fixture'}),create,true);
  const proof=await check();
  const credentials={key:encrypted,passphrase:'test-passphrase'};
  assert.equal(await check(proof,credentials),true);
  assert.deepEqual(credentials,{});
});
