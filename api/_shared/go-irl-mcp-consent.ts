import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";
import { createQuotaGate, takeSupabaseQuota } from "./go-irl-mcp-quota.js";
import { isMcpOwnerSubject, type Authorization, type McpOAuthConfig, type McpRefreshStore } from "./go-irl-mcp-oauth.js";

const opaque = /^[A-Za-z0-9_-]{43}$/;
const hash = (value: string) => createHash("sha256").update(value).digest("base64url");
const cookieName = "__Host-goirl-mcp-consent";
const cookie = (value: string, age: number) => cookieName + "=" + value +
  "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + age;
const noStore = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const err = (status: number, error: string) => ({ response: Response.json({ error }, { status, headers: noStore }) });

type Bucket = "consent" | "code";
type Store = {
  put: (kind: Bucket, digest: string, binding: object, payload: object) => Promise<void>;
  take: (kind: Bucket, digest: string, binding: object) => Promise<unknown>;
};

const dbClient = () => createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
export const supabaseGrantStore: Store = {
  async put(kind, digest, binding, payload) {
    const { data, error } = await dbClient().rpc("int005_mcp_oauth_put", {
      p_kind: kind, p_digest: digest, p_binding: binding, p_payload: payload,
    }).abortSignal(AbortSignal.timeout(2000));
    if (error || data !== true) throw new Error("mcp_oauth_store_unavailable");
  },
  async take(kind, digest, binding) {
    const { data, error } = await dbClient().rpc("int005_mcp_oauth_take", {
      p_kind: kind, p_digest: digest, p_binding: binding,
    }).abortSignal(AbortSignal.timeout(2000));
    if (error) throw new Error("mcp_oauth_store_unavailable");
    return data;
  },
};

const refreshRpc = async (name: string, args: Record<string, string>) => {
  const { data, error } = await dbClient().rpc(name, args).abortSignal(AbortSignal.timeout(2000));
  if (error) throw new Error("mcp_oauth_refresh_store_unavailable");
  return data;
};
const refreshArgs = ({ subject, clientId, resource }: { subject: string; clientId: string; resource: string }) =>
  ({ p_subject: subject, p_client_id: clientId, p_resource: resource });
const rpcFamily = (data: unknown) => {
  if (data === null || typeof data === "string") return data;
  throw new Error("mcp_oauth_refresh_store_unavailable");
};
const supabaseRefreshStore: McpRefreshStore = {
  async issueFromCode(code, binding, nextDigest) {
    return rpcFamily(await refreshRpc("int005_mcp_refresh_issue", {
      ...refreshArgs(binding), p_code_digest: code.codeHash, p_next_digest: nextDigest,
      p_redirect_uri: code.redirectUri, p_challenge: code.challenge,
    }));
  },
  async rotate(previousDigest, binding, nextDigest) {
    return rpcFamily(await refreshRpc("int005_mcp_refresh_rotate", {
      ...refreshArgs(binding), p_previous_digest: previousDigest, p_next_digest: nextDigest,
    }));
  },
  async isActive(family, binding) {
    const data = await refreshRpc("int005_mcp_refresh_is_active", {
      ...refreshArgs(binding), p_family: family,
    });
    if (typeof data !== "boolean") throw new Error("mcp_oauth_refresh_store_unavailable");
    return data;
  },
  async revoke(digest, binding) {
    await refreshRpc("int005_mcp_refresh_revoke", { ...refreshArgs(binding), p_digest: digest });
  },
};

export function createGoogleSessionVerifier(
  secret: string, ownerSubject: string, currentAccount: (id: string, key: string) => Promise<boolean>,
  now = () => Math.floor(Date.now() / 1000),
) {
  if (!secret || !isMcpOwnerSubject(ownerSubject)) throw new Error("invalid_mcp_owner_verifier_configuration");
  return async (request: Request): Promise<string | null> => {
    const auth = request.headers.get("authorization") ?? "";
    if (auth.length > 4096) return null;
    const match = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]{43})$/i.exec(auth);
    if (!match) return null;
    const [, head, body, sig] = match;
    const signature = Buffer.from(sig, "base64url");
    const expected = createHmac("sha256", secret).update(head + "." + body).digest();
    if (signature.toString("base64url") !== sig || signature.length !== expected.length
      || !timingSafeEqual(signature, expected)) return null;
    let meta, claims;
    try {
      meta = JSON.parse(Buffer.from(head, "base64url").toString("utf8"));
      claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch { return null; }
    const t = now();
    if (meta?.alg !== "HS256" || meta.typ !== "JWT" || claims?.iss !== "go-irl-supabase-edge"
      || claims.aud !== "authenticated" || claims.role !== "authenticated" || claims.go_irl_auth_provider !== "google"
      || claims.sub !== ownerSubject
      || typeof claims.go_irl_user_key !== "string" || !claims.go_irl_user_key || claims.go_irl_user_key.length > 256
      || !Number.isSafeInteger(claims.iat) || claims.iat > t
      || !Number.isSafeInteger(claims.exp) || claims.exp <= t
      || (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > t))) return null;
    return await currentAccount(claims.sub, claims.go_irl_user_key) ? claims.sub : null;
  };
}

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
async function smallDecision(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, raw = "";
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 512) { await reader.cancel(); return null; }
      raw += decoder.decode(chunk.value, { stream: true });
    }
    const v: unknown = JSON.parse(raw + decoder.decode());
    if (!object(v) || Object.keys(v).length !== 2 || typeof v.ticket !== "string" || !opaque.test(v.ticket)
      || (v.choice !== "approve" && v.choice !== "deny")) return null;
    return { ticket: v.ticket, choice: v.choice };
  } catch { return null; }
}
function asAuthorization(v: unknown): Authorization | null {
  if (!object(v) || v.scope !== "catalog:read" || typeof v.clientId !== "string" || typeof v.redirectUri !== "string"
    || typeof v.resource !== "string" || typeof v.state !== "string" || typeof v.challenge !== "string") return null;
  return { clientId: v.clientId, redirectUri: v.redirectUri, resource: v.resource,
    state: v.state, challenge: v.challenge, scope: v.scope };
}

export function createMcpConsent(issuer: string, store: Store, verify: (request: Request) => Promise<string | null>) {
  const consent: McpOAuthConfig["consent"] = async (_request, authorization) => {
    const ticket = randomBytes(32).toString("base64url");
    const proof = randomBytes(32).toString("base64url");
    await store.put("consent", hash(ticket), { browser: hash(proof) }, authorization);
    return { response: new Response(null, { status: 303, headers: { ...noStore,
      Location: issuer + "/mcp/connect#ticket=" + ticket, "Set-Cookie": cookie(proof, 600),
    } }) };
  };
  const decision: NonNullable<McpOAuthConfig["decision"]> = async (request) => {
    if (request.headers.get("origin") !== issuer) return err(403, "origin_forbidden");
    const body = await smallDecision(request);
    const cookies = (request.headers.get("cookie") ?? "").split(";").map(v => v.trim())
      .filter(v => v.startsWith(cookieName + "="));
    const proof = cookies.length === 1 ? cookies[0].slice(cookieName.length + 1) : "";
    if (!body || !opaque.test(proof)) return err(400, "invalid_request");
    const subject = body.choice === "approve" ? await verify(request) : null;
    if (body.choice === "approve" && !subject) return err(401, "authentication_required");
    const authorization = asAuthorization(await store.take("consent", hash(body.ticket), { browser: hash(proof) }));
    if (!authorization) return err(400, "invalid_or_expired_consent");
    return { authorization, subject, headers: { "Set-Cookie": cookie("", 0) } };
  };

  const codes: McpOAuthConfig["store"] = {
    async put({ subject, codeHash, clientId, redirectUri, resource, challenge }) {
      await store.put("code", codeHash, { clientId, redirectUri, resource, challenge }, { subject });
    },
    async redeem({ codeHash, clientId, redirectUri, resource, challenge }) {
      const value = await store.take("code", codeHash, { clientId, redirectUri, resource, challenge });
      return object(value) && typeof value.subject === "string" ? value.subject : null;
    },
  };
  return { consent, decision, store: codes };
}

export function configuredMcpOAuth(): McpOAuthConfig | undefined {
  if (readEnv("INT005_MCP_OAUTH_CONFIGURED") !== "1" || readEnv("INT005_MCP_ENABLED") !== "1"
    || readEnv("VERCEL_ENV") === "preview") return undefined;
  const issuer = "https://go-irl.fun";
  try {
    const hmac = requireEnv("INT005_MCP_OAUTH_TOKEN_KEY");
    const quotaKey = requireEnv("INT005_MCP_QUOTA_HMAC_KEY");
    const websiteSecret = requireEnv("GO_IRL_JWT_SECRET");
    if (!/^[a-f0-9]{64}$/.test(hmac) || !/^[a-f0-9]{64}$/.test(quotaKey)
      || hmac === quotaKey || hmac === websiteSecret || Buffer.from(hmac, "hex").equals(Buffer.from(websiteSecret))) return undefined;
    requireEnv("SUPABASE_URL");
    requireEnv("SUPABASE_SERVICE_ROLE_KEY");
    const ownerSubject = requireEnv("INT005_MCP_OWNER_USER_ID");
    if (!isMcpOwnerSubject(ownerSubject)) return undefined;
    const clientId = requireEnv("INT005_MCP_OAUTH_CLIENT_ID");
    const redirectUri = requireEnv("INT005_MCP_OAUTH_REDIRECT_URI");
    const callback = new URL(redirectUri);
    if (!/^[A-Za-z0-9._~-]{1,128}$/.test(clientId) || callback.origin !== "https://chatgpt.com"
      || callback.username || callback.password || callback.hash || callback.search
      || callback.href !== redirectUri
      || (callback.pathname !== "/connector_platform_oauth_redirect"
        && !/^\/connector\/oauth\/[A-Za-z0-9_-]{1,128}$/.test(callback.pathname))) return undefined;
    const verify = createGoogleSessionVerifier(websiteSecret, ownerSubject, async (id, key) => {
      const client = dbClient();
      const [account, link] = await Promise.all([
        client.from("app_users").select("id").eq("id", id).eq("user_key", key).eq("status", "active")
          .abortSignal(AbortSignal.timeout(2000)).maybeSingle(),
        client.from("user_provider_identities").select("user_key").eq("user_key", key)
          .eq("provider", "google").eq("status", "active").limit(1)
          .abortSignal(AbortSignal.timeout(2000)).maybeSingle(),
      ]);
      if (account.error || link.error) throw new Error("mcp_identity_unavailable");
      return account.data?.id === id && link.data?.user_key === key;
    });
    const throttle: NonNullable<McpOAuthConfig["throttle"]> = (stage, request) => {
      if (stage === "decision" && request.headers.get("origin") !== issuer)
        return Promise.resolve(err(403, "origin_forbidden").response);
      return createQuotaGate({ hmacKey: quotaKey, takeQuota: takeSupabaseQuota,
        verifyIdentity: async () => ({ issuer: issuer + "/oauth/mcp/controls", subject: stage }),
      })(request);
    };
    return { issuer, ownerSubject, clientId, redirectUri, tokenKey: Buffer.from(hmac, "hex"), throttle,
      ...createMcpConsent(issuer, supabaseGrantStore, verify),
      ...(readEnv("INT005_MCP_REFRESH_ENABLED") === "1" ? { refresh: supabaseRefreshStore } : {}),
    };
  } catch { return undefined; }
}
