import { randomBytes } from 'node:crypto';

export function createPlatformAccess(env) {
  const enabled=env.AUTH_MODE==='dimarak';
  const secret=env.DIMARAK_SERVICE_SECRET||'';
  const api=(env.DIMARAK_API_URL||'http://127.0.0.1:4100').replace(/\/$/,'');
  const portal=env.DIMARAK_PORTAL_URL||'http://127.0.0.1:3040/#apps';
  const sessions=new Map();
  if(enabled&&secret.length<32)throw new Error('DIMARAK_SERVICE_SECRET must contain at least 32 characters');
  const cookie=req=>(req.headers.cookie||'').split(';').map(value=>value.trim()).find(value=>value.startsWith('ep_platform_session='))?.slice('ep_platform_session='.length);
  async function call(endpoint,input){
    const response=await fetch(`${api}/api/internal/emailpad/${endpoint}`,{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(10000)});
    if(response.status===401||response.status===403)return null;
    if(!response.ok)throw new Error(`Dimarak access service returned ${response.status}`);
    return response.json();
  }
  return {enabled,portal,async consume(code,res){
    const result=await call('redeem',{code});if(!result)return false;
    const session=randomBytes(32).toString('base64url');sessions.set(session,{grant:result.grant,expires:Date.parse(result.expiresAt)});
    for(const [key,value] of sessions) if(value.expires<=Date.now())sessions.delete(key);
    res.setHeader('Set-Cookie',`ep_platform_session=${session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200${env.COOKIE_SECURE==='true'?'; Secure':''}`);
    return true;
  },async context(req){
    const token=cookie(req),session=sessions.get(token);
    if(!session||session.expires<=Date.now()){sessions.delete(token);return null;}
    const access=await call('access',{grant:session.grant});if(!access)sessions.delete(token);return access;
  },async navigation(req){
    const session=sessions.get(cookie(req));
    if(!session||session.expires<=Date.now())return null;
    const result=await call('navigation',{grant:session.grant});
    return result?{...result,portal}:null;
  },async switchApp(req,target){
    const session=sessions.get(cookie(req));
    if(!session||session.expires<=Date.now())return null;
    return call('switch',{grant:session.grant,target});
  },async workspaceEnabled(workspaceId){return Boolean(await call('workspace',{workspaceId}));}};
}
