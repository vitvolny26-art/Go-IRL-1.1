import {createPublicKey, verify as verifySignature} from "node:crypto";
import {mcpHandler} from "./go-irl-mcp.js";
import {testSupabaseOrigin} from "./oauth-google-dev.js";

const githubIssuer = "https://token.actions.githubusercontent.com";
const branch = "dev/int002-mcp-reconcile";
const repository = "vitvolny26-art/Go-IRL-1.1";
const ref = "refs/heads/" + branch;
const repoId = "1293539616";
const ownerId = "297638619";
const subjects = new Set([
  "repo:"+repository+":ref:"+ref,
  "repo:vitvolny26-art@"+ownerId+"/Go-IRL-1.1@"+repoId+":ref:"+ref,
]);
const workflow = repository + "/.github/workflows/int005-mcp-sdk.yml@" + ref;
const record = (v:unknown):v is Record<string,unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function ciCatalogEnabled(env:NodeJS.ProcessEnv) {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === branch &&
    env.INT004_TEST_PROJECT_REF === "fgajrdwtpvmhgnxhwjqs" &&
    (env.SUPABASE_URL || env.VITE_SUPABASE_URL) === testSupabaseOrigin &&
    /^sb_publishable_[A-Za-z0-9_-]+$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "") &&
    (!env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY === env.VITE_SUPABASE_PUBLISHABLE_KEY);
}

export async function verifyCiCatalogToken(token:string, issuer:string, sha:string,
  fetcher:typeof fetch = fetch, now = Math.floor(Date.now()/1000)):Promise<boolean> {
  try {
    if (!/^[a-f0-9]{40}$/.test(sha) || token.length > 12000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
    const [header,payload,signature] = token.split(".");
    const h:unknown = JSON.parse(Buffer.from(header,"base64url").toString("utf8"));
    const p:unknown = JSON.parse(Buffer.from(payload,"base64url").toString("utf8"));
    if (!record(h) || h.alg !== "RS256" || typeof h.kid !== "string" || h.kid.length > 256 ||
        h.crit !== undefined || h.jku !== undefined || h.jwk !== undefined || h.x5u !== undefined || !record(p)) return false;
    if (p.iss !== githubIssuer || p.aud !== issuer+"/mcp" || p.repository !== repository ||
        p.repository_id !== repoId || p.repository_owner_id !== ownerId ||
        typeof p.sub !== "string" || !subjects.has(p.sub) || p.ref !== ref || p.sha !== sha ||
        p.workflow_ref !== workflow || p.workflow_sha !== sha || p.event_name !== "push" ||
        p.runner_environment !== "github-hosted" || typeof p.jti !== "string" || !p.jti) return false;
    if (typeof p.iat !== "number" || typeof p.exp !== "number" || typeof p.nbf !== "number" ||
        ![p.iat,p.exp,p.nbf].every(Number.isSafeInteger) || p.iat > now+30 || p.nbf > now+30 ||
        p.exp <= now || p.exp <= p.iat || p.exp-p.iat > 600) return false;
    const response = await fetcher(githubIssuer+"/.well-known/jwks",{redirect:"error", signal:AbortSignal.timeout(3000)});
    if (!response.ok) return false;
    const body:unknown = await response.json();
    if (!record(body) || !Array.isArray(body.keys)) return false;
    const keys = body.keys.filter((k:unknown) => record(k) && k.kid === h.kid && k.kty === "RSA" &&
      (k.use === undefined || k.use === "sig") && (k.alg === undefined || k.alg === "RS256") &&
      typeof k.n === "string" && typeof k.e === "string");
    if (keys.length !== 1) return false;
    const key = createPublicKey({key:{kty:"RSA",n:keys[0].n,e:keys[0].e},format:"jwk"});
    return verifySignature("RSA-SHA256", Buffer.from(header+"."+payload), key, Buffer.from(signature,"base64url"));
  } catch { return false; }
}

const ciCatalog = mcpHandler(undefined,undefined,{modernDevWire:true});
export async function ciCatalogMcp(request:Request, issuer:string, env:NodeJS.ProcessEnv) {
  const token = request.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9._-]+)$/i)?.[1];
  if (!ciCatalogEnabled(env) || !token || !await verifyCiCatalogToken(token,issuer,env.VERCEL_GIT_COMMIT_SHA ?? "")) {
    return new Response(null,{status:401,headers:{"Cache-Control":"no-store","WWW-Authenticate":'Bearer realm="go-irl-ci-dev"'}});
  }
  const headers = new Headers(request.headers);
  headers.delete("authorization");
  headers.delete("cookie");
  headers.delete("x-go-irl-ci");
  return ciCatalog(new Request(request,{headers}));
}
