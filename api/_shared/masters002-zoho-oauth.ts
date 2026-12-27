type ZohoTokenResponse = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; api_domain?: unknown };

export type Masters002ZohoTokenSet = Readonly<{
  accessToken: string;
  refreshToken?: string;
  expiresInSeconds?: number;
  apiDomain?: string;
}>;

const isOpaqueToken = (value: unknown): value is string => typeof value === "string" && value.length >= 16 && value.length <= 4096;

export const exchangeMasters002ZohoCode = async (input: {
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  fetchImpl?: typeof fetch;
}): Promise<Masters002ZohoTokenSet> => {
  const response = await (input.fetchImpl || fetch)(input.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", client_id: input.clientId, client_secret: input.clientSecret, code: input.code, redirect_uri: input.redirectUri }),
  });
  if (!response.ok) throw new Error("masters002_zoho_code_exchange_failed");
  const payload = await response.json() as ZohoTokenResponse;
  if (!isOpaqueToken(payload.access_token)) throw new Error("masters002_zoho_invalid_token_response");
  return {
    accessToken: payload.access_token,
    ...(isOpaqueToken(payload.refresh_token) ? { refreshToken: payload.refresh_token } : {}),
    ...(typeof payload.expires_in === "number" ? { expiresInSeconds: payload.expires_in } : {}),
    ...(typeof payload.api_domain === "string" ? { apiDomain: payload.api_domain } : {}),
  };
};

export const revokeMasters002ZohoToken = async (input: {
  revokeEndpoint: string;
  token: string;
  fetchImpl?: typeof fetch;
}): Promise<void> => {
  if (!isOpaqueToken(input.token)) throw new Error("masters002_zoho_invalid_token");
  const response = await (input.fetchImpl || fetch)(input.revokeEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: input.token }),
  });
  if (!response.ok) throw new Error("masters002_zoho_revoke_failed");
};
