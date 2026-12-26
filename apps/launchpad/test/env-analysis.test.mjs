import test from 'node:test';
import assert from 'node:assert/strict';
import {createGzip} from 'node:zlib';
import tar from 'tar-stream';
import {analyzer} from '../web/env-analysis.mjs';
import {scanArchive} from '../web/env-worker.mjs';
import {archiveScan,scanCache} from '../web/env-scan.mjs';

test('static JS, TS, JSX and Python detection never evaluates code or returns values',()=>{
  const a=analyzer();
  a.scan('src/App.tsx',`
    throw Error("never executed");
    // process.env.FAKE
    const s="process.env.STRING";
    const token:string=process.env['TOKEN']!;
    if (!process.env.KEY) throw Error('missing');
    const {URL: alias,HOST='private-default'}=process.env;
    const key=process.env[dynamic];
    const api=import.meta.env.VITE_API;
    const app=<p>{process.env.NEXT_PUBLIC_TITLE ?? 'private-default'}</p>;
    const ignored=z.object({OTHER:z.string()});
    const schema=z.object({Z_REQUIRED:z.string().min(1),Z_OPT:z.number().optional(),Z_DEFAULT:z.string().default('private-default')});
    schema.parse(process.env);
    Joi.object({J_REQUIRED:Joi.string().required(),J_OPT:Joi.string().optional()}).validate(process.env);
  `);
  a.scan('app.py',`# os.getenv("FAKE")
s = "os.environ['STRING']"
password = os.environ['PASSWORD']
timeout = os.getenv("TIMEOUT", 42)
api = os.environ.get("API") or "private-default"
name = os.getenv("NAME")
`);
  const result=a.report(),keys=Object.fromEntries(result.keys.map(k=>[k.name,k.kind]));
  assert.deepEqual(keys,{TOKEN:'review',KEY:'required',URL:'review',HOST:'default',VITE_API:'review',
    NEXT_PUBLIC_TITLE:'default',Z_REQUIRED:'required',Z_OPT:'optional',Z_DEFAULT:'default',
    J_REQUIRED:'required',J_OPT:'optional',PASSWORD:'required',TIMEOUT:'default',API:'default',NAME:'review'});
  assert.deepEqual(result.keys.filter(k=>k.build).map(k=>k.name),['VITE_API','NEXT_PUBLIC_TITLE']);
  assert.ok(!JSON.stringify(result).includes('private-default'));
});

test('literal environment lookups in PHP, Go, Java and .NET',()=>{
 const a=analyzer();
 a.scan('index.php',`<?php echo env('DB_HOST','local'); echo $_ENV["DB_NAME"]; // getenv("FAKE")`);
 a.scan('main.go','os.Getenv("BUCKET")');
 a.scan('App.java','System.getenv("SECRET")');
 a.scan('app.cs','Environment.GetEnvironmentVariable("ORIGIN")');
 assert.deepEqual(a.report().keys.map(k=>k.name),['DB_HOST','DB_NAME','BUCKET','SECRET','ORIGIN']);
 assert.equal(a.report().keys[0].kind,'default');
});

test('archive scan respects project root and excludes generated files, dependencies and links',async()=>{
  const pack=tar.pack(),scan=scanArchive(pack.pipe(createGzip()),'apps/web');
  for(const path of ['app.ts','app.test.ts','dist/file.js','node_modules/pkg/main.ts','.next/pages.js','build/out.py','generated/secret.ts']){
    pack.entry({name:'repo/apps/web/'+path},'process.env.'+(path==='app.ts'?'REAL':'IGNORED'));
  }
  pack.entry({name:'repo/apps/api/source.ts'},'process.env.OTHER');
  pack.entry({name:'repo/apps/web/link.js',type:'symlink',linkname:'../../external.js'});
  pack.entry({name:'repo/apps/web/oversize.ts'},' '.repeat(262145));
  pack.finalize();
  const result=await scan;
  assert.equal(result.scanned,1);
  assert.equal(result.keys[0].name,'REAL');
  assert.equal(result.partial,true);
  assert.throws(()=>archiveScan('https://other.example.com/repo',''));
});

test('cache coalesces identical work and isolates workspaces, repositories, commits and roots',async()=>{
  let count=0;
  const cache=scanCache(),load=async()=>({scanned:++count}),run=()=>cache('a',1,'sha','',load);
  await Promise.all([run(),run()]);
  assert.equal((await run()).cached,true);
  assert.equal(count,1);
  for(const key of [['b',1,'sha',''],['a',2,'sha',''],['a',1,'new',''],['a',1,'sha','src']])await cache(...key,load);
  assert.equal(count,5);
  await assert.rejects(cache('a',3,'sha','',()=>{throw Error('fail')}));
  assert.equal((await cache('a',3,'sha','',load)).cached,false);
});
