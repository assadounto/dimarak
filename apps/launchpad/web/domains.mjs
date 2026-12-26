import { isHostname } from '../cli/dns.mjs';
import { createHmac } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import { connect } from 'node:tls';

export const suffix = '.deploy.dimarak.com';
export const sharedAddress = '187.7.23.201';
const internal = name => name.endsWith('.internal.invalid');
const managed = name => name.endsWith(suffix);
const reserved = name => name === 'dimarak.com' || name.endsWith('.dimarak.com');

export function validateDomains(plan, platformOwner, others) {
  const seen=new Set();
  for (const env of plan.environments) for(const domain of [env.domain,...(env.aliases||[])]) {
    if(!isHostname(domain)||domain.endsWith('.')||domain===plan.vps||seen.has(domain))
      throw new Error('Use distinct, valid domain names.');
    seen.add(domain);
    if(others.some(p=>p.environments.some(e=>[e.domain,...(e.aliases||[])].includes(domain))) && !internal(domain))
      throw new Error('That domain is already assigned to another project.');
    if (internal(domain)) continue;
    if (reserved(domain)) {
      if (!managed(domain) || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain.slice(0,-suffix.length)))
        throw new Error('Use one project name under deploy.dimarak.com. Other Dimarak names are reserved.');
      if (!platformOwner || plan.vps !== sharedAddress)
        throw new Error('Dimarak subdomains require the platform owner and the shared Dimarak VPS. Use a custom domain on other servers.');

    }
  }
}

export function routeChange(plan, environment, action, domain, options={}) {
  const next=structuredClone(plan);
  const env=next.environments.find(e=>e.name===environment);
  if (!env || typeof domain!=='string'||internal(domain)) throw new Error('Choose a public hostname.');
  const aliases=env.aliases||[];
  if(action==='policy'){
    if(domain!==env.domain||typeof options.redirect!=='boolean'||!Array.isArray(options.rules)||options.rules.length>20)
      throw new Error('Choose at most 20 rules for the primary domain.');
    const paths=new Set(),valid=p=>typeof p==='string'&&/^\/(?!\/)[A-Za-z0-9_./-]{0,180}$/.test(p)&&!p.includes('..');
    env.rules=options.rules.map(({from,to,kind})=>{
      if(!valid(from)||!valid(to)||!['redirect','rewrite'].includes(kind)||paths.has(from)||from===to)
        throw new Error('Use unique local paths such as /shop and /store.');
      paths.add(from);
      return {from,to,kind};
    });
    if(env.rules.some(r=>paths.has(r.to)))throw new Error('Rule chains and loops are not supported.');
    env.redirect=options.redirect;
    return next;
  }
  if(action==='add'||action==='preview'){
    if(internal(env.domain)) env.domain=domain;
    else {
      if(aliases.length>=19) throw new Error('Each environment supports up to 20 domains.');
      env.aliases=[...aliases,domain];
    }
  } else {
    if(!aliases.includes(domain)) throw new Error('Select a secondary domain.');
    env.aliases=aliases.filter(name=>name!==domain);
    if(action==='primary'){
      env.aliases.unshift(env.domain);
      env.domain=domain;
    } else if(action!=='remove') throw new Error('Invalid domain action.');
  }
  return next;
}

export function domainInfo(secret,id,env,vps) {
  const domain = env.domain;
  const mode = internal(domain) ? 'internal' : managed(domain) ? 'managed' : 'custom';
  const proof = createHmac('sha256',secret).update(JSON.stringify(['domain-proof',id,env.name,domain,vps])).digest('hex').slice(0,32);
  const records = mode === 'custom' ? [
    {type:isIP(vps)===6?'AAAA':isIP(vps)?'A':'CNAME',name:domain,value:vps},
    {type:'TXT',name:'_dimarak.'+domain,value:'dimarak-verification='+proof}
  ] : [];
  return {domain,mode,records};
}

function certificate(domain,ip) {
  return new Promise(resolve=>{
    const socket=connect({host:ip,port:443,servername:domain,rejectUnauthorized:true});
    const end=value=>{socket.destroy(); resolve(value);};
    socket.setTimeout(5000,()=>end(null));
    socket.once('error',()=>end(null));
    socket.once('secureConnect',()=>end(socket.getPeerCertificate().valid_to || null));
  });
}

// Only initiate a certificate check for a verified public IPv4 destination.
export function publicAddress(ip) {
  if (isIP(ip)!==4) return false;
  const [a,b]=ip.split('.').map(Number);
  return !([0,10,127].includes(a) || a>=224 || (a===169&&b===254) || (a===100&&b>=64&&b<=127)
    || (a===172&&b>=16&&b<=31) || (a===192&&[0,168].includes(b)) || (a===198&&[18,19].includes(b)));
}

export async function checkDomain(info,vps,checkTLS=false,resolver=new Resolver({timeout:2500,tries:2})) {
  if (info.mode==='internal') return {...info,ready:true};
  const lookup=async fn=>{
    try {return await fn();} catch(e) {if (['ENODATA','ENOTFOUND'].includes(e.code)) return []; throw e;}
  };
  const addresses=async host=>isIP(host)?[host]:(await Promise.all([
    lookup(()=>resolver.resolve4(host)),lookup(()=>resolver.resolve6(host))
  ])).flat();
  const [actual,expected,txt]=await Promise.all([addresses(info.domain),addresses(vps),
    info.mode==='managed'?[]:lookup(()=>resolver.resolveTxt(info.records[1].name))]);
  const pointsHere=actual.length>0 && actual.every(ip=>expected.includes(ip));
  const verified=info.mode==='managed' || txt.some(parts=>parts.join('')===info.records[1].value);
  const ready=pointsHere && verified;
  const ip=actual.find(publicAddress);
  const expires=checkTLS && ready && ip ? await certificate(info.domain,ip) : null;
  return {...info,pointsHere,verified,ready,expires,addresses:actual.slice(0,8),checkedAt:new Date().toISOString()};
}

// Preview and final deployment use the same saved hostnames and ownership rules.
export async function deploymentDns(secret,id,target,vps,resolver){
  return Promise.all([target.domain,...(target.aliases||[])].map(async domain=>{
    const info=domainInfo(secret,id,{...target,domain},vps);
    try{
      const status=await checkDomain(info,vps,false,resolver);
      const issues=[];
      if(!status.ready){
        if(!status.pointsHere)issues.push('Point '+domain+' to '+vps+
          (status.addresses.length?' (currently '+status.addresses.join(', ')+').':' (no address found).'));
        if(!status.verified)issues.push('Verify ownership of '+domain+' with the TXT record at '+info.records[1].name+'.');
      }
      return {...status,issues};
    }catch{
      return {...info,ready:false,unavailable:true,issues:['DNS lookup failed for '+domain+'. Retry before editing records.']};
    }
  }));
}

export function providerFor(workspace,info,config=process.env){
  const zone=config.VPS_DNS_ZONE;
  return info.mode==='custom'&&config.VPS_DNS_WORKSPACE===workspace&&zone&&isHostname(zone)&&
    (info.domain===zone||info.domain.endsWith('.'+zone))&&/^[a-f0-9]{32}$/.test(config.VPS_DNS_ZONE_ID)&&
    !!config.VPS_DNS_TOKEN;
}
export async function createRecords(workspace,info,config=process.env,send=fetch){
  if(!providerFor(workspace,info,config))throw new Error('No DNS provider is configured for this workspace and zone.');
  const base='https://api.cloudflare.com/client/v4/zones/'+config.VPS_DNS_ZONE_ID+'/dns_records';
  async function call(path,record){
    const res=await send(base+path,{method:record?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+config.VPS_DNS_TOKEN,'Content-Type':'application/json'},
      body:record?JSON.stringify(record):undefined});
    const data=await res.json();
    if(!res.ok||!data.success)throw new Error('DNS provider rejected the request. Verify access and recheck records.');
    return data.result;
  }
  const missing=[];
  for(const {type,name,value} of info.records){
    const rows=await call('?name='+encodeURIComponent(name));
    if(rows.some(r=>r.type===type&&r.content===value&&!r.proxied))continue;
    if(rows.some(r=>[type,'CNAME','A','AAAA'].includes(r.type)))throw new Error('Conflicting DNS record. Existing values were preserved.');
    missing.push({type,name,content:value,ttl:1,proxied:false});
  }
  for(const record of missing)await call('',record);
}
