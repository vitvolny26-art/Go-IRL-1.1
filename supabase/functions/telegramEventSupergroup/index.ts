import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { handleActiv020ChosenInlineResult } from "./activ020ChosenInlineResult.ts";
import { joinActiv020SignedMiniAppInvitation } from "./activ020SignedInviteJoin.ts";
import { verifySupabaseServiceRoleCredential } from "./serviceRoleAuthorization.ts";
import { cinemaTelegramRoutesEnvironment, resolveCinemaTelegramRoute } from "../../../api/_shared/telegram-city-publication-core.ts";
import { checkCinemaBotMembership } from "./cinemaRoutePreflight.ts";
import {
  handleCommunicationVerificationCallback,
  sendCommunicationVerificationRequests,
} from "./communicationVerification.ts";
import { handlePostEventCallback } from "./postEventCallback.ts";
import { setBotDescriptions } from "./telegramReminderInvite.ts";
import { handleReminderStart, handleReminderStopCallback } from "./telegramReminderStart.ts";
import { handleMaster001TelegramDecision } from "./master001TelegramDecision.ts";
import {
  handleRepeatPublicationCallback,
  sendDueRepeatPublicationPrompts,
} from "./repeatPublication.ts";
import { handleActiv020RecurringApprovalCallback, materializeDueRecurringInviteActivities } from "./recurringInviteAutomation.ts";
import { callCityPublicationEdge } from "./cityPublication.ts";
import { handleCityPostersPlanCallback, maintainExpiredCityPosterPublications, publishCityPosterEvent, publishDueCityPosterEvents, repairCinemaTelegramCaption, rollbackCityPosterPublication } from "./cityPostersPublication.ts";

type LegacyHandler = (request: Request) => Response | Promise<Response>;
type ServeLike = (handler: LegacyHandler) => unknown;
type TelegramRequestBody = Record<string, unknown> | FormData;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const corsResponseHeaders = (request?: Request) => ({
  ...corsHeaders,
  "Access-Control-Allow-Headers": request?.headers.get("access-control-request-headers")
    || "authorization, x-client-info, x-supabase-api-version, apikey, content-type, x-telegram-bot-api-secret-token",
  Vary: "Access-Control-Request-Headers",
});
const actualServe = Deno.serve.bind(Deno) as ServeLike;
let legacyHandler: LegacyHandler | null = null;
const denoMutable = Deno as unknown as { serve: ServeLike };
const originalServe = denoMutable.serve;

denoMutable.serve = ((handler: LegacyHandler) => {
  legacyHandler = handler;
  return undefined;
}) as ServeLike;
await import("./legacy.ts");
denoMutable.serve = originalServe;

if (!legacyHandler) throw new Error("telegram_legacy_handler_missing");

const safeEqual = (left: string | null, right: string) => {
  if (!left || left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
};

const telegramApi = async <T>(token: string, method: string, body: TelegramRequestBody = {}): Promise<T> => {
  const multipart = body instanceof FormData;
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    ...(multipart ? {} : { headers: { "Content-Type": "application/json" } }),
    body: multipart ? body : JSON.stringify(body),
  });
  const payload = await response.json() as { ok: boolean; result?: T; description?: string };
  if (!response.ok || !payload.ok || payload.result === undefined) {
    throw new Error(`telegram_${method}_failed:${payload.description || response.status}`);
  }
  return payload.result;
};

const jsonProxyResponse = async (response: Response, request?: Request) => new Response(await response.text(), {
  status: response.status,
  headers: {
    ...corsResponseHeaders(request),
    "Content-Type": response.headers.get("Content-Type") || "application/json; charset=utf-8",
  },
});

const callCityPublication = async (
  authorization: string,
  body: Record<string, unknown>,
) => callCityPublicationEdge({
  authorization,
  body,
  supabaseUrl: Deno.env.get("SUPABASE_URL") || "",
  serviceRoleKey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "",
  jwtSecret: Deno.env.get("GO_IRL_JWT_SECRET") || "",
  botToken: Deno.env.get("TELEGRAM_BOT_TOKEN") || "",
});

const readJsonBody = async (request: Request) => {
  try {
    return await request.clone().json() as Record<string, unknown>;
  } catch {
    return null;
  }
};

const readSupabaseSecretKeys = () => {
  try {
    const parsed = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}") as Record<string, unknown>;
    return Object.values(parsed).filter((value): value is string => typeof value === "string" && value.length > 0);
  } catch {
    return [];
  }
};

const base64UrlDecode = (value: string) => {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return new Uint8Array([...binary].map((char) => char.charCodeAt(0)));
};

const verifyCityPostersPublisher = async (authorization: string, jwtSecret: string) => {
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!token || !jwtSecret) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  try {
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { alg?: string };
    const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as {
      aud?: string; exp?: number; iss?: string; role?: string; go_irl_user_key?: string; go_irl_role?: string;
    };
    if (header.alg !== "HS256"
      || claims.iss !== "go-irl-supabase-edge"
      || claims.aud !== "authenticated"
      || claims.role !== "authenticated"
      || !claims.go_irl_user_key
      || !claims.exp
      || claims.exp <= Date.now() / 1000
      || !["admin", "superadmin"].includes(claims.go_irl_role || "")) return false;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(jwtSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
  } catch {
    return false;
  }
};

const boundedProxyDiagnosticText = (value: unknown, limit = 500) => {
  if (typeof value !== "string") return "";
  return value
    .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
    .replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
};

const writeCityPublicationProxyFailureAudit = async ({
  supabaseUrl,
  serviceRoleKey,
  activityId,
  metadata,
}: {
  supabaseUrl: string;
  serviceRoleKey: string;
  activityId: string;
  metadata: Record<string, unknown>;
}) => {
  if (!supabaseUrl || !serviceRoleKey) return;
  try {
    const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await supabase.from("audit_log").insert({
      actor_user_key: "system",
      action: "activity.city_telegram_publication_proxy_failed",
      entity_type: "activity",
      entity_id: activityId,
      metadata,
    });
    if (result.error) {
      console.error("city_activity_publish_proxy_audit_failed", boundedProxyDiagnosticText(result.error.message) || "unknown");
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("city_activity_publish_proxy_audit_failed", boundedProxyDiagnosticText(detail) || "unknown");
  }
};

actualServe(async (request) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";

  if (request.method === "POST") {
    const body = await readJsonBody(request);
    const action = typeof body?.action === "string" ? body.action : "";
    const activityId = typeof body?.activityId === "string" ? body.activityId : "";
    const authorization = request.headers.get("authorization") || "";
    const apiKeyServiceRoleAuthorized = readSupabaseSecretKeys().some((key) => safeEqual(request.headers.get("apikey"), key));
    const bearerServiceRoleAuthorized = Boolean(serviceRoleKey) && safeEqual(authorization, `Bearer ${serviceRoleKey}`);
    const exactCityPostersServiceRoleAuthorized = apiKeyServiceRoleAuthorized || bearerServiceRoleAuthorized;
    const trustedAuthorization = apiKeyServiceRoleAuthorized && serviceRoleKey ? `Bearer ${serviceRoleKey}` : authorization;

    if (action === "cpbot_private_editor_v1") {
      const { handleCpbotPrivateEditor } = await import("./cpbotPrivateEditorEdge.ts");
      const enabled = Deno.env.get("CPBOT_PRIVATE_EDITOR_ENABLED") === "true"
        && ["https://tygfsvjkznypilfyyvdc.supabase.co", "https://fgajrdwtpvmhgnxhwjqs.supabase.co"].includes(supabaseUrl)
        && Boolean(serviceRoleKey);
      return handleCpbotPrivateEditor(request, {
        enabled,
        token: Deno.env.get("CPBOT_PRIVATE_EDITOR_TOKEN") ?? "",
        rpc: async (q, nonce, issuedMs) => {
          const client = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
          const { data, error } = await client.rpc("cpbot_private_editor_gateway_v1", { q, nonce, issued_ms: issuedMs });
          if (error) throw Error("EDITOR_RPC_HOLD");
          return data;
        },
      });
    }

    if (action === "cpbot_live_channel_dispatch") {
      // C06.5: separate, disabled-by-default live channel action. Legacy paths unchanged.
      const { dispatchCpbotLiveEdge } = await import("./cpbotLiveEdge.ts");
      return dispatchCpbotLiveEdge(request, supabaseUrl, botToken,
        (method, payload) => telegramApi(botToken, method, payload));
    }

    if (action === "join_signed_invitation") {
      if (!supabaseUrl || !serviceRoleKey || !botToken) {
        return new Response(JSON.stringify({ error: "invite_service_unavailable" }), {
          status: 503, headers: { ...corsResponseHeaders(request), "Content-Type": "application/json" },
        });
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
      try {
        const result = await joinActiv020SignedMiniAppInvitation({
          supabase, botToken, initData: body?.initData, eventId: body?.eventId,
        });
        return new Response(JSON.stringify(result.body), {
          status: result.status, headers: { ...corsResponseHeaders(request), "Content-Type": "application/json" },
        });
      } catch {
        return new Response(JSON.stringify({ error: "invite_join_failed" }), {
          status: 500, headers: { ...corsResponseHeaders(request), "Content-Type": "application/json" },
        });
      }
    }

    if (action === "preflight_cinema_telegram_route") {
      const headers = { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
      if (!exactCityPostersServiceRoleAuthorized) {
        return new Response(JSON.stringify({ error: "city_posters_service_role_required" }), { status: 403, headers });
      }
      const cityId = typeof body?.cityId === "string" ? body.cityId : null;
      const route = resolveCinemaTelegramRoute(cityId, Deno.env.get(cinemaTelegramRoutesEnvironment));
      if (!route || route.chatId !== body?.expectedChatId || route.topicId !== body?.expectedTopicId || !botToken) {
        return new Response(JSON.stringify({ error: "cinema_route_mismatch_or_missing" }), { status: 409, headers });
      }
      try {
        const ok = await checkCinemaBotMembership(route.chatId, (method, params) => telegramApi(botToken, method, params));
        return new Response(JSON.stringify({ ok }), { status: ok ? 200 : 409, headers });
      } catch {
        return new Response(JSON.stringify({ error: "cinema_telegram_preflight_unavailable" }), { status: 502, headers });
      }
    }

    if (action === "repair_cinema_telegram_caption") {
      const headers = { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
      if (!exactCityPostersServiceRoleAuthorized) {
        return new Response(JSON.stringify({ error: "city_posters_service_role_required" }), { status: 403, headers });
      }
      if (!supabaseUrl || !serviceRoleKey || !botToken) {
        return new Response(JSON.stringify({ error: "cinema_caption_repair_unavailable" }), { status: 503, headers });
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
      const result = await repairCinemaTelegramCaption({
        supabase, telegramApi: (method, payload) => telegramApi(botToken, method, payload),
        input: body, serviceRoleAuthorized: exactCityPostersServiceRoleAuthorized,
        routeConfig: Deno.env.get(cinemaTelegramRoutesEnvironment),
      });
      return new Response(JSON.stringify(result.body), { status: result.status, headers });
    }

    if (action === "publish_city_poster_events") {
      if (!exactCityPostersServiceRoleAuthorized) {
        return new Response(JSON.stringify({ error: "city_posters_service_role_required" }), {
          status: 403,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const eventIds = Array.isArray(body?.eventIds)
        ? [...new Set(body.eventIds.filter((value): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)))]
        : [];
      if (!eventIds.length || eventIds.length !== body?.eventIds?.length || eventIds.length > 20 || !supabaseUrl || !serviceRoleKey || !botToken) {
        return new Response(JSON.stringify({ error: "city_posters_publish_targets_invalid" }), {
          status: 400,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
      const telegram = <T>(method: string, payload: TelegramRequestBody = {}) => telegramApi<T>(botToken, method, payload);
      const targets = await supabase.from("city_posters_events").select("id,status,published_at,metadata").in("id", eventIds);
      if (targets.error) throw targets.error;
      const targetById = new Map((targets.data || []).map((event) => [String(event.id), event]));
      if ((targets.data || []).some((event) => event.metadata?.cpbot_transport_v1 || event.metadata?.cpbot_approval_pending_v1 === true)) {
        return new Response(JSON.stringify({ error: "cpbot_sealed_event_requires_channel_dispatch" }), {
          status: 409, headers: { ...corsResponseHeaders(request), "Content-Type": "application/json" },
        });
      }
      if (targetById.size !== eventIds.length || eventIds.some((eventId) => !["ready", "published"].includes(String(targetById.get(eventId)?.status || "")))) {
        return new Response(JSON.stringify({ error: "city_posters_publish_targets_not_ready" }), {
          status: 409,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const results: Array<{ eventId: string; result: Awaited<ReturnType<typeof publishCityPosterEvent>> }> = [];
      try {
        const readyEventIds = eventIds.filter((eventId) => targetById.get(eventId)?.status === "ready");
        if (readyEventIds.length) {
          const promotion = await supabase.from("city_posters_events")
            .update({ status: "published", published_at: new Date().toISOString() })
            .in("id", readyEventIds)
            .eq("status", "ready")
            .select("id");
          if (promotion.error) throw promotion.error;
          const promotedIds = new Set((promotion.data || []).map((event) => String(event.id)));
          if (promotedIds.size !== readyEventIds.length || readyEventIds.some((eventId) => !promotedIds.has(eventId))) {
            throw new Error("city_poster_publish_state_changed");
          }
        }
        for (const eventId of eventIds) {
          const result = await publishCityPosterEvent({ supabase, telegramApi: telegram, eventId, language: body?.language });
          if (!result.published) throw new Error(`city_poster_publish_skipped:${"skipped" in result ? result.skipped : "unknown"}`);
          results.push({ eventId, result });
        }
      } catch (error) {
        for (const completed of [...results].reverse()) {
          if (completed.result.published && !("reused" in completed.result && completed.result.reused)) {
            try {
              await rollbackCityPosterPublication({
                supabase,
                telegramApi: telegram,
                eventId: completed.eventId,
                chatId: completed.result.chatId,
                messageId: completed.result.messageId,
              });
            } catch (rollbackError) {
              console.error("city_poster_publish_message_rollback_failed", completed.eventId, rollbackError instanceof Error ? rollbackError.message : "unknown");
            }
          }
        }
        // GO IRL publication is the source state. Telegram is downstream: a Telegram
        // failure must never hide an already-published City Posters event again.
        console.error("city_posters_exact_publish_failed", error instanceof Error ? boundedProxyDiagnosticText(error.message) : "unknown");
        return new Response(JSON.stringify({
          error: "city_posters_exact_publish_failed",
          detail: error instanceof Error ? boundedProxyDiagnosticText(error.message) : "unknown",
        }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      return new Response(JSON.stringify({ ok: true, cityPosterPublications: results }), {
        status: 200,
        headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (action === "rollback_city_poster_event") {
      if (!exactCityPostersServiceRoleAuthorized) {
        return new Response(JSON.stringify({ error: "city_posters_service_role_required" }), {
          status: 403,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const eventId = typeof body?.eventId === "string" ? body.eventId : "";
      const messageId = Number(body?.messageId);
      if (!eventId || !Number.isSafeInteger(messageId) || messageId <= 0 || !supabaseUrl || !serviceRoleKey || !botToken) {
        return new Response(JSON.stringify({ error: "city_posters_rollback_invalid" }), {
          status: 400,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
      const publication = await supabase.from("city_posters_telegram_publications")
        .select("telegram_chat_id,telegram_message_id,deleted_at")
        .eq("event_id", eventId)
        .eq("telegram_message_id", messageId)
        .maybeSingle();
      if (publication.error) throw publication.error;
      if (!publication.data || publication.data.deleted_at) {
        return new Response(JSON.stringify({ error: "city_posters_rollback_identity_not_active" }), {
          status: 409,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const telegram = <T>(method: string, payload: TelegramRequestBody = {}) => telegramApi<T>(botToken, method, payload);
      await rollbackCityPosterPublication({
        supabase,
        telegramApi: telegram,
        eventId,
        chatId: Number(publication.data.telegram_chat_id),
        messageId,
      });
      return new Response(JSON.stringify({ ok: true, rolledBack: true, eventId, messageId }), {
        status: 200,
        headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (action === "publish_city_poster_event") {
      const jwtSecret = Deno.env.get("SUPABASE_JWT_SECRET") || "";
      if (!(await verifyCityPostersPublisher(authorization, jwtSecret))) {
        return new Response(JSON.stringify({ error: "city_posters_publisher_required" }), {
          status: 403,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const eventId = typeof body?.eventId === "string" ? body.eventId : "";
      if (!eventId || !supabaseUrl || !serviceRoleKey || !botToken) {
        return new Response(JSON.stringify({ error: "city_posters_publish_invalid" }), {
          status: 400,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
      const telegram = <T>(method: string, payload: TelegramRequestBody = {}) => telegramApi<T>(botToken, method, payload);
      const result = await publishCityPosterEvent({ supabase, telegramApi: telegram, eventId, language: body?.language });
      return new Response(JSON.stringify({ ok: true, cityPosterPublication: result }), {
        status: 200,
        headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (activityId && action === "publish_city_activity") {
      try {
        const response = await callCityPublication(trustedAuthorization, {
          action: "publish",
          activityId,
          language: body?.language,
        });
        if (!response.ok) {
          const responseBody = boundedProxyDiagnosticText(await response.clone().text());
          await writeCityPublicationProxyFailureAudit({
            supabaseUrl,
            serviceRoleKey,
            activityId,
            metadata: {
              kind: "http_response",
              status: response.status,
              response_body: responseBody,
            },
          });
        }
        return jsonProxyResponse(response, request);
      } catch (error) {
        const responseDetail = error instanceof Error ? error.message.slice(0, 500) : "unknown";
        const auditDetail = boundedProxyDiagnosticText(responseDetail) || "unknown";
        await writeCityPublicationProxyFailureAudit({
          supabaseUrl,
          serviceRoleKey,
          activityId,
          metadata: {
            kind: "network_exception",
            detail: auditDetail,
          },
        });
        return new Response(JSON.stringify({ error: "city_activity_publish_unavailable", detail: responseDetail }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (activityId && action === "delete_city_activity_publication") {
      try {
        const response = await callCityPublication(authorization, {
          action: "delete_activity_publication",
          activityId,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "city_activity_publication_delete_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (activityId && action === "unpin_city_activity") {
      try {
        const response = await callCityPublication(authorization, {
          action: "unpin_activity",
          activityId,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "city_activity_unpin_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (activityId && action === "sync_joined_telegram_access") {
      try {
        const response = await callCityPublication(authorization, {
          action: "sync_joined_member",
          activityId,
          memberUserKey: body?.memberUserKey,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "telegram_access_sync_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (action === "confirm_prepared_activity_invite") {
      try {
        const response = await callCityPublication(authorization, {
          action: "confirm_prepared_activity_invite",
          draftId: body?.draftId,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "activity_invite_publication_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (action === "prepare_activity_invite") {
      try {
        const response = await callCityPublication(authorization, {
          action: "prepare_activity_invite",
          draftId: body?.draftId,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "activity_invite_preparation_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (action === "list_activity_invite_candidates") {
      try {
        const response = await callCityPublication(authorization, {
          action: "list_activity_invite_candidates",
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "activity_invite_candidates_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (activityId && action === "invite_activity_members") {
      try {
        const response = await callCityPublication(authorization, {
          action: "invite_activity_members",
          activityId,
          memberUserKeys: body?.memberUserKeys,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "activity_invites_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }

    if (activityId && action === "create_city_topic") {
      try {
        const response = await callCityPublication(authorization, {
          action: "create_city_topic",
          activityId,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "city_topic_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }
  }


  if (request.method === "POST") {
    const body = await readJsonBody(request);
    if (body?.action === "maintain_city_activity_pins") {
      try {
        const response = await callCityPublication(`Bearer ${serviceRoleKey}`, {
          action: "unpin_due",
          limit: body.limit,
        });
        return jsonProxyResponse(response, request);
      } catch {
        return new Response(JSON.stringify({ error: "city_pin_maintenance_unavailable" }), {
          status: 502,
          headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" },
        });
      }
    }
  }

  if (!supabaseUrl || !serviceRoleKey || !botToken || !webhookSecret) {
    return legacyHandler!(request);
  }

  const webhookAuthorized = safeEqual(request.headers.get("x-telegram-bot-api-secret-token"), webhookSecret);
  if (webhookAuthorized && request.method === "POST") {
    const clone = request.clone();
    let callbackStage = "parse_update";
    try {
      const update = await clone.json() as { callback_query?: unknown; chosen_inline_result?: unknown; message?: unknown };
      if (update.chosen_inline_result && typeof update.chosen_inline_result === "object") {
        const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const result = await handleActiv020ChosenInlineResult(db, update.chosen_inline_result as never);
        if (result.handled) {
          return new Response(JSON.stringify({ ok: true, activ020: result }), {
            status: 200, headers: { "Content-Type": "application/json" },
          });
        }
      }
      if (update.message) {
        callbackStage = "reminder_start";
        const reminderStart = await handleReminderStart({
          supabase: createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } }),
          telegramApi: <T>(method: string, body: Record<string, unknown> = {}) => telegramApi<T>(botToken, method, body),
          message: update.message as never,
        });
        if (reminderStart.handled) return new Response(JSON.stringify({ ok: true, reminderStart }), {
          status: 200, headers: { "Content-Type": "application/json" },
        });
      }
      if (update.callback_query) {
        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const telegram = <T>(method: string, body: Record<string, unknown> = {}) =>
          telegramApi<T>(botToken, method, body);

        const reminderStop = await handleReminderStopCallback({
          supabase, telegramApi: telegram, callbackQuery: update.callback_query as never,
        });
        if (reminderStop.handled) return new Response(JSON.stringify({ ok: true, reminderStop }), {
          status: 200, headers: { "Content-Type": "application/json" },
        });

        const master001Decision = await handleMaster001TelegramDecision({
          supabase, telegramApi: telegram, callbackQuery: update.callback_query as never,
        });
        if (master001Decision.handled) return new Response(JSON.stringify({ok:true, master001Decision}), {
          status:200, headers:{"Content-Type":"application/json"},
        });

        const activ020Repeat = await handleActiv020RecurringApprovalCallback({
          supabase, telegramApi: telegram, callbackQuery: update.callback_query as never,
        });
        if (activ020Repeat.handled) return new Response(JSON.stringify({
          ok: true, activ020Repeat,
        }), { status: 200, headers: { "Content-Type": "application/json" } });

        const cityPosterPlanResult = await handleCityPostersPlanCallback({ supabase, telegramApi: telegram, callbackQuery: update.callback_query as never });
        if (cityPosterPlanResult.handled) {
          return new Response(JSON.stringify({ ok: true, cityPosterPlan: cityPosterPlanResult }), { status: 200, headers: { "Content-Type": "application/json" } });
        }

        callbackStage = "communication_verification";
        const communicationVerificationResult = await handleCommunicationVerificationCallback({
          supabase,
          telegramApi: telegram,
          callbackQuery: update.callback_query as never,
        });
        if (communicationVerificationResult.handled) {
          console.info("[telegram-consent] callback_result", {
            outcome: "verified" in communicationVerificationResult ? "verified"
              : "alreadyVerified" in communicationVerificationResult ? "already_verified"
              : "rejected" in communicationVerificationResult ? communicationVerificationResult.rejected : "handled",
          });
          return new Response(JSON.stringify({ ok: true, communicationVerification: communicationVerificationResult }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        const postEventResult = await handlePostEventCallback({
          supabase,
          telegramApi: telegram,
          callbackQuery: update.callback_query as never,
        });
        if (postEventResult.handled) {
          return new Response(JSON.stringify({ ok: true, postEvent: postEventResult }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        const repeatResult = await handleRepeatPublicationCallback({
          supabase,
          telegramApi: telegram,
          callbackQuery: update.callback_query as never,
          publishPublicActivity: async (activity) => {
            const response = await callCityPublication(`Bearer ${serviceRoleKey}`, {
              action: "publish",
              activityId: activity.id,
              language: "cs",
            });
            if (!response.ok) throw new Error("repeat_city_activity_publish_failed");
          },
        });
        if (repeatResult.handled) {
          return new Response(JSON.stringify({ ok: true, repeat: repeatResult }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
      }
    } catch {
      console.warn("[telegram-consent] callback_fallback", { stage: callbackStage });
      // Non-POSTEVENT/non-repeat Telegram updates are handled by the unchanged legacy webhook.
    }
  }

  const secretKeys = readSupabaseSecretKeys();
  const authorization = request.headers.get("authorization") || "";
  const bearerToken = authorization.match(/^Bearer\\s+(.+)$/i)?.[1]?.trim() || null;
  const apiKeyToken = request.headers.get("apikey");
  const serviceRoleAuthorized = safeEqual(
    authorization,
    `Bearer ${serviceRoleKey}`,
  )
    || secretKeys.some((key) => safeEqual(apiKeyToken, key))
    || await verifySupabaseServiceRoleCredential(apiKeyToken, supabaseUrl)
    || await verifySupabaseServiceRoleCredential(bearerToken, supabaseUrl);
  if (serviceRoleAuthorized && request.method === "POST") {
    const clone = request.clone();
    try {
      const body = await clone.json() as { action?: string; limit?: number; dry_run?: boolean; userKeys?: unknown };
      if (body.action === "maintain_city_poster_publications") {
        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const telegram = <T>(method: string, payload: TelegramRequestBody = {}) => telegramApi<T>(botToken, method, payload);
        const publishResult = body.dry_run === true
          ? { checked: 0, published: 0, reused: 0, skipped: 0, failed: 0, dryRun: true }
          : await publishDueCityPosterEvents({ supabase, telegramApi: telegram, limit: Number.isInteger(body.limit) ? Math.max(1, Math.min(Number(body.limit), 200)) : 50 });
        const expiryResult = await maintainExpiredCityPosterPublications({ supabase, telegramApi: telegram, limit: Number.isInteger(body.limit) ? Math.max(1, Math.min(Number(body.limit), 200)) : 100, dryRun: body.dry_run === true });
        return new Response(JSON.stringify({ ok: true, cityPosterMaintenance: { publish: publishResult, expiry: expiryResult } }), { status: 200, headers: { ...corsResponseHeaders(request), "Content-Type": "application/json; charset=utf-8" } });
      }
      if (body.action === "set_bot_descriptions") {
        const result = await setBotDescriptions(
          <T>(method: string, payload: TelegramRequestBody = {}) => telegramApi<T>(botToken, method, payload),
          body.dry_run === true,
        );
        return new Response(JSON.stringify({ ok: true, ...result }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (body.action === "repair_telegram_webhook") {
        const webhookUrl = `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/telegramEventSupergroup`;
        const currentWebhookInfo = await telegramApi<{
          url?: string;
          pending_update_count?: number;
          allowed_updates?: string[];
        }>(botToken, "getWebhookInfo");
        const currentAllowedUpdates = Array.isArray(currentWebhookInfo.allowed_updates)
          ? currentWebhookInfo.allowed_updates
          : [];
        const allowedUpdates = currentAllowedUpdates.length > 0 && !currentAllowedUpdates.includes("callback_query")
          ? [...currentAllowedUpdates, "callback_query"]
          : currentAllowedUpdates;

        await telegramApi<boolean>(botToken, "setWebhook", {
          url: webhookUrl,
          secret_token: webhookSecret,
          drop_pending_updates: false,
          ...(allowedUpdates.length > 0 ? { allowed_updates: allowedUpdates } : {}),
        });

        const webhookInfo = await telegramApi<{
          url?: string;
          pending_update_count?: number;
          allowed_updates?: string[];
        }>(botToken, "getWebhookInfo");
        return new Response(JSON.stringify({
          ok: true,
          changedUrl: currentWebhookInfo.url !== webhookUrl,
          webhook: {
            url: webhookInfo.url || "",
            pending_update_count: Number(webhookInfo.pending_update_count || 0),
            allowed_updates: Array.isArray(webhookInfo.allowed_updates) ? webhookInfo.allowed_updates : [],
          },
        }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (body.action === "send_communication_verification_requests") {
        if (!Array.isArray(body.userKeys)
          || body.userKeys.length < 1
          || body.userKeys.length > 20
          || body.userKeys.some((value) => typeof value !== "string" || !value.startsWith("telegram:"))) {
          return new Response(JSON.stringify({ error: "invalid_communication_verification_targets" }), {
            status: 400,
            headers: { "Content-Type": "application/json" },
          });
        }
        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const result = await sendCommunicationVerificationRequests({
          supabase,
          telegramApi: <T>(method: string, payload: Record<string, unknown> = {}) => telegramApi<T>(botToken, method, payload),
          userKeys: [...new Set(body.userKeys as string[])],
        });
        return new Response(JSON.stringify({ ok: true, ...result }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (body.action === "send_repeat_publication_prompts") {
        const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const telegram = <T>(method: string, payload: Record<string, unknown> = {}) => telegramApi<T>(botToken, method, payload);
        const limit = Number.isInteger(body.limit) ? Math.max(1, Math.min(Number(body.limit), 200)) : 50;
        const recurringInvites = await materializeDueRecurringInviteActivities({
          supabase,
          telegramApi: telegram,
          limit,
        });
        const result = await sendDueRepeatPublicationPrompts({
          supabase,
          telegramApi: telegram,
          limit,
        });
        return new Response(JSON.stringify({ ok: true, ...result, recurringInvites }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    } catch {
      return new Response(JSON.stringify({ error: "invalid_worker_request" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  return legacyHandler!(request);
});
