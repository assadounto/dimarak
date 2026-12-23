import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import ssh2 from 'ssh2';
const {Client,Server}=ssh2;
import {allowedAddress,session,sshSetup} from '../web/ssh-setup.mjs';

test('one-time setup permits only public IPv4 targets',()=>{
  for(const address of ['localhost','10.0.2.1','172.19.0.1','127.0.0.1','169.254.169.254','168.63.129.16',
    '100.64.0.1','192.168.0.1','198.18.0.1','::1','::ffff:127.0.0.1','0.0.0.0','224.0.0.1','1.2.3.4:22','0177.0.0.1','203.0.113.1'])
    assert.equal(allowedAddress(address),false,address);
  assert.equal(allowedAddress('187.7.23.201'),true);
});

test('loopback SSH checks the host key before one login, sends the agent through stdin and discards output',{timeout:15000},async t=>{
  const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs1'});
  let logins=0,executions=0;
  const password='fixture-ç😀-only';
  const server=new Server({hostKeys:[key]},client=>{
    client.on('error',()=>{});
    client.on('authentication',ctx=>{
      logins++;
      if(ctx.method==='password'&&ctx.username==='root'&&ctx.password===password)ctx.accept();
      else ctx.reject(['password']);
    });
    client.on('session',accept=>accept().on('exec',(open,reject,info)=>{
      executions++;
      assert.ok(!info.command.includes(password)&&!info.command.includes('fixture-token'));
      assert.match(info.command,/--enrollment-stdin/);
      const channel=open();
      let input='';
      channel.on('data',d=>input+=d);
      channel.on('end',()=>{
        const body=JSON.parse(input);
        assert.equal(body.token,'fixture-token');
        assert.match(body.agent,/def install/);
        assert.ok(!input.includes(password));
        channel.stderr.write('private fixture');
        channel.exit(0);channel.end();
      });
    }));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const create=()=>{
    const client=new Client(),start=client.connect.bind(client);
    client.connect=options=>start({...options,host:'127.0.0.1',port:server.address().port});
    return client;
  };
  const run=(proof,credentials)=>session('127.0.0.1',proof,credentials,()=>({origin:'https://console.example.org',token:'fixture-token'}),create);
  const proof=await run();
  assert.match(proof,/^SHA256:.{43}$/);
  await assert.rejects(run(proof+'x',{password}),/changed/);
  assert.equal(logins,0);
  await assert.rejects(run(proof,{password:'wrong'}),/login failed/);
  assert.equal(logins,1);
  const input={password};
  assert.equal(await run(proof,input),true);
  assert.deepEqual(input,{});
  assert.equal(logins,2);
  assert.equal(executions,1);
});

test('proof is single-use, bound to session, workspace and IP, and cleanup never exposes credentials',async()=>{
  const address='8.8.8.8';
  let enrolls=0,aborts=0;
  const agents={list:()=>[],enroll(){enrolls++;return {id:'agent',enrollment:'test'};},
    installation(w,id,abort){if(abort)aborts++;else return {last_seen:'today'};}};
  const setup=sshSetup(agents,'https://console.example.org',async(ip,proof,input,enroll)=>{
    if(!proof)return 'fixture';
    enroll();
    if(input.password==='private')throw Error(input.password);
  });
  const inspect=()=>setup('ws','s',{address,action:'inspect'});
  const {ticket}=await inspect();
  const request={action:'install',address,confirmed:true,password:'private',ticket};
  for(const [w,s,data] of [['ws','other',{}],['other','s',{}],['ws','s',{address:'1.1.1.1'}],['ws','s',{confirmed:false}]]){
    assert.ok((await setup(w,s,{...request,...data})).error);
  }
  assert.equal(enrolls,0);
  const input={...request};
  const failure=await setup('ws','s',input);
  assert.ok(failure.error&&!failure.error.includes('private'));
  assert.equal(input.password,undefined);
  assert.equal(aborts,1);
  assert.ok((await setup('ws','s',{...request})).error);
  assert.equal(enrolls,1);
  const ok=await setup('ws','s',{...request,...await inspect(),password:'ok'});
  assert.deepEqual(ok,{id:'agent',online:true});
  await setup('ws','s',{...request,...await inspect()});
  assert.match((await setup('ws','s',{...request,...await inspect()})).error,/Too many/);
});

import {DatabaseSync} from 'node:sqlite';
import {agentControl} from '../web/agent-control.mjs';

test('automatic enrollment cleans pending rows and waits for authenticated check-in',async t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const agents=agentControl(db,'local-testing-secret-only-1234567890123456789');
  const address='8.8.4.4';
  let fail=true;
  const setup=sshSetup(agents,'https://console.example.org',async(ip,proof,input,enroll)=>{
    if(!proof)return 'fixture';
    const {token}=enroll();
    if(fail)throw Error('failed fixture');
    const row=agents.redeem(token,true);
    assert.equal(agents.redeem(token,true),null);
    assert.equal(agents.installation('ws',row.id).last_seen,null);
    assert.ok(agents.authenticate(row.id,row.credential));
  });
  const run=async()=>setup('ws','s',{...await setup('ws','s',{action:'inspect',address}),address,
    action:'install',password:'credential-fixture',confirmed:true});
  assert.ok((await run()).error);
  assert.deepEqual(agents.list('ws'),[]);
  fail=false;
  assert.equal((await run()).online,true);
  assert.equal(agents.list('ws').length,1);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM agents').all()).includes('credential-fixture'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM agent_jobs').get().n,0);
});
