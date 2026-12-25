import test from "node:test";
import assert from "node:assert/strict";
import {buildProfile} from "../web/releases.mjs";
import {normalizeWebPlan,normalizeWorkers} from "../cli/web-plan.mjs";
import {teamFiles} from "../cli/deploy.mjs";
test("automatic runtime detection, static sites and Compose precedence",()=>{
  for(const [file,framework,port] of [
    ["index.html","Static HTML",8080],["artisan","Laravel",8080],["index.php","PHP",8080],
    ["requirements.txt","Python",8000],["manage.py","Django",8000],["go.mod","Go",8080],
    ["build.gradle","Java · Gradle",8080],["pom.xml","Java · Maven",8080],["App.csproj",".NET",8080]
  ]){
    const p=buildProfile([file,"compose.yaml"]);
    assert.equal(p.framework,framework);assert.equal(p.port,port);assert.equal(p.compose,"compose.yaml");
    assert.equal(buildProfile([file,"Dockerfile"]).framework,"Docker");
  }
  for (const key of ["vite","@angular/core","react-scripts","astro"]){
    const p=buildProfile(["package.json","index.html"],{devDependencies:{[key]:"*"},scripts:{build:"build"}});
    assert.ok(p.homepage&&p.start.includes("static"));
  }
  assert.match(buildProfile(["main.py"],{},"FastAPI").start,/Uvicorn/);
  assert.match(buildProfile(["app.py"],{},"Flask").start,/Gunicorn/);
  assert.equal(buildProfile(["compose.yaml"]).framework,"Docker Compose");
  assert.ok(teamFiles["deploy-remote.sh"].includes("def recipe(root, node)"));
});
test("worker commands are scoped to their environment and validated before saving",()=>{
  const worker={name:"queue",command:"node worker.js",minutes:0};
  const plan=normalizeWebPlan({repository:"test/site",app:"site",vps:"203.0.113.10",appPort:3000,
    environments:[{name:"production",branch:"main",hostPort:14544,internal:true,workers:[worker]}]});
  assert.deepEqual(plan.environments[0].workers,[worker]);
  assert.deepEqual(normalizeWebPlan(plan),plan);
  assert.throws(()=>normalizeWorkers([worker,worker]));
  for(const change of [{command:"npm run test; exit"},{command:"echo $TOKEN"},{name:"../job"},{minutes:-1},{minutes:1.5}])
    assert.throws(()=>normalizeWorkers([{...worker,...change}]));
});
