import { readEnv } from "./env.js";
import { mcpHandler } from "./go-irl-mcp.js";
import { createQuotaGate, takeSupabaseQuota } from "./go-irl-mcp-quota.js";

type Catalog = (request: Request) => Promise<Response>;
type PublicCatalogOptions = {
  enabled: () => boolean;
  quotaHmacKey: () => string;
  takeQuota: typeof takeSupabaseQuota;
};

const unavailable = () => Response.json(
  { error: "mcp_unavailable" },
  { status: 503, headers: { "Cache-Control": "no-store" } },
);

export function createPublicCatalogMcpRoute(catalog: Catalog, controls: PublicCatalogOptions) {
  return mcpHandler(catalog, async (request) => {
    if (!controls.enabled()) return unavailable();
    return createQuotaGate({
      hmacKey: controls.quotaHmacKey(),
      takeQuota: controls.takeQuota,
      // This is a fixed public route budget, not a client identity. Keep it
      // separate from the issuer/subject of any private OAuth grant.
      verifyIdentity: async () => ({ issuer: "urn:go-irl:int006:public-catalog", subject: "anonymous-global-pilot-v1" }),
    })(request);
  });
}

export const configuredPublicCatalogMcpRoute = (catalog: Catalog) =>
  createPublicCatalogMcpRoute(catalog, {
    enabled: () => readEnv("VERCEL_ENV") !== "preview" && readEnv("INT006_MCP_PUBLIC_ENABLED") === "1",
    quotaHmacKey: () => readEnv("INT005_MCP_QUOTA_HMAC_KEY"),
    takeQuota: takeSupabaseQuota,
  });
