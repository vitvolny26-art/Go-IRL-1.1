/** INT005 shared rate limiter. Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
 * before enabling INT005_DISTRIBUTED_RATE_LIMIT=1. Never silently fall back on backend errors. */
type Fetcher = typeof fetch;
export function clientIdentity(request: Request): string {
  // Do not trust arbitrary X-Forwarded-For supplied by the caller.
  const ip = request.headers.get("x-vercel-forwarded-for")?.split(",")[0];
  return ip && /^[a-fA-F0-9:.]{3,45}$/.test(ip.trim()) ? ip.trim() : "unidentified";
}
export function createDistributedLimiter(env: Record<string,string|undefined> = process.env, transport: Fetcher = fetch) {
  return async (request: Request, scope: "mcp"|"catalog"): Promise<Response|null> => {
    if (env.INT005_DISTRIBUTED_RATE_LIMIT !== "1") return null;
    const endpoint = env.UPSTASH_REDIS_REST_URL, token = env.UPSTASH_REDIS_REST_TOKEN;
    if (!endpoint || !token || !/^https:\/\//.test(endpoint)) return new Response(JSON.stringify({error:"rate_limit_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    const ip = clientIdentity(request);
    // In distributed mode, never merge unrelated clients into a shared anonymous bucket.
    // Vercel must supply a trusted forwarding identity; otherwise fail closed.
    if (ip === "unidentified") return new Response(JSON.stringify({error:"client_identity_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    const window = Math.floor(Date.now()/60000);
    // IP is hashed before leaving the server; prevent plaintext identifiers in Redis.
    const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
    const hash = Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,"0")).join("");
    const key = `int005:${scope}:${window}:${hash}`;
    try {
      // Atomic increment and expiration in one Lua operation, across all serverless instances.
      const script = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],120) end; return n";
      const r = await transport(endpoint.replace(/\/$/,""),{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(["EVAL",script,"1",key]),signal:AbortSignal.timeout(2000)});
      if (!r.ok) throw new Error("backend_unavailable");
      const data:unknown = await r.json();
      const count = (data as {result?:unknown})?.result;
      if (typeof count !== "number") throw new Error("invalid_backend_response");
      if (count > (scope==="mcp"?60:120)) return new Response(JSON.stringify({error:"rate_limited"}),{status:429,headers:{"Content-Type":"application/json","Retry-After":"60","Cache-Control":"no-store"}});
      return null;
    } catch {
      return new Response(JSON.stringify({error:"rate_limit_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
    }
  };
}
