import test from "node:test";
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {openDatabase} from '../dist/database.js';
import {Accounts} from '../dist/accounts.js';
test("website enquiry validation, retries, admin access, triage, throttling and pagination", async () => {
process.env.DATABASE_URL='';
process.env.DEMO_DATABASE='memory://';
const db=await openDatabase();
const a=new Accounts(db);
const m={id:randomUUID(),topic:'Custom software',name:'Example',company:'',email:'test@example.com',description:'A test enquiry from a local test.'};
const user={platform_role:'user'},admin={platform_role:'admin'},owner={platform_role:'owner'};
try {
 await assert.rejects(a.submitEnquiry({...m,website:'bot'},'a'),{status:400});
 await assert.rejects(a.submitEnquiry({...m,email:'bad'},'a'),{status:400});
 await assert.rejects(a.submitEnquiry({...m,description:' '},'a'),{status:400});
 await a.submitEnquiry(m,'a');await a.submitEnquiry(m,'a');
 await assert.rejects(a.submitEnquiry({...m,name:'changed'},'a'),{status:409});
 assert.equal((await a.enquiries(admin,'New')).items.length,1);
 await assert.rejects(a.enquiries(user),{status:403});
 await assert.rejects(a.updateEnquiry(user,m.id,'Closed'),{status:403});
 await a.updateEnquiry(owner,m.id,'In progress');
 assert.equal((await a.enquiries(admin,'In progress')).items[0].id,m.id);
 await a.updateEnquiry(admin,m.id,'Closed');
 assert.equal((await a.enquiries(owner,'New')).items.length,0);
 for(let i=0;i<3;i++)await a.submitEnquiry(m,'a');
 await assert.rejects(a.submitEnquiry(m,'a'),{status:429});
 for(let i=0;i<21;i++)await a.submitEnquiry({...m,id:randomUUID()},String(i));
 assert.equal((await a.enquiries(admin,'New','2')).items.length,1);

}finally{await db.close()}
});
