import {readFileSync,statSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';

const limit=65536;
const safe=value=>typeof value==='string'&&value.length>0&&!/['\\\x00-\x1f\x7f\u0085\u2028\u2029]/.test(value);
const sensitive=key=>!/(^|_)(HOST|REGION|PORT|CONFIGURATION_SET|TOPIC_ARN|QUEUE_URL|DOMAIN|TIMEOUT|LOG_LEVEL)$/.test(key)
  ||/(PASSWORD|PASSWD|KEY|TOKEN|SECRET|CREDENTIAL|AUTH|PRIVATE)/.test(key);

export function describeSettings(source,services={},settings={}){
  const refs=new Map();
  function scan(text,service){
    const clean=text.replaceAll('$$','');
    for(const m of clean.matchAll(/\$\{([A-Z_][A-Z0-9_]*)(:?[-+?]|\})|\$([A-Z_][A-Z0-9_]*)\b/g)){
      const key=m[1]||m[3];
      if(/^(COMPOSE_|DOCKER_|LD_)/.test(key))throw Error('Reserved variable '+key);
      const ref=refs.get(key)||{key,required:false,services:new Set(),bindings:[]};
      ref.required ||= m[2]?.endsWith('?')||false;
      if(service)ref.services.add(service);
      refs.set(key,ref);
    }
  }
  scan(source.replace(/^\s*#.*$/gm,'').replace(/\s+#.*$/gm,''));
  for(const [name,service] of Object.entries(services)){
    scan(JSON.stringify(service),name);
    for(const [binding,value] of Object.entries(service.environment||{})){
      const key=String(value).match(/^\$\{([A-Z_][A-Z0-9_]*):?\?[^}]*\}$/)?.[1];
      if(key&&refs.has(key))refs.get(key).bindings.push([binding,service.image||'']);
    }
  }
  const generate=settings.generate;
  if(generate!==undefined&&(!Array.isArray(generate)||generate.some(k=>!refs.get(k)?.required)))throw Error('settings.generate must list required Compose variables.');
  return [...refs.values()].map(({key,required,services,bindings})=>{
    const db=bindings.some(([k,image])=>k==='POSTGRES_PASSWORD'&&/(^|\/)postgres([:@]|$)/.test(image));
    const shared=services.size>=2&&bindings.length>=2&&bindings.every(([k])=>k.endsWith('_SERVICE_SECRET'));
    return {key,required,services:[...services],hidden:sensitive(key),generate:required&&(generate?generate.includes(key):db||shared)};
  });
}

export function parseSettings(text,allowed){
  if(typeof text!=='string'||Buffer.byteLength(text)>limit||text.includes('\0'))throw Error('Use a UTF-8 .env up to 64 KiB.');
  const result=new Map(),seen=new Set();
  let ignored=0;
  for(const [i,line] of text.replace(/^\uFEFF/,'').split(/\r?\n/).entries()){
    if(!line.trim()||line.trimStart().startsWith('#'))continue;
    const parts=line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z_0-9]*)\s*=(.*)$/);
    if(!parts)throw Error('Expected KEY=value on line '+(i+1)+'.');
    const [,key,raw]=parts;
    if(!allowed.has(key)){ignored++;continue;}
    if(seen.has(key))throw Error('Duplicate '+key+' on line '+(i+1)+'.');
    seen.add(key);
    let value=raw.trim();
    if(/^['"]/.test(value)){
      const q=value.match(/^(['"])(.*?)\1\s*(?:#.*)?$/);
      if(!q)throw Error('Check quotes on line '+(i+1)+'.');
      value=q[2];
    }else value=value.replace(/\s+#.*$/,'');
    if(!value)continue;
    if(!safe(value))throw Error('Unsupported value for '+key+'. Use one line without backslashes or apostrophes.');
    result.set(key,value);
  }
  return {result,ignored};
}

function localFile(path){
  try{
    path=path.trim().replace(/^(['"])(.*)\1$/,'$2');
    if(path.startsWith('~/'))path=join(homedir(),path.slice(2));
    const info=statSync(path);
    if(!info.isFile()||info.size>limit)throw Error();
    return new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(path));
  }catch{throw Error('Cannot read that .env. Choose a UTF-8 file up to 64 KiB.');}
}

export async function collectSettings(rules,state,ui,host){
  const present=new Set(state.present);
  const pending=new Map();
  const remaining=()=>rules.filter(r=>!present.has(r.key)&&!pending.has(r.key));
  const available=()=>remaining().filter(r=>!state.legacy||r.required);
  const auto=r=>r.generate&&!state.exists;
  const summary=()=>{
    console.log('  Server settings · values hidden');
    for(const r of rules){
      const status=present.has(r.key)?'saved':pending.has(r.key)?'provided':!r.required?'optional':auto(r)?'generate':'missing';
      console.log('  '+status.padEnd(10)+r.key+(r.services.length?' · '+r.services.join(', '):''));
    }
  };
  summary();
  if(state.exists&&!remaining().some(r=>r.required)&&!(ui.editSettings&&available().length))return true;
  if(ui.pasteEnv&&available().length){
    const paste='Paste .env (hidden)',local='Load a local .env file',manual='Enter missing values individually',back='Back without saving';
    for(;;){
      const needed=available().filter(r=>r.required&&!auto(r));
      const next=state.exists&&!pending.size?'Keep server settings':'Review and save';
      const choices=[paste,local,manual,...(!needed.length?[next]:[]),back];
      const choice=await ui.pick('Server settings',choices,needed.length?paste:next);
      if(choice===back)return false;
      if(choice===next)break;
      if(choice===manual){
        for(const r of available()){
          if(auto(r))continue;
          if(!r.required&&!await ui.yes('Set optional '+r.key,'n'))continue;
          const label=r.key+(r.services.length?' · '+r.services.join(', '):'');
          for(;;){
            const value=r.hidden?await ui.secret(label+' (hidden)'):await ui.ask(label,'',safe);
            if(safe(value)){pending.set(r.key,value);break;}
            console.log('  Enter one nonempty line without apostrophes or backslashes.');
          }
        }
        break;
      }
      if(choice!==paste&&choice!==local)throw Error('Unknown settings action.');
      try{
        let text;
        if(choice===paste){
          console.log('  Paste KEY=value lines. Finish with :done on a new line. Press Enter after :done.');
          console.log(available().filter(r=>!auto(r)).map(r=>r.key+'=').join('\n'));
          text=await ui.pasteEnv(false);
          if(text===null)return false;
        }else text=localFile(await ui.ask('Path to local .env file','',Boolean));
        const {result,ignored}=parseSettings(text,new Set(available().map(r=>r.key)));
        for(const [key,value] of result)pending.set(key,value);
        console.log('  Accepted '+result.size+' settings. Skipped '+ignored+' unrelated or already supplied entries.');
        summary();
        if(!available().some(r=>r.required&&!auto(r)))break;
      }catch(error){console.log('  '+error.message);}
    }
  }else if(!ui.pasteEnv){
    for(const r of available().filter(r=>r.required&&!auto(r))){
      let value;
      do{value=await ui.secret(r.key+' (hidden, required)');}while(!safe(value));
      pending.set(r.key,value);
    }
  }
  if(state.exists&&!pending.size)return true;
  for(const r of remaining()){
    if(auto(r)){pending.set(r.key,randomBytes(32).toString('hex'));console.log('  Generated '+r.key);}
    else if(r.required)throw Error('Missing '+r.key);
  }
  const lines=['# Launchpad server settings'];
  for(const {key} of rules)if(pending.has(key))lines.push(key+"='"+pending.get(key)+"'");
  const body=lines.join('\n')+'\n';
  if(Buffer.byteLength(body)>limit)throw Error('Settings exceed 64 KiB.');
  console.log('  '+(pending.size?'Save only these keys · '+[...pending.keys()].join(', '):'No variables required.'));
  if(!await ui.yes((state.exists?'Fill missing settings on ':'Create the private .env on ')+host,'n'))return false;
  return body;
}
