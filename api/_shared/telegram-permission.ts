import { requireEnv } from "./env.js";

type RouteRow = {
  id: string;
  readiness: string;
  capabilities: string[] | null;
  consent_state: string;
  health_state: string;
  identity: { id: string; provider_user_id: string; status: string; consented_at: string | null } | null;
};

export type TelegramPermissionResult = "enabled" | "unreachable" | "route_missing";

/**
 * The signed-in owner of a Telegram account tapped "allow" in the app. The
 * account comes from the trusted session, never from the request, and the route
 * opens only after Telegram accepts a call to that exact chat.
 */
export async function confirmOwnTelegramRoute(
  userKey: string,
  supabaseUrl: string,
  serviceRoleKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TelegramPermissionResult> {
  const database = async (path: string, init: RequestInit = {}) => {
    const response = await fetchImpl(`${supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}`, "Content-Type": "application/json", Prefer: "return=minimal" },
    });
    if (!response.ok) throw new Error(`telegram_permission_database_${response.status}`);
    return response;
  };

  const select = "id,readiness,capabilities,consent_state,health_state,identity:user_provider_identities(id,provider_user_id,status,consented_at)";
  const rows = await (await database(
    `communication_routes?select=${select}&channel=eq.telegram&user_key=eq.${encodeURIComponent(userKey)}&limit=1`,
  )).json() as RouteRow[];
  const route = rows[0];
  const identity = route?.identity;
  if (!route || !identity || identity.status !== "active" || userKey !== `telegram:${identity.provider_user_id}`
    || !/^\d+$/.test(identity.provider_user_id)
    || ["disabled", "revoked"].includes(route.readiness)
    || ["denied", "revoked"].includes(route.consent_state)) return "route_missing";
  const canSend = ["outbound", "notification"].every((capability) => route.capabilities?.includes(capability));
  if (route.readiness === "ready" && canSend && ["unknown", "healthy"].includes(route.health_state)) return "enabled";

  // Shows "typing" for a moment. Telegram refuses it when the person never opened the bot or blocked it.
  const probe = await fetchImpl(`https://api.telegram.org/bot${requireEnv("TELEGRAM_BOT_TOKEN")}/sendChatAction`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: Number(identity.provider_user_id), action: "typing" }),
  });
  if (probe.status === 400 || probe.status === 403) return "unreachable";
  if (!probe.ok) throw new Error(`telegram_permission_probe_${probe.status}`);

  if (!identity.consented_at) {
    const now = new Date().toISOString();
    await database(`user_provider_identities?id=eq.${identity.id}&status=eq.active`, {
      method: "PATCH",
      body: JSON.stringify({ consented_at: now, updated_at: now }),
    });
  }
  await database("rpc/go_irl_update_communication_route", {
    method: "POST",
    body: JSON.stringify({
      p_route_id: route.id,
      p_readiness: "ready",
      p_capabilities: ["contact", "inbound", "outbound", "notification"],
      p_consent_state: "granted",
      p_health_state: "healthy",
      p_action: "verified",
    }),
  });
  return "enabled";
}
