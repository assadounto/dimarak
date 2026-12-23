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
  for (const {domain} of plan.environments) {
    if (internal(domain)) continue;
    if (reserved(domain)) {
      if (!managed(domain) || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain.slice(0,-suffix.length)))
        throw new Error('Use one project name under deploy.dimarak.com. Other Dimarak names are reserved.');
      if (!platformOwner || plan.vps !== sharedAddress)
        throw new Error('Dimarak subdomains require the platform owner and the shared Dimarak VPS. Use a custom domain on other servers.');
      if (others.some(p=>p.environments.some(e=>e.domain===domain)))
        throw new Error('That Dimarak name is already assigned. Choose a different name.');
    }
  }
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
function publicAddress(ip) {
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
  return {...info,pointsHere,verified,ready,expires};
}
