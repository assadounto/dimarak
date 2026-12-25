import {createHash,randomUUID} from 'node:crypto';
import {readScript} from '../cli/scripts.mjs';
import {teamFiles} from '../cli/deploy.mjs';
import {session,allowedAddress} from './ssh-setup.mjs';

const files={'agent.py':readScript('vps-agent.py'),'deploy.sh':teamFiles['deploy-remote.sh'],
  'manage.sh':teamFiles['manage-remote.sh'],'backup.py':teamFiles['team-backup.py']};
const hash=createHash('sha256');
for(const file of Object.values(files)) hash.update(createHash('sha256').update(file).digest());
export const release=hash.digest('hex');

export function agentSync(db,connect=session){
  const proofs=new Map(),limits=new Map(),active=new Set(),seen=new Map();
  const lookup=db.prepare('SELECT address,last_seen FROM agents WHERE workspace_id=? AND id=? AND auth_hash IS NOT NULL');
  const busy=db.prepare("SELECT 1 FROM agent_jobs WHERE agent_id=? AND status IN ('queued','running') LIMIT 1");
  function report(id,value){
    if(typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))seen.set(id,value);
    else seen.delete(id);
    return active.has(id);
  }
  function status(workspace,id){
    const agent=lookup.get(workspace,id);
    if(!agent||!allowedAddress(agent.address))return {state:'unavailable'};
    const version=seen.get(id);
    const state=active.has(id)?'updating':!(Date.parse(agent.last_seen)>Date.now()-60000)?'offline':
      busy.get(id)?'busy':version===release?'current':'available';
    return {state,version:version?.slice(0,12),address:agent.address};
  }
  async function update(workspace,sessionId,input){
    const now=Date.now(),id=input?.id;
    if(typeof id!=='string')throw Error('Choose a connected VPS.');
    const info=status(workspace,id);
    if(info.state!=='available')return info;
    const {address}=info;
    for(const [key,value] of proofs)if(value.expires<=now)proofs.delete(key);
    for(const [key,value] of limits)if(value.expires<=now)limits.delete(key);
    const inspect=input.action==='inspect';
    const limitKey=address+':'+(inspect?'inspect':'login');
    const limit=limits.get(limitKey)||{count:0,expires:now+600000};
    if(limit.count>=(inspect?10:3)||active.size>=8)throw Error('Sync limit reached. Try again later.');
    const ticket=proofs.get(input.ticket);
    if(!inspect){
      if(input.action!=='sync'||input.confirmed!==true||!ticket||ticket.id!==id||ticket.address!==address||
        ticket.workspace!==workspace||ticket.sessionId!==sessionId)throw Error('Review the server fingerprint again.');
      proofs.delete(input.ticket);
    }
    limit.count++;limits.set(limitKey,limit);
    active.add(id);
    try{
      if(inspect){
        const fingerprint=await connect(address);
        const token=randomUUID();
        proofs.set(token,{id,address,workspace,sessionId,fingerprint,expires:Date.now()+300000});
        return {state:'review',ticket:token,fingerprint};
      }
      let credentials;
      if(typeof input.key==='string'&&input.key.length<=16384&&typeof input.passphrase==='string'&&input.passphrase.length<=1024){
        if(!input.key.includes("PRIVATE KEY-----"))throw Error('Check your SSH key and passphrase.');
        credentials={key:input.key,passphrase:input.passphrase||undefined};
      }else if(typeof input.password==='string'&&input.password.length>0&&input.password.length<=1024&&!input.password.includes('\0')){
        credentials={password:input.password};
      }else throw Error('Enter root credentials for this VPS.');
      const result=await connect(address,ticket.fingerprint,credentials,()=>{
        if(lookup.get(workspace,id)?.address!==address||busy.get(id))throw Error('VPS changed or busy.');
        return {id,release,files};
      },undefined,true);
      if(result===43)return {state:'busy'};
      if(result===42)throw Error('Registration mismatch. No files changed.');
      if(result===44)throw Error('Update failed. Previous files restored.');
      if(result!==true||seen.get(id)!==release)throw Error('No matching heartbeat. Refresh before retrying.');
      return {state:'current',version:release.slice(0,12)};
    }finally{
      active.delete(id);
      delete input.password;delete input.key;delete input.passphrase;
    }
  }
  return {report,status,update};
}
