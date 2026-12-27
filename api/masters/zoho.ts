import { requireEnv } from "../_shared/env.js";
import { createMasters002ZohoAuthorizationUrl, createMasters002ZohoState, handleMasters002ZohoCallback } from "../_shared/masters002-zoho-oauth.js";
import { createMasters002ZohoTokenStore, decryptMasters002ZohoToken } from "../_shared/masters002-zoho-token-store.js";
import { revokeMasters002ZohoToken } from "../_shared/masters002-zoho-oauth.js";

type VercelRequest = { method?: string; query?: Record<string, string | string[] | undefined>; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type VercelResponse = { end(body?: string): void; setHeader(name: string, value: string): void; status(code: number): VercelResponse };
const json = (response: VercelResponse, status: number, body: unknown) => { response.setHeader("Content-Type", "application/json; charset=utf-8"); response.setHeader("Cache-Control", "no-store"); response.status(status).end(JSON.stringify(body)); };
const one = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] || "" : value || "";
const header = (request: VercelRequest, name: string) => one(request.headers?.[name] ?? request.headers?.[name.toLowerCase()]).trim();

const currentUserKey = async (authorization: string) => {
  if (!/^Bearer\s+.+/i.test(authorization)) return null;
  const response = await fetch(`${requireEnv("SUPABASE_URL")}/rest/v1/rpc/go_irl_auth_user_key`, { method: "POST", headers: { apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"), authorization, "content-type": "application/json" }, body: "{}" });
  if (!response.ok) return null;
  const value: unknown = await response.json();
  return typeof value === "string" ? value : Array.isArray(value) && typeof value[0] === "string" ? value[0] : null;
};

const ownedMaster = async (authorization: string, masterKey: string) => {
  const userKey = await currentUserKey(authorization);
  if (!userKey || !masterKey) return false;
  const url = new URL(`${requireEnv("SUPABASE_URL")}/rest/v1/beauty_professional_profiles`);
  url.searchParams.set("select", "id"); url.searchParams.set("id", `eq.${masterKey}`); url.searchParams.set("owner_user_key", `eq.${userKey}`); url.searchParams.set("limit", "1");
  const response = await fetch(url, { headers: { apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"), authorization } });
  if (!response.ok) return false;
  const rows: unknown = await response.json(); return Array.isArray(rows) && rows.length === 1;
};

export default async function handler(request: VercelRequest, response: VercelResponse) {
  const authorization = header(request, "authorization");
  const action = one(request.query?.action);
  const masterKey = one(request.query?.masterKey);
  if (!authorization || !masterKey) return json(response, 401, { error: "master_session_required" });
  if (!(await ownedMaster(authorization, masterKey))) return json(response, 403, { error: "master_owner_required" });
  try {
    const redirectUri = `${requireEnv("GO_IRL_PUBLIC_URL")}/api/masters/zoho?action=callback`;
    if (action === "authorize") {
      const state = await createMasters002ZohoState({ masterKey, secret: requireEnv("MASTERS002_ZOHO_STATE_SECRET") });
      return json(response, 200, { authorizationUrl: createMasters002ZohoAuthorizationUrl({ authorizationEndpoint: "https://accounts.zoho.eu/oauth/v2/auth", clientId: requireEnv("MASTERS002_ZOHO_CLIENT_ID"), redirectUri, state, scope: "ZohoCRM.modules.READ,ZohoCRM.modules.CREATE,ZohoCRM.modules.UPDATE" }) });
    }
    if (action === "callback") {
      const code = one(request.query?.code); const state = one(request.query?.state);
      if (!code || !state) return json(response, 400, { error: "zoho_callback_parameters_required" });
      const store = createMasters002ZohoTokenStore({ upsert: async (row) => { const result = await fetch(`${requireEnv("SUPABASE_URL")}/rest/v1/masters002_zoho_connections`, { method: "POST", headers: { apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"), authorization: `Bearer ${requireEnv("SUPABASE_SERVICE_ROLE_KEY")}`, "content-type": "application/json", Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(row) }); if (!result.ok) throw new Error("masters002_zoho_store_failed"); } });
      return json(response, 200, await handleMasters002ZohoCallback({ code, state, masterKey, stateSecret: requireEnv("MASTERS002_ZOHO_STATE_SECRET"), tokenEndpoint: "https://accounts.zoho.eu/oauth/v2/token", clientId: requireEnv("MASTERS002_ZOHO_CLIENT_ID"), clientSecret: requireEnv("MASTERS002_ZOHO_CLIENT_SECRET"), redirectUri, store }));
    }
    if (action === "disconnect") {
      const base = `${requireEnv("SUPABASE_URL")}/rest/v1/masters002_zoho_connections`;
      const headers = { apikey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"), authorization: `Bearer ${requireEnv("SUPABASE_SERVICE_ROLE_KEY")}` };
      const lookup = await fetch(`${base}?select=refresh_token_ciphertext&master_key=eq.${encodeURIComponent(masterKey)}&limit=1`, { headers });
      if (!lookup.ok) throw new Error("masters002_zoho_lookup_failed");
      const rows: Array<{ refresh_token_ciphertext?: string | null }> = await lookup.json();
      const encrypted = rows[0]?.refresh_token_ciphertext;
      if (encrypted) {
        try { await revokeMasters002ZohoToken({ revokeEndpoint: "https://accounts.zoho.eu/oauth/v2/token/revoke", token: await decryptMasters002ZohoToken(encrypted) }); } catch { /* local deletion still guarantees disconnect */ }
      }
      const removed = await fetch(`${base}?master_key=eq.${encodeURIComponent(masterKey)}`, { method: "DELETE", headers });
      if (!removed.ok) throw new Error("masters002_zoho_disconnect_failed");
      return json(response, 200, { connected: false });
    }
    return json(response, 400, { error: "unknown_zoho_action" });
  } catch (error) { return json(response, 503, { error: error instanceof Error ? error.message : "zoho_unavailable" }); }
}
