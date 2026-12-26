import {parentPort,workerData} from 'node:worker_threads';
import {Readable,Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGunzip} from 'node:zlib';
import tar from 'tar-stream';
import {analyzer} from './env-analysis.mjs';

const ignored=/(^|\/)(?:node_modules|vendor|dist|out|coverage|build|target|generated|__generated__|__tests__|tests?|fixtures|examples?|venv|__pycache__|\.[^/]+)(?:\/|$)/i;
const supported=/\.(?:[cm]?[jt]sx?|py|php|go|java|cs)$/i;
const generated=/\.(?:min|bundle|generated|spec|test|d)\.[^.]+$/i;
function limit(max){
  let bytes=0;
  return new Transform({transform(chunk,encoding,done){
    bytes+=chunk.length;
    done(bytes>max?Error('Archive size limit'):null,chunk);
  }});
}

// Read regular entries only. Nothing from the repository is written to disk or imported.
export async function scanArchive(stream,root){
  const reader=tar.extract(),analysis=analyzer();
  let count=0,total=0,partial=false,entries=0;
  reader.on('entry',(header,file,next)=>{
    if(++entries>40000)return next(Error('Too many entries'));
    const path=header.name.slice(header.name.indexOf('/')+1);
    const relative=root?path.slice(root.length+1):path;
    if(header.type!=='file'||(root&&!path.startsWith(root+'/'))||!supported.test(relative)||
        ignored.test(relative)||generated.test(relative)||relative.endsWith("_test.go")){
      file.on('end',next);file.resume();return;
    }
    if(header.size>256*1024||count>=2000||total+header.size>8*1024*1024){
      partial=true;file.on('end',next);file.resume();return;
    }
    count++;total+=header.size;
    const chunks=[];
    file.on('data',chunk=>chunks.push(chunk));
    file.on('end',()=>{
      analysis.scan(relative,Buffer.concat(chunks).toString('utf8'));
      next();
    });
  });
  await pipeline(stream,limit(32*1024*1024),createGunzip(),limit(128*1024*1024),reader);
  const result=analysis.report();
  return {...result,partial:partial||result.partial};
}

if(parentPort){
  try{
    const res=await fetch(workerData.url,{redirect:'error',signal:AbortSignal.timeout(18000),
      headers:{'User-Agent':'Dimarak-VPS-Launchpad'}});
    if(!res.ok||!res.body)throw Error();
    parentPort.postMessage(await scanArchive(Readable.fromWeb(res.body),workerData.root));
  }catch{parentPort.postMessage(null)}
}
