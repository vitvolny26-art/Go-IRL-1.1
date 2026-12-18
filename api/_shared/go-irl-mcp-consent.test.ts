import { createHmac, createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { configuredMcpOAuth, createGoogleSessionVerifier, createMcpConsent } from "./go-irl-mcp-consent.js";
import { createMcpOAuth } from "./go-irl-mcp-oauth.js";

const issuer = "https://go-irl.fun", redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";
const dedicatedCallback = "https://chatgpt.com/connector/oauth/fixture-owner-connection";
const secret = "synthetic-website-signing-key";
const epoch = 1700000000;
const sub = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const key = "google:fixture";
const other = "11111111-2222-3333-4444-555555555555";
afterEach(() => vi.unstubAllEnvs());
const sha = (v: string) => createHash("sha256").update(v).digest("base64url");
const codeVerifier = "v".repeat(43);
function browserToken(overrides: object = {}) {
  const enc = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const raw = enc({ alg: "HS256", typ: "JWT" }) + "." + enc({ iss: "go-irl-supabase-edge", aud: "authenticated",
    role: "authenticated", go_irl_auth_provider: "google", iat: epoch, exp: epoch + 3600, sub, go_irl_user_key: key,
    ...overrides,
  });
  return raw + "." + createHmac("sha256", secret).update(raw).digest("base64url");
}
const browserRequest = (token: string) => new Request(issuer, { headers: { Authorization: "Bearer " + token } });

function setup(callback = redirectUri) {
  const entries = new Map<string, { binding: object; payload: object }>();
  const store = {
    put: vi.fn(async (kind: string, digest: string, binding: object, payload: object) => {
      entries.set(kind + digest, { binding, payload });
    }),
    take: vi.fn(async (kind: string, digest: string, binding: object) => {
      const k = kind + digest;
      const v = entries.get(k);
      if (!v || JSON.stringify(v.binding) !== JSON.stringify(binding)) return null;
      entries.delete(k);
      return v.payload;
    }),
  };
  const lookup = vi.fn(async (id: string, userKey: string) => id === sub && userKey === key);
  const verify = createGoogleSessionVerifier(secret, sub, lookup, () => epoch);
  const oauth = createMcpOAuth({ issuer, ownerSubject: sub, redirectUri: callback, clientId: "fixture-client", tokenKey: Buffer.alloc(32, 42),
    ...createMcpConsent(issuer, store, verify), now: () => epoch });
  const start = async () => {
    const res = await oauth.authorize(new Request(issuer + "/oauth/authorize?" + new URLSearchParams({
      client_id: "fixture-client", redirect_uri: callback, resource: issuer + "/mcp", scope: "catalog:read",
      response_type: "code", state: "fixture-state", code_challenge: sha(codeVerifier), code_challenge_method: "S256",
    })));
    expect(res.status).toBe(303);
    const location = new URL(res.headers.get("location")!);
    expect(location.pathname).toBe("/mcp/connect");
    expect(location.search).toBe("");
    const ticket = new URLSearchParams(location.hash.slice(1)).get("ticket")!;
    const setCookie = res.headers.get("set-cookie")!;
    expect(setCookie).toContain("Secure; HttpOnly; SameSite=Lax");
    const cookie = setCookie.split(";")[0];
    expect(store.put.mock.calls[0][1]).toBe(sha(ticket));
    expect(store.put.mock.calls[0][2]).toEqual({ browser: sha(cookie.slice(cookie.indexOf("=") + 1)) });
    return { ticket, cookie };
  };
  return { oauth, lookup, store, start, verify };
}

function decision(ticket: string, choice: "approve" | "deny", cookie: string, token?: string, origin = issuer) {
  return new Request(issuer + "/oauth/mcp/decision", {
    method: "POST", body: JSON.stringify({ ticket, choice }),
    headers: { "Content-Type": "application/json", Origin: origin, Cookie: cookie,
      ...(token ? { Authorization: "Bearer " + token } : {}) },
  });
}

it("uses the current linked Google website session only at explicit browser approval", async () => {
  const { oauth, start, lookup, store } = setup();
  const { ticket, cookie } = await start();
  expect(lookup).not.toHaveBeenCalled();
  const res = await oauth.decision(decision(ticket, "approve", cookie, browserToken()));
  expect(res.status).toBe(200);
  expect(res.headers.get("set-cookie")).toContain("Max-Age=0");
  expect(lookup).toHaveBeenCalledWith(sub, key);
  const next = new URL((await res.json()).redirect);
  expect(next.origin + next.pathname).toBe(redirectUri);
  expect(next.searchParams.get("state")).toBe("fixture-state");
  const code = next.searchParams.get("code")!;
  expect(store.put.mock.calls[1][1]).toBe(sha(code));
  expect((await oauth.decision(decision(ticket, "approve", cookie, browserToken()))).status).toBe(400);
  const token = await oauth.token(new Request(issuer + "/oauth/token", { method: "POST", body: new URLSearchParams({
    grant_type: "authorization_code", client_id: "fixture-client", redirect_uri: redirectUri,
    resource: issuer + "/mcp", code, code_verifier: codeVerifier,
  }) }));
  expect(token.status).toBe(200);
  expect(await oauth.verifyIdentity(browserRequest((await token.json()).access_token))).toEqual({ issuer, subject: sub });
  expect(await oauth.verifyIdentity(browserRequest(browserToken()))).toBeNull();
});

it("blocks other origins, no/mismatched browser proof, and no session before issuing a code", async () => {
  const { oauth, start, store } = setup();
  const { ticket, cookie } = await start();
  expect((await oauth.decision(decision(ticket, "approve", cookie, browserToken(), "https://outside.example"))).status).toBe(403);
  expect((await oauth.decision(decision(ticket, "approve", cookie))).status).toBe(401);
  expect(store.take).not.toHaveBeenCalled();
  expect((await oauth.decision(decision(ticket, "approve", "__Host-goirl-mcp-consent=" + "x".repeat(43), browserToken()))).status).toBe(400);
  expect(store.put.mock.calls).toHaveLength(1);
  expect((await oauth.decision(decision(ticket, "approve", cookie, browserToken()))).status).toBe(200);
});

it.each([redirectUri, dedicatedCallback])("allows denial without issuing a code to %s", async (callback) => {
  const { oauth, start, store, lookup } = setup(callback);
  const { ticket, cookie } = await start();
  const res = await oauth.decision(decision(ticket, "deny", cookie));
  const next = new URL((await res.json()).redirect);
  expect(next.origin + next.pathname).toBe(callback);
  expect(next.searchParams.get("iss")).toBe(issuer);
  expect(next.searchParams.get("error")).toBe("access_denied");
  expect(next.searchParams.has("code")).toBe(false);
  expect(lookup).not.toHaveBeenCalled();
  expect(store.put.mock.calls).toHaveLength(1);
});

it("rejects stale, wrong-provider, wrong-audience, deleted, or tampered web sessions", async () => {
  const { verify, lookup } = setup();
  for (const v of [{ go_irl_auth_provider: "facebook" }, { aud: issuer + "/mcp" }, { exp: epoch }, { iat: epoch + 1 }]) {
    expect(await verify(browserRequest(browserToken(v)))).toBeNull();
  }
  expect(await verify(browserRequest(browserToken().split(".").slice(0, 2).join(".") + "." + "A".repeat(43)))).toBeNull();
  expect(lookup).not.toHaveBeenCalled();
  expect(await verify(browserRequest(browserToken({ go_irl_user_key: "google:deleted" })))).toBeNull();
  expect(lookup).toHaveBeenCalledTimes(1);
});


it("blocks a signed foreign account before database reads or consuming browser consent", async () => {
  const { oauth, start, store, lookup } = setup();
  const { ticket, cookie } = await start();
  const signedOther = browserToken({ sub: other, go_irl_user_key: key, nickname: "Vit$olo" });
  expect((await oauth.decision(decision(ticket, "approve", cookie, signedOther))).status).toBe(401);
  expect(lookup).not.toHaveBeenCalled();
  expect(store.take).not.toHaveBeenCalled();
  expect(store.put.mock.calls).toHaveLength(1);
  expect((await oauth.decision(decision(ticket, "approve", cookie, browserToken()))).status).toBe(200);
});

function stubOAuthConfig() {
  const settings = {
    INT005_MCP_OAUTH_CONFIGURED: "1", INT005_MCP_ENABLED: "1", VERCEL_ENV: "production",
    GO_IRL_JWT_SECRET: "website-fixture", SUPABASE_URL: "https://database-fixture.example",
    SUPABASE_SERVICE_ROLE_KEY: "server-fixture", INT005_MCP_OAUTH_TOKEN_KEY: "11".repeat(32),
    INT005_MCP_QUOTA_HMAC_KEY: "22".repeat(32), INT005_MCP_OAUTH_CLIENT_ID: "fixture",
    INT005_MCP_OAUTH_REDIRECT_URI: redirectUri,
  };
  for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
}

it("keeps both activation flags insufficient without a canonical owner ID", () => {
  stubOAuthConfig();
  vi.stubEnv("INT005_MCP_OWNER_USER_ID", "");
  expect(configuredMcpOAuth()).toBeUndefined();
  vi.stubEnv("INT005_MCP_OWNER_USER_ID", "Vit$olo");
  expect(configuredMcpOAuth()).toBeUndefined();
  vi.stubEnv("INT005_MCP_OWNER_USER_ID", sub);
  expect(configuredMcpOAuth()?.ownerSubject).toBe(sub);
});


it.each([redirectUri, dedicatedCallback])("loads one exact configured callback: %s", (value) => {
  stubOAuthConfig();
  vi.stubEnv("INT005_MCP_OWNER_USER_ID", sub);
  vi.stubEnv("INT005_MCP_OAUTH_REDIRECT_URI", value);
  expect(configuredMcpOAuth()?.redirectUri).toBe(value);
});

it.each([
  "http://chatgpt.com/connector/oauth/fixture",
  "https://chatgpt.com.example.com/connector/oauth/fixture",
  "https://www.chatgpt.com/connector/oauth/fixture",
  "https://user@chatgpt.com/connector/oauth/fixture",
  "https://chatgpt.com:443/connector/oauth/fixture",
  "https://chatgpt.com/connector/oauth/",
  "https://chatgpt.com/connector/oauth/*",
  dedicatedCallback + "/extra",
  dedicatedCallback + "?x=1",
  dedicatedCallback + "#fragment",
  "https://chatgpt.com/connector/oauth/%66ixture",
  "https://chatgpt.com/connector/oauth/path/../fixture",
])("rejects callbacks outside the exact canonical formats: %s", (value) => {
  stubOAuthConfig();
  vi.stubEnv("INT005_MCP_OWNER_USER_ID", sub);
  vi.stubEnv("INT005_MCP_OAUTH_REDIRECT_URI", value);
  expect(configuredMcpOAuth()).toBeUndefined();
});
