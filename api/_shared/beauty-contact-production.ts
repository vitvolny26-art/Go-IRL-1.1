import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";
import { verifyBeautyContactTrustedSession } from "./beauty-contact-trusted-session.js";
import type { ContactPublicationDependencies } from "./beauty-contact-publication.js";

/** Only published, sanitized links cross this boundary. Private drafts never leave the browser. */
export function productionBeautyContactDependencies(): ContactPublicationDependencies {
  // Resolve only the configuration used by each operation. In particular,
  // public reads and missing-bearer rejections do not construct the auth SDK.
  // Diagnostic messages contain fixed labels, never credentials or payloads.
  const required = (name: string) => {
    try { return requireEnv(name); }
    catch {
      console.error("masters_contacts_config_missing", name);
      throw new Error("masters_contacts_config_missing");
    }
  };
  const makeAuthClient = (token: string) => {
    const url = readEnv("SUPABASE_URL") || required("VITE_SUPABASE_URL");
    const anon = readEnv("SUPABASE_PUBLISHABLE_KEY") || readEnv("VITE_SUPABASE_PUBLISHABLE_KEY") || required("SUPABASE_ANON_KEY");
    try {
      return createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false },
        accessToken: async () => token,
        global: { headers: { authorization: `Bearer ${token}` } },
      });
    } catch {
      console.error("masters_contacts_auth_client_init_failed");
      throw new Error("masters_contacts_auth_unavailable");
    }
  };
  const storeConfigFor = (method: "GET" | "PUT") => {
    // Support both a single private HTTPS proxy and method-specific n8n routes.
    const storeConfig = required("MASTERS_PUBLIC_CONTACTS_STORE_URL");
    const storeSecret = required("MASTERS_PUBLIC_CONTACTS_STORE_SECRET");
    try {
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
      return { storeUrl: routes[method], storeSecret };
    } catch {
      console.error("masters_contacts_store_config_invalid");
      throw new Error("masters_contacts_store_config_invalid");
    }
  };
  const tokenOf = (request: Request) => {
    const header = request.headers.get("authorization") || "";
    const token = /^Bearer ([^\s]{1,4096})$/.exec(header)?.[1];
    return token || null;
  };
  const identify = async (request: Request) => {
    const token = tokenOf(request);
    if (!token) return null;
    const identity = verifyBeautyContactTrustedSession(token, required("GO_IRL_JWT_SECRET"));
    if (!identity) {
      console.warn("masters_contacts_trusted_session_rejected");
      return null;
    }
    return { token, userKey: identity.userKey };
  };
  const remote = async (method: "GET" | "PUT", profileId: string, contacts?: unknown) => {
    const { storeUrl, storeSecret } = storeConfigFor(method);
    let response: Response;
    try {
      response = await fetch(`${storeUrl.replace(/\/$/, "")}/${encodeURIComponent(profileId)}`, {
        method,
        headers: { authorization: `Bearer ${storeSecret}`, ...(method === "PUT" ? { "content-type": "application/json" } : {}) },
        ...(method === "PUT" ? { body: JSON.stringify({ contacts }) } : {}),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
    } catch (error) {
      // Only a fixed classification is logged, never exception messages, URLs,
      // tokens or request headers.
      const cause = error instanceof Error ? error.cause : undefined;
      const code = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
      const reason = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")
        ? "timeout"
        : typeof code === "string" && ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID"].includes(code)
          ? code : "unknown";
      console.error("masters_contacts_store_transport_failed", method, reason);
      throw error;
    }
    if (!response.ok) {
      console.error("masters_contacts_store_http_failed", method, response.status);
      throw new Error("masters_contact_store_unavailable");
    }
    let payload: unknown;
    try { payload = await response.json(); }
    catch {
      console.error("masters_contacts_store_invalid_response", method);
      throw new Error("masters_contact_store_invalid_response");
    }
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { contacts?: unknown }).contacts)) {
      console.error("masters_contacts_store_invalid_response", method);
      throw new Error("masters_contact_store_invalid_response");
    }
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
      const client = makeAuthClient(owner.token);
      const { data, error } = await client.rpc("get_my_beauty_profile_v3");
      if (error) {
        console.warn("masters_contacts_owner_rpc_failed");
        throw new Error("masters_owner_rpc_unavailable");
      }
      const row = Array.isArray(data) ? data[0] : data;
      const authorized = Boolean(row && row.profile_id === profileId);
      if (!authorized) console.warn("masters_contacts_owner_mismatch");
      return authorized;
    },
    replacePublished: async (profileId, contacts) => { await remote("PUT", profileId, contacts); },
    readPublished: async profileId => (await remote("GET", profileId)) as never,
  };
}
