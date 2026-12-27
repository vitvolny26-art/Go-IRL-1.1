import { requireEnv } from "./env.js";
import type { Masters002ZohoConnectionStore, Masters002ZohoTokenSet } from "./masters002-zoho-oauth";

const encode = (bytes: Uint8Array) => { let binary = ""; bytes.forEach((byte) => { binary += String.fromCharCode(byte); }); return btoa(binary); };
const decode = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const key = async () => crypto.subtle.importKey("raw", decode(requireEnv("MASTERS002_ZOHO_TOKEN_KEY_B64")), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);

export const encryptMasters002ZohoToken = async (value: string) => {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, await key(), new TextEncoder().encode(value));
  return `${encode(nonce)}.${encode(new Uint8Array(ciphertext))}`;
};

export const decryptMasters002ZohoToken = async (value: string) => {
  const [nonce, ciphertext] = value.split(".");
  if (!nonce || !ciphertext) throw new Error("masters002_zoho_invalid_ciphertext");
  const clear = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(nonce) }, await key(), decode(ciphertext));
  return new TextDecoder().decode(clear);
};

type RestClient = { upsert: (row: Record<string, unknown>) => Promise<void> };

export const createMasters002ZohoTokenStore = (client: RestClient): Masters002ZohoConnectionStore => ({
  save: async ({ masterKey, token }: { masterKey: string; token: Masters002ZohoTokenSet }) => {
    const accessTokenCiphertext = await encryptMasters002ZohoToken(token.accessToken);
    const refreshTokenCiphertext = token.refreshToken ? await encryptMasters002ZohoToken(token.refreshToken) : undefined;
    await client.upsert({ master_key: masterKey, access_token_ciphertext: accessTokenCiphertext, refresh_token_ciphertext: refreshTokenCiphertext ?? null, token_expires_at: token.expiresInSeconds ? new Date(Date.now() + token.expiresInSeconds * 1000).toISOString() : null, updated_at: new Date().toISOString() });
    return {};
  },
});
