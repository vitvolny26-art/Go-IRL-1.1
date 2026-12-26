import { readEnv } from "../_shared/env.js";
import { createVercelHandler } from "../_shared/vercel-handler.js";
import { isReminderWorkerAuthorized } from "../_shared/worker-authorization.js";
import { runProductionMetaExpiry } from "../_shared/meta-omnichannel-expiry.js";

const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});

export async function handleMetaExpiryRun(request: Request) {
  if (request.method !== "GET" && request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });
  if (readEnv("VERCEL_ENV") !== "production") return json(200, { disabled: true, reason: "not_production" });
  try { return json(200, await runProductionMetaExpiry()); }
  catch (error) { console.error("meta_expiry_worker_failed", error instanceof Error ? error.message : "unknown"); return json(503, { error: "meta_expiry_failed" }); }
}

export default createVercelHandler(handleMetaExpiryRun);
