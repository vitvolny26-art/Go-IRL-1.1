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

/** Free, per-instance fallback. Not a distributed or global quota. */
export function createLocalLimiter(now:()=>number=Date.now, maxEntries=2048) {
 const buckets=new Map<string,{count:number;until:number}>();
 return (request:Request,scope:"mcp"|"catalog"):Response|null=>{
  const ip=clientIdentity(request);
  if(ip==="unidentified") return new Response(JSON.stringify({error:"client_identity_unavailable"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
  const t=now();
  for(const [key,bucket] of buckets) if(bucket.until<=t) buckets.delete(key);
  const key=scope+":"+ip;
  let bucket=buckets.get(key);
  if(!bucket){
   // Fail closed under excessive unique-client cardinality, never silently evict a live bucket.
   if(buckets.size>=maxEntries) return new Response(JSON.stringify({error:"rate_limit_capacity_exceeded"}),{status:503,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
   bucket={count:0,until:t+60000};buckets.set(key,bucket);
  }
  if(bucket.count >= (scope==="mcp"?60:120)) return new Response(JSON.stringify({error:"rate_limited"}),{status:429,headers:{"Content-Type":"application/json","Retry-After":String(Math.max(1,Math.ceil((bucket.until-t)/1000))),"Cache-Control":"no-store"}});
  bucket.count++;
  return null;
 };
}


/**
 * Serverless-safe policy selector.
 * A per-instance Map cannot enforce a global quota across Vercel functions.
 * In Vercel, disabling Redis therefore fails closed instead of allowing
 * unmetered traffic. Local-only testing remains possible outside Vercel.
 *
 * This does NOT provide a Redis-free distributed quota. To restore public
 * availability without Redis, provision a separately reviewed atomic backend.
 */
export function createServerlessSafeLimiter(
 env: Record<string,string|undefined> = process.env,
 distributed = createDistributedLimiter(env),
 local = createLocalLimiter(),
 postgres?: (request:Request,scope:"mcp"|"catalog")=>Promise<Response|null>,
) {
 return async (request:Request,scope:"mcp"|"catalog"):Promise<Response|null> => {
  if (env.INT005_DISTRIBUTED_RATE_LIMIT === "1") return distributed(request,scope);
  if (env.INT005_RATE_LIMIT_BACKEND === "postgres" && postgres) return postgres(request,scope);
  if (env.VERCEL === "1" || env.VERCEL === "true") {
   return new Response(JSON.stringify({error:"rate_limit_backend_required"}),{
    status:503,
    headers:{"Content-Type":"application/json","Cache-Control":"no-store","Retry-After":"60"},
   });
  }
  return local(request,scope);
 };
}
