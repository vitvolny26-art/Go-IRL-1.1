import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleCityPostersMaintenance } from "../api/_shared/city-posters-maintenance";
import { runProductionMetaExpiry } from "../api/_shared/meta-omnichannel-expiry";
vi.mock("../api/_shared/meta-omnichannel-expiry", () => ({ runProductionMetaExpiry: vi.fn() }));
const secret="synthetic-test-worker-secret-only-1234567890";
const req=(dry_run=true,token=secret)=>new Request("https://example.invalid/api/reminders/run?mode=city-posters-maintenance",{
  method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({limit:1,dry_run})
});
describe("DEL000 maintenance transport diagnostics",()=>{
  beforeEach(()=>{
    vi.stubEnv("REMINDER_WORKER_SECRET",secret);
    vi.stubEnv("SUPABASE_URL","https://example.invalid");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY","synthetic-fixture-key");
    vi.stubEnv("VERCEL_ENV","production");
    vi.stubEnv("META_PILOT_EXPIRY_ENABLED","true");
    vi.mocked(runProductionMetaExpiry).mockReset();
  });
  afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});
  it("rejects unauthorized before any external action",async()=>{
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    expect((await handleCityPostersMaintenance(req(true,"wrong"))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("returns safe 502 for a rejected Supabase fetch without leaking connector text",async()=>{
    const fetchMock=vi.fn().mockRejectedValue(new Error("secret fixture URL and token"));
    vi.stubGlobal("fetch",fetchMock);
    const r=await handleCityPostersMaintenance(req(false));
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({error:"supabase_transport_failed",stage:"telegram_maintenance_fetch"});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(runProductionMetaExpiry).not.toHaveBeenCalled();
  });
  it("returns safe 502 when the response stream fails",async()=>{
    const fetchMock=vi.fn().mockResolvedValue({text:vi.fn().mockRejectedValue(new Error("private details"))});
    vi.stubGlobal("fetch",fetchMock);
    const r=await handleCityPostersMaintenance(req());
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({error:"supabase_transport_failed",stage:"telegram_maintenance_read"});
    expect(runProductionMetaExpiry).not.toHaveBeenCalled();
  });
  it("dry run preserves exact Edge transport and skips Meta",async()=>{
    const fetchMock=vi.fn().mockResolvedValue(new Response(JSON.stringify({ok:true}),{status:200,headers:{"Content-Type":"application/json"}}));
    vi.stubGlobal("fetch",fetchMock);
    const r=await handleCityPostersMaintenance(req());
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({telegram:{ok:true},metaExpiry:{disabled:true}});
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({action:"maintain_city_poster_publications",limit:1,dry_run:true});
    expect(runProductionMetaExpiry).not.toHaveBeenCalled();
  });
  it("preserves upstream HTTP status, not mislabeled as transport failure",async()=>{
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({error:"fixture"}),{status:503})));
    const r=await handleCityPostersMaintenance(req());
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({telegram:{error:"fixture"},metaExpiry:{disabled:true}});
  });
});
