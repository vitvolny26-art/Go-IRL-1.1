import { createClient } from "@supabase/supabase-js";
import type { AuthorizedAdmin } from "./admin-authorization.js";
import { requireEnv } from "./env.js";

export type BeautyOwnerTransferAdminAction = "list_beauty_owner_transfers" | "decide_beauty_owner_transfer";
export type BeautyOwnerTransferDecision = "approve" | "reject";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type PendingRow = {
  transfer_id: string;
  profile_id: string;
  display_name: string;
  current_owner_user_key: string;
  candidate_user_key: string;
  candidate_claimed_at: string;
  expires_at: string;
};

type DecisionRow = {
  status: string;
  profile_id: string | null;
  previous_owner_user_key: string | null;
  current_owner_user_key: string | null;
};

const db = () => createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export async function listPendingBeautyOwnerTransfers(authorization: AuthorizedAdmin) {
  if (authorization.role !== "superadmin") return { status: 403, payload: { error: "access_denied" } };
  const result = await db().rpc("go_irl_list_pending_beauty_workspace_owner_transfers", {
    p_superadmin_user_key: authorization.userKey,
  });
  if (result.error) throw result.error;
  const rows = (result.data || []) as PendingRow[];
  return {
    status: 200,
    payload: {
      beautyOwnerTransfers: rows.map((row) => ({
        transferId: row.transfer_id,
        profileId: row.profile_id,
        displayName: row.display_name,
        currentOwnerUserKey: row.current_owner_user_key,
        candidateUserKey: row.candidate_user_key,
        candidateClaimedAt: row.candidate_claimed_at,
        expiresAt: row.expires_at,
      })),
    },
  };
}

export async function decideBeautyOwnerTransfer(
  authorization: AuthorizedAdmin,
  transferId: unknown,
  decision: unknown,
) {
  if (authorization.role !== "superadmin") return { status: 403, payload: { error: "access_denied" } };
  const normalizedId = typeof transferId === "string" ? transferId.trim() : "";
  const normalizedDecision = decision === "approve" || decision === "reject" ? decision : null;
  if (!uuidPattern.test(normalizedId) || !normalizedDecision) return { status: 400, payload: { error: "invalid_request" } };

  const result = await db().rpc("go_irl_decide_beauty_workspace_owner_transfer", {
    p_transfer_id: normalizedId,
    p_decision: normalizedDecision,
    p_superadmin_user_key: authorization.userKey,
  }).single<DecisionRow>();
  if (result.error || !result.data) throw result.error || new Error("beauty_owner_transfer_decision_failed");
  const row = result.data;
  const ok = row.status === "approved" || row.status === "rejected";
  return {
    status: ok ? 200 : row.status === "not_found" ? 404 : 409,
    payload: {
      beautyOwnerTransferDecision: {
        status: row.status,
        profileId: row.profile_id,
        previousOwnerUserKey: row.previous_owner_user_key,
        currentOwnerUserKey: row.current_owner_user_key,
      },
    },
  };
}

// Email is only a discovery hint. Authorization is bound to the active Google
// provider subject and canonical GO IRL user key, verified again by SQL at claim.
export async function prepareBoundBeautyPlatformHandoff(
  authorization: AuthorizedAdmin, profileId: unknown, recipientEmail: unknown,
) {
  if (authorization.role !== "superadmin") return { status: 403, payload: { error: "access_denied" } };
  const id = typeof profileId === "string" ? profileId.trim() : "";
  const email = typeof recipientEmail === "string" ? recipientEmail.trim().toLowerCase() : "";
  if (!uuidPattern.test(id) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { status: 400, payload: { error: "invalid_request" } };
  }
  const client = db();
  const { data: profile, error: profileError } = await client.from("beauty_professional_profiles")
    .select("id,management_state").eq("id", id).maybeSingle();
  if (profileError) throw profileError;
  if (!profile) return { status: 404, payload: { error: "profile_not_found" } };
  if (profile.management_state !== "platform_managed") return { status: 409, payload: { error: "not_platform_managed" } };
  const { data: identities, error: identityError } = await client.from("user_provider_identities")
    .select("user_key,provider_user_id,provider_email,status")
    .eq("provider", "google").eq("status", "active").ilike("provider_email", email).limit(2);
  if (identityError) throw identityError;
  if (identities?.length !== 1 || !identities[0]?.provider_user_id || !identities[0]?.user_key) {
    return { status: 409, payload: { error: "recipient_not_unique" } };
  }
  const candidate = identities[0];
  const proofKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(requireEnv("GO_IRL_JWT_SECRET")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const proofBytes = new Uint8Array(await crypto.subtle.sign("HMAC", proofKey, new TextEncoder().encode(`google:${candidate.provider_user_id}`)));
  const subjectProof = Buffer.from(proofBytes).toString("hex");
  const tokenBytes = new Uint8Array(32);
  crypto.getRandomValues(tokenBytes);
  const token = Buffer.from(tokenBytes).toString("base64url");
  const tokenHash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Buffer.from(tokenHash).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await client.rpc("go_irl_prepare_bound_beauty_platform_handoff", {
    p_profile_id: id, p_token_hash: hash, p_expires_at: expiresAt,
    p_superadmin_user_key: authorization.userKey,
    p_candidate_user_key: candidate.user_key,
    p_google_provider_user_id: candidate.provider_user_id,
    p_google_subject_proof: subjectProof,
  }).single<{ status: string; transfer_id: string }>();
  if (error) throw error;
  if (data?.status !== "prepared") return { status: 409, payload: { error: data?.status || "prepare_failed" } };
  return { status: 200, payload: {
    beautyPlatformHandoff: { status: "prepared", transferId: data.transfer_id,
      recipientEmail: email, recipientUserKey: candidate.user_key,
      claimPath: `/beauty/claim?owner_transfer=${encodeURIComponent(token)}`, expiresAt },
  } };
}
