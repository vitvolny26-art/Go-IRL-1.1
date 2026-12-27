import { describe, expect, it, vi } from "vitest";
import { createMasters002ZohoState, exchangeMasters002ZohoCode, handleMasters002ZohoCallback, revokeMasters002ZohoToken, verifyMasters002ZohoState } from "./masters002-zoho-oauth";

describe("MASTERS002B server Zoho OAuth", () => {
  it("exchanges a code without exposing secrets in the result", async () => {
    const fetchImpl = vi.fn(async (_url: string, init: RequestInit) => {
      expect(String(init.body)).toContain("client_secret=secret");
      return new Response(JSON.stringify({ access_token: "access-token-123456", refresh_token: "refresh-token-123456", expires_in: 3600 }), { status: 200 });
    });
    const result = await exchangeMasters002ZohoCode({ tokenEndpoint: "https://accounts.zoho.eu/oauth/v2/token", clientId: "client", clientSecret: "secret", code: "code", redirectUri: "https://go-irl.fun/masters/zoho/callback", fetchImpl });
    expect(result).toEqual({ accessToken: "access-token-123456", refreshToken: "refresh-token-123456", expiresInSeconds: 3600 });
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("revokes only a validated opaque token", async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 200 }));
    await revokeMasters002ZohoToken({ revokeEndpoint: "https://accounts.zoho.eu/oauth/v2/token/revoke", token: "refresh-token-123456", fetchImpl });
    expect(fetchImpl).toHaveBeenCalledOnce();
    await expect(revokeMasters002ZohoToken({ revokeEndpoint: "https://example.invalid", token: "short" })).rejects.toThrow("masters002_zoho_invalid_token");
  });

  it("signs and expires the OAuth state for one master", async () => {
    const state = await createMasters002ZohoState({ masterKey: "master-1", secret: "state-secret", now: 1000, nonce: "nonce-1" });
    await expect(verifyMasters002ZohoState({ state, masterKey: "master-1", secret: "state-secret", now: 1200 })).resolves.toBe(true);
    await expect(verifyMasters002ZohoState({ state, masterKey: "master-2", secret: "state-secret", now: 1200 })).resolves.toBe(false);
    await expect(verifyMasters002ZohoState({ state, masterKey: "master-1", secret: "state-secret", now: 1701 })).resolves.toBe(false);
  });

  it("persists tokens only through the server-side store", async () => {
    const state = await createMasters002ZohoState({ masterKey: "master-1", secret: "state-secret", now: 1000, nonce: "nonce-1" });
    const save = vi.fn(async ({ token }: { masterKey: string; token: { accessToken: string } }) => { expect(token.accessToken).toBe("access-token-123456"); return { organizationId: "org-1" }; });
    const result = await handleMasters002ZohoCallback({ code: "code", state, masterKey: "master-1", stateSecret: "state-secret", tokenEndpoint: "https://accounts.zoho.eu/oauth/v2/token", clientId: "client", clientSecret: "secret", redirectUri: "https://go-irl.fun/masters/zoho/callback", store: { save }, now: 1000, fetchImpl: async () => new Response(JSON.stringify({ access_token: "access-token-123456" }), { status: 200 }) });
    expect(result).toEqual({ connected: true, organizationId: "org-1" });
    expect(save).toHaveBeenCalledOnce();
  });
});
