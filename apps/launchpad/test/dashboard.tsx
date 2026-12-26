import React from "react";
Object.assign(globalThis,{React});
import {renderToStaticMarkup as render} from "react-dom/server";
import assert from "node:assert/strict";
import {Marketplace} from "../src/components/Marketplace";
import {keyGroups} from "../src/components/DeploymentEnv";
import {Servers} from "../src/components/Servers";
import {ProjectPage,BuildMonitor} from "../src/components/Operations";
for(const status of ["queued","running","succeeded","failed","cancelled"]){
  const html=render(<BuildMonitor status={status} result={"<long>"+ "x".repeat(5000)}/>);
  assert.ok(html.includes("build-monitor")&&html.includes("&lt;long&gt;")&&html.includes(">"+status+"<"));
}
const now=new Date().toISOString();
const agent={id:"local",address:"187.7.23.201",pending:false,lastSeen:now,checked:now,services:[],samples:[{
  cpu:8,memory:50,memoryGiB:4,disk:25,diskGiB:80,uptime:600,rx:112,tx:200,tick:Date.now()
}]};
const project={id:"local",version:1,updatedAt:now,dns:[],plan:{app:"xonbay-web",repository:"Dimarak-Limited-HQ/xonbay-web",
  vps:agent.address,appPort:3000,sshPort:22,environments:[{name:"production" as const,domain:"xonbay-web.deploy.dimarak.com",
  aliases:["shop.example.org"],hostPort:13000,branch:"vps-preview",postgres:false,redis:false,actions:false,prisma:false}]}};
const groups=keyGroups({...project.plan.environments[0],postgres:true,redis:true},
 {names:["PORT","DATABASE_URL","REDIS_URL","OAUTH","SECRET","PUBLIC_VALUE","UNMARKED"],required:["SECRET"],optional:["OAUTH"]},
 {runtime:{SECRET:"matched",REDIS_URL:"matched"},build:["PUBLIC_VALUE"],empty:{"app.env":["SECRET"],"build.env":[]},replicas:1});
assert.deepEqual(groups.Managed.map(r=>r.name).sort(),["DATABASE_URL","NODE_ENV","PORT"]);
assert.deepEqual(groups.Conflict.map(r=>r.name),["REDIS_URL"]);
assert.equal(groups.Required[0].name,"SECRET");
assert.equal(groups.Optional[0].name,"OAUTH");
assert.equal(groups["Needs review"][0].name,"UNMARKED");
assert.equal(groups.Configured[0].build,true);
const detected=keyGroups(project.plan.environments[0],{names:["OTHER"],optional:["OTHER"]},
  {runtime:{VITE_TITLE:"matched"},build:[],empty:{"app.env":[],"build.env":[]},replicas:1},
  [{name:"VITE_TITLE",kind:"review",via:"Vite",build:true},{name:"API",kind:"default",via:"Node",build:false},
   {name:"OTHER",kind:"required",via:"Guard",build:false},{name:"LOGIN",kind:"required",via:"Zod",build:false}]);
assert.equal(detected.Required[0].name,"LOGIN");
assert.equal(detected["Has default"][0].name,"API");
assert.deepEqual(detected["Needs review"].map(r=>r.name),["OTHER","VITE_TITLE"]);
const options={canSync:true,owner:true,agents:[agent],refresh:async()=>{},plans:[project]};
for(const tab of ["overview","services","monitoring","infrastructure","terminal","files","projects","databases","storage","backups","cleanup","logs","security","settings"]){
 const view=render(<Servers {...options} id="local" tab={tab}/>);
 assert.ok(view.includes('aria-current="page"'));
 assert.ok(view.includes(agent.address));
 if(tab==="overview")assert.ok(view.includes("8%"));
}
for(const tab of ["overview","deployments","domains","logs","settings"]){
 const view=render(<ProjectPage project={project} owner platformOwner tab={tab} connect={()=>{}} edit={()=>{}} remove={()=>{}} refreshProject={options.refresh}/>);
 assert.ok(view.includes(project.plan.app));
 if(tab==="domains")assert.ok(view.includes('Redirect aliases')&&view.includes('shop.example.org'));
 if(tab==="deployments")assert.ok(view.includes('Enable auto-deploy')&&view.includes('Create preview'));
}
assert.ok(render(<Marketplace {...options}/>).includes("PostgreSQL"));
assert.ok(!render(<Marketplace {...options} owner={false}/>).includes("Configure"));
console.log("14 server sections, 5 project tabs and owner/member marketplace views rendered.");

import {ImportEnv,parseEnv,compareKeys} from "../src/components/ImportEnv";
assert.deepEqual(parseEnv("export A='a # b'\r\nB= # literal\nC=\nD=x=y # comment"),[["A","a # b"],["B","# literal"],["C",""],["D","x=y"]]);
for(const text of ["PORT=80","NODE_ENV=test","A=b\nA=c","invalid line"])assert.throws(()=>parseEnv(text));

const dbView=render(<Servers {...options} agents={[{...agent,host:{databases:[{name:'shop-db',engine:'mongo',port:27018,state:'running'}],volumes:[],backups:[],firewall:'Unknown'}}]} id="local" tab="databases"/>);
assert.ok(dbView.includes('shop-db')&&dbView.includes("Encrypt backup")&&dbView.includes("MongoDB"));
assert.ok(!render(<Servers {...options} owner={false} id="local" tab="databases"/>).includes('New database'));

import {fileScript} from "../src/components/Files";
assert.throws(()=>fileScript("/app/../etc","list"));
assert.throws(()=>fileScript("/app/test","save","YQ==",""));
assert.throws(()=>fileScript("/app/test","upload","a".repeat(3001)));
assert.ok(!fileScript("/app/with ' quotes","read").includes("with ' quotes"));

import {backupCommand} from "../src/components/Recovery";
const archive="shop-production/20261223T005512Z-123456abcdef.tar.gz.age";
assert.match(backupCommand("192.0.2.1",archive),/^scp /);
assert.match(backupCommand("server.example","database-shop/20261223-005512.mysql.age"),/^scp /);
assert.equal(backupCommand("example.com;bad",archive),"");
assert.equal(backupCommand("example.com","../"+archive),"");

const infra=render(<Servers {...options} id="local" tab="infrastructure" agents={[agent,{...agent,id:"other",address:"192.0.2.2"}]}/>);
assert.ok(infra.includes("Prepare migration")&&infra.includes("Check TLS")&&infra.includes("Clean unused image tags"));
assert.ok(!render(<Servers {...options} id="local" tab="security" owner={false}/>).includes("Restricted access"));

import {StackProject} from "../src/components/StackProject";
const link={id:"linked",name:"dimarak",release:"release.old",linked:now};
const approved={name:"dimarak",release:"release.new",services:[{name:"website",state:"running",health:"healthy"}]};
const linkedHost={...agent,links:[link]};
assert.match(render(<Servers {...options} agents={[linkedHost]} id="local" tab="projects"/>),/#projects\/linked/);
assert.doesNotMatch(render(<StackProject agent={linkedHost} link={link} refresh={options.refresh}/>),/Rebuild this release/);
assert.match(render(<StackProject agent={{...linkedHost,stacks:[approved]}} link={link} refresh={options.refresh}/>),/release.new.*Rebuild this release.*website.*healthy/s);

import {SetupServer} from "../src/components/SetupServer";
const setupProps={busy:false,manual:()=>{},connected:()=>{}};
const quick=render(<SetupServer {...setupProps}/>);
assert.match(quick,/Check server identity/);
assert.doesNotMatch(quick,/type="password"/);
assert.match(render(<SetupServer {...setupProps} address="app.example.org"/>),/Generate install command/);

import {ProjectDatabases} from "../src/components/ProjectDatabases";
const dbAgent={...agent,host:{projectDatabases:["production","development"].map(environment=>({
  app:project.plan.app,repository:project.plan.repository,id:environment,environment,engine:"redis" as const,
  state:"running",health:"healthy",volume:environment+"_redisdata",sizeKiB:2048
}))}};
const dbPanel=render(<ProjectDatabases agent={dbAgent} project={project} environment="production" refresh={options.refresh}/>);
assert.match(dbPanel,/production_redisdata/);
assert.match(dbPanel,/2 MiB/);
assert.match(dbPanel,/Inspect keys/);
const pgView=render(<Servers {...options} agents={[{...agent,host:{databases:[{name:'shop-pg',engine:'postgres',port:15432,state:'running'}],volumes:[],backups:[],firewall:'Unknown'}}]} id="local" tab="databases"/>);
assert.match(pgView,/Browse tables/);
assert.doesNotMatch(dbView,/Browse tables|Inspect keys/);
assert.doesNotMatch(dbPanel,/development_redisdata/);

assert.deepEqual(compareKeys(["PORT","NODE_ENV","FOO","BAR"],["FOO","EXTRA"]),{missing:["BAR"],extra:["EXTRA"]});
const settings=render(<ImportEnv version={1} sources={[{id:"local",env:"production",app:"shop"}]} url="/jobs" environment="development" refresh={()=>{}} jobs={[{
  created_at:now,status:"succeeded",operation:"env-check",result:JSON.stringify({
    replicas:2,runtime:{TOKEN:"matched",BLANK:"missing"},build:["BUILD"],empty:{"app.env":["BLANK"],"build.env":[]},
    revision:{"app.env":"1:2:3:4","build.env":"absent"},ignored:"never-show-me"
  })
}]}/>);
for(const word of ["Value set","Empty","Matches","Missing","TOKEN","BLANK","Paste variables","Version history","Verify source","Check GitHub template","Verify saved settings","Change"])assert.ok(settings.includes(word),word);
assert.ok(!settings.includes("never-show-me"));

const serviceView=render(<Servers {...options} agents={[{...agent,host:{databases:[{name:"orders",engine:"postgres",port:15555,state:"running"}],volumes:[],backups:[],firewall:"Unknown"}}]} id="local" tab="databases:orders"/>);
for(const word of ["Private only","Enable external TLS","Rotate service password","pad-db-orders","Load service details"])assert.ok(serviceView.includes(word),word);
assert.ok(!serviceView.includes("Remove TLS gateway"));

import {formatConnection} from "../src/components/Connections";
for(const view of [serviceView,dbPanel])for(const text of ["Test connection","Load connection URLs"])assert.ok(view.includes(text));
const example={engine:"postgres" as const,password:"secret@x",host:"db",port:5432,local:15432};
assert.equal(formatConnection(example,"internal","url"),"postgresql://app:secret%40x@db:5432/app");
assert.equal(formatConnection(example,"external","url"),"");
const connected={...example,external:{hostname:"db.example.org",port:24443}};
assert.match(formatConnection(connected,"external","env"),/^DATABASE_URL="postgresql:.*db.example.org:24443.*verify-full/);
assert.match(formatConnection({...connected,engine:"redis"},"external","python"),/REDIS_URL.*rediss:/);
assert.equal(formatConnection({...connected,engine:"mysql"},"external","url"),"");
assert.match(formatConnection({...connected,engine:"mongo"},"external","node"),/mongodb:.*tls=true/);
import {progressStage} from "../src/components/BuildMonitor";
assert.equal(progressStage("13:10:00 UTC  Preparing source\n13:10:08 UTC  Build step 2 CACHED").index,2);
assert.equal(progressStage("13:10:30 UTC  Rolling update").label,"Rolling update");
assert.equal(progressStage("13:10:40 UTC  Updating HTTPS").index,5);
assert.equal(progressStage("unrelated text Checking app health").index,0);
const privateView=render(<BuildMonitor status="running" owner={false} result="hidden value"/>);
assert.ok(!privateView.includes("hidden value")&&!privateView.includes("Copy deployment log"));
const complete=render(<BuildMonitor status="succeeded" created_at="2026-12-24T10:00:00Z" finished_at="2026-12-24T10:02:15Z"/>);
assert.ok(complete.includes("2m 15s")&&complete.includes("Deployment complete"));

assert.equal(progressStage("10:00:01 UTC  Fetching GitHub source").index,1);
assert.equal(progressStage("10:00:02 UTC  #3 Compiled successfully in 5s").index,2);
const testBuild=render(<BuildMonitor testBuild status="succeeded" result="Compiled successfully"/>);
assert.ok(testBuild.includes("Test build passed")&&!testBuild.includes("Deployment complete"));

import {explainFailure,timeline} from "../src/components/BuildMonitor";
assert.match(explainFailure("npm error code ERESOLVE")||"",/peer dependencies/);
assert.match(explainFailure("Rollback incomplete. The next deployment will retry recovery.")||"",/Recovery/);
assert.equal(timeline("10:00:01 UTC  Preparing source\n10:00:03 UTC  Building image\n10:00:04 UTC  #4 DONE").length,2);
