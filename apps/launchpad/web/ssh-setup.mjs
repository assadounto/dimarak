import ssh2 from 'ssh2';
const {Client}=ssh2;
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isIPv4} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';

// No shell interpolation, PTY, environment variables or command arguments for credentials.
const command = `/usr/bin/python3 -I -c 'import json,os,pathlib,subprocess,sys,tempfile
os.umask(0o077)
data=json.load(sys.stdin)
with tempfile.TemporaryDirectory(dir="/root") as temp:
 path=pathlib.Path(temp)/"agent.py"
 path.write_text(data["agent"],encoding="utf-8")
 sys.exit(subprocess.run([sys.executable,"-I",str(path),"install","--url",data["origin"],"--enrollment-stdin"],input=data["token"]+"\\n",text=True).returncode)'`;
const syncCommand="/usr/bin/python3 -I -c 'import base64;exec(base64.b64decode(\""+readFileSync(new URL('../server/sync-agent.py',import.meta.url)).toString('base64')+"\"))'";
const agent=readFileSync(new URL('../server/vps-agent.py',import.meta.url),'utf8');

export function allowedAddress(ip){
  if(typeof ip!=='string'||!isIPv4(ip))return false;
  const [a,b,c]=ip.split('.').map(Number);
  return !(a===0||a===10||a===127||a>=224||ip==='168.63.129.16'||
    a===100&&b>=64&&b<=127||a===169&&b===254||a===172&&b>=16&&b<=31||
    a===192&&(b===168||b===0&&[0,2].includes(c)||b===88&&c===99)||
    a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}

class SetupError extends Error {}
const failed='Installation could not be confirmed. Check the VPS agent and server requirements before retrying.';
export function session(address,proof,credentials,enroll,makeClient=()=>new Client(),update=false){
  return new Promise((resolve,reject)=>{
    const client=makeClient();
    let done=false,verified=false,started=false;
    const failure=update?'Sync interrupted. Refresh the server status before retrying.':failed;
    const timer=setTimeout(()=>finish(null,started?failure:'SSH connection timed out.'),proof?90000:12000);
    function finish(value,message){
      if(done)return;
      done=true;
      clearTimeout(timer);
      if(credentials)delete credentials.password;
      if(client.config){client.config.password=undefined;client.config.privateKey=undefined;}
      client.destroy();
      if(message)reject(new SetupError(message));else resolve(value);
    }
    function lost(){
      finish(null,started?failure:verified?update?'SSH login failed. Check the root credentials.':'SSH login failed. Check root password access or use manual setup.':'Could not verify SSH on port 22.');
    }
    client.on('error',lost).once('close',lost).once('ready',()=>{
      if(done||!proof||!verified)return lost();
      client.config.password=undefined;
      started=true;
      try{
        const input=enroll();
        client.exec(update?syncCommand:command,(error,stream)=>{
          if(done)return;
          if(error)return lost();
          stream.on('error',lost);
          stream.stderr.on('error',lost).resume();
          stream.resume();
          stream.once('close',code=>code===0?finish(true):update&&[42,43,44].includes(code)?finish(code):lost());
          stream.end(JSON.stringify(update?input:{...input,agent}));
        });
      }catch{lost();}
    });
    try{
      client.connect({host:address,port:22,username:'root',readyTimeout:10000,
        authHandler:proof?[credentials?.key?'publickey':'password']:[],password:credentials?.password,privateKey:credentials?.key,passphrase:credentials?.passphrase,
        hostVerifier(key){
          const fingerprint='SHA256:'+createHash('sha256').update(key).digest('base64').replace(/=+$/,'');
          if(!proof){finish(fingerprint);return false;}
          if(proof!==fingerprint){finish(null,'SSH host key changed. Stop and verify the VPS identity again.');return false;}
          verified=true;
          return true;
        }});
    }catch{if(update&&credentials?.key)finish(null,'Check your SSH key and passphrase.');else lost();}finally{if(credentials){delete credentials.password;delete credentials.key;delete credentials.passphrase;}}
  });
}

export function sshSetup(agents,origin,connect=session){
  const proofs=new Map(), attempts=new Map(),active=new Set();
  function limit(key,max,now){
    const rows=(attempts.get(key)||[]).filter(t=>now-t<600000);
    if(rows.length>=max)throw new SetupError('Too many setup attempts. Wait ten minutes before trying again.');
    attempts.set(key,[...rows,now]);
  }
  return async function setup(workspace,sessionId,input){
    const now=Date.now(), address=input?.address;
    const probing=input?.action==='inspect';
    let registration,locked=false;
    try{
      if(!allowedAddress(address)||new URL(origin).protocol!=='https:')
        throw new SetupError('Use a public IPv4 address and an HTTPS dashboard, or choose manual setup.');
      for(const [key,p] of proofs)if(p.expires<=now)proofs.delete(key);
      for(const [key,rows] of attempts)if(now-rows.at(-1)>=600000)attempts.delete(key);
      if(active.has(address)||active.has(workspace)||active.size>=16)
        throw new SetupError('Another connection is in progress. Try again shortly.');
      if(agents.list(workspace).some(a=>a.address===address))
        throw new SetupError('This VPS is already registered. Check VPS servers first.');
      const ticket=proofs.get(input.ticket);
      if(!probing){
        if(input.action!=='install'||!ticket||ticket.workspace!==workspace||ticket.sessionId!==sessionId||
          ticket.address!==address||input.confirmed!==true||typeof input.password!=='string'||
          !input.password.length||input.password.length>1024||input.password.includes('\\0'))
          throw new SetupError('Verify the SSH fingerprint again before installing.');
        proofs.delete(input.ticket);
      }
      limit('w:'+workspace,12,now);
      limit('ip:'+address,10,now);
      if(!probing)limit('login:'+address,3,now);
      active.add(address);active.add(workspace);locked=true;
      if(probing){
        const fingerprint=await connect(address);
        const id=randomUUID();
        proofs.set(id,{fingerprint,sessionId,workspace,address,expires:now+300000});
        return {ticket:id,fingerprint};
      }
      await connect(address,ticket.fingerprint,input,()=>{
        registration=agents.enroll(workspace,address,true);
        return {origin,token:registration.enrollment};
      });
      for(let i=0;i<20;i++){
        if(agents.installation(workspace,registration.id)?.last_seen)return {id:registration.id,online:true};
        await sleep(500);
      }
      throw new SetupError(failed);
    }catch(error){
      if(registration){
        const row=agents.installation(workspace,registration.id,true);
        if(row?.last_seen)return {id:registration.id,online:true};
        if(row)return {id:registration.id,online:false};
      }
      return {error:error instanceof SetupError?error.message:'Unable to complete SSH setup.'};
    }finally{
      if(locked){active.delete(address);active.delete(workspace);}
      if(input&&typeof input==='object')delete input.password;
    }
  };
}
