import { strict as assert } from "node:assert";
import { it } from "vitest";
import { canReconcile, deletionEvidence, exactTargetCasUrl } from "./city-posters-mtproto-consumer-core.ts";

const target = {
  event_id: "efba6105-bc10-4cec-b991-bcfd46607d1c",
  telegram_message_id: 94,
  last_error: "terminal_telegram_delete:telegram_deleteMessage_failed:Bad Request: message can't be deleted",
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

it("exact target CAS retains event, message, original error and open ledger", () => {
  const url = exactTargetCasUrl("https://example.supabase.co", target);
  assert.equal(url.pathname, "/rest/v1/city_posters_telegram_publications");
  assert.equal(url.searchParams.get("event_id"), `eq.${target.event_id}`);
  assert.equal(url.searchParams.get("telegram_message_id"), "eq.94");
  assert.equal(url.searchParams.get("deleted_at"), "is.null");
  assert.equal(url.searchParams.get("last_error"), `eq.${target.last_error}`);
  assert.equal(url.searchParams.size, 4);
});

it("invalid CAS targets fail closed", () => {
  assert.throws(() => exactTargetCasUrl("https://example.supabase.co", {...target, event_id:"bad"}));
  assert.throws(() => exactTargetCasUrl("https://example.supabase.co", {...target, telegram_message_id:0}));
  assert.throws(() => exactTargetCasUrl("https://example.supabase.co", {...target, last_error:"pending"}));
});
