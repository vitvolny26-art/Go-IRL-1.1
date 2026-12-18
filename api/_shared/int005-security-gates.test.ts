import {describe,it,expect,vi} from "vitest";
import {createDistributedLimiter} from "./int005-rate-limit.js";
import {publicApi} from "./unified-public-api.js";
import {mcpHandler} from "./go-irl-mcp.js";

// All rows here are synthetic TEST fixtures. No production data or DB writes.
// These test API defense-in-depth; actual SQL publication policies require separate TEST DB RPC E2E.
const event=(id:string,status:string)=>({event_id:id,occurrence_id:id,vertical:"sport",title:id,status,starts_at:"2030-01-01T10:00:00Z"});
const activity=(id:string,visibility:string)=>({id,city_id:"olomouc",title_cs:id,title_ru:id,visibility,event_date:"2030-01-01"});
const env={INT005_DISTRIBUTED_RATE_LIMIT:"1",UPSTASH_REDIS_REST_URL:"https://redis.test.invalid",UPSTASH_REDIS_REST_TOKEN:"test-only"};
const request=()=>new Request("https://preview.test.invalid/mcp",{headers:{"x-vercel-forwarded-for":"2001:db8::a"}});
describe("INT005 isolated security gates",()=>{
 it("shares an atomic rate counter between two independent limiter instances",async()=>{
  let counter=0;
  const mockTransport=vi.fn(async (_url:unknown,options?:RequestInit)=>{
   const command=JSON.parse(String(options?.body));
   expect(command[0]).toBe("EVAL");
   counter++;
   return new Response(JSON.stringify({result:counter}),{status:200});
  });
  const transport=mockTransport as unknown as typeof fetch;
  const instanceA=createDistributedLimiter(env,transport);
  const instanceB=createDistributedLimiter(env,transport);
  const results=await Promise.all(Array.from({length:64},(_,i)=>(i%2?instanceA:instanceB)(request(),"mcp")));
  expect(results.filter(r=>r?.status===429)).toHaveLength(4);
  expect(results.filter(r=>r===null)).toHaveLength(60);
  expect(mockTransport).toHaveBeenCalledTimes(64);
  const keys=mockTransport.mock.calls.map(call=>JSON.parse(String(call[1]?.body))[3]);
  expect(new Set(keys).size).toBe(1);
 });
 it("rejects unpublished events even when an isolated RPC returns mixed visibility",async()=>{
  const fixtures=[event("public-event","published"),event("private-event","draft")];
  const rpc=vi.fn(async(name:string)=>name==="city_posters_event_catalog"?fixtures:[ ]);
  const api=publicApi(rpc);
  const response=await api(new Request("https://preview.test.invalid/api/public/v1/events?city=olomouc&vertical=sport&time=upcoming"));
  expect(response.status).toBe(200);
  const body=JSON.stringify(await response.json());
  expect(body).toContain("public-event");
  expect(body).not.toContain("private-event");
  expect(rpc).toHaveBeenCalled();
 });
 it("rejects private activities even when an isolated RPC returns mixed visibility",async()=>{
  const fixtures=[activity("public-activity","public"),activity("private-activity","private")];
  const rpc=vi.fn(async(name:string)=>name==="go_irl_list_public_activity_previews_v2"?fixtures:[ ]);
  const api=publicApi(rpc);
  const response=await api(new Request("https://preview.test.invalid/api/public/v1/activities?city=olomouc&time=upcoming"));
  expect(response.status).toBe(200);
  const body=JSON.stringify(await response.json());
  expect(body).toContain("public-activity");
  expect(body).not.toContain("private-activity");
 });
 it("fails closed on RPC rows missing publication evidence",async()=>{
  const rpc=vi.fn(async(name:string)=>name==="city_posters_event_catalog"?[event("missing-status","published"),{event_id:"no-proof",occurrence_id:"no-proof",title:"no-proof",starts_at:"2030-01-01T10:00:00Z"}]:name==="go_irl_list_public_activity_previews_v2"?[activity("visible","public"),{id:"no-visibility",city_id:"olomouc",title_cs:"no-visibility",title_ru:"no-visibility"}]:[]);
  const api=publicApi(rpc);
  const e=JSON.stringify(await (await api(new Request("https://preview.test.invalid/api/public/v1/events?vertical=sport"))).json());
  const a=JSON.stringify(await (await api(new Request("https://preview.test.invalid/api/public/v1/activities"))).json());
  expect(e).toContain("missing-status");expect(e).not.toContain("no-proof");
  expect(a).toContain("visible");expect(a).not.toContain("no-visibility");
 });
 it("rejects unsupported MCP protocol version before tool dispatch",async()=>{
  const handler=mcpHandler(async()=>new Response("{}"),()=>true);
  const r=await handler(new Request("https://preview.test.invalid/mcp",{method:"POST",headers:{"Content-Type":"application/json","mcp-protocol-version":"1900-01-01"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"ping"})}));
  expect(r.status).toBe(400);
 });
 it("accepts valid MCP notification without invoking catalog",async()=>{
  const catalog=vi.fn(async()=>new Response("{}"));
  const handler=mcpHandler(catalog,()=>true);
  const r=await handler(new Request("https://preview.test.invalid/mcp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})}));
  expect(r.status).toBe(202);
  expect(catalog).not.toHaveBeenCalled();
 });
 it("rejects invalid MCP tool arguments and disallowed origin",async()=>{
  const handler=mcpHandler(async()=>new Response("{}"),()=>true);
  const body=JSON.stringify({jsonrpc:"2.0",id:2,method:"tools/call",params:{name:"list_cities",arguments:{limit:1}}});
  const r=await handler(new Request("https://preview.test.invalid/mcp",{method:"POST",headers:{"Content-Type":"application/json"},body}));
  expect((await r.json()).error.code).toBe(-32602);
  const blocked=await handler(new Request("https://preview.test.invalid/mcp",{method:"POST",headers:{"Content-Type":"application/json","Origin":"https://untrusted.example"},body}));
  expect(blocked.status).toBe(403);
 });

});
