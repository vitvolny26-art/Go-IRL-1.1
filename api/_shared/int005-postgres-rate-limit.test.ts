import {describe,it,expect,vi} from "vitest";
import {createPostgresLimiter} from "./int005-postgres-rate-limit.js";
import {createServerlessSafeLimiter} from "./int005-rate-limit.js";
const req=()=>new Request("https://preview.test/mcp",{headers:{"x-vercel-forwarded-for":"2001:db8::1"}});
const env={INT005_RATE_LIMIT_BACKEND:"postgres",INT005_RATE_LIMIT_SUPABASE_URL:"https://test-project.supabase.co",INT005_RATE_LIMIT_SERVICE_ROLE_KEY:"test-only",VERCEL:"1",INT005_DISTRIBUTED_RATE_LIMIT:"0"};
describe("INT005 TEST Postgres atomic rate limiter",()=>{
 it("allows requests under the quota with hashed identity and service-only headers",async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response("60",{status:200}));
  expect(await createPostgresLimiter(env,fetcher)(req(),"mcp")).toBeNull();
  const [url,init]=fetcher.mock.calls[0];
  expect(url).toBe("https://test-project.supabase.co/rest/v1/rpc/int005_rate_limit_increment");
  const body=JSON.parse(init.body);
  expect(body.p_scope).toBe("mcp");
  expect(body.p_identity_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(body.p_identity_hash).not.toContain("2001:db8");
  expect(init.headers.Authorization).toBe("Bearer test-only");
 });
 it("returns 429 Retry-After at the exact MCP threshold",async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response("61",{status:200}));
  const denied=await createPostgresLimiter(env,fetcher)(req(),"mcp");
  expect(denied?.status).toBe(429);
  expect(denied?.headers.get("Retry-After")).toBe("60");
 });
 it("returns 429 after 120 catalog hits",async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response("121",{status:200}));
  expect((await createPostgresLimiter(env,fetcher)(req(),"catalog"))?.status).toBe(429);
 });
 it("fails closed on missing secrets, backend failures and invalid responses",async()=>{
  expect((await createPostgresLimiter({...env,INT005_RATE_LIMIT_SERVICE_ROLE_KEY:""})(req(),"mcp"))?.status).toBe(503);
  const failure=vi.fn().mockResolvedValue(new Response("{}",{status:403}));
  expect((await createPostgresLimiter(env,failure)(req(),"mcp"))?.status).toBe(503);
  const invalid=vi.fn().mockResolvedValue(new Response(JSON.stringify({result:1}),{status:200}));
  expect((await createPostgresLimiter(env,invalid)(req(),"mcp"))?.status).toBe(503);
 });
 it("selects postgres on Vercel only with explicit opt-in",async()=>{
  const backend=vi.fn().mockResolvedValue(null);
  expect(await createServerlessSafeLimiter(env,undefined,undefined,backend)(req(),"mcp")).toBeNull();
  expect(backend).toHaveBeenCalledOnce();
  const safe=createServerlessSafeLimiter({...env,INT005_RATE_LIMIT_BACKEND:"none"},undefined,undefined,backend);
  expect((await safe(req(),"mcp"))?.status).toBe(503);
 });
});
