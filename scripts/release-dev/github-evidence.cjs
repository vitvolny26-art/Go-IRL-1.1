"use strict";
// DEV only: read-only GitHub evidence, never dispatch or deploy.
const {execFileSync}=require("node:child_process");
const {createHash,verify}=require("node:crypto");
const {DatabaseSync}=require("node:sqlite");
const {evaluate,required,repository,workflow,ref}=require("./release-gate.cjs");
const branch=ref.slice("refs/heads/".length);
const hex=(v,n)=>typeof v==="string"&&v.length===n&&/^[0-9a-f]+$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const canonical=a=>JSON.stringify([a.repository,a.ref,a.environment,a.releaseId,a.sha,a.artifact,a.runId,a.attempt,a.approvalId,a.reviewer,a.issuedAt,a.expiresAt,a.status]);
function createGitHubReader(token,fetcher=fetch){
 if(typeof token!=="string"||!token.trim())throw Error("Read-only GitHub token required");
 return async path=>{
  if(!/^\/(?:git\/ref\/heads\/dev\/int012-01-release-management|actions\/workflows\/int012-01-regression\.yml(?:\/runs\?head_sha=[a-f0-9]{40}&event=push&per_page=100)?|actions\/runs\/[0-9]+(?:\/attempts\/[0-9]+\/jobs\?per_page=100)?)$/.test(path))throw Error("Endpoint denied");
  const r=await fetcher("https://api.github.com/repos/"+repository+path,{method:"GET",redirect:"error",cache:"no-store",headers:{authorization:"Bearer "+token,accept:"application/vnd.github+json","x-github-api-version":"2022-11-28"},signal:AbortSignal.timeout(10000)});
  if(!r.ok||r.headers.get("link")?.includes('rel="next"'))throw Error("Evidence incomplete");
  return r.json();
 };
}
async function collect(request,read,checkoutSha,attestation,reviewers,requester,now){
 if(request.environment!=="development"||!hex(request.sha,40)||!hex(request.artifact,64)||!positive(request.runId))throw Error("Invalid DEV request");
 if(typeof requester!=="string"||!requester||!(reviewers instanceof Map))throw Error("Trusted reviewer policy required");
 const head=await read("/git/ref/heads/"+branch);
 const wf=await read("/actions/workflows/"+workflow);
 const list=await read("/actions/workflows/"+workflow+"/runs?head_sha="+request.sha+"&event=push&per_page=100");
 const run=await read("/actions/runs/"+request.runId);
 if(head.ref!==ref||head.object?.sha!==request.sha||checkoutSha!==request.sha||!positive(wf.id)||wf.path!==".github/workflows/"+workflow||wf.state!=="active"||!Array.isArray(list.workflow_runs)||list.total_count!==list.workflow_runs.length||list.workflow_runs.length===0)throw Error("Head or workflow mismatch");
 const latest=[...list.workflow_runs].sort((a,b)=>b.id-a.id)[0];
 if(latest.id!==run.id||latest.run_attempt!==run.run_attempt||run.id!==request.runId||run.workflow_id!==wf.id||run.repository?.full_name!==repository||run.head_repository?.full_name!==repository||run.head_branch!==branch||run.head_sha!==request.sha||run.event!=="push"||run.status!=="completed"||run.conclusion!=="success"||!positive(run.run_attempt))throw Error("Run mismatch");
 const jobs=await read("/actions/runs/"+run.id+"/attempts/"+run.run_attempt+"/jobs?per_page=100");
 if(jobs.total_count!==1||jobs.jobs?.length!==1)throw Error("Ambiguous jobs");
 const job=jobs.jobs[0];
 if(job.run_id!==run.id||job.head_sha!==request.sha||job.name!=="verify"||job.status!=="completed"||job.conclusion!=="success"||!Array.isArray(job.steps))throw Error("Job mismatch");
 const steps=Object.fromEntries(job.steps.map(s=>[s.name,s.status==="completed"?s.conclusion:"incomplete"]));
 if(new Set(job.steps.map(s=>s.name)).size!==job.steps.length||![...required,"Release approval gate regression"].every(s=>steps[s]==="success"))throw Error("Required checks missing");
 const a=attestation?.approval;
 const key=reviewers.get(a?.reviewer);
 if(!key||a.reviewer===requester||typeof attestation.signature!=="string"||!verify(null,Buffer.from(canonical(a)),key,Buffer.from(attestation.signature,"base64")))throw Error("Reviewer signature invalid");
 // Signed attestation binds reviewed artifact digest. GitHub run metadata alone does not attest bytes.
 const trusted={repository,ref,headSha:head.object.sha,checkoutSha,requester,ci:{repository,workflow,ref,event:run.event,sha:run.head_sha,artifact:a.artifact,runId:String(run.id),attempt:run.run_attempt,status:run.status,conclusion:run.conclusion,latest:true,completedAt:Date.parse(job.completed_at),steps},approval:a};
 if(evaluate(request,trusted,now)!=="ELIGIBLE")throw Error("Gate denied");
 return trusted;
}
function actualCheckout(){return execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();}
function openTransaction(path){
 const db=new DatabaseSync(path);
 db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS release_tx(environment TEXT PRIMARY KEY,release_id TEXT NOT NULL,approval_id TEXT NOT NULL,fingerprint TEXT NOT NULL,state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS spent(approval_id TEXT PRIMARY KEY,release_id TEXT UNIQUE NOT NULL);");
 const fingerprint=(r,t)=>createHash("sha256").update(JSON.stringify([r.environment,r.releaseId,r.sha,r.artifact,t.ci.runId,t.ci.attempt,canonical(t.approval)])).digest("hex");
 function transaction(fn){db.exec("BEGIN IMMEDIATE");try{const result=fn();db.exec("COMMIT");return result;}catch(e){db.exec("ROLLBACK");throw e;}}
 function reserve(r,t,now){if(evaluate(r,t,now)!=="ELIGIBLE")return "DENIED";return transaction(()=>{if(db.prepare("SELECT 1 FROM spent WHERE approval_id=? OR release_id=?").get(t.approval.approvalId,r.releaseId))return "REPLAY";if(db.prepare("SELECT 1 FROM release_tx WHERE environment=?").get(r.environment))return "BUSY";db.prepare("INSERT INTO spent VALUES(?,?)").run(t.approval.approvalId,r.releaseId);db.prepare("INSERT INTO release_tx VALUES(?,?,?,?,?)").run(r.environment,r.releaseId,t.approval.approvalId,fingerprint(r,t),"RESERVED");return "RESERVED";});}
 // The fresh evidence supplier must be server-owned. No actual deploy capability is exposed.
 async function revalidate(r,readFresh,clock){let t;try{t=await readFresh();}catch{return "DENIED";}const now=clock();if(evaluate(r,t,now)!=="ELIGIBLE")return "DENIED";return transaction(()=>{const row=db.prepare("SELECT * FROM release_tx WHERE environment=?").get(r.environment);if(!row||row.release_id!==r.releaseId||row.approval_id!==t.approval.approvalId||row.fingerprint!==fingerprint(r,t)||row.state!=="RESERVED")return "DENIED";db.prepare("UPDATE release_tx SET state='SIMULATED' WHERE environment=?").run(r.environment);return "SIMULATED";});}
 return {reserve,revalidate,close:()=>db.close()};
}
module.exports={createGitHubReader,collect,canonical,actualCheckout,openTransaction};
