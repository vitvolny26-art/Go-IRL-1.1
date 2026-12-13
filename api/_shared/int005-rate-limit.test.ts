import { describe,it,expect,vi } from "vitest";
import { clientIdentity,createDistributedLimiter,createLocalLimiter,createServerlessSafeLimiter } from "./int005-rate-limit.js";
const env={INT005_DISTRIBUTED_RATE_LIMIT:"1",UPSTASH_REDIS_REST_URL:"https://redis.example.test",UPSTASH_REDIS_REST_TOKEN:"test-only"};
const req=(headers:Record<string,string>={"x-vercel-forwarded-for":"2001:db8::1"})=>new Request("https://preview.example.test/mcp",{headers});
describe("INT005 shared security limiter",()=>{
 it("ignores spoofed X-Forwarded-For and X-Real-IP",()=>{
  expect(clientIdentity(req({"x-forwarded-for":"1.2.3.4","x-real-ip":"5.6.7.8"}))).toBe("unidentified");
  expect(clientIdentity(req({"x-vercel-forwarded-for":"2001:db8::1"}))).toBe("2001:db8::1");
 });
 it("fails closed when trusted forwarding identity is unavailable",async()=>{
  const transport=vi.fn();
  expect((await createDistributedLimiter(env,transport)(req({}),"mcp"))?.status).toBe(503);
  expect(transport).not.toHaveBeenCalled();
 });
 it("fails closed when Redis configuration is missing",async()=>{
  expect((await createDistributedLimiter({INT005_DISTRIBUTED_RATE_LIMIT:"1"})(req(),"mcp"))?.status).toBe(503);
 });
 it("fails closed on Redis errors",async()=>{
  const mock=vi.fn().mockResolvedValue(new Response("bad",{status:500}));
  expect((await createDistributedLimiter(env,mock)(req(),"catalog"))?.status).toBe(503);
 });
 it("enforces distributed MCP threshold atomically",async()=>{
  const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({result:61}),{status:200}));
  expect((await createDistributedLimiter(env,mock)(req(),"mcp"))?.status).toBe(429);
  expect(JSON.parse(mock.mock.calls[0][1].body)[0]).toBe("EVAL");
 });
 it("permits requests within limit",async()=>{
  const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({result:1}),{status:200}));
  expect(await createDistributedLimiter(env,mock)(req(),"catalog")).toBeNull();
 });
 it("rejects invalid Redis result rather than allowing unmetered traffic",async()=>{
  const mock=vi.fn().mockResolvedValue(new Response(JSON.stringify({result:"not-a-number"}),{status:200}));
  expect((await createDistributedLimiter(env,mock)(req(),"mcp"))?.status).toBe(503);
 });
 it("does not enable distributed mode without explicit flag",async()=>{
  const mock=vi.fn();
  expect(await createDistributedLimiter({},mock)(req(),"mcp")).toBeNull();
  expect(mock).not.toHaveBeenCalled();
 });
});

describe("INT005 free local fallback (per-instance only)",()=>{
 it("enforces MCP and catalog independently, with bounded Retry-After",()=>{
  let t=0;const gate=createLocalLimiter(()=>t);
  for(let i=0;i<60;i++)expect(gate(req(),"mcp")).toBeNull();
  const denied=gate(req(),"mcp");expect(denied?.status).toBe(429);expect(denied?.headers.get("Retry-After")).toBe("60");
  for(let i=0;i<120;i++)expect(gate(req(),"catalog")).toBeNull();
  expect(gate(req(),"catalog")?.status).toBe(429);
  t=59000;expect(gate(req(),"mcp")?.headers.get("Retry-After")).toBe("1");
  t=60000;expect(gate(req(),"mcp")).toBeNull();
 });
 it("fails closed on missing trusted identity and bucket exhaustion",()=>{
  const gate=createLocalLimiter(()=>0,1);
  expect(gate(req({}),"mcp")?.status).toBe(503);
  expect(gate(req(),"mcp")).toBeNull();
  expect(gate(req({"x-vercel-forwarded-for":"2001:db8::2"}),"mcp")?.status).toBe(503);
 });
 it("does not treat untrusted forwarding headers as identity",()=>{
  const gate=createLocalLimiter();
  expect(gate(req({"x-forwarded-for":"1.2.3.4"}),"catalog")?.status).toBe(503);
 });
});

describe("INT005 Redis-disabled Serverless regression",()=>{
 it("fails closed on Vercel even across fresh instances",async()=>{
  const env={VERCEL:"1",INT005_DISTRIBUTED_RATE_LIMIT:"0"};
  const a=createServerlessSafeLimiter(env);
  const b=createServerlessSafeLimiter(env);
  for(const gate of [a,b]){
   const result=await gate(req(),"mcp");
   expect(result?.status).toBe(503);
   expect(result?.headers.get("Cache-Control")).toBe("no-store");
   expect(result?.headers.get("Retry-After")).toBe("60");
   expect(await result?.json()).toEqual({error:"rate_limit_backend_required"});
  }
 });
 it("keeps local fallback available only outside Vercel",async()=>{
  const gate=createServerlessSafeLimiter({VERCEL:"",INT005_DISTRIBUTED_RATE_LIMIT:"0"});
  for(let i=0;i<60;i++)expect(await gate(req(),"mcp")).toBeNull();
  expect((await gate(req(),"mcp"))?.status).toBe(429);
 });
 it("preserves distributed backend selection when enabled",async()=>{
  const distributed=vi.fn().mockResolvedValue(null);
  const local=vi.fn();
  const gate=createServerlessSafeLimiter({VERCEL:"1",INT005_DISTRIBUTED_RATE_LIMIT:"1"},distributed,local);
  expect(await gate(req(),"catalog")).toBeNull();
  expect(distributed).toHaveBeenCalledOnce();
  expect(local).not.toHaveBeenCalled();
 });
});
