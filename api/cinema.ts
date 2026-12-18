import {createDistributedLimiter,createLocalLimiter} from "./_shared/int005-rate-limit.js";
import {mcpHandler} from "./_shared/go-irl-mcp.js";
import {publicApi, publicRpc} from "./_shared/unified-public-api.js";
import { handleCinemaApproval } from "./_shared/cinema-route-handlers/approval.js";
import { handleCinemaDailyPublish } from "./_shared/cinema-route-handlers/daily-publish.js";
import { handleCinemaSrCatalogPlan } from "./_shared/cinema-route-handlers/sr-catalog-plan.js";
import { handleCinemaSrPreflight } from "./_shared/cinema-route-handlers/sr-preflight.js";
import { handleCinemaSrSequenceReview } from "./_shared/cinema-route-handlers/sr-sequence-review.js";
import {
  PUBLIC_READ_PAGE_MAX,
  parsePublicReadPagination,
  publicReadError,
  publicReadJson,
  publicReadSuccess,
} from "./_shared/public-read-contract.js";
import { getPublicSupabaseClient } from "./_shared/public-read-supabase.js";

const languages = new Set(["ru", "uk", "cs", "en", "pl", "sk"]);
const verticals = new Set([
  "cinema", "concerts", "festivals", "sport", "theatre", "comedy",
  "exhibitions", "family", "education", "nightlife", "city_special", "other",
]);

const handlePublicEvents = async (request: Request) => {
  const url = new URL(request.url);
  const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
  const cityId = url.searchParams.get("city_id")?.trim() || "";
  const language = url.searchParams.get("language")?.trim() || "cs";
  const vertical = url.searchParams.get("vertical")?.trim() || "cinema";
  const timeFilter = url.searchParams.get("time_filter")?.trim() || "upcoming";
  const query = url.searchParams.get("query")?.trim() || "";
  const pagination = parsePublicReadPagination(url.searchParams);

  if (!cityId) return publicReadJson(publicReadError(requestId, "missing_city_id", "city_id is required"), 400);
  if (!languages.has(language)) return publicReadJson(publicReadError(requestId, "invalid_language", "Unsupported language", { language }), 400);
  if (!verticals.has(vertical)) return publicReadJson(publicReadError(requestId, "invalid_vertical", "Unsupported vertical", { vertical }), 400);
  if ("error" in pagination && pagination.error) return publicReadJson(publicReadError(requestId, pagination.error, "page_size exceeds the contract maximum", { max: PUBLIC_READ_PAGE_MAX }), 400);

  const client = getPublicSupabaseClient();
  const { data, error } = await client.rpc("city_posters_event_catalog", {
    p_city_id: cityId,
    p_vertical: vertical,
    p_language: language,
    p_time_filter: timeFilter,
    p_query: query,
    p_limit: pagination.pageSize,
  });
  if (error) return publicReadJson(publicReadError(requestId, "public_events_unavailable", "Published events are temporarily unavailable", { source: "event_catalog" }), 503);

  const rows = Array.isArray(data) ? data : [];
  const start = (pagination.page - 1) * pagination.pageSize;
  return publicReadJson(publicReadSuccess(requestId, rows.slice(start, start + pagination.pageSize), pagination.page, pagination.pageSize, rows.length));
};

const catalog = publicApi(publicRpc);
// Distributed mode owns the MCP quota; retain the legacy in-memory limiter only
// when distributed mode is disabled for backwards compatibility.
const mcp = mcpHandler(catalog, () => true);
const sharedLimit = createDistributedLimiter();
const localLimit = createLocalLimiter();
const gate = async (request:Request,scope:"mcp"|"catalog") => process.env.INT005_DISTRIBUTED_RATE_LIMIT === "1" ? sharedLimit(request,scope) : localLimit(request,scope);
const publicRoutes = new Set(["cities","movies","screenings","events","search","services","activities","offers"]);

const handlers = {
  approval: handleCinemaApproval,
  "daily-publish": handleCinemaDailyPublish,
  "sr-catalog-plan": handleCinemaSrCatalogPlan,
  "sr-preflight": handleCinemaSrPreflight,
  "sr-sequence-review": handleCinemaSrSequenceReview,
  "v1-events": handlePublicEvents,
} as const;

const notFound = () => new Response(JSON.stringify({ error: "cinema_route_not_found" }), {
  status: 404,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

export default {
  async fetch(request: Request) {
    const incoming = new URL(request.url);
    const rawRoute = incoming.searchParams.get("route");
    if (rawRoute === "mcp") {
      const denied = await gate(request,"mcp");
      if (denied) return denied;
      return mcp(request);
    }
    if (rawRoute && publicRoutes.has(rawRoute)) {
      const denied = await gate(request,"catalog");
      if (denied) return denied;
      const target = new URL(incoming);
      target.pathname = `/api/public/v1/${rawRoute}`;
      target.searchParams.delete("route");
      return catalog(new Request(target, request));
    }
    const route = rawRoute as keyof typeof handlers | null;
    const handler = route ? handlers[route] : undefined;
    if (!handler) return notFound();

    const target = new URL(incoming);
    target.pathname = `/api/cinema/${route}`;
    target.searchParams.delete("route");
    // Preserve the legacy daily-publish OPTIONS/CORS contract while removing its duplicate entrypoint.
    if (route === "daily-publish") {
      const origin = request.headers.get("origin");
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": origin ?? "*",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Max-Age": "600",
          },
        });
      }
      const result = await handler(new Request(target, request));
      const headers = new Headers(result.headers);
      if (origin) headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Vary", "Origin");
      return new Response(result.body, { status: result.status, headers });
    }
    return handler(new Request(target, request));
  },
};
