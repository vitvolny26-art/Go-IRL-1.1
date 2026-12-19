import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readEnv } from "./env.js";
import { createSupabaseMcpRoute } from "./go-irl-mcp-quota.js";

const scope = "catalog:read";
const ttl = 300;
const opaque = /^[A-Za-z0-9_-]{43}$/;
const verifierPattern = /^[A-Za-z0-9._~-]{43,128}$/;
const digest = (v: string) => createHash("sha256").update(v).digest("base64url");
const encode = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
const oauthError = (error: string, status = 400) => json({ error }, status);
const unavailable = () => oauthError("temporarily_unavailable", 503);
const methodNotAllowed = (allow: string) => new Response(null, { status: 405, headers: { ...headers, Allow: allow } });
export const isMcpOwnerSubject = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value)
  && value !== "00000000-0000-0000-0000-000000000000";

export type Authorization = Readonly<{
  clientId: string; redirectUri: string; resource: string; state: string; challenge: string; scope: typeof scope;
}>;
export type Binding = Readonly<{ codeHash: string; clientId: string; redirectUri: string; resource: string; challenge: string }>;
type RefreshBinding = Readonly<{ clientId: string; resource: string; subject: string }>;
export type McpRefreshStore = {
  issueFromCode: (code: Binding, binding: RefreshBinding, nextDigest: string) => Promise<string | null>;
  rotate: (previousDigest: string, binding: RefreshBinding, nextDigest: string) => Promise<string | null>;
  isActive: (family: string, binding: RefreshBinding) => Promise<boolean>;
  revoke: (digest: string, binding: RefreshBinding) => Promise<void>;
};
const familyPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

export type McpOAuthConfig = {
  issuer: string;
  ownerSubject: string;
  clientId: string;
  redirectUri: string;
  tokenKey: Buffer;
  // The implementation must use the existing trusted GO IRL login and explicit
  // consent, bind it to this entire request and consume that approval once.
  consent: (request: Request, authorization: Authorization) =>
    Promise<{ approvedSubject: string } | { response: Response }>;
  throttle?: (stage: "authorize" | "token" | "decision", request: Request) => Promise<Response | null>;
  decision?: (request: Request) => Promise<{ response: Response } | { authorization: Authorization; subject: string | null; headers: HeadersInit }>;
  store: {
    put: (entry: Binding & { subject: string; expiresAt: number }) => Promise<void>;
    // Consume atomically only on exact binding match and if unexpired.
    // Never implement this with an in-process map in the runtime.
    redeem: (binding: Binding, now: number) => Promise<string | null>;
  };
  refresh?: McpRefreshStore;
  now?: () => number;
};
type Handler = (request: Request) => Promise<Response>;

function strictParams(p: URLSearchParams, names: readonly string[]) {
  return [...p.keys()].every((name) => names.includes(name) && p.getAll(name).length === 1)
    && names.every((name) => p.has(name));
}

async function boundedForm(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()
    !== "application/x-www-form-urlencoded") return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, raw = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.byteLength;
    if (size > 4096) { await reader.cancel(); return null; }
    raw += decoder.decode(chunk.value, { stream: true });
  }
  return new URLSearchParams(raw + decoder.decode());
}

export function createMcpOAuth(config: McpOAuthConfig) {
  const { issuer, ownerSubject, clientId, redirectUri, consent, store } = config;
  const url = new URL(issuer), callback = new URL(redirectUri);
  if (url.protocol !== "https:" || url.origin !== issuer || callback.protocol !== "https:"
    || callback.username || callback.password || callback.hash || !/^[A-Za-z0-9._~-]{1,128}$/.test(clientId)
    || !isMcpOwnerSubject(ownerSubject) || config.tokenKey.length !== 32) throw new Error("invalid_mcp_oauth_configuration");
  const tokenKey = Buffer.from(config.tokenKey);
  const now = config.now ?? (() => Math.floor(Date.now() / 1000));
  const resource = issuer + "/mcp";
  const metadata = issuer + "/.well-known/oauth-protected-resource/mcp";
  const challenge = 'Bearer resource_metadata="' + metadata + '", scope="' + scope + '"';
  const sign = (value: string) => createHmac("sha256", tokenKey).update(value).digest();
  const issue = (subject: string, family?: string) => {
    const issuedAt = now();
    const input = encode({ alg: "HS256", typ: "at+jwt" }) + "." + encode({
      iss: issuer, aud: resource, sub: subject, client_id: clientId, scope,
      iat: issuedAt, exp: issuedAt + ttl, jti: randomBytes(16).toString("base64url"),
      ...(family ? { sid: family } : {}),
    });
    return input + "." + sign(input).toString("base64url");
  };

  const refreshBinding = { subject: ownerSubject, clientId, resource };
  const tokenReply = (family?: string, token?: string) => json({
    access_token: issue(ownerSubject, family), token_type: "Bearer", expires_in: ttl, scope,
    ...(token ? { refresh_token: token } : {}),
  });
  const validFamily = (family: string | null) => family !== null && familyPattern.test(family);

  // Adapted from INT004's dedicated short-lived OAuth token; not a website session.
  const verifyIdentity = async (request: Request) => {
    try {
      const auth = request.headers.get("authorization");
      if (!auth || auth.length > 4096) return null;
      const parts = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]{43})$/i.exec(auth);
      if (!parts) return null;
      const [, header, payload, signature] = parts;
      const supplied = Buffer.from(signature, "base64url");
      if (supplied.toString("base64url") !== signature || supplied.length !== 32
        || !timingSafeEqual(sign(header + "." + payload), supplied)) return null;
      const meta = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
      const c = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      const t = now();
      if (meta?.alg !== "HS256" || meta.typ !== "at+jwt" || c?.iss !== issuer || c.aud !== resource
        || c.scope !== scope || c.client_id !== clientId || c.sub !== ownerSubject
        || !Number.isSafeInteger(c.iat) || !Number.isSafeInteger(c.exp)
        || c.iat > t || c.exp <= t || c.exp - c.iat !== ttl
        || (c.nbf !== undefined && (!Number.isSafeInteger(c.nbf) || c.nbf > t))) return null;
      if (c.sid !== undefined) {
        if (typeof c.sid !== "string" || !familyPattern.test(c.sid) || !config.refresh) return null;
      }
      return { issuer, subject: c.sub as string, family: c.sid as string | undefined };
    } catch { return null; }
  };

  async function finish(authorization: Authorization, subject: string | null) {
    if (authorization.clientId !== clientId || authorization.redirectUri !== redirectUri
      || authorization.resource !== resource || authorization.scope !== scope
      || !opaque.test(authorization.challenge) || !authorization.state || authorization.state.length > 512
      || (subject !== null && subject !== ownerSubject)) return null;
    const next = new URL(redirectUri);
    if (subject === null) next.searchParams.set("error", "access_denied");
    else {
      const code = randomBytes(32).toString("base64url");
      await store.put({ codeHash: digest(code), clientId, redirectUri, resource,
        challenge: authorization.challenge, subject, expiresAt: now() + 120 });
      next.searchParams.set("code", code);
    }
    next.searchParams.set("state", authorization.state);
    next.searchParams.set("iss", issuer);
    return next.href;
  }

  return {
    verifyIdentity: async (request: Request) => {
      const decoded = await verifyIdentity(request);
      if (!decoded) return null;
      // Let storage errors surface as 503 via the existing quota gate, not as a login loop.
      if (decoded.family && !await config.refresh!.isActive(decoded.family, refreshBinding)) return null;
      return { issuer: decoded.issuer, subject: decoded.subject };
    }, challenge,
    protectedResource: async (request: Request) => request.method === "GET" ? json({
      resource, authorization_servers: [issuer], scopes_supported: [scope], bearer_methods_supported: ["header"],
    }) : methodNotAllowed("GET"),
    authorizationServer: async (request: Request) => request.method === "GET" ? json({
      issuer, authorization_endpoint: issuer + "/oauth/authorize", token_endpoint: issuer + "/oauth/token",
      response_types_supported: ["code"], grant_types_supported: config.refresh
        ? ["authorization_code", "refresh_token"] : ["authorization_code"],
      ...(config.refresh ? { revocation_endpoint: issuer + "/oauth/revoke",
        revocation_endpoint_auth_methods_supported: ["none"] } : {}),
      token_endpoint_auth_methods_supported: ["none"], code_challenge_methods_supported: ["S256"],
      scopes_supported: [scope], authorization_response_iss_parameter_supported: true,
    }) : methodNotAllowed("GET"),
    authorize: async (request: Request) => {
      if (request.method !== "GET") return methodNotAllowed("GET");
      if (request.url.length > 4096) return oauthError("invalid_request");
      const p = new URL(request.url).searchParams;
      const names = ["client_id", "redirect_uri", "resource", "response_type", "scope", "state", "code_challenge", "code_challenge_method"];
      // ChatGPT sends this optional UI hint. Never use it for consent or token binding.
      const uiLocales = p.get("ui_locales");
      if (uiLocales !== null) {
        if (uiLocales.length > 128 || uiLocales.trim() !== uiLocales
          || !/^[a-z]{1,8}(?:-[a-z0-9]{1,8})*(?: [a-z]{1,8}(?:-[a-z0-9]{1,8})*)*$/i.test(uiLocales))
          return oauthError("invalid_request");
        names.push("ui_locales");
      }
      if (!strictParams(p, names) || p.get("client_id") !== clientId || p.get("redirect_uri") !== redirectUri
        || p.get("resource") !== resource || p.get("response_type") !== "code" || p.get("scope") !== scope
        || p.get("code_challenge_method") !== "S256" || !opaque.test(p.get("code_challenge")!)
        || !p.get("state") || p.get("state")!.length > 512) return oauthError("invalid_request");
      const authorization = Object.freeze({ clientId, redirectUri, resource, scope,
        state: p.get("state")!, challenge: p.get("code_challenge")! });
      try {
        const limited = await config.throttle?.("authorize", request);
        if (limited) return limited;
        const decision = await consent(request, authorization);
        if ("response" in decision) return decision.response;
        if (decision.approvedSubject !== ownerSubject) return oauthError("access_denied", 403);
        const location = await finish(authorization, decision.approvedSubject);
        if (!location) return oauthError("invalid_request");
        return new Response(null, { status: 303, headers: { ...headers, Location: location } });
      } catch { return unavailable(); }
    },
    decision: async (request: Request) => {
      if (request.method !== "POST") return methodNotAllowed("POST");
      if (!config.decision) return oauthError("not_found", 404);
      try {
        const limited = await config.throttle?.("decision", request);
        if (limited) return limited;
        const result = await config.decision(request);
        if ("response" in result) return result.response;
        const redirect = await finish(result.authorization, result.subject);
        if (!redirect) return oauthError("invalid_request");
        const outgoing = new Headers(result.headers);
        for (const [name, value] of Object.entries(headers)) outgoing.set(name, value);
        return Response.json({ redirect }, { headers: outgoing });
      } catch { return unavailable(); }
    },
    token: async (request: Request) => {
      if (request.method !== "POST") return methodNotAllowed("POST");
      let p: URLSearchParams | null;
      try { p = await boundedForm(request); } catch { return oauthError("invalid_request"); }
      if (!p || request.headers.has("authorization")) return oauthError("invalid_request");
      if (p.get("grant_type") === "refresh_token") {
        if (!config.refresh) return oauthError("unsupported_grant_type");
        const fields = ["grant_type", "client_id", "refresh_token"];
        if (p.has("resource")) fields.push("resource");
        if (p.has("scope")) fields.push("scope");
        if (!strictParams(p, fields) || p.get("client_id") !== clientId
          || (p.has("resource") && p.get("resource") !== resource)
          || (p.has("scope") && p.get("scope") !== scope)
          || !opaque.test(p.get("refresh_token")!)) return oauthError("invalid_request");
        try {
          const limited = await config.throttle?.("token", request);
          if (limited) return limited;
          const next = randomBytes(32).toString("base64url");
          const family = await config.refresh.rotate(digest(p.get("refresh_token")!), refreshBinding, digest(next));
          if (!validFamily(family)) return oauthError("invalid_grant");
          return tokenReply(family!, next);
        } catch { return unavailable(); }
      }
      const fields = ["grant_type", "client_id", "redirect_uri", "resource", "code", "code_verifier"];
      if (!strictParams(p, fields)
        || p.get("grant_type") !== "authorization_code" || p.get("client_id") !== clientId
        || p.get("redirect_uri") !== redirectUri || p.get("resource") !== resource
        || !opaque.test(p.get("code")!) || !verifierPattern.test(p.get("code_verifier")!)) return oauthError("invalid_request");
      try {
        const limited = await config.throttle?.("token", request);
        if (limited) return limited;
        const binding = { codeHash: digest(p.get("code")!), clientId, redirectUri, resource,
          challenge: digest(p.get("code_verifier")!) };
        if (config.refresh) {
          const next = randomBytes(32).toString("base64url");
          const family = await config.refresh.issueFromCode(binding, refreshBinding, digest(next));
          if (!validFamily(family)) return oauthError("invalid_grant");
          return tokenReply(family!, next);
        }
        if (await store.redeem(binding, now()) !== ownerSubject) return oauthError("invalid_grant");
        return tokenReply();
      } catch { return unavailable(); }
    },
    revoke: async (request: Request) => {
      if (!config.refresh) return oauthError("not_found", 404);
      if (request.method !== "POST") return methodNotAllowed("POST");
      if (request.headers.has("authorization")) return oauthError("invalid_request");
      let p: URLSearchParams | null;
      try { p = await boundedForm(request); } catch { return oauthError("invalid_request"); }
      const fields = ["client_id", "token"];
      if (p?.has("token_type_hint")) fields.push("token_type_hint");
      const token = p?.get("token");
      if (!p || !strictParams(p, fields) || p.get("client_id") !== clientId
        || !token || token.length > 3072) return oauthError("invalid_request");
      try {
        const limited = await config.throttle?.("token", request);
        if (limited) return limited;
        if (opaque.test(token)) await config.refresh.revoke(digest(token), refreshBinding);
        // Unknown tokens return the same response as successfully revoked ones.
        return new Response(null, { status: 200, headers });
      } catch { return unavailable(); }
    },
  };
}

export function createMcpOAuthRoutes(catalog: Handler, config?: McpOAuthConfig) {
  // Required dependencies must be wired deliberately. No flag activates the
  // OAuth issuer without trusted consent and permanent atomic storage.
  const oauth = config ? createMcpOAuth(config) : undefined;
  const gated = createSupabaseMcpRoute(catalog, oauth?.verifyIdentity);
  const guarded = (handler?: Handler): Handler => async (request) =>
    handler && readEnv("INT005_MCP_ENABLED") === "1" ? handler(request) : oauthError("not_found", 404);
  return {
    mcp: async (request: Request) => {
      const response = await gated(request);
      if (!oauth || response.status !== 401) return response;
      const outgoing = new Headers(response.headers);
      outgoing.set("WWW-Authenticate", oauth.challenge);
      return new Response(response.body, { status: 401, headers: outgoing });
    },
    protectedResource: guarded(oauth?.protectedResource),
    authorizationServer: guarded(oauth?.authorizationServer),
    authorize: guarded(oauth?.authorize),
    token: guarded(oauth?.token),
    revoke: guarded(oauth?.revoke),
    decision: guarded(oauth?.decision),
  };
}
