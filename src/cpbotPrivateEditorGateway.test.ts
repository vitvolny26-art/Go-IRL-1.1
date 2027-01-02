import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { handleCpbotPrivateEditor } from "../supabase/functions/telegramEventSupergroup/cpbotPrivateEditorEdge";

const now = 1798898400000;
const token = "a".repeat(64);
const request = { status: "EDITOR_RESOLVE_REQUEST", function: "cpbot_live.editor_resolve", publication_authorized: false };
const envelope = { action: "cpbot_private_editor_v1", nonce: "3bc172dd-0000-4000-8000-d4107a6359fc", issued_ms: now, request };
const accepted = { status: "EDITOR_SQL_TRUSTED_RESULT", request, response: { status: "PRIVATE_PENDING" }, publication_authorized: false };
const post = (body: unknown, auth = token) => new Request("https://example.invalid", { method: "POST", headers: { "content-type": "application/json", "x-cpbot-editor-token": auth }, body: JSON.stringify(body) });
const setup = () => { const rpc = vi.fn(async (...args: [Record<string, unknown>, string, number]): Promise<unknown> => { expect(args).toHaveLength(3); return accepted; }); return { enabled: true, token, now: () => now, rpc }; };

describe("C112 private editor gateway", () => {
  it("disables by default and rejects wrong token without SQL", async () => {
    const cfg = setup();
    expect((await handleCpbotPrivateEditor(post(envelope), { ...cfg, enabled: false })).status).toBe(503);
    expect((await handleCpbotPrivateEditor(post(envelope, "b".repeat(64)), cfg)).status).toBe(403);
    expect(cfg.rpc).not.toHaveBeenCalled();
  });
  it("rejects expired, public, unrecognized operations and malformed nonce", async () => {
    const cfg = setup();
    for (const body of [
      { ...envelope, issued_ms: now - 30001 },
      { ...envelope, action: "cpbot_live_channel_dispatch" },
      { ...envelope, nonce: "bad" },
      { ...envelope, request: { ...request, publication_authorized: true } },
      { ...envelope, request: { ...request, status: "PUBLISH" } },
    ]) expect((await handleCpbotPrivateEditor(post(body), cfg)).status).toBe(400);
    expect(cfg.rpc).not.toHaveBeenCalled();
  });
  it("binds exact SQL input and response", async () => {
    const cfg = setup();
    const res = await handleCpbotPrivateEditor(post(envelope), cfg);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(accepted);
    expect(cfg.rpc).toHaveBeenCalledOnce();
    expect(cfg.rpc).toHaveBeenCalledWith(request, envelope.nonce, now);
  });
  it("holds duplicate, unknown and mismatched receipts without resending SQL", async () => {
    const cfg = setup();
    cfg.rpc.mockResolvedValueOnce({ status: "HOLD_REPLAY" }).mockResolvedValueOnce({ ...accepted, request: { ...request, wrong: true } }).mockRejectedValueOnce(Error("timeout"));
    for (const expected of [409, 502, 502]) {
      const res = await handleCpbotPrivateEditor(post(envelope), cfg);
      expect(res.status).toBe(expected);
      expect((await res.json()).retryAllowed).toBe(false);
    }
    expect(cfg.rpc).toHaveBeenCalledTimes(3);
  });
  it("keeps the existing db LOGIN closed and exposes only the scoped RPC", () => {
    const sql = readFileSync(new URL("../supabase/migrations/20270102140000_cpbot_private_editor_gateway.sql", import.meta.url), "utf8");
    expect(sql).toContain("session_user<>'authenticator'");
    expect(sql).toContain("ON CONFLICT DO NOTHING");
    expect(sql).toContain("GRANT EXECUTE ON FUNCTION public.cpbot_private_editor_gateway_v1(jsonb,uuid,bigint) TO service_role");
    expect(sql).not.toMatch(/ALTER\s+ROLE[\s\S]*?\bLOGIN\b/i);
    expect(sql).not.toMatch(/GRANT\s+(?:ALL|USAGE)\s+ON\s+SCHEMA\s+cpbot_live/i);
  });
});
