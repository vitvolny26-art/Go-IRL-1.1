type ZohoTokenResponse = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; api_domain?: unknown };

const base64Url = (bytes: Uint8Array) => { let binary = ""; bytes.forEach((byte) => { binary += String.fromCharCode(byte); }); return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", ""); };
const hmac = async (value: string, secret: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return { key, signature: await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)) };
};

export const createMasters002ZohoState = async (input: { masterKey: string; secret: string; now?: number; nonce?: string }) => {
  const issuedAt = input.now ?? Math.floor(Date.now() / 1000);
  const nonce = input.nonce ?? base64Url(crypto.getRandomValues(new Uint8Array(18)));
  const payload = `${input.masterKey}.${issuedAt}.${nonce}`;
  const { signature } = await hmac(payload, input.secret);
  return `${payload}.${base64Url(new Uint8Array(signature))}`;
};

export const verifyMasters002ZohoState = async (input: { state: string; masterKey: string; secret: string; now?: number; maxAgeSeconds?: number }) => {
  const parts = input.state.split(".");
  if (parts.length !== 4 || parts[0] !== input.masterKey || !/^\d+$/.test(parts[1]) || !parts[2] || !parts[3]) return false;
  const issuedAt = Number(parts[1]);
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(issuedAt) || issuedAt > now + 30 || now - issuedAt > (input.maxAgeSeconds ?? 600)) return false;
  const payload = parts.slice(0, 3).join(".");
  const { key } = await hmac(payload, input.secret);
  try {
    const encoded = parts[3].replaceAll("-", "+").replaceAll("_", "/");
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "=");
    return await crypto.subtle.verify("HMAC", key, Uint8Array.from(atob(padded), (char) => char.charCodeAt(0)), new TextEncoder().encode(payload));
  } catch { return false; }
};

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

export type Masters002ZohoConnectionStore = {
  save: (input: { masterKey: string; token: Masters002ZohoTokenSet }) => Promise<{ organizationId?: string; contactsUrl?: string }>;
};

export const handleMasters002ZohoCallback = async (input: {
  code: string;
  state: string;
  masterKey: string;
  stateSecret: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  store: Masters002ZohoConnectionStore;
  now?: number;
  fetchImpl?: typeof fetch;
}) => {
  if (!await verifyMasters002ZohoState({ state: input.state, masterKey: input.masterKey, secret: input.stateSecret, now: input.now })) throw new Error("masters002_zoho_invalid_state");
  if (!input.code || input.code.length > 4096) throw new Error("masters002_zoho_invalid_code");
  const token = await exchangeMasters002ZohoCode({ tokenEndpoint: input.tokenEndpoint, clientId: input.clientId, clientSecret: input.clientSecret, code: input.code, redirectUri: input.redirectUri, fetchImpl: input.fetchImpl });
  const metadata = await input.store.save({ masterKey: input.masterKey, token });
  return { connected: true, ...(metadata.organizationId ? { organizationId: metadata.organizationId } : {}), ...(metadata.contactsUrl ? { contactsUrl: metadata.contactsUrl } : {}) };
};
