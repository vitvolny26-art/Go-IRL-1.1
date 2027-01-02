import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { makeEditor, sha } = require("../n8n/code/cpbot-private-editor.cjs");
const { routeUpdate } = require("../n8n/code/cpbot-live-orchestration.cjs");
const editor = makeEditor({ ownerId: 999, botId: 777 });
const digest = (x: Buffer | string) => createHash("sha256").update(x).digest("hex");
const sql = readFileSync(new URL("../supabase/migrations/20270101170000_cpbot_private_editor_materializer.sql", import.meta.url), "utf8");
const id = "c0930000-0000-4000-8000-000000000001";
const token = "a".repeat(32);
const roles = ["site", "telegram", "fb_feed", "fb_story"];
const dimensions = [[1200, 900], [1080, 1080], [1080, 1350], [1080, 1920]];
const jpeg = (w: number, h: number) => Buffer.from([255, 216, 255, 192, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 255, 217, 0, 0]);

function fixture() {
  const buffers = new Map(roles.map((role, i) => ["fixture_file_" + role, jpeg(...(dimensions[i] as [number, number]))]));
  const images = roles.map((channel, i) => ({
    channel, file_id: "fixture_file_" + channel, sha256: digest(buffers.get("fixture_file_" + channel)!), width: dimensions[i][0], height: dimensions[i][1],
  }));
  const preview = { status: "EDITOR_PRIVATE_PREVIEW_READY", chat_id: 999, event_id: id, state_version: 1, manifest_sha256: "b".repeat(64), token, preview_revision: "fixture-v1", text: "CPBot • Предпросмотр TEST", images,
    inline_keyboard: ["t1", "t2", "t3", "t4", "t5", "e", "v", "n"].map(a => [{ text: a, callback_data: "cpe:" + a + ":" + token }]), publication_authorized: false, delivery_authorized: false };
  const plan = editor.privateDeliveryPlan(preview);
  const claim = { status: "PRIVATE_DELIVERY_CLAIMED", event_id: id, state_version: 2, claim_token: "c".repeat(32), plan: plan.plan, plan_sha256: plan.plan_sha256, delivery_authorized: true, publication_authorized: false };
  let sendCount = 0;
  let idCount = 0;
  const message = (extra: object) => ({ message_id: ++idCount, chat: { id: 999, type: "private" }, from: { id: 777, username: "go_irl_master_bot", is_bot: true }, ...extra });
  const transport = {
    authorizedPrivatePost: true, testOnly: true,
    readPrivateAsset: async (f: string) => buffers.get(f),
    sendPhoto: async () => { sendCount++; return message({ photo: [{ file_id: "mock" }] }); },
    sendMessage: async (q: { text: string, reply_markup: object }) => { sendCount++; return message({ text: q.text, reply_markup: q.reply_markup }); },
  };
  return { preview, plan, claim, transport, count: () => sendCount };
}

describe("CPBot C093 private editor release contract", () => {
  it("routes new editor buttons and replies through the existing POST router, not the legacy publisher", () => {
    expect(routeUpdate({ callback_query: { data: "cpe:e:" + token } })).toBe("CPBOT");
    expect(routeUpdate({ message: { reply_to_message: { text: "CPBot • Предпросмотр" } } })).toBe("CPBOT");
    expect(routeUpdate({ callback_query: { data: "af:legacy" } })).toBe("LEGACY_AFISHI");
    expect(routeUpdate({ callback_query: { data: "cpe:publish:" + token } })).toBe("OTHER");
  });
  it("requires the exact four private asset handles and only creates a claim request", () => {
    const { preview, plan } = fixture();
    expect(plan.delivery_authorized).toBe(false);
    expect(plan.plan_sha256).toBe(sha(plan.plan));
    expect(editor.claimRequest(plan).status).toBe("EDITOR_PRIVATE_DELIVERY_CLAIM_REQUEST");
    expect(() => editor.privateDeliveryPlan({ ...preview, images: preview.images.slice(1) })).toThrow("EDITOR_DELIVERY_PLAN_HOLD");
    expect(() => editor.claimRequest({ ...plan, plan_sha256: "x" })).toThrow("EDITOR_CLAIM_PLAN_HOLD");
  });
  it("checks all actual byte hashes before any injected send", async () => {
    const f = fixture();
    const bad = { ...f.transport, readPrivateAsset: async (filename: string) => filename.endsWith("fb_story") ? Buffer.from("wrong") : f.transport.readPrivateAsset(filename) };
    await expect(editor.deliverClaimed(f.claim, bad)).rejects.toThrow("EDITOR_PRIVATE_BYTE_HASH_HOLD");
    expect(f.count()).toBe(0);
  });
  it("mock delivery keeps exact media/control identities and cannot submit a live receipt", async () => {
    const f = fixture();
    const r = await editor.deliverClaimed(f.claim, f.transport);
    expect(f.count()).toBe(5);
    expect(r.status).toBe("EDITOR_PRIVATE_DELIVERY_TEST_RECEIPT");
    expect(r.testOnly).toBe(true);
    expect(r.receipt.media_receipts).toHaveLength(4);
    expect(r.receipt.control_message.message_id).toBe(5);
    expect(r.receipt.actual_publication).toBe(false);
  });
  it("stops on uncertain provider response rather than retrying or sending the remaining package", async () => {
    const f = fixture();
    const r = await editor.deliverClaimed(f.claim, { ...f.transport, sendPhoto: async () => { throw Error("timeout"); } });
    expect(r.status).toBe("EDITOR_PRIVATE_DELIVERY_UNKNOWN_HOLD");
    expect(r.retry_allowed).toBe(false);
    expect(r.attempted).toBe(1);
    expect(f.count()).toBe(0);
  });
  it("cannot send from a disabled claim or unapproved transport", async () => {
    const f = fixture();
    await expect(editor.deliverClaimed({ ...f.claim, delivery_authorized: false }, f.transport)).rejects.toThrow("EDITOR_DELIVERY_GATE_HOLD");
    await expect(editor.deliverClaimed(f.claim, { ...f.transport, authorizedPrivatePost: false })).rejects.toThrow("EDITOR_DELIVERY_GATE_HOLD");
    expect(f.count()).toBe(0);
  });
  it("SQL migration is additive to the existing role and queue; no public config or role opening", () => {
    expect(sql).not.toMatch(/\bCREATE ROLE\b|\bALTER ROLE\b|\bCREATE TABLE\b|\bALTER TABLE\b/i);
    expect(sql).toContain("targets->'private_editor_v1'='true'::jsonb");
    expect(sql).toContain("targets->'private_editor_delivery_v1'='true'::jsonb");
    expect(sql).toContain("REVOKE ALL ON FUNCTION cpbot_live.editor_apply(uuid,integer,text,jsonb) FROM cpbot_live_writer");
    expect(sql).toContain("a IN ('stage','replace','callback','resolve_reply','reply')");
    expect(sql).toContain("HOLD_PRIVATE_DELIVERY_CAS");
    expect(sql).toContain("HOLD_PRIVATE_RECEIPT_CAS");
    expect(sql).toContain("cpbot_reference_authority_v1");
    expect(sql).toContain("PRIVATE_STAGE_FULL_VALIDATOR_HOLD");
  });
});
