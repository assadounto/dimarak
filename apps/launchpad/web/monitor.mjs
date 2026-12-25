import { request } from 'node:https';
import {isIP} from 'node:net';
import {publicAddress,domainInfo,checkDomain} from './domains.mjs';

export async function probe(secret,row,plan,target){
  if(isIP(plan.vps)!==4||!publicAddress(plan.vps)||target.domain.endsWith('.internal.invalid'))
    return 'Requires a public domain and IPv4 VPS';
  const state=await checkDomain(domainInfo(secret,row.id,target,plan.vps),plan.vps,true);
  if(!state.ready)return 'DNS or ownership verification failed';
  if(!state.expires)return 'HTTPS unavailable';
  return new Promise(resolve=>{
    const req=request({hostname:plan.vps,port:443,servername:target.domain,agent:false,
      headers:{Host:target.domain,'User-Agent':'VPS-Pad-Monitor'},path:target.homepageCheck?'/':'/health',
      signal:AbortSignal.timeout(8000)},res=>{
        res.destroy();
        resolve(res.statusCode>=200&&res.statusCode<400?
          Date.parse(state.expires)-Date.now()<1209600000?'Certificate expires within 14 days':'Healthy':'HTTP '+res.statusCode);
      });
    req.on('error',()=>resolve('HTTPS unavailable'));req.end();
  });
}

export function monitor(db,secret,check=probe,config=process.env,send=fetch){
  db.exec(`CREATE TABLE IF NOT EXISTS observations(plan TEXT,env TEXT,checked INTEGER,summary TEXT,mail TEXT,
    PRIMARY KEY(plan,env),FOREIGN KEY(plan) REFERENCES plans(id) ON DELETE CASCADE)`);
  const ready=!!(config.VPS_RESEND_KEY&&config.VPS_ALERT_FROM);
  const get=(id,name)=>db.prepare('SELECT * FROM observations WHERE plan=? AND env=?').get(id,name);
  function list(workspace){
    return db.prepare('SELECT o.*,p.config FROM observations o JOIN plans p ON o.plan=p.id WHERE p.workspace_id=? ORDER BY checked DESC').all(workspace)
      .map(({config,...s})=>({...s,app:JSON.parse(config).app}));
  }
  let busy=false;
  async function tick(){
    if(busy)return;
    busy=true;
    try{
      const rows=db.prepare('SELECT p.*,r.env,r.settings FROM runtime_policy r JOIN plans p ON p.id=r.plan').all();
      for(const row of rows){
        const settings=JSON.parse(row.settings);
        if(!settings.monitor)continue;
        const plan=JSON.parse(row.config),target=plan.environments.find(e=>e.name===row.env);
        if(!target||target.archived)continue;
        const issues=[];
        let health;
        try{health=await check(secret,row,plan,target);}catch{health='Health check failed';}
        if(health!=='Healthy')issues.push(health);
        const sample=db.prepare('SELECT s.* FROM samples s JOIN agents a ON a.id=s.agent WHERE a.workspace_id=? AND a.address=? ORDER BY s.tick DESC LIMIT 1').get(row.workspace_id,plan.vps);
        if(!sample||Date.now()-sample.tick>600000)issues.push('Telemetry stale');
        else{
          const metrics=JSON.parse(sample.data);
          for(const key of ['cpu','memory','disk'])if(metrics[key]>=90)issues.push(key+' at or above 90%');
        }
        const last=db.prepare("SELECT status FROM agent_jobs WHERE plan_id=? AND operation='deploy' AND json_extract(payload,'$.environment.name')=? ORDER BY created_at DESC LIMIT 1").get(row.id,row.env);
        if(last?.status==='failed')issues.push('Latest deployment failed');
        const summary=issues.join(' · ')||'Healthy';
        const old=get(row.id,row.env);
        const valid=()=>db.prepare('SELECT 1 FROM runtime_policy r JOIN plans p ON p.id=r.plan WHERE plan=? AND env=? AND settings=? AND version=?').get(row.id,row.env,row.settings,row.version);
        if(!valid())continue;
        let mail=old?.mail||'';
        if(ready&&settings.email&&summary!==old?.summary&&(issues.length||old)){
          try{
            const response=await send('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
              headers:{Authorization:'Bearer '+config.VPS_RESEND_KEY,'Content-Type':'application/json'},
              body:JSON.stringify({from:config.VPS_ALERT_FROM,to:[settings.email],subject:'VPS Pad · '+plan.app+' · '+row.env,text:summary})});
            mail=response.ok?'Alert accepted':'Email rejected';
          }catch{mail='Email unavailable';}
        }
        if(valid())db.prepare('INSERT OR REPLACE INTO observations VALUES(?,?,?,?,?)').run(row.id,row.env,Date.now(),summary,mail);
      }
    }finally{busy=false;}
  }
  return {ready,tick,list};
}
