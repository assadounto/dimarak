import test from "node:test";
import assert from "node:assert/strict";
import {openDatabase} from "../dist/database.js";
import {Accounts} from "../dist/accounts.js";
import {randomUUID} from "node:crypto";

test("portfolio draft isolation, revisions, admin control and pricing topics",async t=>{
  process.env.DATABASE_URL="";
  process.env.DEMO_DATABASE="memory://";
  const db=await openDatabase();
  t.after(()=>db.close());
  const a=new Accounts(db),admin={platform_role:"admin"},owner={platform_role:"owner"},user={platform_role:"user"};
  const publicRows=await a.publicPortfolio();
  assert.equal(publicRows.length,2);
  const save={...publicRows[0].content,slug:"test-case",action:"save",revision:0,name:"Draft"};
  await assert.rejects(a.editPortfolio(user,save),{status:403});
  await assert.rejects(a.portfolioDrafts(user),{status:403});
  await assert.rejects(a.editPortfolio(admin,{...save,url:"javascript:void(0)"}),{status:400});
  await a.editPortfolio(admin,save);
  assert.equal((await a.publicPortfolio()).length,2);
  await a.editPortfolio(owner,{...save,action:"publish",revision:1});
  await a.editPortfolio(admin,{...save,revision:2,name:"Not live"});
  assert.equal((await a.publicPortfolio()).find(x=>x.slug===save.slug).content.name,"Draft");
  await assert.rejects(a.editPortfolio(admin,{...save,revision:2}),{status:409});
  await a.editPortfolio(admin,{...save,action:"unpublish",revision:3});
  assert.equal((await a.publicPortfolio()).length,2);
  for(const topic of ["EmailPad pricing","VPS Launchpad pricing","Software quote","Electronics quote","Enterprise requirements"])
    await a.submitEnquiry({id:randomUUID(),topic,name:"Example",email:"test@example.com",company:"",description:"Please discuss pricing."},"local");
  assert.equal((await a.enquiries(owner)).items.length,5);
});
