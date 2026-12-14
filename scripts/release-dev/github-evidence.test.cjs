"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {generateKeyPairSync,sign}=require("node:crypto");
const {required,repository,workflow,ref}=require("./release-gate.cjs");
const {createGitHubReader,collect,canonical,openTransaction}=require("./github-evidence.cjs");
const now=1800000000000;
function fixture(){
 const sha="a".repeat(40),artifact="b".repeat(64),branch=ref.slice(11);
 const request={environment:"development",trigger:"workflow_dispatch",releaseId:"release-1",sha,artifact,runId:123};
 const approval={repository,ref,environment:"development",releaseId:request.releaseId,sha,artifact,runId:"123",attempt:1,approvalId:"approval-1",reviewer:"reviewer",issuedAt:now-500,expiresAt:now+1000,status:"approved"};
 const {publicKey,privateKey}=generateKeyPairSync("ed25519");
 const attestation={approval,signature:sign(null,Buffer.from(canonical(approval)),privateKey).toString("base64")};
 const reviewers=new Map([["reviewer",publicKey]]);
 const run={id:123,run_attempt:1,workflow_id:5,repository:{full_name:repository},head_repository:{full_name:repository},head_branch:branch,head_sha:sha,event:"push",status:"completed",conclusion:"success"};
 const data={head:{ref,object:{sha}},wf:{id:5,path:".github/workflows/"+workflow,state:"active"},list:{total_count:1,workflow_runs:[{id:123,run_attempt:1}]},run,jobs:{total_count:1,jobs:[{run_id:123,head_sha:sha,name:"verify",status:"completed",conclusion:"success",completed_at:new Date(now-1000).toISOString(),steps:[...required,"Release approval gate regression"].map(name=>({name,status:"completed",conclusion:"success"}))}]}};
 const read=async p=>structuredClone(p.includes("/git/ref/")?data.head:p.includes("/attempts/")?data.jobs:p.includes("/runs?")?data.list:p.includes("/workflows/")?data.wf:data.run);
 const gather=()=>collect(request,read,sha,attestation,reviewers,"requester",now);
 return {request,approval,attestation,reviewers,data,gather,read,sha};
}
test("authenticated reader uses pinned GET and rejects other endpoint",async()=>{let calls=0;const read=createGitHubReader("fixture-token",async(url,opts)=>{calls++;assert.ok(url.startsWith("https://api.github.com/repos/"+repository));assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.headers.authorization,"Bearer fixture-token");return new Response("{}");});await read("/actions/runs/123");await assert.rejects(read("/actions/runs/123/cancel"));assert.equal(calls,1);});
test("reject pagination and HTTP denial",async()=>{for(const r of [new Response("{}",{status:403}),new Response("{}",{headers:{link:'<https://example.com>; rel="next"'}})])await assert.rejects(createGitHubReader("fixture",async()=>r)("/actions/runs/123"));});
test("valid signed reviewer and exact evidence",async()=>assert.equal((await fixture().gather()).approval.reviewer,"reviewer"));
for(const [name,mutate] of [
 ["moved head",f=>f.data.head.object.sha="c".repeat(40)],["wrong workflow",f=>f.data.wf.path="other"],["newer run",f=>{f.data.list.total_count=2;f.data.list.workflow_runs.push({id:124,run_attempt:1});}],["rerun",f=>f.data.run.run_attempt=2],["foreign repo",f=>f.data.run.head_repository.full_name="other/repo"],["wrong job sha",f=>f.data.jobs.jobs[0].head_sha="c".repeat(40)],["missing step",f=>f.data.jobs.jobs[0].steps.pop()],["forged reviewer",f=>f.approval.reviewer="other"],["altered digest",f=>f.approval.artifact="c".repeat(64)],["revoked approval",f=>f.approval.status="revoked"],["untrusted key",f=>f.reviewers.clear()],["production",f=>f.request.environment="production"]])test(name,async()=>{const f=fixture();mutate(f);await assert.rejects(f.gather());});
test("transaction rechecks head before simulated release and rejects replay",async()=>{const f=fixture();const db=openTransaction(":memory:");try{assert.equal(db.reserve(f.request,await f.gather(),now),"RESERVED");f.data.head.object.sha="c".repeat(40);assert.equal(await db.revalidate(f.request,f.gather,()=>now),"DENIED");f.data.head.object.sha=f.sha;assert.equal(await db.revalidate(f.request,f.gather,()=>now),"SIMULATED");assert.equal(await db.revalidate(f.request,f.gather,()=>now),"DENIED");assert.equal(db.reserve(f.request,await f.gather(),now),"REPLAY");}finally{db.close();}});
test("expired approval between reserve and dispatch denied",async()=>{const f=fixture();const db=openTransaction(":memory:");try{assert.equal(db.reserve(f.request,await f.gather(),now),"RESERVED");assert.equal(await db.revalidate(f.request,f.gather,()=>now+1000),"DENIED");}finally{db.close();}});
