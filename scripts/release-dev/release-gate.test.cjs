"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {mkdtemp,rm}=require("node:fs/promises");
const {tmpdir}=require("node:os");
const {join}=require("node:path");
const {Worker}=require("node:worker_threads");
const {evaluate,openGate,required,repository,workflow,ref}=require("./release-gate.cjs");
const now=1800000000000;
function fixture(n="1",trigger="push"){
 const request={environment:"development",trigger,releaseId:"release-"+n,sha:"a".repeat(40),artifact:"b".repeat(64)};
 const ci={repository,workflow,ref,event:"push",sha:request.sha,artifact:request.artifact,runId:"run-1",attempt:1,status:"completed",conclusion:"success",latest:true,completedAt:now-1000,steps:Object.fromEntries(required.map(x=>[x,"success"]))};
 const approval={status:"approved",environment:request.environment,repository,ref,releaseId:request.releaseId,sha:request.sha,artifact:request.artifact,runId:ci.runId,attempt:1,approvalId:"approval-"+n,reviewer:"reviewer",issuedAt:now-500,expiresAt:now+1000};
 return {request,trusted:{repository,ref,headSha:request.sha,checkoutSha:request.sha,requester:"requester",ci,approval}};
}
for(const trigger of ["push","workflow_dispatch"])test(trigger+" requires same evidence",()=>{const {request,trusted}=fixture("1",trigger);assert.equal(evaluate(request,trusted,now),"ELIGIBLE");assert.equal(evaluate(request,{...trusted,approval:null},now),"APPROVAL_DENIED");assert.equal(evaluate(request,{...trusted,ci:null},now),"CI_DENIED");});
const cases=[
 ["production denied",f=>f.request.environment="production","INVALID_REQUEST"],
 ["unknown trigger",f=>f.request.trigger="other","INVALID_REQUEST"],
 ["short sha",f=>f.request.sha="abc","INVALID_REQUEST"],
 ["head moved",f=>f.trusted.headSha="c".repeat(40),"SHA_MISMATCH"],
 ["checkout mismatch",f=>f.trusted.checkoutSha="c".repeat(40),"SHA_MISMATCH"],
 ["wrong repository",f=>f.trusted.repository="other/repo","SHA_MISMATCH"],
 ["wrong branch",f=>f.trusted.ref="refs/heads/main","SHA_MISMATCH"],
 ["wrong CI sha",f=>f.trusted.ci.sha="c".repeat(40),"CI_DENIED"],
 ["wrong CI workflow",f=>f.trusted.ci.workflow="other.yml","CI_DENIED"],
 ["wrong CI event",f=>f.trusted.ci.event="pull_request","CI_DENIED"],
 ["wrong CI artifact",f=>f.trusted.ci.artifact="c".repeat(64),"CI_DENIED"],
 ["failed CI",f=>f.trusted.ci.conclusion="failure","CI_DENIED"],
 ["incomplete CI",f=>f.trusted.ci.status="in_progress","CI_DENIED"],
 ["superseded attempt",f=>f.trusted.ci.latest=false,"CI_DENIED"],
 ["missing required step",f=>delete f.trusted.ci.steps.Lint,"CI_DENIED"],
 ["stale CI",f=>f.trusted.ci.completedAt=now-3600001,"CI_DENIED"],
 ["future CI",f=>f.trusted.ci.completedAt=now+1,"CI_DENIED"],
 ["expired approval",f=>f.trusted.approval.expiresAt=now,"APPROVAL_DENIED"],
 ["self approval",f=>f.trusted.approval.reviewer="requester","APPROVAL_DENIED"],
 ["revoked approval",f=>f.trusted.approval.status="revoked","APPROVAL_DENIED"],
 ["wrong approval release",f=>f.trusted.approval.releaseId="other","APPROVAL_DENIED"],
 ["wrong approval SHA",f=>f.trusted.approval.sha="c".repeat(40),"APPROVAL_DENIED"],
 ["wrong approval artifact",f=>f.trusted.approval.artifact="c".repeat(64),"APPROVAL_DENIED"],
 ["wrong approval attempt",f=>f.trusted.approval.attempt=2,"APPROVAL_DENIED"],
 ["approval before CI",f=>f.trusted.approval.issuedAt=now-2000,"APPROVAL_DENIED"],
 ["approval wrong env",f=>f.trusted.approval.environment="production","APPROVAL_DENIED"]];
for(const [name,mutate,expected] of cases)test(name,()=>{const f=fixture();mutate(f);assert.equal(evaluate(f.request,f.trusted,now),expected);});
test("atomic lock, ownership and replay persist across reopen",async()=>{const dir=await mkdtemp(join(tmpdir(),"gate-"));const path=join(dir,"gate.sqlite");let a,b;try{a=openGate(path);b=openGate(path);const x=fixture("1"),y=fixture("2","workflow_dispatch");assert.equal(a.acquire(x.request,x.trusted,now),"ACQUIRED");assert.equal(b.acquire(y.request,y.trusted,now),"BUSY");assert.equal(b.finish(x.request,"wrong"),false);assert.equal(a.finish(x.request,x.trusted.approval.approvalId),true);a.close();a=null;assert.equal(b.acquire(x.request,x.trusted,now),"REPLAY_DENIED");assert.equal(b.acquire(y.request,y.trusted,now),"ACQUIRED");}finally{a?.close();b?.close();await rm(dir,{recursive:true,force:true});}});
test("eight concurrent independent workers, exactly one acquisition",async()=>{const dir=await mkdtemp(join(tmpdir(),"gate-race-"));const path=join(dir,"gate.sqlite");const init=openGate(path);init.close();try{const results=await Promise.all(Array.from({length:8},(_,i)=>new Promise((resolve,reject)=>{const f=fixture(String(i+1),i%2?"push":"workflow_dispatch");const w=new Worker("const {parentPort,workerData}=require('node:worker_threads');const g=require(workerData.module).openGate(workerData.path);try{parentPort.postMessage(g.acquire(workerData.f.request,workerData.f.trusted,workerData.now));}finally{g.close();}",{eval:true,workerData:{module:require.resolve("./release-gate.cjs"),path,f,now}});w.once("message",resolve);w.once("error",reject);})));assert.equal(results.filter(x=>x==="ACQUIRED").length,1);assert.equal(results.filter(x=>x==="BUSY").length,7);}finally{await rm(dir,{recursive:true,force:true});}});
