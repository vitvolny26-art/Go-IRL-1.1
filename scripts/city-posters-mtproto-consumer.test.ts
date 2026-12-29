import { strict as assert } from "node:assert";
import { it } from "vitest";
import { buildFallbackQueueUrl, canReconcile, deletionEvidence, deletionReconcileBody, exactTargetCasUrl, isDueFallbackTarget, isExactReconcileReceipt, type FallbackTarget } from "./city-posters-mtproto-consumer-core.ts";

const now = "2026-12-29T18:00:00.000Z";
const target: FallbackTarget = {
  event_id: "efba6105-bc10-4cec-b991-bcfd46607d1c",
  city_id: "fixture-city",
  telegram_chat_id: -1001234567890,
  telegram_message_id: 94,
  expires_at: "2026-12-28T00:00:00.000Z",
  updated_at: "2026-12-29T16:00:00.000Z",
  next_delete_at: "2026-12-29T17:00:00.000Z",
  delete_state: "fallback_pending",
  mtproto_required: true,
  delete_attempts: 4,
  publication_fingerprint: "fixture-fingerprint",
  last_error: "network timeout, retry exhausted",
  deleted_at: null,
};

it("initially absent is ambiguous, never reconciled", () => {
  const evidence = deletionEvidence(false, false, false);
  assert.equal(evidence, "initially_absent");
  assert.equal(canReconcile(evidence), false);
});

it("confirmed deletion requires observed present, acknowledged delete, absent readback", () => {
  assert.equal(canReconcile(deletionEvidence(true, false, true)), true);
  assert.equal(canReconcile(deletionEvidence(true, true, true)), false);
  assert.equal(canReconcile(deletionEvidence(true, false, false)), false);
});

it("queue selects actual due fallback state, not a legacy terminal error prefix", () => {
  const url = buildFallbackQueueUrl("https://example.supabase.co", now, 10);
  assert.equal(url.pathname, "/rest/v1/city_posters_telegram_publications");
  assert.equal(url.searchParams.get("delete_state"), "eq.fallback_pending");
  assert.equal(url.searchParams.get("mtproto_required"), "eq.true");
  assert.equal(url.searchParams.get("deleted_at"), "is.null");
  assert.equal(url.searchParams.get("expires_at"), "lte."+now);
  assert.equal(url.searchParams.get("or"), "(next_delete_at.is.null,next_delete_at.lte."+now+")");
  assert.equal(url.searchParams.get("last_error"), null);
  assert.equal(url.searchParams.get("limit"), "10");
  assert.equal(url.searchParams.get("order"), "next_delete_at.asc.nullsfirst,expires_at.asc,event_id.asc");
  assert.throws(()=>buildFallbackQueueUrl("https://example.supabase.co", now, 26));
});

it("non-terminal retries and age fallback are eligible only when due", () => {
  assert.equal(isDueFallbackTarget(target, now),true);
  assert.equal(isDueFallbackTarget({...target,last_error:null,next_delete_at:null}, now),true);
  assert.equal(isDueFallbackTarget({...target,last_error:"terminal_telegram_delete:fixture"},now),true);
  for (const row of [{...target,next_delete_at:"2026-12-29T19:00:00.000Z"},{...target,expires_at:"2026-12-30T00:00:00.000Z"},{...target,delete_state:"pending"},{...target,delete_state:"claimed"},{...target,mtproto_required:false},{...target,deleted_at:now}]) assert.equal(isDueFallbackTarget(row,now),false);
});

it("exact target CAS retains event, city, chat, message, current retry revision and open ledger", () => {
  const url = exactTargetCasUrl("https://example.supabase.co", target);
  assert.equal(url.pathname, "/rest/v1/city_posters_telegram_publications");
  for (const [key,value] of Object.entries(target)) assert.equal(url.searchParams.get(key),value===null?"is.null":"eq."+value);
  assert.equal(url.searchParams.size, 13);
  const updated={...target,updated_at:now};
  assert.notEqual(exactTargetCasUrl("https://example.supabase.co", updated).href,url.href);
  assert.notEqual(exactTargetCasUrl("https://example.supabase.co", {...target,telegram_message_id:95}).href,url.href);
  assert.notEqual(exactTargetCasUrl("https://example.supabase.co", {...target,next_delete_at:null}).href,url.href);
});

it("nullable snapshot fields are matched as null", () => {
  const url=exactTargetCasUrl("https://example.supabase.co",{...target,last_error:null,publication_fingerprint:null,next_delete_at:null});
  for(const key of ["last_error","publication_fingerprint","next_delete_at"])assert.equal(url.searchParams.get(key),"is.null");
});

it("invalid CAS targets fail closed", () => {
  for (const row of [{...target,event_id:"bad"}, {...target,telegram_message_id:0}, {...target,telegram_chat_id:0}, {...target,delete_state:"pending"}, {...target,mtproto_required:false}, {...target,deleted_at:now}, {...target,updated_at:"bad"}]) assert.throws(()=>exactTargetCasUrl("https://example.supabase.co",row));
});

it("reconcile requires exact one-row terminal receipt, CAS miss is not success", () => {
  const body=deletionReconcileBody(now);
  assert.deepEqual(body,{deleted_at:now,updated_at:now,last_error:null,delete_state:"deleted",mtproto_required:false,next_delete_at:null});
  const receipt={...target,...body};
  assert.equal(isExactReconcileReceipt(target,[receipt],now),true);
  assert.equal(isExactReconcileReceipt(target,[],now),false);
  assert.equal(isExactReconcileReceipt(target,[receipt,receipt],now),false);
  for (const row of [{...receipt,telegram_chat_id:-1001},{...receipt,telegram_message_id:95},{...receipt,delete_state:"fallback_pending"},{...receipt,mtproto_required:true},{...receipt,publication_fingerprint:"different"},{...receipt,deleted_at:null}]) assert.equal(isExactReconcileReceipt(target,[row],now),false);
});
