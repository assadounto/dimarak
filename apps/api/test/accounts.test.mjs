import {createServer as catalog} from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:net";

test(
  "account sessions, workspace isolation, product access and invitations",
  { timeout: 90000 },
  async (t) => {
    const probe = createServer();
    await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    const base = `http://127.0.0.1:${port}/api`;
    const projects=catalog((req,res)=>{res.setHeader("Content-Type","application/json");res.end(JSON.stringify([{id:"g",name:"Griotiq"}]));});
    await new Promise(resolve=>projects.listen(0,"127.0.0.1",resolve));
    t.after(()=>projects.close());
    const env = {
      VPSPAD_INTERNAL_URL:"http://127.0.0.1:"+projects.address().port,
      ...process.env,
      AUTH_MODE: "demo",
      API_HOST: "127.0.0.1",
      API_PORT: String(port),
      DEMO_DATABASE: "memory://",
      PUBLIC_ORIGIN: "http://127.0.0.1:3040",
      EMAILPAD_SERVICE_SECRET: "local-test-service-secret-1234567890",
      VPSPAD_SERVICE_SECRET: "local-test-vps-service-secret-1234567890",
    };
    delete env.DATABASE_URL;
    const child = spawn(process.execPath, ["dist/main.js"], {
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    t.after(() => child.kill());
    let errors = "";
    child.stderr.on("data", (chunk) => (errors += chunk.toString()));
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch(base + "/health")).ok) break;
      } catch {}
      if (child.exitCode !== null || i === 59)
        throw new Error(`API failed to start: ${errors}`);
      await delay(500);
    }
    const call = async (path, method = "GET", body, cookie) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return {
        status: response.status,
        body: await response.json(),
        cookie: response.headers.get("set-cookie")?.split(";")[0],
      };
    };
    assert.equal((await call("/dashboard")).status, 401);
    const a = await call("/auth/register", "POST", {
      name: "Alice Owner",
      email: "alice@example.test",
      password: "example-passphrase-1",
    });
    const b = await call("/auth/register", "POST", {
      name: "Bob Member",
      email: "bob@example.test",
      password: "example-passphrase-2",
    });
    assert.equal(a.status, 201);
    assert.equal((await call("/admin")).status, 401);
    assert.equal((await call("/admin", "GET", undefined, a.cookie)).status, 403);
    assert.equal(b.status, 201);
    const planner=(cookie,body,origin="http://127.0.0.1:3050")=>fetch(base+"/planner",{
      method:"POST",headers:{"Content-Type":"application/json",Origin:origin,Cookie:cookie||""},body:JSON.stringify(body)
    });
    const list={action:"list"};
    assert.equal((await planner("",list)).status,401);
    assert.equal((await planner(a.cookie,list,"https://other.example")).status,403);
    const first=await planner(a.cookie,list);
    assert.equal(first.headers.get("access-control-allow-credentials"),"true");
    assert.equal(first.headers.get("cache-control"),"no-store");
    const {account}=await first.json();
    const other=(await (await planner(b.cookie,list)).json()).account;
    const idA=crypto.randomUUID();
    const draft={step:2,goal:1,name:"First draft",stage:"Idea",audience:"",details:"",features:[],when:"",budget:"",note:"",override:null,email:"omitted@example.test"};
    const save={action:"save",account,id:idA,draft};
    assert.equal((await planner(b.cookie,save)).status,409);
    assert.equal((await planner(a.cookie,{...save,draft:{...draft,step:33}})).status,400);
    assert.equal((await planner(a.cookie,save)).status,201);
    await planner(b.cookie,{action:"delete",account:other,id:idA});
    assert.equal((await (await planner(b.cookie,list)).json()).drafts.length,0);
    const saved=(await (await planner(a.cookie,list)).json()).drafts[0];
    assert.equal(saved.content.name,draft.name);
    assert.equal(saved.content.email,undefined);
    const send={action:"send",account,id:crypto.randomUUID(),name:"Alice",email:"alice@example.test",company:"",topic:"Custom software",description:"Please scope a new project."};
    assert.equal((await planner(a.cookie,send)).status,201);
    assert.equal((await planner(b.cookie,{...send,account:other})).status,409);
    assert.equal((await (await planner(b.cookie,list)).json()).enquiries.length,0);
    assert.equal((await (await planner(a.cookie,list)).json()).enquiries[0].status,"New");
    await planner(a.cookie,{action:"delete",account,id:idA});
    assert.equal((await (await planner(a.cookie,list)).json()).drafts.length,0);
    const workspace = await call(
      "/workspaces",
      "POST",
      { name: "Alice Company" },
      a.cookie,
    );
    const id = workspace.body.id;
    assert.equal(
      (await call(`/dashboard?workspace=${id}`, "GET", undefined, b.cookie))
        .status,
      404,
    );
    assert.equal(
      (await call(`/workspaces/${id}/apps/emailpad`, "POST", {}, b.cookie))
        .status,
      404,
    );
    assert.equal(
      (await call(`/workspaces/${id}/apps/emailpad`, "POST", {}, a.cookie))
        .status,
      201,
    );
    const invite = await call(
      `/workspaces/${id}/invites`,
      "POST",
      { email: "bob@example.test" },
      a.cookie,
    );
    assert.equal(
      (
        await call(
          "/invites/accept",
          "POST",
          { token: invite.body.token },
          a.cookie,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await call(
          "/invites/accept",
          "POST",
          { token: invite.body.token },
          b.cookie,
        )
      ).status,
      201,
    );
    assert.equal(
      (
        await call(
          "/invites/accept",
          "POST",
          { token: invite.body.token },
          b.cookie,
        )
      ).status,
      400,
    );
    const joined = await call(
      `/dashboard?workspace=${id}`,
      "GET",
      undefined,
      b.cookie,
    );
    assert.equal(joined.body.workspace.role, "member");
    assert.ok(joined.body.daily.some(day => day.team >= 1 && day.total >= day.team));
    assert.ok(joined.body.daily.some(day => day.apps >= 1));
    const launched = await call(`/workspaces/${id}/apps/emailpad/launch`, "POST", {}, b.cookie);
    assert.equal(launched.status, 201);
    const code = new URL(launched.body.url).searchParams.get('code');
    const internal = async (endpoint, body, authorized = true, slug = 'emailpad') => {
      const secret = slug === 'emailpad' ? env.EMAILPAD_SERVICE_SECRET : env.VPSPAD_SERVICE_SECRET;
      const response = await fetch(`${base}/internal/${slug}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(authorized ? { Authorization: `Bearer ${secret}` } : {}) },
        body: JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    assert.equal((await internal('redeem', { code }, false)).status, 401);
    assert.equal((await internal('redeem', { code }, true, 'vpspad')).status, 401);
    const redeemed = await internal('redeem', { code });
    assert.equal(redeemed.status, 201);
    assert.equal(redeemed.body.workspaceId, id);
    assert.equal(redeemed.body.role, 'member');
    assert.equal((await internal('redeem', { code })).status, 401);
    assert.equal((await internal('access', { grant: redeemed.body.grant })).status, 201);
    assert.equal((await internal('access', { grant: redeemed.body.grant }, true, 'vpspad')).status, 401);
    for (const product of joined.body.products) {
      assert.equal(Object.hasOwn(product, "secretKey"), false);
      assert.equal(product.connected, ["emailpad", "vpspad"].includes(product.slug));
    }
    assert.equal(
      joined.body.products.find((app) => app.slug === "emailpad").enabled,
      true,
    );
    assert.equal(
      (
        await call(
          `/workspaces/${id}`,
          "PATCH",
          { name: "Unauthorized" },
          b.cookie,
        )
      ).status,
      403,
    );
    assert.equal(
      (await call(`/workspaces/${id}/apps/vpspad`, "POST", {}, b.cookie))
        .status,
      403,
    );
    assert.equal((await call(`/workspaces/${id}/apps/vpspad/launch`, 'POST', {}, b.cookie)).status, 403);
    assert.equal((await call(`/workspaces/${id}/apps/vpspad`, 'POST', {}, a.cookie)).status, 201);
    const vpsLaunch = await call(`/workspaces/${id}/apps/vpspad/launch`, 'POST', {}, b.cookie);
    assert.equal(vpsLaunch.status, 201);
    const vpsCode = new URL(vpsLaunch.body.url).searchParams.get('code');
    assert.equal((await internal('redeem', { code: vpsCode })).status, 401);
    const vpsGrant = await internal('redeem', { code: vpsCode }, true, 'vpspad');
    assert.equal(vpsGrant.status, 201);
    assert.equal(vpsGrant.body.workspaceId, id);
    const navigation = await internal('navigation', { grant: redeemed.body.grant });
    assert.equal(navigation.status, 201);
    assert.deepEqual(navigation.body.apps.map(app => app.slug).sort(), ['emailpad', 'vpspad']);
    assert.equal((await internal('switch', { grant: redeemed.body.grant, target: 'storage' })).status, 400);
    const switched = await internal('switch', { grant: redeemed.body.grant, target: 'vpspad' });
    assert.equal(switched.status, 201);
    const switchedCode = new URL(switched.body.url).searchParams.get('code');
    const switchedGrant = await internal('redeem', { code: switchedCode }, true, 'vpspad');
    assert.equal(switchedGrant.body.workspaceId, id);
    assert.equal(switchedGrant.body.role, 'member');
    const change=(who,role,previous,cookie=a.cookie)=>call("/workspaces/"+id+"/members/"+who,"POST",{role,previous},cookie);
    const bob=joined.body.account.id;
    const alice=joined.body.members.find(m=>m.role==="owner").id;
    assert.equal((await change(alice,"member","owner")).status,409);
    assert.equal((await change(bob,"owner","member",b.cookie)).status,403);
    const teamPost=(url,body,cookie=a.cookie)=>call("/workspaces/"+id+"/"+url,"POST",body,cookie);
    const edit=(role,previous,projects)=>teamPost("members/"+bob,{role,previous,projects});
    assert.equal((await edit("admin","member")).status,201);
    assert.equal((await change(alice,"member","owner",b.cookie)).status,403);
    assert.equal((await teamPost("invites",{email:"other@example.test",role:"owner"},b.cookie)).status,403);
    assert.equal((await edit("contributor","admin",["unrelated"])).status,400);
    assert.equal((await edit("contributor","admin",["g"])).status,201);
    const grantAccess=async()=> (await internal("access",{grant:switchedGrant.body.grant},true,"vpspad")).body;
    assert.deepEqual((await grantAccess()).projects,["g"]);
    assert.deepEqual((await grantAccess()).permissions,["view","authorize"]);
    assert.equal((await internal("access",{grant:redeemed.body.grant},true)).status,403);
    assert.equal((await teamPost("roles",{name:"Super",permissions:["owner"]})).status,400);
    const custom=await teamPost("roles",{name:"Release testers",permissions:["deploy"]});
    assert.equal(custom.status,201);
    assert.equal((await edit(custom.body.id,"contributor",["g"])).status,201);
    assert.deepEqual((await grantAccess()).permissions,["view","deploy"]);
    assert.equal((await teamPost("roles",{remove:custom.body.id})).status,409);
    assert.equal((await edit("billing",custom.body.id)).status,201);
    assert.equal((await teamPost("billing",{email:"billing@example.test"},b.cookie)).status,201);
    assert.equal((await internal("access",{grant:switchedGrant.body.grant},true,"vpspad")).status,403);
    assert.equal((await edit("member","billing")).status,201);
    assert.equal((await teamPost("roles",{remove:custom.body.id})).status,201);
    assert.equal((await change(bob,"owner","member")).status,201);
    assert.equal((await internal("access",{grant:switchedGrant.body.grant},true,"vpspad")).body.role,"owner");
    const inviteUser=(role,cookie=b.cookie)=>call("/workspaces/"+id+"/invites","POST",{email:"carol@example.test",role},cookie);
    assert.equal((await inviteUser("unknown")).status,400);
    const revoked=await inviteUser("owner");
    assert.equal(revoked.status,201);
    assert.equal((await change(bob,"member","owner")).status,201);
    assert.equal((await internal("access",{grant:switchedGrant.body.grant},true,"vpspad")).body.role,"member");
    const c=await call("/auth/register","POST",{name:"Carol Owner",email:"carol@example.test",password:"example-passphrase-3"});
    const accept=token=>call("/invites/accept","POST",{token},c.cookie);
    assert.equal((await accept(revoked.body.token)).status,400);
    const older=await inviteUser("member",a.cookie);
    const newer=await inviteUser("owner",a.cookie);
    assert.equal((await accept(older.body.token)).status,400);
    assert.equal((await accept(newer.body.token)).status,201);
    const team=(await call("/dashboard?workspace="+id,"GET",undefined,c.cookie)).body;
    assert.equal(team.workspace.role,"owner");
    assert.equal((await call("/admin","GET",undefined,c.cookie)).status,403);
    assert.equal((await change(team.account.id,"remove","owner")).status,409);
    assert.equal((await change(team.account.id,"member","owner")).status,201);
    assert.equal((await change(team.account.id,"remove","member")).status,201);
    const restricted=await teamPost("invites",{email:"carol@example.test",role:"contributor",projects:["g"]});
    assert.equal(restricted.status,201);
    assert.equal((await accept(restricted.body.token)).status,201);
    const assigned=(await call("/dashboard?workspace="+id,"GET",undefined,c.cookie)).body;
    assert.equal(assigned.workspace.role,"contributor");
    assert.deepEqual(assigned.members[0].projects,["g"]);
    assert.deepEqual(assigned.products.map(p=>p.slug),["vpspad"]);
    assert.equal((await change(team.account.id,"remove","contributor")).status,201);
    assert.equal((await call("/dashboard?workspace="+id,"GET",undefined,c.cookie)).status,404);
    assert.equal((await internal('redeem', { code: switchedCode }, true, 'vpspad')).status, 401);
    assert.equal(
      (await call("/auth/logout", "POST", {}, b.cookie)).status,
      201,
    );
    assert.equal(
      (await call("/dashboard", "GET", undefined, b.cookie)).status,
      401,
    );
    assert.equal((await internal('access', { grant: redeemed.body.grant })).status, 401);
  },
);
