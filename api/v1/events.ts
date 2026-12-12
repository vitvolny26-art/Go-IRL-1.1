import { createVercelHandler } from "../_shared/vercel-handler.js";
import {
  PUBLIC_READ_PAGE_MAX,
  parsePublicReadPagination,
  publicReadError,
  publicReadJson,
  publicReadSuccess,
} from "../_shared/public-read-contract.js";
import { getPublicSupabaseClient } from "../_shared/public-read-supabase.js";

const languages = new Set(["ru", "uk", "cs", "en", "pl", "sk"]);
const verticals = new Set([
  "cinema", "concerts", "festivals", "sport", "theatre", "comedy",
  "exhibitions", "family", "education", "nightlife", "city_special", "other",
]);

export default createVercelHandler(async (request) => {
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
  if ("error" in pagination) return publicReadJson(publicReadError(requestId, pagination.error, "page_size exceeds the contract maximum", { max: PUBLIC_READ_PAGE_MAX }), 400);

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
});
