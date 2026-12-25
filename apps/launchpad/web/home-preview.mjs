import {request} from 'node:https';
import {createHash} from 'node:crypto';
import {checkDomain,domainInfo,publicAddress} from './domains.mjs';
import {isHostname} from '../cli/dns.mjs';

// Only probe the verified public endpoint. Never forward dashboard headers or follow redirects here.
function probe(domain,ip){
  return new Promise((resolve,reject)=>{
    const req=request({hostname:ip,servername:domain,port:443,path:'/',agent:false,
      headers:{Host:domain,Accept:'text/html','Accept-Encoding':'identity','User-Agent':'Launchpad-Homepage-Preview'},
      signal:AbortSignal.timeout(6000)},res=>{
      const {headers,statusCode}=res;
      let html='';
      res.on('error',reject);
      res.setEncoding('utf8');
      res.on('data',chunk=>{
        html+=chunk;
        if(html.length>=65536||/<\/head>/i.test(html)){
          resolve({headers,statusCode,html:html.slice(0,65536)});
          res.destroy();
        }
      });
      res.on('end',()=>resolve({headers,statusCode,html}));
    });
    req.on('error',reject);
    req.end();
  });
}

function socialImage(html,origin){
  for(const [tag] of html.matchAll(/<meta\s[^>]{1,2048}>/gi)){
    if(!/\s(?:name|property)=["'](?:og:image|twitter:image)["']/i.test(tag))continue;
    const src=tag.match(/\scontent=["']([^"'<>\s]+)["']/i)?.[1];
    if(!src)continue;
    try{
      const image=new URL(src.replaceAll('&amp;','&'),origin);
      if(image.origin===origin&&!image.username&&!image.password)return image.href;
    }catch{}
  }
}

export async function homepage(secret,id,plan,env,verify=checkDomain,read=probe){
  if(!env||env.archived||env.domain.endsWith('.internal.invalid')||!isHostname(env.domain))return null;
  const domain=env.domain;
  const state=await verify(domainInfo(secret,id,env,plan.vps),plan.vps);
  const ip=state.addresses?.find(publicAddress);
  if(!state.ready||!ip)return null;
  const origin='https://'+domain;
  const {headers,statusCode,html}=await read(domain,ip);
  if(statusCode>=300&&statusCode<400&&headers.location){
    const to=new URL(headers.location,origin);
    if(to.origin===origin)return {origin,frame:true};
    if(to.protocol==='https:'&&env.aliases?.includes(to.hostname)&&!to.port&&isHostname(to.hostname)){
      const alias=await verify(domainInfo(secret,id,{...env,domain:to.hostname},plan.vps),plan.vps);
      if(alias.ready&&alias.addresses?.some(publicAddress))return {origin:to.origin,frame:true};
    }
    return null;
  }
  if(statusCode!==200||!/^text\/html\b/i.test(headers['content-type']||''))return null;
  if(headers['x-frame-options']||/\bframe-ancestors\b/i.test(headers['content-security-policy']||'')){
    const image=socialImage(html,origin);
    return image?{origin,image}:null;
  }
  return {origin,frame:true};
}

const css='*{box-sizing:border-box}body{margin:0;overflow:hidden;font:500 14px system-ui;color:#56627a;background:#f3f6fb}main,img,svg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}main{display:grid;place-content:center;text-align:center;gap:6px}iframe{display:block;border:0}';
const hash=createHash('sha256').update(css).digest('base64');
export function renderPreview(res,preview){
  const frame=preview?.frame?preview.origin:"'none'";
  const image=preview?.image?preview.origin:"'none'";
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
    'X-Frame-Options':'SAMEORIGIN','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'; style-src 'sha256-"+hash+"'; frame-src "+frame+"; img-src "+image});
  const fallback='<main>Preview unavailable</main>';
  const body=preview?.frame?
    '<svg viewBox="0 0 1280 800" preserveAspectRatio="xMidYMin slice"><foreignObject width="1280" height="800"><iframe title="Homepage" sandbox="allow-scripts" credentialless referrerpolicy="no-referrer" tabindex="-1" width="1280" height="800" src="'+preview.origin+'/"></iframe></foreignObject></svg>':
    preview?.image?fallback+'<img alt="" referrerpolicy="no-referrer" src="'+preview.image.replaceAll('&','&amp;').replaceAll('"','&quot;')+'">':fallback;
  res.end('<!doctype html><meta charset="utf-8"><title>Homepage preview</title><style>'+css+'</style>'+body);
}
