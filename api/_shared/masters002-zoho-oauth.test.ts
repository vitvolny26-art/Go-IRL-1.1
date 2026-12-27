import { describe, expect, it, vi } from "vitest";
import { exchangeMasters002ZohoCode, revokeMasters002ZohoToken } from "./masters002-zoho-oauth";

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
});
