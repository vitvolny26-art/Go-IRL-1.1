import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import api from "../cinema.js";
import { createMcpOAuth, createMcpOAuthRoutes, type McpOAuthConfig } from "./go-irl-mcp-oauth.js";

const issuer = "https://mcp-fixture.example";
const resource = issuer + "/mcp";
const redirectUri = "https://client-fixture.example/callback";
const clientId = "catalog-client";
const ownerSubject = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const otherSubject = "11111111-2222-3333-4444-555555555555";
const verifier = "v".repeat(43);
const sha = (value: string) => createHash("sha256").update(value).digest("base64url");
const tokenKey = Buffer.alloc(32, 73);
const authorizeRequest = (overrides: Record<string, string> = {}) => new Request(
  issuer + "/oauth/authorize?" + new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code", resource, scope: "catalog:read",
    code_challenge_method: "S256", code_challenge: sha(verifier), state: "fixture-state", ...overrides,
  }),
);
const tokenRequest = (code: string, overrides: Record<string, string> = {}) => new Request(issuer + "/oauth/token", {
  method: "POST", body: new URLSearchParams({
    grant_type: "authorization_code", code, client_id: clientId, redirect_uri: redirectUri,
    resource, code_verifier: verifier, ...overrides,
  }),
});
const mcpRequest = (token?: string) => new Request(resource, {
  method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_cities" } }),
});
function fixture(consent: McpOAuthConfig["consent"] = async () => ({ approvedSubject: ownerSubject })) {
  type Entry = Parameters<McpOAuthConfig["store"]["put"]>[0];
  const map = new Map<string, Entry>();
  let epoch = 1700000000;
  const store = {
    put: vi.fn(async (entry: Entry) => { map.set(entry.codeHash, entry); }),
    redeem: vi.fn(async (binding: Parameters<McpOAuthConfig["store"]["redeem"]>[0], now: number) => {
      const entry = map.get(binding.codeHash);
      if (!entry || entry.expiresAt <= now || entry.challenge !== binding.challenge
        || entry.resource !== binding.resource || entry.redirectUri !== binding.redirectUri
        || entry.clientId !== binding.clientId) return null;
      map.delete(binding.codeHash);
      return entry.subject;
    }),
  };
  const config = { issuer, ownerSubject, clientId, redirectUri, tokenKey, consent, store, now: () => epoch };
  return { config, oauth: createMcpOAuth(config), store, tick: (s: number) => { epoch += s; } };
}
function getCode(response: Response) {
  expect(response.status).toBe(303);
  return new URL(response.headers.get("location")!).searchParams.get("code")!;
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("INT005 bounded OAuth for MCP", () => {
  it("binds authorize, callback and token exchange to one exact ChatGPT connection", async () => {
    const callback = "https://chatgpt.com/connector/oauth/owner-connection-fixture";
    const another = "https://chatgpt.com/connector/oauth/another-connection-fixture";
    const { config, store } = fixture();
    const oauth = createMcpOAuth({ ...config, redirectUri: callback });
    const alternate = await oauth.authorize(authorizeRequest({ redirect_uri: another }));
    expect(alternate.status).toBe(400);
    expect(alternate.headers.has("location")).toBe(false);
    expect(store.put).not.toHaveBeenCalled();
    const success = await oauth.authorize(authorizeRequest({ redirect_uri: callback }));
    const code = getCode(success);
    const location = new URL(success.headers.get("location")!);
    expect(location.origin + location.pathname).toBe(callback);
    expect(location.searchParams.get("iss")).toBe(issuer);
    expect((await oauth.token(tokenRequest(code, { redirect_uri: another }))).status).toBe(400);
    expect(store.redeem).not.toHaveBeenCalled();
    expect((await oauth.token(tokenRequest(code, { redirect_uri: callback }))).status).toBe(200);

  });

  it("accepts ChatGPT's optional UI locales without binding or returning them", async () => {
    const consent = vi.fn<McpOAuthConfig["consent"]>(async () => ({ approvedSubject: ownerSubject }));
    const { config, store } = fixture(consent);
    const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
    const oauth = createMcpOAuth({ ...config, redirectUri: callback });
    for (const ui_locales of ["en-US", "uk-UA en-US cs"]) {
      const response = await oauth.authorize(authorizeRequest({ ui_locales, redirect_uri: callback }));
      const code = getCode(response);
      expect(new URL(response.headers.get("location")!).searchParams.has("ui_locales")).toBe(false);
      expect(consent.mock.calls.at(-1)?.[1]).not.toHaveProperty("ui_locales");
      expect(store.put.mock.calls.at(-1)?.[0]).not.toHaveProperty("ui_locales");
      expect((await oauth.token(tokenRequest(code, { redirect_uri: callback, ui_locales }))).status).toBe(400);
      expect((await oauth.token(tokenRequest(code, { redirect_uri: callback }))).status).toBe(200);
    }
  });

  it("rejects duplicate, malformed or oversized UI locales and unrelated parameters before consent", async () => {
    const consent = vi.fn();
    const { oauth, store } = fixture(consent);
    const duplicate = new URL(authorizeRequest({ ui_locales: "en-US" }).url);
    duplicate.searchParams.append("ui_locales", "cs");
    for (const request of [
      new Request(duplicate),
      ...["", "en_US", "en-US\tcs", "en-US\n", "en ".repeat(50) + "cs"].map(ui_locales => authorizeRequest({ ui_locales })),
      authorizeRequest({ ui_locales: "en-US", prompt: "consent" }),
      authorizeRequest({ ui_locales: "en-US", redirect_uri: "https://other.example/callback" }),
      authorizeRequest({ ui_locales: "en-US", code_challenge_method: "plain" }),
    ]) {
      expect((await oauth.authorize(request)).status).toBe(400);
    }
    expect(consent).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
  });

  it("routes exact OAuth endpoints before the SPA but never enables the real router by flag alone", async () => {
    const cfg = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8"));
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    const spa = cfg.rewrites.findIndex((entry: { destination: string }) => entry.destination === "/index.html");
    for (const src of ["/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server", "/oauth/authorize", "/oauth/token", "/oauth/mcp/decision"]) {
      const i = cfg.rewrites.findIndex((entry: { source: string }) => entry.source === src);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(spa);
      const result = await api.fetch(new Request(issuer + cfg.rewrites[i].destination));
      expect(result.status).toBe(404);
      expect(result.headers.get("content-type")).toContain("application/json");
    }
    expect((await api.fetch(new Request(issuer + "/api/cinema?route=mcp", mcpRequest()))).status).toBe(503);
  });

  it("rejects a non-owner before persisting a code and blocks any old code for another subject", async () => {
    const other = fixture(async () => ({ approvedSubject: otherSubject }));
    expect((await other.oauth.authorize(authorizeRequest())).status).toBe(403);
    expect(other.store.put).not.toHaveBeenCalled();

    const prior = fixture();
    const oldCode = getCode(await prior.oauth.authorize(authorizeRequest()));
    prior.store.redeem.mockResolvedValueOnce(otherSubject);
    const result = await prior.oauth.token(tokenRequest(oldCode));
    expect(result.status).toBe(400);
    expect(await result.json()).toEqual({ error: "invalid_grant" });
  });

  it("requires one canonical account ID, never a name, zero UUID or a list", () => {
    const { config } = fixture();
    for (const value of ["", "Vit$olo", "00000000-0000-0000-0000-000000000000", ownerSubject + "," + otherSubject])
      expect(() => createMcpOAuth({ ...config, ownerSubject: value })).toThrow("invalid_mcp_oauth_configuration");
  });

  it("publishes matching metadata in the fixture only when enabled", async () => {
    const { config } = fixture();
    const routes = createMcpOAuthRoutes(vi.fn(), config);
    const get = new Request(issuer + "/.well-known/oauth-protected-resource/mcp");
    vi.stubEnv("INT005_MCP_ENABLED", "0");
    expect((await routes.protectedResource(get)).status).toBe(404);
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    expect(await (await routes.protectedResource(get)).json()).toMatchObject({ resource, authorization_servers: [issuer], scopes_supported: ["catalog:read"] });
    expect(await (await routes.authorizationServer(get)).json()).toMatchObject({ issuer, code_challenge_methods_supported: ["S256"], token_endpoint: issuer + "/oauth/token" });
  });

  it("only issues a short-lived MCP token after validated consent and a single PKCE redemption", async () => {
    const consent = vi.fn(async () => ({ approvedSubject: ownerSubject }));
    const { oauth, store, tick } = fixture(consent);
    const location = await oauth.authorize(authorizeRequest());
    const code = getCode(location);
    expect(location.headers.get("location")).toContain("state=fixture-state");
    expect(new URL(location.headers.get("location")!).searchParams.get("iss")).toBe(issuer);
    expect(store.put).toHaveBeenCalledWith(expect.objectContaining({ codeHash: sha(code), subject: ownerSubject }));
    expect(consent).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining({ resource, clientId, scope: "catalog:read" }));
    expect((await oauth.token(tokenRequest(code, { code_verifier: "x".repeat(43) }))).status).toBe(400);
    const pair = await Promise.all([oauth.token(tokenRequest(code)), oauth.token(tokenRequest(code))]);
    expect(pair.map(r => r.status).sort()).toEqual([200, 400]);
    const response = await pair.find(r => r.ok)!.json();
    expect(response).toMatchObject({ scope: "catalog:read", expires_in: 300 });
    expect(response.refresh_token).toBeUndefined();
    expect(await oauth.verifyIdentity(mcpRequest(response.access_token))).toEqual({ issuer, subject: ownerSubject });
    tick(300);
    expect(await oauth.verifyIdentity(mcpRequest(response.access_token))).toBeNull();
  });

  it("rejects different audience, client, scope, issuer, or signature", async () => {
    const { oauth } = fixture();
    const response = await oauth.token(tokenRequest(getCode(await oauth.authorize(authorizeRequest()))));
    const { access_token: token } = await response.json();
    const [head, body] = token.split(".");
    const claims = JSON.parse(Buffer.from(body, "base64url").toString());
    for (const override of [{ aud: issuer }, { client_id: "other" }, { scope: "catalog:write" },
      { iss: "https://other.example" }, { sub: otherSubject }, { nbf: claims.iat + 1 }]) {
      const raw = head + "." + Buffer.from(JSON.stringify({ ...claims, ...override })).toString("base64url");
      const signed = raw + "." + createHmac("sha256", tokenKey).update(raw).digest("base64url");
      expect(await oauth.verifyIdentity(mcpRequest(signed))).toBeNull();
    }
    expect(await oauth.verifyIdentity(mcpRequest(head + "." + body + "." + "A".repeat(43)))).toBeNull();
    expect(await oauth.verifyIdentity(mcpRequest("website-session-fixture"))).toBeNull();
  });

  it("requires exact resource, callback, scope and S256 before consulting consent", async () => {
    const consent = vi.fn();
    const { oauth, store } = fixture(consent);
    for (const override of [{ redirect_uri: redirectUri + "/different" }, { resource: issuer },
      { client_id: "different" }, { scope: "catalog:write" }, { code_challenge_method: "plain" }]) {
      const result = await oauth.authorize(authorizeRequest(override));
      expect(result.status).toBe(400);
      expect(result.headers.has("location")).toBe(false);
    }
    expect((await oauth.authorize(new Request(authorizeRequest().url + "&client_id=" + clientId))).status).toBe(400);
    expect(store.put).not.toHaveBeenCalled();
    expect(consent).not.toHaveBeenCalled();
  });

  it("does not issue codes without consent and expires approved codes", async () => {
    const denied = fixture(async () => ({ response: new Response(null, { status: 403 }) }));
    expect((await denied.oauth.authorize(authorizeRequest())).status).toBe(403);
    expect(denied.store.put).not.toHaveBeenCalled();
    const fresh = fixture();
    const code = getCode(await fresh.oauth.authorize(authorizeRequest()));
    fresh.tick(120);
    expect(await (await fresh.oauth.token(tokenRequest(code))).json()).toEqual({ error: "invalid_grant" });
  });

  it("challenges unauthorized MCP calls and only valid tokens reach shared quota, then catalog", async () => {
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    vi.stubEnv("INT005_MCP_QUOTA_HMAC_KEY", "11".repeat(32));
    vi.stubEnv("SUPABASE_URL", "https://quota-fixture.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-server-key");
    vi.stubEnv("VERCEL_ENV", "development");
    const quota = vi.fn(async () => Response.json([{ allowed: true, retry_after: 0 }]));
    vi.stubGlobal("fetch", quota);
    const catalog = vi.fn(async () => Response.json({ data: [] }));
    const routes = createMcpOAuthRoutes(catalog, fixture().config);
    const denied = await routes.mcp(mcpRequest());
    expect(denied.status).toBe(401);
    expect(denied.headers.get("WWW-Authenticate")).toContain(issuer + "/.well-known/oauth-protected-resource/mcp");
    expect(quota).not.toHaveBeenCalled();
    expect(catalog).not.toHaveBeenCalled();
    const code = getCode(await routes.authorize(authorizeRequest()));
    const { access_token: token } = await (await routes.token(tokenRequest(code))).json();
    expect((await routes.mcp(mcpRequest(token))).status).toBe(200);
    expect(quota).toHaveBeenCalledTimes(1);
    expect(catalog).toHaveBeenCalledTimes(1);
  });
});

const familyId = "11111111-2222-3333-4444-555555555511";
const refreshRequest = (token: string, overrides: Record<string, string> = {}) => new Request(issuer + "/oauth/token", {
  method: "POST", body: new URLSearchParams({
    grant_type: "refresh_token", client_id: clientId, refresh_token: token, ...overrides,
  }),
});
const revokeRequest = (token: string) => new Request(issuer + "/oauth/revoke", {
  method: "POST", body: new URLSearchParams({ client_id: clientId, token, token_type_hint: "refresh_token" }),
});

function refreshFixture() {
  const session = fixture();
  const access = vi.fn<NonNullable<McpOAuthConfig["refresh"]>["isActive"]>(async () => true);
  const refresh: NonNullable<McpOAuthConfig["refresh"]> = {
    issueFromCode: vi.fn(async () => familyId),
    rotate: vi.fn(async () => familyId),
    isActive: access,
    revoke: vi.fn(async () => undefined),
  };
  const config = { ...session.config, refresh };
  const oauth = createMcpOAuth(config);
  const connect = async () => {
    const code = getCode(await oauth.authorize(authorizeRequest()));
    const response = await oauth.token(tokenRequest(code));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    return { code, ...(await response.json() as { access_token: string; refresh_token: string; expires_in: number }) };
  };
  return { oauth, refresh, connect, access, config, tick: session.tick, oldStore: session.store };
}

describe("INT005 rotating refresh, owner pilot only", () => {
  it("only advertises refresh and revocation when explicitly configured", async () => {
    const info = () => new Request(issuer + "/.well-known/oauth-authorization-server");
    const disabled = fixture().oauth;
    expect((await (await disabled.authorizationServer(info())).json()).grant_types_supported).toEqual(["authorization_code"]);
    expect((await disabled.revoke(revokeRequest("x".repeat(43)))).status).toBe(404);
    expect(await (await disabled.token(refreshRequest("x".repeat(43)))).json()).toEqual({ error: "unsupported_grant_type" });
    const enabled = refreshFixture().oauth;
    expect(await (await enabled.authorizationServer(info())).json()).toMatchObject({
      grant_types_supported: ["authorization_code", "refresh_token"],
      revocation_endpoint: issuer + "/oauth/revoke",
    });
  });

  it("refreshes after a five-minute access expiry without another consent", async () => {
    const f = refreshFixture();
    const pair = await f.connect();
    expect(pair.expires_in).toBe(300);
    expect(f.refresh.issueFromCode).toHaveBeenCalledWith(expect.objectContaining({ codeHash: sha(pair.code) }),
      { clientId, resource, subject: ownerSubject }, sha(pair.refresh_token));
    expect(f.oldStore.redeem).not.toHaveBeenCalled();
    expect(await f.oauth.verifyIdentity(mcpRequest(pair.access_token))).toEqual({ issuer, subject: ownerSubject });
    f.tick(301);
    expect(await f.oauth.verifyIdentity(mcpRequest(pair.access_token))).toBeNull();
    const result = await f.oauth.token(refreshRequest(pair.refresh_token, { resource, scope: "catalog:read" }));
    expect(result.status).toBe(200);
    const next = await result.json();
    expect(next.expires_in).toBe(300);
    expect(next.refresh_token).not.toEqual(pair.refresh_token);
    expect(f.refresh.rotate).toHaveBeenCalledWith(sha(pair.refresh_token), { clientId, resource, subject: ownerSubject }, sha(next.refresh_token));
    expect(await f.oauth.verifyIdentity(mcpRequest(next.access_token))).toEqual({ issuer, subject: ownerSubject });
    expect(f.refresh.issueFromCode).toHaveBeenCalledTimes(1);
  });

  it("rejects client mismatch, expanded scope, audience change and duplicates before storage", async () => {
    const f = refreshFixture();
    const token = "z".repeat(43);
    for (const overrides of [{ client_id: "another" }, { scope: "catalog:write" }, { resource: issuer + "/else" }, { unexpected: "value" }]) {
      expect((await f.oauth.token(refreshRequest(token, overrides))).status).toBe(400);
    }
    const dup = new Request(issuer + "/oauth/token", { method: "POST", body: new URLSearchParams([
      ["grant_type","refresh_token"],["client_id",clientId],["refresh_token",token],["refresh_token",token],
    ]) });
    expect((await f.oauth.token(dup)).status).toBe(400);
    expect(f.refresh.rotate).not.toHaveBeenCalled();
  });

  it("checks the active family on use, and revokes the family without storing a raw token", async () => {
    const f = refreshFixture();
    const pair = await f.connect();
    expect((await f.oauth.revoke(revokeRequest(pair.refresh_token))).status).toBe(200);
    expect(f.refresh.revoke).toHaveBeenCalledWith(sha(pair.refresh_token), { clientId, resource, subject: ownerSubject });
    f.access.mockResolvedValueOnce(false);
    expect(await f.oauth.verifyIdentity(mcpRequest(pair.access_token))).toBeNull();
    vi.mocked(f.refresh.rotate).mockResolvedValueOnce(null);
    expect(await (await f.oauth.token(refreshRequest(pair.refresh_token))).json()).toEqual({ error: "invalid_grant" });
  });

  it("returns 503 on refresh-storage failure without falling back to a legacy token", async () => {
    const f = refreshFixture();
    vi.mocked(f.refresh.issueFromCode).mockRejectedValueOnce(new Error("fixture failure"));
    const code = getCode(await f.oauth.authorize(authorizeRequest()));
    const response = await f.oauth.token(tokenRequest(code));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "temporarily_unavailable" });
    expect(f.oldStore.redeem).not.toHaveBeenCalled();
  });

  it("preserves trusted quota and all eight MCP reads with a refreshed token", async () => {
    vi.stubEnv("INT005_MCP_ENABLED", "1");
    vi.stubEnv("INT005_MCP_QUOTA_HMAC_KEY", "33".repeat(32));
    vi.stubEnv("SUPABASE_URL", "https://quota-fixture.example");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "fixture-server-key");
    const quota = vi.fn(async () => Response.json([{ allowed: true, retry_after: 0 }]));
    vi.stubGlobal("fetch", quota);
    const f = refreshFixture();
    const pair = await f.connect();
    f.tick(301);
    const next = await (await f.oauth.token(refreshRequest(pair.refresh_token))).json();
    const catalog = vi.fn(async (request: Request) => Response.json({ path: new URL(request.url).pathname }));
    const routes = createMcpOAuthRoutes(catalog, f.config);
    const tools = ["list_cities","list_movies","list_screenings","list_events","search_catalog","list_services","list_activities","list_offers"];
    const results = ["cities","movies","screenings","events","search","services","activities","offers"];
    for (let i = 0; i < tools.length; i++) {
      const response = await routes.mcp(new Request(resource, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + next.access_token },
        body: JSON.stringify({ jsonrpc: "2.0", id: i, method: "tools/call", params: { name: tools[i], arguments: {language:"cs"} } }),
      }));
      expect(response.status).toBe(200);
      expect((await response.json()).result.structuredContent.path).toBe("/api/v1/" + results[i]);
    }
    expect(quota).toHaveBeenCalledTimes(8);
    f.access.mockRejectedValueOnce(new Error("fixture storage unavailable"));
    expect((await routes.mcp(mcpRequest(next.access_token))).status).toBe(503);
    expect(quota).toHaveBeenCalledTimes(8);
  });
});
