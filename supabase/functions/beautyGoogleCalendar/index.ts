import { createClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";

type GoIrlClaims = {
  aud?: string;
  exp?: number;
  iss?: string;
  role?: string;
  sub?: string;
  go_irl_user_key?: string;
};

type CalendarConnection = {
  profile_id: string;
  owner_user_key: string;
  refresh_token_ciphertext: string;
  granted_scope: string;
  sync_mode: "manual" | "auto";
  calendar_id: string;
  last_synced_at: string | null;
  last_error_code: string | null;
};

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const canUsePrivateCalendar = (userKey:string) =>
  Deno.env.get("GO_IRL_GOOGLE_PRIVATE_SYNC_PUBLIC_APPROVED")==="true" ||
  (Deno.env.get("GO_IRL_GOOGLE_PRIVATE_SYNC_TEST_USERS")||"").split(",").map(x=>x.trim()).includes(userKey);
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: {
    ...corsHeaders,
    "Content-Type": "application/json",
    "Cache-Control": "no-store, max-age=0",
    Pragma: "no-cache",
  },
});

const requiredEnv = (name: string) => {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`missing_${name.toLowerCase()}`);
  return value;
};

const readBearerToken = (request: Request) => {
  const authorization = request.headers.get("authorization") || "";
  return authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;
};

const base64UrlToBytes = (value: string) => {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
};

const decodeJson = <T>(value: string): T => JSON.parse(decoder.decode(base64UrlToBytes(value))) as T;

async function importHmacKey(secret: string) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function verifyGoIrlJwt(token: string, secret: string): Promise<GoIrlClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = decodeJson<{ alg?: string; typ?: string }>(parts[0]);
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    const valid = await crypto.subtle.verify(
      "HMAC",
      await importHmacKey(secret),
      base64UrlToBytes(parts[2]),
      encoder.encode(`${parts[0]}.${parts[1]}`),
    );
    return valid ? decodeJson<GoIrlClaims>(parts[1]) : null;
  } catch {
    return null;
  }
}

async function importTokenKey(secret: string) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function decryptRefreshToken(value: string, secret: string) {
  const [ivValue, ciphertextValue] = value.split(".");
  if (!ivValue || !ciphertextValue) throw new Error("google_calendar_token_ciphertext_invalid");
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlToBytes(ivValue) },
    await importTokenKey(secret),
    base64UrlToBytes(ciphertextValue),
  );
  return decoder.decode(plaintext);
}

const connectionStatus=(connection?:Partial<CalendarConnection>|null)=>({
  connected:false,
  legacyConnection:Boolean(connection?.refresh_token_ciphertext),
  lastSyncedAt:null,lastErrorCode:null,
});

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const bearer = readBearerToken(request);
    if (!bearer) return json({ error: "access_denied" }, 401);

    const supabaseUrl = requiredEnv("SUPABASE_URL");
    const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const jwtSecret = requiredEnv("GO_IRL_JWT_SECRET");
    const claims = await verifyGoIrlJwt(bearer, jwtSecret);
    const now = Math.floor(Date.now() / 1000);
    if (
      !claims
      || claims.iss !== "go-irl-supabase-edge"
      || claims.aud !== "authenticated"
      || claims.role !== "authenticated"
      || !claims.sub
      || !claims.go_irl_user_key
      || !claims.exp
      || claims.exp <= now
    ) return json({ error: "access_denied" }, 403);

    const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const appUser = await supabase.from("app_users").select("id,user_key,status").eq("user_key", claims.go_irl_user_key).maybeSingle();
    if (appUser.error) throw appUser.error;
    if (!appUser.data || appUser.data.id !== claims.sub || appUser.data.status !== "active") return json({ error: "access_denied" }, 403);

    const profileResult = await supabase
      .from("beauty_professional_profiles")
      .select("id,owner_user_key")
      .eq("owner_user_key", claims.go_irl_user_key)
      .limit(1)
      .maybeSingle();
    if (profileResult.error) throw profileResult.error;
    if (!profileResult.data?.id) return json({ error: "professional_profile_required" }, 403);
    const profileId = String(profileResult.data.id);
    const userKey = claims.go_irl_user_key;

    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "status";
    const connectionResult = await supabase
      .from("beauty_google_calendar_connections")
      .select("profile_id,owner_user_key,refresh_token_ciphertext,granted_scope,sync_mode,calendar_id,last_synced_at,last_error_code")
      .eq("profile_id", profileId)
      .eq("owner_user_key", userKey)
      .maybeSingle();
    if (connectionResult.error) throw connectionResult.error;
    const connection = connectionResult.data as CalendarConnection | null;

    // Return the authenticated owner's profile ID for the browser handoff check,
    // plus the public GIS client ID only when enabled; never backend secrets/tokens.
    if(action==="browser_config") {
      return json({...connectionStatus(connection),profileId,enabled:canUsePrivateCalendar(userKey)&&!connection,
        ...(canUsePrivateCalendar(userKey)&&!connection?{clientId:requiredEnv("GOOGLE_CALENDAR_CLIENT_ID")}:{})});
    }
    if(action==="status")return json(connectionStatus(connection));
    if(!connection&&action==="disconnect")return json(connectionStatus(null));
    if(!connection)return json({error:"google_calendar_device_sync_only"},410);

    if (action === "disconnect") {
      try {
        const refreshToken = await decryptRefreshToken(connection.refresh_token_ciphertext, requiredEnv("GO_IRL_GOOGLE_CALENDAR_TOKEN_KEY"));
        await fetch("https://oauth2.googleapis.com/revoke", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: refreshToken }),
        });
      } catch {
        // Disconnect must still remove the local credential if provider revocation is temporarily unavailable.
      }
      const remove = await supabase
        .from("beauty_google_calendar_connections")
        .delete()
        .eq("profile_id", profileId)
        .eq("owner_user_key", userKey);
      if (remove.error) throw remove.error;
      return json(connectionStatus(null));
    }

    // Do not read private booking snapshots, request OAuth codes, issue browser tokens,
    // or create/update/delete Google events server-side. Only legacy disconnect remains.
    return json({error:"google_calendar_device_sync_only"},410);
  } catch (error) {
    const code = error instanceof Error && /^[a-z0-9_]+$/i.test(error.message)
      ? error.message
      : "google_calendar_internal_error";
    return json({ error: code }, 500);
  }
});
