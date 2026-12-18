import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "./env.js";
import { mcpHandler } from "./go-irl-mcp.js";

type VerifyIdentity = (request: Request) => Promise<{ issuer: string; subject: string } | null>;
type TakeQuota = (hash: string, signal: AbortSignal) => Promise<{ data: unknown; error: unknown }>;
type Catalog = (request: Request) => Promise<Response>;

const reply = (status: number, error: string, extra?: Record<string, string>) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store", ...extra } });
const unavailable = () => reply(503, "mcp_unavailable");

export function createQuotaGate({ verifyIdentity, hmacKey, takeQuota }: {
  verifyIdentity: VerifyIdentity;
  hmacKey: string;
  takeQuota: TakeQuota;
}) {
  return async (request: Request): Promise<Response | null> => {
    if (!/^[a-f0-9]{64}$/.test(hmacKey)) return unavailable();
    try {
      // Only the trusted verifier may produce an issuer and subject. Never use
      // unverified claims, request headers, query parameters or IP as identity.
      const identity = await verifyIdentity(request);
      if (!identity) return reply(401, "authentication_required");
      if (typeof identity.issuer !== "string" || !identity.issuer || identity.issuer.length > 256
        || typeof identity.subject !== "string" || !identity.subject || identity.subject.length > 256) {
        return unavailable();
      }

      const hash = createHmac("sha256", Buffer.from(hmacKey, "hex"))
        .update("go-irl:int005:mcp:v1\0")
        .update(JSON.stringify([identity.issuer, identity.subject]))
        .digest("hex");
      const signal = AbortSignal.any([request.signal, AbortSignal.timeout(2000)]);
      const { data, error } = await takeQuota(hash, signal);
      if (signal.aborted || error || !Array.isArray(data) || data.length !== 1) return unavailable();
      const row = data[0];
      if (row?.allowed === true && row.retry_after === 0) return null;
      if (row?.allowed === false && Number.isInteger(row.retry_after)
        && row.retry_after >= 1 && row.retry_after <= 60) {
        return reply(429, "rate_limited", { "Retry-After": String(row.retry_after) });
      }
    } catch {
      // Do not forward database errors, credentials or identity to clients.
    }
    return unavailable();
  };
}

export const takeSupabaseQuota: TakeQuota = async (hash, signal) => {
  const db = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return db.rpc("int005_mcp_quota_take", { p_subject_hash: hash }).abortSignal(signal);
};

export function createSupabaseMcpRoute(catalog: Catalog, verifyIdentity?: VerifyIdentity) {
  return mcpHandler(catalog, async (request) => {
    // Production configuration and the verified MCP identity provider are
    // independent release gates. Neither a flag alone nor a credential alone opens /mcp.
    if (!verifyIdentity || readEnv("INT005_MCP_ENABLED") !== "1") return unavailable();
    return createQuotaGate({
      verifyIdentity, hmacKey: readEnv("INT005_MCP_QUOTA_HMAC_KEY"), takeQuota: takeSupabaseQuota,
    })(request);
  });
}
