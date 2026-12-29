import { readEnv, requireEnv } from "./env.js";
import { isReminderWorkerAuthorized } from "./worker-authorization.js";
import { runProductionMetaExpiry } from "./meta-omnichannel-expiry.js";

const MEDIA_BUCKET = "city-posters-media";
const MAX_MEDIA_BYTES = 8 * 1024 * 1024;
const allowedMediaTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const mediaPathPattern = /^[a-z0-9][a-z0-9/_-]{0,180}\.(?:jpe?g|png|webp)$/;

const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

async function uploadCityPostersMedia(request: Request, serviceRoleKey: string) {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() || "";
  if (!allowedMediaTypes.has(contentType)) return json(415, { error: "unsupported_media_type" });

  const objectPath = request.headers.get("x-city-posters-object-path")?.trim() || "";
  if (!mediaPathPattern.test(objectPath) || objectPath.includes("..") || objectPath.includes("//")) {
    return json(400, { error: "invalid_object_path" });
  }

  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_MEDIA_BYTES) return json(413, { error: "invalid_media_size" });

  const supabaseUrl = requireEnv("SUPABASE_URL").replace(/\/$/, "");
  const encodedPath = objectPath.split("/").map(encodeURIComponent).join("/");
  const upload = await fetch(`${supabaseUrl}/storage/v1/object/${MEDIA_BUCKET}/${encodedPath}`, {
    method: "POST",
    headers: {
      apikey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
      "content-type": contentType,
      "cache-control": "3600",
      "x-upsert": "false",
    },
    body: bytes,
  });

  if (!upload.ok) {
    const detail = await upload.text().catch(() => "");
    return json(upload.status, { error: "storage_upload_failed", detail: detail.slice(0, 300) });
  }

  return json(201, {
    bucket: MEDIA_BUCKET,
    path: objectPath,
    publicUrl: `${supabaseUrl}/storage/v1/object/public/${MEDIA_BUCKET}/${encodedPath}`,
  });
}

export async function handleCityPostersMaintenance(request: Request) {
  if (request.method !== "POST" && request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });

  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (request.headers.has("x-city-posters-object-path")) {
    return uploadCityPostersMedia(request, serviceRoleKey);
  }

  const body = request.method === "POST"
    ? await request.json().catch(() => ({})) as { limit?: number; dry_run?: boolean }
    : {};
  const limit = Number.isInteger(body.limit) ? Math.max(1, Math.min(Number(body.limit), 200)) : 100;

  const endpoint = `${requireEnv("SUPABASE_URL")}/functions/v1/telegramEventSupergroup`;
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "maintain_city_poster_publications", limit, dry_run: body.dry_run === true }),
    });
  } catch {
    // Never expose transport exception messages, URLs or credentials.
    return json(502, { error: "supabase_transport_failed", stage: "telegram_maintenance_fetch" });
  }
  let payload: string;
  try {
    payload = await response.text();
  } catch {
    return json(502, { error: "supabase_transport_failed", stage: "telegram_maintenance_read" });
  }
  let metaExpiry: unknown = { disabled: true };
  if (body.dry_run !== true && readEnv("META_PILOT_EXPIRY_ENABLED") === "true") {
    try { metaExpiry = await runProductionMetaExpiry(); }
    catch { metaExpiry = { error: "meta_expiry_failed" }; }
  }
  let combinedPayload: unknown;
  try { combinedPayload = { telegram: JSON.parse(payload), metaExpiry }; }
  catch { combinedPayload = { telegram: { raw: payload.slice(0, 500) }, metaExpiry }; }
  return new Response(JSON.stringify(combinedPayload), {
    status: response.status,
    headers: { "Content-Type": response.headers.get("content-type") || "application/json; charset=utf-8", "Cache-Control": "no-store", "X-DEL000-Meta-Expiry": JSON.stringify(metaExpiry).slice(0, 500) },
  });
}
