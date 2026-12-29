import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";
import type { ContactPublicationDependencies } from "./beauty-contact-publication.js";

/** Only published, sanitized links cross this boundary. Private drafts never leave the browser. */
export function productionBeautyContactDependencies(): ContactPublicationDependencies {
  const url = readEnv("SUPABASE_URL") || requireEnv("VITE_SUPABASE_URL");
  const anon = readEnv("SUPABASE_PUBLISHABLE_KEY") || readEnv("VITE_SUPABASE_PUBLISHABLE_KEY") || requireEnv("SUPABASE_ANON_KEY");
  // n8n assigns different webhook IDs for GET and PUT. A single HTTPS URL
  // remains supported for direct VPS proxies; JSON endpoint pairs support n8n.
  const storeConfig = requireEnv("MASTERS_PUBLIC_CONTACTS_STORE_URL");
  const storeSecret = requireEnv("MASTERS_PUBLIC_CONTACTS_STORE_SECRET");
  const rawConfig: unknown = storeConfig.trim().startsWith("{") ? JSON.parse(storeConfig) : null;
  const routes: Record<"GET" | "PUT", string> = rawConfig === null
    ? { GET: storeConfig, PUT: storeConfig }
    : (() => {
        if (!rawConfig || typeof rawConfig !== "object" || Array.isArray(rawConfig))
          throw new Error("masters_store_routes_invalid");
        const entries = rawConfig as Record<string, unknown>;
        if (typeof entries.GET !== "string" || typeof entries.PUT !== "string")
          throw new Error("masters_store_routes_invalid");
        return { GET: entries.GET, PUT: entries.PUT };
      })();
  for (const endpoint of Object.values(routes)) {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash)
      throw new Error("masters_store_https_required");
  }
  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const tokenOf = (request: Request) => {
    const header = request.headers.get("authorization") || "";
    const token = /^Bearer ([^\s]{1,4096})$/.exec(header)?.[1];
    return token || null;
  };
  const identify = async (request: Request) => {
    const token = tokenOf(request);
    if (!token) return null;
    const { data, error } = await auth.auth.getUser(token);
    if (error || !data.user) return null;
    return { token, userKey: data.user.id };
  };
  const remote = async (method: "GET" | "PUT", profileId: string, contacts?: unknown) => {
    const response = await fetch(`${routes[method].replace(/\/$/, "")}/${encodeURIComponent(profileId)}`, {
      method,
      headers: { authorization: `Bearer ${storeSecret}`, ...(method === "PUT" ? { "content-type": "application/json" } : {}) },
      ...(method === "PUT" ? { body: JSON.stringify({ contacts }) } : {}),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("masters_contact_store_unavailable");
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { contacts?: unknown }).contacts))
      throw new Error("masters_contact_store_invalid_response");
    if (method === "PUT" && JSON.stringify((payload as { contacts: unknown }).contacts) !== JSON.stringify(contacts))
      throw new Error("masters_contact_store_mismatched_readback");
    return (payload as { contacts: unknown }).contacts;
  };
  return {
    authenticate: async request => {
      const identity = await identify(request);
      return identity?.userKey ? { userKey: identity.userKey, token: identity.token } : null;
    },
    isCurrentOwner: async (profileId, owner) => {
      if (!owner.token || !owner.userKey) return false;
      const client = createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { authorization: `Bearer ${owner.token}` } },
      });
      const { data, error } = await client.rpc("get_my_beauty_profile_v3");
      if (error) throw new Error("masters_owner_rpc_unavailable");
      const row = Array.isArray(data) ? data[0] : data;
      return Boolean(row && row.profile_id === profileId);
    },
    replacePublished: async (profileId, contacts) => { await remote("PUT", profileId, contacts); },
    readPublished: async profileId => (await remote("GET", profileId)) as never,
  };
}
