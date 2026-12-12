import { describe,it,expect,vi } from "vitest";
import { mcpHandler, createRateLimiter } from "./go-irl-mcp.js";
const req=(method:string,params:unknown={},origin?:string)=>new Request("https://example.test/mcp",{method:"POST",headers:{"content-type":"application/json",accept:"application/json, text/event-stream",...(origin?{origin}:{})},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});
describe("INT005 MCP",()=>{
 it("negotiates protocol",async()=>{const r=await mcpHandler()(req("initialize",{protocolVersion:"2025-06-18"}));expect((await r.json()).result.protocolVersion).toBe("2025-06-18");});
 it("discovers eight read-only tools",async()=>{const r=await mcpHandler()(req("tools/list"));const t=(await r.json()).result.tools;expect(t).toHaveLength(8);expect(t.every((x:{annotations:{readOnlyHint:boolean}})=>x.annotations.readOnlyHint)).toBe(true);});
 it.each(["list_cities","list_movies","list_screenings","list_events","search_catalog","list_services","list_activities","list_offers"])("calls %s",async(name)=>{const catalog=vi.fn(async()=>Response.json({data:[]}));const r=await mcpHandler(catalog)(req("tools/call",{name,arguments:{language:"cs"}}));expect((await r.json()).result.structuredContent).toEqual({data:[]});expect(catalog).toHaveBeenCalledOnce();});
 it("rejects arbitrary origin",async()=>{expect((await mcpHandler()(req("tools/list",{},"https://evil.example"))).status).toBe(403);});
 it("rejects unknown tool",async()=>{expect((await (await mcpHandler()(req("tools/call",{name:"delete"}))).json()).error.code).toBe(-32602);});
 it("rejects arbitrary URL",async()=>{expect((await (await mcpHandler()(req("tools/call",{name:"list_movies",arguments:{url:"https://evil.example"}}))).json()).error.code).toBe(-32602);});
 it("reports upstream failure",async()=>{const r=await mcpHandler(async()=>new Response(null,{status:502}))(req("tools/call",{name:"list_movies"}));expect((await r.json()).result.isError).toBe(true);});
});

describe("MCP hardening",()=>{
 it("limits requests and resets window",()=>{let t=0;const allow=createRateLimiter(()=>t,2,1000);expect(allow("a")).toBe(true);expect(allow("a")).toBe(true);expect(allow("a")).toBe(false);expect(allow("b")).toBe(true);t=1000;expect(allow("a")).toBe(true);});
 it("returns 429",async()=>{const r=await mcpHandler(undefined,()=>false)(req("tools/list"));expect(r.status).toBe(429);expect(r.headers.get("Retry-After")).toBe("60");});
 it("rejects invalid limit before catalog",async()=>{const catalog=vi.fn(async()=>Response.json({data:[]}));const r=await mcpHandler(catalog)(req("tools/call",{name:"list_movies",arguments:{limit:101}}));expect((await r.json()).error.code).toBe(-32602);expect(catalog).not.toHaveBeenCalled();});
});
