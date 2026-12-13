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

describe("DEV OAuth MCP modern wire",()=>{
 const modern="2026-07-28";
 const versionKey="io.modelcontextprotocol/protocolVersion";
 const serverInfoKey="io.modelcontextprotocol/serverInfo";
 const modernReq=(method:string,params={})=>req(method,{_meta:{[versionKey]:modern},...params});
 const api=()=>mcpHandler(async()=>Response.json({data:[]}),()=>true,{modernDevWire:true});
 it("returns the modern discovery contract with supportedVersions and server metadata",async()=>{
   const r=await api()(modernReq("server/discover"));
   expect((await r.json()).result).toEqual({resultType:"complete",
     supportedVersions:[modern,"2025-11-25","2025-06-18","2025-03-26"],capabilities:{tools:{}},
     _meta:{[serverInfoKey]:{name:"go-irl",version:"0.1.0"}}});
 });
 it("lists and calls all eight read-only tools in the modern result envelope",async()=>{
   const run=api();
   const list=(await (await run(modernReq("tools/list"))).json()).result;
   expect(list.resultType).toBe("complete");
   expect(list.tools).toHaveLength(8);
   for(const t of list.tools){
     expect(t.annotations.readOnlyHint).toBe(true);
     const result=(await (await run(modernReq("tools/call",{name:t.name,arguments:{language:"cs"}}))).json()).result;
     expect(result).toMatchObject({resultType:"complete",structuredContent:{data:[]}});
   }
 });
 it("does not change legacy response envelopes or the handler outside DEV OAuth",async()=>{
   const leg=(await (await api()(req("initialize",{protocolVersion:"2025-11-25"}))).json()).result;
   expect(leg.resultType).toBeUndefined();
   expect(leg.protocolVersion).toBe("2025-11-25");
   const shared=(await (await mcpHandler()(modernReq("server/discover"))).json()).result;
   expect(shared.resultType).toBeUndefined();
   expect(shared.protocolVersion).toBe(modern);
 });
});
