import {Worker} from 'node:worker_threads';

export function archiveScan(url,root){
  const location=new URL(url);
  if(location.origin!=='https://codeload.github.com'||location.username||location.password)
    throw Error('Unexpected archive host.');
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./env-worker.mjs',import.meta.url),{
      workerData:{url:location.href,root},resourceLimits:{maxOldGenerationSizeMb:128}
    });
    let done=false;
    function finish(result){
      if(done)return;
      done=true;clearTimeout(timer);
      void worker.terminate();
      if(result)resolve(result);
      else reject(Error('Source scan unavailable.'));
    }
    const timer=setTimeout(()=>finish(null),22000);
    worker.once('message',finish);
    worker.once('error',()=>finish(null));
    worker.once('exit',()=>finish(null));
  });
}

// Authorization and branch resolution happen before every lookup. Only key metadata is cached.
export function scanCache(){
  const cache=new Map(),pending=new Map();
  return async function lookup(workspace,repo,sha,root,load){
    const key=JSON.stringify([workspace,repo,sha,root]);
    if(cache.has(key)){
      const value=cache.get(key);
      cache.delete(key);cache.set(key,value);
      return {...value,cached:true};
    }
    if(pending.has(key))return pending.get(key);
    if(pending.size>=2)throw Error('Source scans busy.');
    const start=Date.now();
    const task=Promise.resolve().then(load).then(report=>{
      const value={...report,sha,elapsed:Date.now()-start};
      cache.set(key,value);
      if(cache.size>64)cache.delete(cache.keys().next().value);
      return {...value,cached:false};
    }).finally(()=>pending.delete(key));
    pending.set(key,task);
    return task;
  };
}
