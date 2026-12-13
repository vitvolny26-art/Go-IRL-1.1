import { describe,it,expect,vi } from "vitest";
import { clientIdentity,createDistributedLimiter } from "./int005-rate-limit.js";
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
