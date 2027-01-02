import { authorizeAdminRequest, productionAdminAuthorizationDependencies } from "../_shared/admin-authorization.js";
import { executeAdminRoleAction, productionAdminRoleActionDependencies, type AdminRoleAction } from "../_shared/admin-role-actions.js";
import { cabinetHandoffActions, handleCabinetHandoff } from "../_shared/master001-cabinet-handoff.js";
import { decideBeautyOwnerTransfer, listPendingBeautyOwnerTransfers } from "../_shared/beauty-owner-transfers.js";
import { fetchBeautyMasterRequests } from "../_shared/beauty-master-requests.js";
import { checkInstagramPublisherReadiness } from "../_shared/instagram-publisher-readiness.js";
import { publishSocialEvent, type SocialPublishLanguage, type SocialPublishTarget } from "../_shared/social-publishing.js";
import { createVercelHandler } from "../_shared/vercel-handler.js";
import { requireEnv, readEnv } from "../_shared/env.js";
import { handleOffers } from "../_shared/offers.js";

const json = (status: number, payload: unknown) => new Response(JSON.stringify(payload), {
  status,
  headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  },
});

const INSTAGRAM_READINESS_PROBE = "instagram-publisher-readiness";
const SOCIAL_PUBLISH_PROBE = "social-publish-event";
const OFFERS_PROBE = "offers";
const BEAUTY_MASTER_REQUESTS_ACTION = "list_beauty_master_requests";
const BEAUTY_OWNER_TRANSFERS_ACTION = "list_beauty_owner_transfers";
const BEAUTY_OWNER_TRANSFER_DECISION_ACTION = "decide_beauty_owner_transfer";
const REGISTERED_USER_COUNT_ACTION = "registered_user_count";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fetchRegisteredUserCount = async () => {
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(`${requireEnv("SUPABASE_URL")}/rest/v1/app_users?select=user_key&limit=1`, {
    headers: {
      apikey: serviceRoleKey,
      authorization: `Bearer ${serviceRoleKey}`,
      prefer: "count=exact",
    },
  });
  if (!response.ok) throw new Error("registered_user_count_failed");
  const contentRange = response.headers.get("content-range") || "";
  const total = Number(contentRange.split("/")[1]);
  if (!Number.isSafeInteger(total) || total < 0) throw new Error("registered_user_count_invalid");
  return total;
};

const roleActions = new Set<AdminRoleAction>([
  "create_role_invitation",
  "list_role_assignments",
  "demote_role",
  "reassign_activity_organizer",
]);

async function handleInstagramPublisherReadiness(request: Request) {
  try {
    const authorization = await authorizeAdminRequest(
      request,
      productionAdminAuthorizationDependencies(),
    );
    if ("status" in authorization) return json(authorization.status, { error: authorization.error });

    return json(200, await checkInstagramPublisherReadiness());
  } catch (error) {
    console.error("instagram_publisher_readiness_failed", {
      reason: error instanceof Error ? error.message.slice(0, 80) : "unknown",
    });
    return json(503, { error: "instagram_publisher_readiness_failed" });
  }
}

export async function handleAdminSession(request: Request) {
  const probe = new URL(request.url).searchParams.get("probe");
  if (probe === "masters-contacts") {
    try {
      const { handleBeautyContactPublication } = await import("../_shared/beauty-contact-publication.js");
      const { productionBeautyContactDependencies } = await import("../_shared/beauty-contact-production.js");
      return await handleBeautyContactPublication(request, productionBeautyContactDependencies());
    } catch {
      return json(503, { error: "contacts_unavailable" });
    }
  }
  if (probe === OFFERS_PROBE) return handleOffers(request);
  if (probe === "master-intake-v2") {
    const { handleMasterIntakeGateway } = await import("../_shared/master-intake-gateway.js");
    return handleMasterIntakeGateway(request);
  }
  if (probe === "meta-omnichannel-pilot") {
    if (request.method !== "GET" && request.method !== "POST") return json(405,{error:"method_not_allowed"});
    const auth = await authorizeAdminRequest(request, productionAdminAuthorizationDependencies());
    if ("status" in auth) return json(auth.status,{error:auth.error});
    if (auth.role !== "superadmin") return json(403,{error:"access_denied"});
    if (process.env.VERCEL_ENV !== "production") return json(403,{error:"meta_pilot_production_only"});
    try {
      const { productionMetaPilotDeps,runMetaPilot }=await import("../_shared/meta-omnichannel-pilot.js");
      const eventId=new URL(request.url).searchParams.get("eventId")||"";
      const deps=productionMetaPilotDeps(eventId);
      if(request.method==="GET") {
        const [card,records]=await Promise.all([deps.loadCard(),deps.list()]);
        let ready=false;try{await deps.preflight();ready=true;}catch{/* no credentials or provider error exposed */}
        return json(200,{card,records,ready});
      }
      const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
      if(body?.confirm!==true||typeof body.fingerprint!=="string"||!/^[a-f0-9]{64}$/.test(body.fingerprint)||!(body.mode==="feeds"||body.mode==="stories"))return json(400,{error:"meta_pilot_confirmation_required"});
      const result=await runMetaPilot(body.fingerprint,deps,body.mode==="stories");return json(result.status,result.body);
    } catch {return json(503,{error:"meta_pilot_unavailable"});}
  }
  if (probe === "instagram-city-poster-pilot") {
    if (request.method !== "GET" && request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
    }
    const auth = await authorizeAdminRequest(request, productionAdminAuthorizationDependencies());
    if ("status" in auth) return json(auth.status, { error: auth.error });
    if (auth.role !== "superadmin") return json(403, { error: "access_denied" });
    try {
      const { productionPilotDependencies, runInstagramPilot, PILOT_ACTIVITY_ID, PILOT_EVENT_ID } = await import("../_shared/instagram-city-poster-pilot.js");
      const eventId = new URL(request.url).searchParams.get("eventId") || PILOT_EVENT_ID;
      if (eventId !== PILOT_EVENT_ID && eventId !== PILOT_ACTIVITY_ID) return json(400, { error: "instagram_pilot_unknown_event" });
      const deps = productionPilotDependencies(eventId);
      if (request.method === "GET") return json(200, { card: await deps.loadCard(), record: await deps.readRecord() });
      const body = await request.json().catch(() => null) as Record<string, unknown> | null;
      if (body?.confirm !== true || typeof body.fingerprint !== "string" || !/^[a-f0-9]{64}$/.test(body.fingerprint)) {
        return json(400, { error: "instagram_pilot_confirmation_required" });
      }
      const result = await runInstagramPilot(body.fingerprint, deps);
      return json(result.status, result.body);
    } catch {
      return json(503, { error: "instagram_pilot_unavailable" });
    }
  }
  if (probe === SOCIAL_PUBLISH_PROBE) {
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    const raw = await request.json().catch(() => null) as Record<string, unknown> | null;
    const eventId = typeof raw?.eventId === "string" ? raw.eventId.trim() : "";
    const language: SocialPublishLanguage = raw?.language === "ru" || raw?.language === "uk" || raw?.language === "cs" || raw?.language === "en" ? raw.language : "cs";
    const targets = Array.isArray(raw?.targets) ? [...new Set(raw.targets.filter((item): item is SocialPublishTarget => item === "facebook" || item === "instagram"))] : ["facebook", "instagram"] as SocialPublishTarget[];
    if (!uuid.test(eventId) || !targets.length) return json(400, { error: "invalid_request" });
    const auth = await authorizeAdminRequest(request, productionAdminAuthorizationDependencies());
    if ("status" in auth) return json(auth.status, { error: auth.error });
    try { return json(200, { eventId, ...(await publishSocialEvent({ eventId, language, targets })) }); } catch (error) { console.error("social_publish_failed", { reason: error instanceof Error ? error.message.slice(0, 80) : "unknown" }); return json(503, { error: "social_publish_failed" }); }
  }
  if (probe === INSTAGRAM_READINESS_PROBE) {
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    return handleInstagramPublisherReadiness(request);
  }

  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  try {
    const result = await authorizeAdminRequest(request, productionAdminAuthorizationDependencies());
    if ("status" in result) return json(result.status, { error: result.error });

    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = typeof body?.action === "string" ? body.action : "session";
    if (action === "session") return json(200, { authorized: true, user: { role: result.role } });
    if (cabinetHandoffActions.has(action)) {
      const handoff = await handleCabinetHandoff(body,result);
      return json(handoff.status,handoff.payload);
    }
    if ((action==="master_telegram_prepare"||action==="master_telegram_moderate")&&body) {
      if(result.role!=="superadmin")return json(403,{error:"access_denied"});
      if(readEnv("MASTER_TELEGRAM_ENABLED")!=="true")return json(503,{error:"master_telegram_disabled"});
      const {handleMasterTelegramAdmin}=await import("../_shared/master-telegram-admin.js");
      return handleMasterTelegramAdmin(body,result.userKey);
    }
    if ((action === "social019_prepare" || action === "social019_status") && body) {
      const { handleSocial019Consent } = await import("../_shared/social019-feed-consent.js");
      return handleSocial019Consent(body,result);
    }
    if (action === "master001_review_status" || action === "master001_review_draft") {
      const { handleMaster001CabinetAction } = await import("../_shared/master001-cabinet.js");
      return handleMaster001CabinetAction(body,result);
    }
    if (action === REGISTERED_USER_COUNT_ACTION) {
      try {
        return json(200, { registeredUserCount: await fetchRegisteredUserCount() });
      } catch (error) {
        console.error("registered_user_count_failed", {
          reason: error instanceof Error ? error.message.slice(0, 80) : "unknown",
        });
        return json(503, { error: "registered_user_count_unavailable" });
      }
    }
    if (action === "master001_crm_draft_status" || action === "master001_crm_prepare_draft" || action === "master001_crm_provision_draft") {
      if (result.role !== "superadmin" || !body) return json(403, { error: "access_denied" });
      const { handleMaster001CrmDraft } = await import("../_shared/master001-crm-draft.js");
      return handleMaster001CrmDraft(body,result,request.headers.get("authorization") || "");
    }
    if (action === "master001_crm_list" || action === "master001_crm_read") {
      if (result.role !== "superadmin" || !body) return json(403, { error: "access_denied" });
      const { handleMaster001CrmReview } = await import("../_shared/master001-crm-review.js");
      return handleMaster001CrmReview(body,result.role,request.headers.get("authorization") || "");
    }
    if (action === BEAUTY_MASTER_REQUESTS_ACTION) {
      if (result.role !== "superadmin") return json(403, { error: "access_denied" });
      try {
        const authorization = request.headers.get("authorization") || "";
        return json(200, { beautyMasterRequests: await fetchBeautyMasterRequests(authorization) });
      } catch (error) {
        console.error("beauty_master_requests_failed", {
          reason: error instanceof Error ? error.message.slice(0, 80) : "unknown",
        });
        return json(503, { error: "beauty_master_requests_unavailable" });
      }
    }
    if (action === BEAUTY_OWNER_TRANSFERS_ACTION) {
      const actionResult = await listPendingBeautyOwnerTransfers(result);
      return json(actionResult.status, actionResult.payload);
    }
    if (action === BEAUTY_OWNER_TRANSFER_DECISION_ACTION) {
      const actionResult = await decideBeautyOwnerTransfer(result, body?.transferId, body?.decision);
      return json(actionResult.status, actionResult.payload);
    }
    if (!roleActions.has(action as AdminRoleAction)) return json(400, { error: "invalid_action" });

    const actionResult = await executeAdminRoleAction(
      result,
      {
        action: action as AdminRoleAction,
        activityId: typeof body?.activityId === "string" ? body.activityId : undefined,
        targetRole: typeof body?.targetRole === "string" ? body.targetRole : undefined,
        targetUserKey: typeof body?.targetUserKey === "string" ? body.targetUserKey : undefined,
      },
      productionAdminRoleActionDependencies(),
    );
    return json(actionResult.status, actionResult.payload);
  } catch (error) {
    console.error("admin_login_failed", {
      reason: error instanceof Error ? error.message.slice(0, 80) : "unknown",
    });
    return json(503, { error: "access_denied" });
  }
}

export default createVercelHandler(handleAdminSession);
