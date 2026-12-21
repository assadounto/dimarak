import { createServer } from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { render, pages } from './landing.mjs';

const types = {webp:'image/webp',ico:'image/x-icon',jpg:'image/jpeg',woff2:'font/woff2',ttf:'font/ttf',svg:'image/svg+xml',css:'text/css',txt:'text/plain'};
const assets = new Map(['/site.css','/favicon.ico',...readdirSync(new URL('./assets/',import.meta.url)).map(name=>'/assets/'+name)]
  .map(path=>[path,types[path.split('.').pop()]]));
createServer((req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!['GET','HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
  let path;
  try { path = new URL(req.url,'http://localhost').pathname; }
  catch { res.writeHead(400); return res.end(); }
  if(assets.get(path)){
    res.writeHead(200,{'Content-Type':assets.get(path)});
    return res.end(readFileSync(new URL('.'+path,import.meta.url)));
  }
  if(!Object.hasOwn(pages,path)){ res.writeHead(404); return res.end('Page not found'); }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(render(path));
}).listen(Number(process.env.PORT || 3050),process.env.HOST || '127.0.0.1',()=>console.log('Dimarak public site listening on port '+(process.env.PORT || 3050)));
