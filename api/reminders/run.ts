import { createClient } from "@supabase/supabase-js";
import type { PostgrestError } from "@supabase/supabase-js";
import { readEnv, requireEnv } from "../_shared/env.js";
import { assertPreviewExternalActionAllowed } from "../_shared/preview-external-action-guard.js";
import { createVercelHandler } from "../_shared/vercel-handler.js";
import { isReminderWorkerAuthorized } from "../_shared/worker-authorization.js";
import { runGroupEventReminders } from "../_shared/group-event-reminders.js";
import { ensureBotStartDescription } from "../_shared/bot-start-description.js";
import { handleCityPostersMaintenance } from "../_shared/city-posters-maintenance.js";
import { SupabaseReminderRepository } from "../../src/reminders/supabase-repository.js";
import {
  MetaReminderDispatcher,
  RoutedReminderDispatcher,
} from "../../src/reminders/meta-dispatcher.js";
import { TelegramReminderDispatcher } from "../../src/reminders/telegram-dispatcher.js";
import { runReminderWorker } from "../../src/reminders/worker.js";
import type { ReminderChannel } from "../../src/reminderPreferences.js";
import { EventNotificationDispatcher } from "../../src/notifications/dispatcher.js";
import { EventNotificationRepository } from "../../src/notifications/repository.js";
import { runEventNotificationWorker } from "../../src/notifications/worker.js";
import {
  messagingWorkerStageFailureCode,
  runMessagingWorkerStages,
} from "../../src/messagingWorkerStages.js";
import {
  buildMessagingHealthAlert,
  buildOperatorIssueAlerts,
  sendClaimedTelegramAlert,
  type MessagingHealthSnapshot,
  type OperatorIssues,
} from "../../src/monitoring/operator-alert.js";

const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  },
});

const publicOrigin = () => {
  const appOrigin = readEnv("GO_IRL_PUBLIC_ORIGIN");
  if (appOrigin) return appOrigin.replace(/\/+$/, "");
  const host = readEnv("VERCEL_PROJECT_PRODUCTION_URL") || readEnv("VERCEL_URL");
  return host ? `https://${host.replace(/^https?:\/\//, "")}` : "https://go-irl-1-0.vercel.app";
};

const supportedProviders: ReminderChannel[] = ["telegram", "whatsapp", "instagram", "messenger"];
const reminderStatuses = ["scheduled", "sending", "sent", "failed", "cancelled"] as const;
const enabledProviders = (): ReminderChannel[] => {
  const configured = readEnv("REMINDER_ENABLED_PROVIDERS") || "telegram";
  const selected = configured
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is ReminderChannel =>
      supportedProviders.includes(value as ReminderChannel));
  return [...new Set<ReminderChannel>(selected.length ? selected : ["telegram"])];
};

async function reminderHealth(): Promise<MessagingHealthSnapshot> {
  const client = createClient(
    requireEnv("SUPABASE_URL"),
    requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const reminderCounts = await Promise.all(reminderStatuses.map(async (status) => {
    const { count, error } = await client
      .from("event_reminders")
      .select("id", { count: "exact", head: true })
      .eq("status", status);
    if (error) throw new Error(`reminder_health_count_failed:${error.code || status}`);
    return [status, count || 0] as const;
  }));
  const notificationCounts = await Promise.all(reminderStatuses.map(async (status) => {
    const { count, error } = await client
      .from("event_notifications")
      .select("id", { count: "exact", head: true })
      .eq("status", status);
    if (error) throw new Error(`notification_health_count_failed:${error.code || status}`);
    return [status, count || 0] as const;
  }));
  const now = new Date();
  // Late means the worker could still deliver it. Recipients the bot may not
  // write to and messages without attempts left stay in the table for good.
  const isDue = `next_attempt_at.is.null,next_attempt_at.lte."${now.toISOString()}"`;
  const hasAttempts = "status.eq.scheduled,next_attempt_at.not.is.null";
  const isReachable = "routing_outcome.is.null,routing_outcome.not.in.(needs_attention,no_route)";
  const { data: overdue, error: overdueError } = await client
    .from("event_reminders")
    .select("scheduled_for,next_attempt_at")
    .in("status", ["scheduled", "failed"])
    .lte("scheduled_for", now.toISOString())
    .or(isDue)
    .or(hasAttempts)
    .or(isReachable)
    .order("scheduled_for", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (overdueError) {
    throw new Error(`reminder_health_overdue_failed:${overdueError.code || "unknown"}`);
  }
  const { data: overdueNotification, error: notificationOverdueError } = await client
    .from("event_notifications")
    .select("created_at,next_attempt_at")
    .in("status", ["scheduled", "failed"])
    .or(isDue)
    .or(hasAttempts)
    .or(isReachable)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (notificationOverdueError) {
    throw new Error(`notification_health_overdue_failed:${notificationOverdueError.code || "unknown"}`);
  }
  const dueCandidates = [
    overdue ? String(overdue.next_attempt_at || overdue.scheduled_for) : null,
    overdueNotification
      ? String(overdueNotification.next_attempt_at || overdueNotification.created_at)
      : null,
  ].filter((value): value is string => Boolean(value));
  const oldestDueAt = dueCandidates.sort()[0] || null;
  const oldestDueAgeSeconds = oldestDueAt
    ? Math.max(0, Math.floor((now.getTime() - new Date(oldestDueAt).getTime()) / 1000))
    : 0;
  return {
    ok: readEnv("REMINDER_WORKER_ENABLED") === "true" && oldestDueAgeSeconds < 300,
    workerEnabled: readEnv("REMINDER_WORKER_ENABLED") === "true",
    providers: enabledProviders(),
    reminders: Object.fromEntries(reminderCounts),
    notifications: Object.fromEntries(notificationCounts),
    oldestDueAgeSeconds,
    checkedAt: now.toISOString(),
  };
}

const ownerTelegramChatId = "509799028";
const issueAlertCooldownSeconds = 6 * 60 * 60;

type OperatorAlertClient = {
  rpc: (
    functionName: "go_irl_claim_messaging_operator_alert",
    args: { p_alert_key: string; p_cooldown_seconds: number },
  ) => PromiseLike<{ data: boolean | null; error: PostgrestError | null }>;
};

async function maybeAlertOperator(
  client: OperatorAlertClient,
  alertKey: string,
  message: string | null,
  cooldownSeconds?: number,
) {
  // The variable was never set, so no alert was ever sent. The fallback is the
  // owner account that already approves social posts.
  const chatId = readEnv("REMINDER_ALERT_TELEGRAM_CHAT_ID") || ownerTelegramChatId;
  if (!message) return;
  try {
    const result = await sendClaimedTelegramAlert(alertKey, message, {
      botToken: requireEnv("TELEGRAM_BOT_TOKEN"),
      chatId,
      cooldownSeconds,
      claim: async (key, claimSeconds) => {
        const { data, error } = await client.rpc(
          "go_irl_claim_messaging_operator_alert",
          { p_alert_key: key, p_cooldown_seconds: claimSeconds },
        );
        if (error) throw new Error(`operator_alert_claim_failed:${error.code || "unknown"}`);
        return data === true;
      },
    });
    console.warn("messaging_operator_alert", { alertKey, ...result });
  } catch (error) {
    console.error("messaging_operator_alert_failed", {
      alertKey,
      code: error instanceof Error ? error.message.slice(0, 100) : "unknown",
    });
  }
}

export async function handleReminderRun(request: Request) {
  // SOCIAL022 delivery: keep the exact Meta expiry contract behind the existing worker function.
  const url = new URL(request.url);
  if (url.pathname === "/api/meta/expiry-run" || url.searchParams.get("mode") === "meta-expiry-run-v1") {
    const { handleMetaExpiryRun } = await import("../_shared/meta-expiry-run.js");
    return handleMetaExpiryRun(request);
  }
  if (process.env.VERCEL_ENV === "preview") {
    try { assertPreviewExternalActionAllowed("reminder_worker"); }
    catch { return json(503, { error: "preview_reminder_disabled" }); }
  }
  const mode = new URL(request.url).searchParams.get("mode");
  // VPS core lane never executes Meta/Stories side effects.
  const vpsCoreOnly = mode === "vps-reminder-only";
  if (mode === "master001-crm-handoff") {
    const {handleMaster001CrmHandoffWorker}=await import("../_shared/master001-crm-handoff-worker.js");
    return handleMaster001CrmHandoffWorker(request);
  }
  // SOCIAL021: notification-only lane. Never fall through to reminders, Meta or Stories.
  if (mode === "promotion-consent-notify") {
    if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });
    if (readEnv("REMINDER_WORKER_ENABLED") !== "true") return json(503, { error: "reminder_worker_disabled" });
    if (request.method !== "HEAD" && request.method !== "POST") return new Response(null, {status:405,headers:{Allow:"HEAD, POST"}});
    try {
      const url=requireEnv("SUPABASE_URL"), key=requireEnv("SUPABASE_SERVICE_ROLE_KEY");
      const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
      const control=await db.rpc("int009_social021_fast_enabled");
      if(control.error || typeof control.data !== "boolean") return json(503,{error:"promotion_notify_unavailable"});
      if(request.method==="HEAD")return new Response(null,{status:204,headers:{"X-Go-Irl-Promotion-Notify-Version":"1","X-Go-Irl-Promotion-Notify-Enabled":String(control.data),"Cache-Control":"no-store"}});
      if(!control.data)return json(503,{error:"promotion_notify_disabled"});
      const raw=await request.text();if(raw.length>32)return json(400,{error:"promotion_notify_invalid_input"});
      let body:unknown;try{body=JSON.parse(raw)}catch{return json(400,{error:"promotion_notify_invalid_input"})}
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length!==0)return json(400,{error:"promotion_notify_invalid_input"});
      const repository=new EventNotificationRepository(url,key,"https://go-irl.fun",["telegram"],true);
      const dispatcher=new EventNotificationDispatcher({telegramBotToken:requireEnv("TELEGRAM_BOT_TOKEN"),graphVersion:readEnv("META_GRAPH_VERSION")||"v23.0"});
      return json(200,await runEventNotificationWorker(repository,dispatcher,20));
    } catch {return json(503,{error:"promotion_notify_failed"});}
  }
  if (mode === "master-telegram-publish-v1") {
    if (!isReminderWorkerAuthorized(request)) return json(401,{error:"unauthorized"});
    if (request.method!=="POST") return json(405,{error:"method_not_allowed"});
    if (readEnv("MASTER_TELEGRAM_ENABLED")!=="true") return json(503,{error:"master_telegram_disabled"});
    try {
      const body=await request.json() as {id?:string};
      if(!body||Object.keys(body).length!==1||typeof body.id!=="string")return json(400,{error:"master_telegram_input"});
      const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
      const botId=Number(requireEnv("MASTER_TELEGRAM_EXPECTED_BOT_ID"));
      const {publishMasterTelegram,sendMasterTelegramOnce}=await import("../_shared/master-telegram-worker.js");
      return json(200,await publishMasterTelegram(db,body.id,botId,(row,bytes,url)=>sendMasterTelegramOnce(requireEnv("TELEGRAM_BOT_TOKEN"),botId,row,bytes,url)));
    } catch {return json(409,{error:"master_telegram_held"});}
  }
  if (mode === "city-posters-maintenance") return handleCityPostersMaintenance(request);
  if (mode === "meta-master-prepared-preview" || mode === "meta-master-prepared-stage") {
    // Authenticated exact feed admission; stage writes only a verified private JPEG. Unknown or invalid
    // inputs never fall through to the reminder or public Meta workers.
    if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });
    if (readEnv("SOCIAL018_COMPACT_ENABLED") === "true") return json(503,{error:"legacy_prepared_master_disabled"});
    if (readEnv("VERCEL_ENV") !== "production" || readEnv("META_PILOT_EXPIRY_ENABLED") !== "true")
      return json(503, {error:"meta_prepared_master_disabled"});
    if (request.method === "HEAD") return new Response(null,{status:204,headers:{
      "X-Go-Irl-Prepared-Master-Version":"1","Cache-Control":"no-store"}});
    if (request.method !== "POST") return new Response(null,{status:405,headers:{Allow:"HEAD, POST"}});
    try {
      const raw=await request.text();
      const stage=mode==="meta-master-prepared-stage";
      if(raw.length>(stage?2_680_000:4096)) return json(400,{error:"meta_prepared_master_invalid_input"});
      const {parsePreparedMasterRequest,parsePreparedMasterStage,productionPreparedMasterPreflight}=await import("../_shared/meta-prepared-master.js");
      let parsed:unknown; try{parsed=JSON.parse(raw)}catch{return json(400,{error:"meta_prepared_master_invalid_input"});}
      const staged=stage?parsePreparedMasterStage(parsed):null;
      const input=stage?staged?.request:parsePreparedMasterRequest(parsed);
      if(!input) return json(400,{error:"meta_prepared_master_invalid_input"});
      const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
      return json(200,await productionPreparedMasterPreflight(db,input,staged?.jpeg));
    } catch {return json(409,{error:"meta_prepared_master_preflight_blocked"});}
  }
  if (mode === "meta-social-legacy-shared-slot") {
    if (!isReminderWorkerAuthorized(request)) return json(401,{error:"unauthorized"});
    if (readEnv("VERCEL_ENV") !== "production" || readEnv("META_PILOT_EXPIRY_ENABLED") !== "true" || readEnv("SOCIAL018_COMPACT_ENABLED") !== "true") return json(503,{error:"shared_gate_disabled"});
    try {
      const {compactControl}=await import("../_shared/meta-prepared-compact.js");
      const {assertSharedGateInstalled,productionLegacySharedSlot}=await import("../_shared/meta-social-shared-slot.js");
      const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
      const c=await compactControl(db);if(!c.enabled)return json(503,{error:"shared_gate_disabled"});
      await assertSharedGateInstalled(db);
      if(request.method==="HEAD")return new Response(null,{status:204,headers:{"X-Go-Irl-Shared-Gate-Version":"1","Cache-Control":"no-store"}});
      if(request.method!=="POST")return new Response(null,{status:405,headers:{Allow:"HEAD, POST"}});
      const raw=await request.text();if(raw.length>1024)return json(400,{error:"shared_invalid_input"});
      let body:unknown;try{body=JSON.parse(raw)}catch{return json(400,{error:"shared_invalid_input"});}
      return json(200,await productionLegacySharedSlot(db,body));
    } catch {return json(409,{error:"shared_slot_blocked"});}
  }
  // SOCIAL022: scoped existing reminder transport; never fall through to broad reminders.
  if (mode === "meta-master-auto-intake" || mode === "meta-master-auto-review" || mode === "meta-master-auto-advance" || mode === "meta-master-auto-release" || mode === "meta-master-auto-reject" || mode === "meta-master-auto-receipt") {
    if (!isReminderWorkerAuthorized(request)) return json(401,{error:"unauthorized"});
    if (readEnv("VERCEL_ENV")!=="production"||readEnv("SOCIAL018_COMPACT_ENABLED")!=="true"||readEnv("META_PILOT_EXPIRY_ENABLED")!=="true")return json(503,{error:"social022_disabled"});
    try {
      const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
      const flag=await db.rpc("int009_social022_enabled");if(flag.error||typeof flag.data!=="boolean")return json(503,{error:"social022_unavailable"});
      if(request.method==="HEAD")return new Response(null,{status:204,headers:{"X-Go-Irl-Social022-Version":"1","X-Go-Irl-Social022-Enabled":String(flag.data),"Cache-Control":"no-store"}});
      if(request.method!=="POST")return new Response(null,{status:405,headers:{Allow:"HEAD, POST"}});
      if(!flag.data)return json(503,{error:"social022_disabled"});
      const raw=await request.text();if(raw.length>8192)return json(400,{error:"social022_invalid_input"});
      const body=JSON.parse(raw) as unknown;
      const {productionAutoIntake,productionAutoReview,productionAutoAdvance,productionAutoRelease,productionAutoReject,productionAutoReceipt}=await import("../_shared/social022-auto-master.js");
      if(mode==="meta-master-auto-intake"){
       if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length)return json(400,{error:"social022_invalid_input"});
       return json(200,await productionAutoIntake(db,requireEnv("REMINDER_WORKER_SECRET")));
      }
      return json(200,await (mode==="meta-master-auto-review"?productionAutoReview(db,body):mode==="meta-master-auto-advance"?productionAutoAdvance(db,body):mode==="meta-master-auto-reject"?productionAutoReject(db,body):mode==="meta-master-auto-receipt"?productionAutoReceipt(db,body):productionAutoRelease(db,body)));
    }catch{return json(409,{error:"social022_blocked"});}
  }
  if (mode === "meta-master-compact-preview" || mode === "meta-master-prepared-advance" || mode === "meta-master-compact-release") {
    if (!isReminderWorkerAuthorized(request)) return json(401,{error:"unauthorized"});
    if (readEnv("VERCEL_ENV") !== "production" || readEnv("META_PILOT_EXPIRY_ENABLED") !== "true" || readEnv("SOCIAL018_COMPACT_ENABLED") !== "true") return json(503,{error:"compact_disabled"});
    try {
      const {compactControl,productionCompactPreview,productionCompactAdvance,productionCompactRelease}=await import("../_shared/meta-prepared-compact.js");
      const db=createClient(requireEnv("SUPABASE_URL"),requireEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
      const c=await compactControl(db);if(!c.enabled)return json(503,{error:"compact_disabled"});
      const {assertSharedGateInstalled}=await import("../_shared/meta-social-shared-slot.js");await assertSharedGateInstalled(db);
      if(request.method==="HEAD"){
        const auto=await db.rpc("int009_social022_enabled");
        return new Response(null,{status:204,headers:{"X-Go-Irl-Compact-Preview-Version":"2","X-Go-Irl-Compact-Feed-Version":"2","X-Go-Irl-Shared-Gate-Version":"1",...(!auto.error&&auto.data===true?{"X-Go-Irl-Social022-Version":"1"}:{}),"Cache-Control":"no-store"}});
      }
      if(request.method!=="POST")return new Response(null,{status:405,headers:{Allow:"HEAD, POST"}});
      const raw=await request.text();if(raw.length>(mode==="meta-master-compact-preview"?2680000:8192))return json(400,{error:"compact_invalid_input"});
      let body:unknown;try{body=JSON.parse(raw)}catch{return json(400,{error:"compact_invalid_input"});}
      return json(200,await (mode==="meta-master-compact-preview"?productionCompactPreview(db,body):mode==="meta-master-compact-release"?productionCompactRelease(db,body):productionCompactAdvance(db,body)));
    } catch {return json(409,{error:"compact_blocked"});}
  }
  if (mode === "meta-maintenance-only") {
    if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });
    if (readEnv("VERCEL_ENV") !== "production" || readEnv("META_PILOT_EXPIRY_ENABLED") !== "true") {
      return json(503, { error: "meta_maintenance_disabled" });
    }
    if (request.method === "HEAD") return new Response(null, { status: 204, headers: {
      "X-Go-Irl-Meta-Maintenance-Version": "1", "Cache-Control": "no-store"
    } });
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "HEAD, POST" } });
    let failed = false;
    let metaPending: unknown;
    let metaSocialRelay: unknown;
    try {
      const { runProductionMetaPending } = await import("../_shared/meta-omnichannel-pending.js");
      metaPending = await runProductionMetaPending();
    } catch {
      failed = true;
      metaPending = { error: "meta_pending_failed" };
      console.warn("meta_pending_worker_failed");
    }
    try {
      const { runProductionMetaSocialRelay } = await import("../_shared/meta-social-relay.js");
      const relay = await runProductionMetaSocialRelay();
      metaSocialRelay = relay;
      if (("generic" in relay && relay.generic === "migration_pending") ||
          ("masterLaunch" in relay && relay.masterLaunch !== null &&
           typeof relay.masterLaunch === "object" && "status" in relay.masterLaunch &&
           (relay.masterLaunch.status === "deferred" || relay.masterLaunch.status === "migration_pending"))) {
        failed = true;
      }
    } catch {
      failed = true;
      metaSocialRelay = { error: "meta_social_relay_failed" };
      console.warn("meta_social_relay_worker_failed");
    }
    return json(failed ? 503 : 200, { metaPending, metaSocialRelay });
  }
  if (mode === "meta-social-relay") {
    // Do not fall through to the broad reminder/notification worker, even on
    // malformed input or provider failure. This mode can only advance an exact
    // owner-approved social revision already stored in the durable ledger.
    if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });
    if (readEnv("VERCEL_ENV") !== "production" || readEnv("META_PILOT_EXPIRY_ENABLED") !== "true") {
      return json(503, { error: "meta_social_relay_disabled" });
    }
    // A read-only capability probe ensures the n8n fast branch cannot POST
    // to an older deployment where an unknown mode would run broad reminders.
    if (request.method === "HEAD") return new Response(null, { status: 204, headers: {
      "X-Go-Irl-Meta-Relay-Version": "1", "Cache-Control": "no-store"
    } });
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "HEAD, POST" } });
    try {
      const raw = await request.text();
      if (raw.length > 512) return json(400, { error: "meta_social_relay_invalid_target" });
      const { parseFastRelayTarget, runProductionMetaSocialRelay } = await import("../_shared/meta-social-relay.js");
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch { return json(400, { error: "meta_social_relay_invalid_target" }); }
      const target = parseFastRelayTarget(parsed);
      if (!target) return json(400, { error: "meta_social_relay_invalid_target" });
      return json(200, await runProductionMetaSocialRelay(target));
    } catch (error) {
      if (error instanceof Error && error.message === "meta_relay_fast_scope_invalid") {
        return json(409, { error: "meta_social_relay_scope_invalid" });
      }
      console.warn("meta_social_relay_fast_step_failed");
      return json(503, { error: "meta_social_relay_fast_step_failed" });
    }
  }
  if (request.method !== "POST" && request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
  }
  if (!isReminderWorkerAuthorized(request)) return json(401, { error: "unauthorized" });
  if (request.method === "GET") {
    try {
      return json(200, await reminderHealth());
    } catch (error) {
      console.error("reminder_health_failed", {
        code: error instanceof Error ? error.message.slice(0, 100) : "unknown",
      });
      return json(503, { error: "reminder_health_failed" });
    }
  }
  if (readEnv("REMINDER_WORKER_ENABLED") !== "true") {
    return json(503, { error: "reminder_worker_disabled" });
  }

  try {
    const providers = enabledProviders();
    const serviceClient = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    // First drop what is no longer news, so a new permission never releases old messages.
    const stale = await serviceClient.rpc("go_irl_cancel_stale_event_messages");
    if (stale.error) console.warn("stale_event_messages_not_cancelled", { code: stale.error.code });
    const repository = new SupabaseReminderRepository({
      supabaseUrl: requireEnv("SUPABASE_URL"),
      serviceRoleKey: requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      publicOrigin: publicOrigin(),
      providers,
    });
    const telegram = new TelegramReminderDispatcher({
      botToken: requireEnv("TELEGRAM_BOT_TOKEN"),
    });
    const meta = new MetaReminderDispatcher({
      graphVersion: readEnv("META_GRAPH_VERSION") || "v23.0",
      ...(providers.includes("whatsapp") ? {
        whatsapp: {
          phoneNumberId: requireEnv("WHATSAPP_PHONE_NUMBER_ID"),
          accessToken: requireEnv("WHATSAPP_ACCESS_TOKEN"),
          templateName: readEnv("WHATSAPP_REMINDER_TEMPLATE_NAME"),
        },
      } : {}),
      ...(providers.includes("instagram") ? {
        instagram: {
          accountId: requireEnv("INSTAGRAM_ACCOUNT_ID"),
          accessToken: requireEnv("INSTAGRAM_ACCESS_TOKEN"),
          apiMode: readEnv("INSTAGRAM_API_MODE") === "instagram_login"
            ? "instagram_login" as const
            : "facebook_login" as const,
        },
      } : {}),
      ...(providers.includes("messenger") ? {
        messenger: {
          pageId: requireEnv("MESSENGER_PAGE_ID"),
          accessToken: requireEnv("MESSENGER_PAGE_ACCESS_TOKEN"),
        },
      } : {}),
    });
    const dispatcher = new RoutedReminderDispatcher(telegram, meta);
    const stages = await runMessagingWorkerStages(
      () => runReminderWorker(repository, dispatcher, { limit: 50, maxAttempts: 5 }),
      () => runEventNotificationWorker(
        new EventNotificationRepository(
          requireEnv("SUPABASE_URL"),
          requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
          publicOrigin(),
          providers,
        ),
        new EventNotificationDispatcher({
          telegramBotToken: requireEnv("TELEGRAM_BOT_TOKEN"),
          graphVersion: readEnv("META_GRAPH_VERSION") || "v23.0",
          ...(providers.includes("whatsapp") ? {
            whatsapp: {
              phoneNumberId: requireEnv("WHATSAPP_PHONE_NUMBER_ID"),
              accessToken: requireEnv("WHATSAPP_ACCESS_TOKEN"),
              templateName: readEnv("WHATSAPP_LIFECYCLE_TEMPLATE_NAME"),
            },
          } : {}),
          ...(providers.includes("instagram") ? {
            instagram: {
              accountId: requireEnv("INSTAGRAM_ACCOUNT_ID"),
              accessToken: requireEnv("INSTAGRAM_ACCESS_TOKEN"),
              apiMode: readEnv("INSTAGRAM_API_MODE") === "instagram_login"
                ? "instagram_login" as const
                : "facebook_login" as const,
            },
          } : {}),
          ...(providers.includes("messenger") ? {
            messenger: {
              pageId: requireEnv("MESSENGER_PAGE_ID"),
              accessToken: requireEnv("MESSENGER_PAGE_ACCESS_TOKEN"),
            },
          } : {}),
        }),
        50,
      ),
    );
    // Existing VPS reminder cadence; one explicitly approved master Telegram item at most.
    // Default OFF. No Meta enrollment or re-send when a claim is uncertain.
    if(vpsCoreOnly&&readEnv("MASTER_TELEGRAM_ENABLED")==="true"){
      try{
        const ready=await serviceClient.rpc("master_tg_ready");
        if(!ready.error&&typeof ready.data==="string"){
          const botId=Number(requireEnv("MASTER_TELEGRAM_EXPECTED_BOT_ID"));
          const {publishMasterTelegram,sendMasterTelegramOnce}=await import("../_shared/master-telegram-worker.js");
          await publishMasterTelegram(serviceClient,ready.data,botId,(row,bytes,url)=>sendMasterTelegramOnce(requireEnv("TELEGRAM_BOT_TOKEN"),botId,row,bytes,url));
        }
      }catch{console.warn("master_telegram_worker_held");}
    }
    let groupReminders: unknown;
    try {
      groupReminders = await runGroupEventReminders(serviceClient, requireEnv("TELEGRAM_BOT_TOKEN"));
    } catch {
      groupReminders = { error: "group_reminders_failed" };
      console.warn("group_reminders_failed");
    }
    try {
      await ensureBotStartDescription(serviceClient, requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));
    } catch (error) {
      console.warn("bot_start_description_failed", { code: error instanceof Error ? error.message.slice(0, 60) : "unknown" });
    }
    if (!stages.reminders.ok || !stages.notifications.ok) {
      throw new Error(
        messagingWorkerStageFailureCode(stages) || "messaging_worker_stage_failed",
      );
    }
    const summary = stages.reminders.value;
    const notifications = stages.notifications.value;
    console.warn("reminder_worker_completed", {
      claimed: summary.claimed,
      sent: summary.sent,
      retried: summary.retried,
      failed: summary.failed,
      cancelled: summary.cancelled,
      events: summary.events,
      notifications,
    });
    const health = await reminderHealth();
    await maybeAlertOperator(
      serviceClient,
      "messaging_delivery_health",
      buildMessagingHealthAlert(health),
      issueAlertCooldownSeconds,
    );
    const issues = await serviceClient.rpc("go_irl_operator_issues");
    if (issues.error) console.warn("operator_issues_unavailable", { code: issues.error.code });
    else for (const alert of buildOperatorIssueAlerts(issues.data as OperatorIssues)) {
      await maybeAlertOperator(serviceClient, alert.key, alert.message, issueAlertCooldownSeconds);
    }
    let metaPending:unknown={disabled:true};
    let metaSocialRelay:unknown={disabled:true};
    if (!vpsCoreOnly && readEnv("META_PILOT_EXPIRY_ENABLED")==="true") {
      try {const {runProductionMetaPending}=await import("../_shared/meta-omnichannel-pending.js");metaPending=await runProductionMetaPending();}
      catch {metaPending={error:"meta_pending_failed"};console.warn("meta_pending_worker_failed");}
      try {const {runProductionMetaSocialRelay}=await import("../_shared/meta-social-relay.js");metaSocialRelay=await runProductionMetaSocialRelay();}
      catch {metaSocialRelay={error:"meta_social_relay_failed"};console.warn("meta_social_relay_worker_failed");}

    }
    return json(200, { reminders: summary, notifications, groupReminders, ...(!vpsCoreOnly && readEnv("META_PILOT_EXPIRY_ENABLED")==="true" ? {metaPending,metaSocialRelay} : {}) });
  } catch (error) {
    const code = error instanceof Error ? error.message.slice(0, 100) : "unknown";
    console.error("reminder_worker_failed", {
      code,
    });
    const alertClient = createClient(
      requireEnv("SUPABASE_URL"),
      requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    await maybeAlertOperator(
      alertClient,
      `messaging_worker_failure:${code}`,
      `🚨 GO IRL: worker сообщений завершился ошибкой\nКод: ${code}`,
    );
    return json(503, { error: "reminder_worker_failed" });
  }
}

export default createVercelHandler(handleReminderRun);
