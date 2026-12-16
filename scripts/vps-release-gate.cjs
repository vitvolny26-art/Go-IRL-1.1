"use strict";
// Read-only GitHub evidence gate. No dispatch or deployment capability.
const REPO = "vitvolny26-art/Go-IRL-1.1";
const CI = ".github/workflows/ci.yml";
const DEPLOY = ".github/workflows/vps-deploy.yml";
const MAX_AGE = 60 * 60 * 1000;
const sha = v => typeof v === "string" && /^[0-9a-f]{40}$/.test(v);
const id = v => typeof v === "string" && /^[1-9][0-9]{0,15}$/.test(v) && Number.isSafeInteger(Number(v));
const numeric = v => Number.isSafeInteger(v) && v > 0;
const fail = code => { throw new Error(code); };
const title = approval => "VPS approval " + approval;
function validateRequest(q) {
  if (q.repo !== REPO || q.ref !== "refs/heads/main" || !sha(q.target) || q.target !== q.contextSha ||
      !["push","workflow_dispatch"].includes(q.event) || !id(q.runId) || q.attempt !== "1") fail("INVALID_REQUEST");
  if (q.event === "workflow_dispatch" && !id(q.approval)) fail("APPROVAL_REQUIRED");
}
function completeList(result) {
  if (!result || !Array.isArray(result.workflow_runs) || !Number.isSafeInteger(result.total_count) ||
      result.total_count !== result.workflow_runs.length || result.total_count > 100) fail("INCOMPLETE_RUN_HISTORY");
  return result.workflow_runs;
}
function validateCI(result,q) {
  const runs=completeList(result);
  if (!runs.length) fail("CI_PENDING");
  if (runs.some(r=>r.path!==CI || r.head_sha!==q.target || r.head_branch!=="main" ||
      r.event!=="push" || r.head_repository?.full_name!==REPO || !numeric(r.run_number) || !numeric(r.id) || !numeric(r.run_attempt))) fail("CI_IDENTITY_INVALID");
  const latest=[...runs].sort((a,b)=>b.run_number-a.run_number)[0];
  if (runs.filter(r=>r.run_number===latest.run_number).length!==1) fail("CI_IDENTITY_INVALID");
  if (latest.status!=="completed") fail("CI_PENDING");
  if (latest.conclusion!=="success") fail("CI_NOT_GREEN");
  return {id:latest.id,attempt:latest.run_attempt};
}
function validateApproval(c,q,now) {
  const owner=REPO.split("/")[0];
  const trusted = c?.user?.login===owner || (c?.author_association==="OWNER" &&
    c?.performed_via_github_app?.slug==="chatgpt-codex-connector");
  if (!trusted || String(c.id)!==q.approval || c.issue_url!=="https://api.github.com/repos/"+REPO+"/issues/1115" ||
      typeof c.body!=="string" || !/^\/deploy-vps[ \t]+[A-Fa-f0-9]{40}[ \t]*$/.test(c.body) ||
      c.body.trim().split(/[ \t]+/)[1].toLowerCase()!==q.target) fail("APPROVAL_INVALID");
  const created=Date.parse(c.created_at),updated=Date.parse(c.updated_at);
  if(!Number.isFinite(created)||created!==updated||created>now||now-created>MAX_AGE) fail("APPROVAL_EXPIRED_OR_EDITED");
  return created;
}
function validateReplay(result,q,approvedAt) {
  const runs=completeList(result);
  if(runs.some(r=>r.path!==DEPLOY||r.head_sha!==q.target||r.head_branch!=="main"||r.event!=="workflow_dispatch"||
     r.head_repository?.full_name!==REPO||!numeric(r.run_number)||!numeric(r.id))) fail("DEPLOY_IDENTITY_INVALID");
  const current=runs.filter(r=>String(r.id)===q.runId);
  if(current.length!==1||current[0].display_title!==title(q.approval)||current[0].run_attempt!==1||
     !Number.isFinite(Date.parse(current[0].created_at))||Date.parse(current[0].created_at)<approvedAt) fail("DEPLOY_RUN_INVALID");
  if(runs.some(r=>r.display_title===title(q.approval)&&r.run_number<current[0].run_number)) fail("APPROVAL_REPLAY");
}
async function evaluate(q, get, now=Date.now()) {
  validateRequest(q);
  const root="/repos/"+REPO;
  const before=await get(root+"/commits/main");
  if(before?.sha!==q.target) fail("MAIN_MOVED");
  const ci=validateCI(await get(root+"/actions/workflows/ci.yml/runs?head_sha="+q.target+"&branch=main&event=push&per_page=100"),q);
  if(q.event==="workflow_dispatch") {
    const approvedAt=validateApproval(await get(root+"/issues/comments/"+q.approval),q,now);
    validateReplay(await get(root+"/actions/workflows/vps-deploy.yml/runs?head_sha="+q.target+"&branch=main&event=workflow_dispatch&per_page=100"),q,approvedAt);
  }
  if((await get(root+"/commits/main"))?.sha!==q.target) fail("MAIN_MOVED");
  return ci;
}
async function main() {
  const env=process.env;
  const q={repo:env.GITHUB_REPOSITORY,ref:env.GITHUB_REF,event:env.GITHUB_EVENT_NAME,contextSha:env.GITHUB_SHA,target:env.TARGET_SHA,
    runId:env.GITHUB_RUN_ID,attempt:env.GITHUB_RUN_ATTEMPT,approval:env.APPROVAL_COMMENT_ID};
  const token=env.GH_TOKEN;
  if(!token || env.GITHUB_API_URL!=="https://api.github.com") fail("GITHUB_READ_AUTH_REQUIRED");
  const get=async path=>{
    const response=await fetch("https://api.github.com"+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),
      headers:{authorization:"Bearer "+token,accept:"application/vnd.github+json","x-github-api-version":"2022-11-28"}});
    if(!response.ok) fail("GITHUB_EVIDENCE_HTTP_"+response.status);
    return response.json();
  };
  const wait=process.argv.includes("--wait");
  const deadline=Date.now()+25*60*1000;
  for(;;) {
    try {
      const ci=await evaluate(q,get);
      console.log("Exact-main push CI verified: "+ci.id+" attempt "+ci.attempt);
      return;
    } catch(e) {
      if(!wait||e.message!=="CI_PENDING"||Date.now()>=deadline) throw e;
      await new Promise(resolve=>setTimeout(resolve,10000));
    }
  }
}
if(require.main===module) main().catch(e=>{console.error("BLOCKED: "+e.message);process.exitCode=1;});
module.exports={evaluate,validateRequest,validateCI,validateApproval,validateReplay};
