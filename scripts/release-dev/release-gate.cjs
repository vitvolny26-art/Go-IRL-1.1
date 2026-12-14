"use strict";
// Isolated reference gate. No production transport, credentials or deployment callbacks.
const { DatabaseSync } = require("node:sqlite");
const sha = v => typeof v === "string" && /^[0-9a-f]{40}$/.test(v);
const digest = v => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const id = v => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(v);
const safeTime = v => Number.isSafeInteger(v) && v >= 0;
const required = ["Exact checkout","Release regression","Typecheck","Lint","Build","DEV artifact generation","Independent HTTP artifact readback"];
const repository = "vitvolny26-art/Go-IRL-1.1";
const workflow = "int012-01-regression.yml";
const ref = "refs/heads/dev/int012-01-release-management";
const maxAge = 3600000;
function evaluate(request, trusted, now) {
  if (!safeTime(now) || !request || request.environment !== "development" || !["push","workflow_dispatch"].includes(request.trigger) || !id(request.releaseId) || !sha(request.sha) || !digest(request.artifact)) return "INVALID_REQUEST";
  if (!trusted || trusted.repository !== repository || trusted.ref !== ref || trusted.headSha !== request.sha || trusted.checkoutSha !== request.sha) return "SHA_MISMATCH";
  const ci = trusted.ci;
  if (!ci || ci.repository !== repository || ci.workflow !== workflow || ci.ref !== ref || ci.event !== "push" || ci.sha !== request.sha || ci.artifact !== request.artifact || !id(ci.runId) || !Number.isSafeInteger(ci.attempt) || ci.attempt < 1 || ci.status !== "completed" || ci.conclusion !== "success" || ci.latest !== true || !safeTime(ci.completedAt) || ci.completedAt > now || now-ci.completedAt > maxAge || !required.every(s => Object.hasOwn(ci.steps ?? {},s) && ci.steps[s] === "success")) return "CI_DENIED";
  const a = trusted.approval;
  if (!a || a.status !== "approved" || a.environment !== request.environment || a.repository !== repository || a.ref !== ref || a.releaseId !== request.releaseId || a.sha !== request.sha || a.artifact !== request.artifact || a.runId !== ci.runId || a.attempt !== ci.attempt || !id(a.approvalId) || !id(a.reviewer) || a.reviewer === trusted.requester || !safeTime(a.issuedAt) || !safeTime(a.expiresAt) || a.issuedAt < ci.completedAt || a.issuedAt > now || a.expiresAt <= now || a.expiresAt-a.issuedAt > maxAge) return "APPROVAL_DENIED";
  return "ELIGIBLE";
}
function openGate(path) {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS gate_lock(environment TEXT PRIMARY KEY, release_id TEXT NOT NULL, approval_id TEXT NOT NULL); CREATE TABLE IF NOT EXISTS consumed(approval_id TEXT PRIMARY KEY, release_id TEXT NOT NULL UNIQUE);");
  function acquire(request, trusted, now) {
    // All callers, including manual dispatch, go through the same gate.
    const verdict = evaluate(request,trusted,now);
    if(verdict !== "ELIGIBLE") return verdict;
    db.exec("BEGIN IMMEDIATE");
    try {
      if(db.prepare("SELECT 1 FROM consumed WHERE approval_id=? OR release_id=?").get(trusted.approval.approvalId,request.releaseId)) {db.exec("ROLLBACK");return "REPLAY_DENIED";}
      if(db.prepare("SELECT 1 FROM gate_lock WHERE environment=?").get(request.environment)) {db.exec("ROLLBACK");return "BUSY";}
      db.prepare("INSERT INTO consumed VALUES(?,?)").run(trusted.approval.approvalId,request.releaseId);
      db.prepare("INSERT INTO gate_lock VALUES(?,?,?)").run(request.environment,request.releaseId,trusted.approval.approvalId);
      db.exec("COMMIT");return "ACQUIRED";
    }catch(e){db.exec("ROLLBACK");throw e;}
  }
  function finish(request,approvalId) {
    // No expiry-based lock stealing. A crash requires separate operator reconciliation.
    if(request.environment !== "development") return false;
    return db.prepare("DELETE FROM gate_lock WHERE environment=? AND release_id=? AND approval_id=?").run(request.environment,request.releaseId,approvalId).changes===1;
  }
  return {acquire,finish,close:()=>db.close()};
}
module.exports={evaluate,openGate,required,repository,workflow,ref};
