import {test} from 'node:test';
import assert from 'node:assert/strict';
import {templateKeys} from '../web/github-app.mjs';

test('template classification requires explicit annotations and never returns example values',()=>{
 const keys=templateKeys(`# required
DATABASE_URL=example-secret
export APP_KEY= # @required
GOOGLE_KEY="" # optional
ENABLED=false
TOKEN="foo # required"
# optional
# group
UNMARKED=
DUP= # required
DUP= # optional`);
 assert.deepEqual(keys,{names:['DATABASE_URL','APP_KEY','GOOGLE_KEY','ENABLED','TOKEN','UNMARKED','DUP'],
   required:['DATABASE_URL','APP_KEY'],optional:['GOOGLE_KEY']});
 assert.throws(()=>templateKeys('no assignments'));
});
