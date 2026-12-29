import { createHmac, timingSafeEqual } from "node:crypto";

type TrustedContactIdentity = { subject: string; userKey: string };
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Matches the existing GO IRL Edge session issuer, not Supabase Auth users.
 * The current master role and exact profile are still checked by the owner RPC.
 */
export function verifyBeautyContactTrustedSession(
  token: string,
  secret: string,
  now = Math.floor(Date.now() / 1000),
): TrustedContactIdentity | null {
  if (!secret || token.length > 4096) return null;
  const match = /^([\w-]+)\.([\w-]+)\.([\w-]{43})$/.exec(token);
  if (!match) return null;
  const [, head, body, signature] = match;
  const signatureBytes = Buffer.from(signature, "base64url");
  const expected = createHmac("sha256", secret).update(head + "." + body).digest();
  if (signatureBytes.length !== expected.length || signatureBytes.toString("base64url") !== signature ||
    !timingSafeEqual(signatureBytes, expected)) return null;
  let header: Record<string, unknown>, claims: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(head, "base64url").toString("utf8"));
    claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch { return null; }
  if (header?.alg !== "HS256" || header.typ !== "JWT" ||
    claims?.iss !== "go-irl-supabase-edge" || claims.aud !== "authenticated" || claims.role !== "authenticated" ||
    typeof claims.sub !== "string" || !uuid.test(claims.sub) ||
    typeof claims.go_irl_user_key !== "string" || !claims.go_irl_user_key || claims.go_irl_user_key.length > 256 ||
    typeof claims.iat !== "number" || !Number.isSafeInteger(claims.iat) || claims.iat > now ||
    typeof claims.exp !== "number" || !Number.isSafeInteger(claims.exp) || claims.exp <= now ||
    (claims.nbf !== undefined && (typeof claims.nbf !== "number" || !Number.isSafeInteger(claims.nbf) || claims.nbf > now))) return null;
  return { subject: claims.sub, userKey: claims.go_irl_user_key };
}
