import test from 'node:test';
import assert from 'node:assert/strict';
import {describeSettings,parseSettings,collectSettings} from '../cli/stack-settings.mjs';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const rules=describeSettings('${TOKEN:?required} ${SITE_HOST?required} ${OPT:-default} ${TOKEN:?err} $$IGNORE');
test('Compose defaults, duplicate keys, masked inputs and generation rules',()=>{
 assert.deepEqual(rules.map(r=>[r.key,r.required,r.hidden]),[['TOKEN',true,true],['SITE_HOST',true,false],['OPT',false,true]]);
 const service={image:'postgres:16',environment:{POSTGRES_PASSWORD:'${MY_PASS:?required}',API_PASSWORD:'${OTHER:?required}'}};
 const list=describeSettings('',{db:service});
 assert.deepEqual(list.map(r=>r.generate),[true,false]);
 assert.deepEqual(describeSettings('',{db:service},{generate:['OTHER']}).map(r=>r.generate),[false,true]);
 assert.throws(()=>describeSettings('${TOKEN:?x}',{},{generate:['UNKNOWN']}));
});
test('hidden paste keeps existing settings and does not report values',async t=>{
 const seen=[];
 t.mock.method(console,'log',s=>seen.push(s));
 const data=await collectSettings(rules,{exists:true,present:['SITE_HOST']},{
   pick:async(_,choices)=>choices[0],yes:async()=>true,
   pasteEnv:async visible=>{assert.equal(visible,false);return ['TOKEN="example=x#1"','SITE_HOST=wrong','UNRELATED=other'].join('\n');}
 },'server').catch(e=>{throw e});
 assert.match(data,/TOKEN='example=x#1'/);
 assert(!data.includes('wrong')&&!data.includes('other')&&!seen.join('').includes('example=x'));
});
test('duplicates and malformed lines fail without echoing values',()=>{
 for(const input of ['TOKEN=abc123\nTOKEN=abc123','abc123','TOKEN="abc123'])assert.throws(()=>parseSettings(input,new Set(['TOKEN'])),e=>!e.message.includes('abc123'));
});
test('file import followed by another paste fills only gaps',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'settings-'));
 try{
  const file=join(dir,'.env');
  writeFileSync(file,'TOKEN=from-file\n');
  const indexes=[1,0];
  const result=await collectSettings(rules,{exists:false,present:[]},{
   pick:async(_,choices)=>choices[indexes.shift()],ask:async()=>file,pasteEnv:async()=>'SITE_HOST=demo.test\nTOKEN=ignored',yes:async()=>true
  },'server');
  assert.equal(result,"# Launchpad server settings\nTOKEN='from-file'\nSITE_HOST='demo.test'\n");
 }finally{rmSync(dir,{force:true,recursive:true});}
});
test('manual entry hides credentials and skips optional fields',async()=>{
 const result=await collectSettings(rules,{exists:false,present:[]},{
  pick:async(_,choices)=>choices[2],pasteEnv:async()=>assert.fail(),secret:async label=>{assert.match(label,/TOKEN/);return 'private';},
  ask:async label=>{assert.match(label,/SITE_HOST/);return 'example.test';},yes:async label=>!label.startsWith('Set optional')
 },'host');
 assert(!result.includes('OPT'));
});
test('declining the final save or returning early sends nothing',async()=>{
 for(const index of [0,3])assert.equal(await collectSettings(rules,{exists:false,present:[]},{
   pick:async(_,choices)=>choices[index],pasteEnv:async()=>'TOKEN=foo\nSITE_HOST=bar',yes:async()=>false
 },'server'),false);
});
