import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../cinema.js";
import { createQuotaGate, createSupabaseMcpRoute } from "./go-irl-mcp-quota.js";

const post = (extra: Record<string, string> = {}, method = "initialize") => new Request(
  "https://go-irl.fun/mcp",
  { method: "POST", headers: { "Content-Type": "application/json", ...extra },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { name: "list_cities" } }) },
);
const verify = async () => ({ issuer: "https://issuer.example", subject: "verified-person" });
const allow = { error: null, data: [{ allowed: true, retry_after: 0 }] };
const deny = { error: null, data: [{ allowed: false, retry_after: 32 }] };
const hmacKey = "11".repeat(32);
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("INT005 Supabase quota at the MCP boundary", () => {
  it("leaves the actual router closed even with an enable flag and a claimed identity", async () => {
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    vi.stubEnv("INT005_MCP_QUOTA_HMAC_KEY", hmacKey);
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await api.fetch(new Request("https://go-irl.fun/api/cinema?route=mcp", post({
      Authorization: "Bearer fixture", "x-user-id": "claimed-identity",
    })))).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses the same hash in independent handlers and stops before the catalog on denial", async () => {
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    vi.stubEnv("INT005_MCP_QUOTA_HMAC_KEY", hmacKey);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-server-key");
    vi.stubEnv("SUPABASE_URL", "https://quota-fixture.example");
    vi.stubEnv("VERCEL_ENV", "development");
    const hashes: string[] = [];
    const upstream = vi.fn(async (url: string, init: RequestInit) => {
      expect(String(url)).toBe("https://quota-fixture.example/rest/v1/rpc/int005_mcp_quota_take");
      const headers = new Headers(init.headers);
      expect(headers.get("apikey")).toBe("fixture-server-key");
      expect(headers.get("authorization")).toBe("Bearer fixture-server-key");
      const { p_subject_hash } = JSON.parse(String(init.body));
      expect(p_subject_hash).toMatch(/^[a-f0-9]{64}$/);
      hashes.push(p_subject_hash);
      return Response.json(hashes.length === 1 ? allow.data : deny.data);
    });
    vi.stubGlobal("fetch", upstream);
    const catalog = vi.fn(async () => Response.json({ data: [] }));
    const first = createSupabaseMcpRoute(catalog, verify);
    const second = createSupabaseMcpRoute(catalog, verify);
    expect((await first(post({ "x-user-id": "one", Authorization: "Bearer token-one" }))).status).toBe(200);
    const denied = await second(post({ "x-user-id": "two", Authorization: "Bearer token-two" }, "tools/call"));
    expect(denied.status).toBe(429);
    expect(denied.headers.get("Retry-After")).toBe("32");
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).toBe(hashes[1]);
    expect(catalog).not.toHaveBeenCalled();
  });

  it("lets an allowed tools/call reach the catalog without forwarding credentials", async () => {
    const catalog = vi.fn(async (request: Request) => {
      expect(request.headers.has("authorization")).toBe(false);
      expect(request.headers.has("apikey")).toBe(false);
      return Response.json({ data: [] });
    });
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    vi.stubEnv("INT005_MCP_QUOTA_HMAC_KEY", hmacKey);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-server-key");
    vi.stubEnv("SUPABASE_URL", "https://quota-fixture.example");
    vi.stubEnv("VERCEL_ENV", "development");
    vi.stubGlobal("fetch", async () => Response.json(allow.data));
    expect((await createSupabaseMcpRoute(catalog, verify)(post({ Authorization: "Bearer caller" }, "tools/call"))).status).toBe(200);
    expect(catalog).toHaveBeenCalledTimes(1);
  });

  it("does not call the database when disabled, unconfigured or unauthorized", async () => {
    vi.stubEnv("INT005_MCP_ENABLED", "0");
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const catalog = vi.fn();
    expect((await createSupabaseMcpRoute(catalog, verify)(post())).status).toBe(503);
    const takeQuota = vi.fn();
    expect((await createQuotaGate({ verifyIdentity: verify, takeQuota, hmacKey: "bad" })(post()))?.status).toBe(503);
    expect((await createQuotaGate({ verifyIdentity: async () => null, takeQuota, hmacKey })(post()))?.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
    expect(takeQuota).not.toHaveBeenCalled();
    expect(catalog).not.toHaveBeenCalled();
  });

  it("cannot use a Production service role from Vercel Preview", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    vi.stubEnv("INT005_MCP_QUOTA_HMAC_KEY", hmacKey);
    vi.stubEnv("SUPABASE_URL", "https://quota-fixture.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-server-key");
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await createSupabaseMcpRoute(vi.fn(), verify)(post())).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("separates issuers and subjects and closes on invalid RPC responses", async () => {
    const takeQuota = vi.fn<(hash: string) => Promise<typeof allow>>(async () => allow);
    for (const [issuer, subject] of [["one", "subject"], ["two", "subject"], ["one", "other"]]) {
      expect(await createQuotaGate({ verifyIdentity: async () => ({ issuer, subject }), hmacKey, takeQuota })(post())).toBe(null);
    }
    expect(new Set(takeQuota.mock.calls.map(([hash]) => hash)).size).toBe(3);
    for (const result of [{ error: "db error", data: null }, { error: null, data: [] },
      { error: null, data: [{ allowed: false, retry_after: 0 }] }]) {
      expect((await createQuotaGate({ verifyIdentity: verify, hmacKey, takeQuota: async () => result })(post()))?.status)
        .toBe(503);
    }
    expect((await createQuotaGate({ verifyIdentity: verify, hmacKey,
      takeQuota: async () => { throw new Error("unavailable"); } })(post()))?.status).toBe(503);
  });
});
