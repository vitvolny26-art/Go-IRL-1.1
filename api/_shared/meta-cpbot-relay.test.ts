import { describe,it,expect,vi } from "vitest";
import { assertCpbotRelayScope, runSocialRelay, summarizeFastRelay, RELAY_ORDER, type ApprovedManifest, type ApprovedRelayRow, type RelayDeps, type RelaySpec } from "./meta-social-relay.js";
import { PAGE_ID,IG_ID,type Placement } from "./meta-omnichannel-publisher.js";
const now=Date.parse("2027-01-01T00:00:00Z");
const expiry="2027-01-04T00:00:00Z",eventId="a1111111-1111-4111-8111-111111111111",revision="social-003-cpbot-"+"a".repeat(32);
const selected:Placement[]=["facebook_story","instagram_story"];
const manifest:ApprovedManifest={reviewKey:"s0review-12345",locale:"cs",caption:"TEST",sourceUpdatedAt:"2026-12-31T12:00:00Z",approvedAt:"2026-12-31T19:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64),
 cpbot_manifest_sha256:"c".repeat(64),cpbot_approval_id:"a1111111-1111-4111-8111-111111111112",cpbot_selected_placements:selected,cpbot_target_map:{facebook_story:"facebook:"+PAGE_ID+":story",instagram_story:"instagram:"+IG_ID+":story"}};
const rows=():ApprovedRelayRow[]=>RELAY_ORDER.map(placement=>({event_id:eventId,revision,placement,status:selected.includes(placement)?"queued":"cancelled",event_expires_at:expiry,expires_at:expiry,provider_id:null,upload_id:null,created_at:new Date(now).toISOString(),updated_at:new Date(now).toISOString(),approval_manifest:structuredClone(manifest)}));
const setup=()=>{const list=rows();const d:RelayDeps={list:async()=>structuredClone(list),checkCanonical:vi.fn(async()=>{}),checkAsset:vi.fn(async()=>{}),preflight:vi.fn(async()=>{}),update:vi.fn(async(row,expected,patch)=>{const old=list.find(r=>r.placement===row.placement)!;if(old.status!==expected||old.provider_id!==row.provider_id||old.upload_id!==row.upload_id)return false;Object.assign(old,patch);return true;}),begin:vi.fn(async (p,journal)=>{const id=p.startsWith("facebook")?"123456":"234567";await journal(id);return p.startsWith("facebook")?{providerId:"123456_123456",uploadId:id}:{pending:true as const,uploadId:id};}),poll:vi.fn(async()=> "FINISHED"),finishIg:vi.fn(async id=>({providerId:id,uploadId:id})),verifyPresent:vi.fn(async()=>true)};
return {list,d,spec:{eventId,revision,expiresAt:expiry,cpbotSelected:selected,cpbotEnabled:true} satisfies RelaySpec}};
describe("CPBot exact existing Meta Relay",()=>{
 it("checks actual pinned Meta page/IG destinations and selection",()=>{expect(assertCpbotRelayScope(rows(),manifest,revision)).toEqual(selected);expect(()=>assertCpbotRelayScope(rows(),{...manifest,cpbot_target_map:{...manifest.cpbot_target_map,instagram_story:"instagram:99999:story"}},revision)).toThrow("meta_cpbot_scope_invalid")});
 it("rejects an unselected queued placement",()=>{const r=rows();r[0].status="queued";expect(()=>assertCpbotRelayScope(r,manifest,revision)).toThrow("meta_cpbot_scope_invalid")});
 it("rejects unselected upload or provider receipt",()=>{const r=rows();r[0].upload_id="123456";expect(()=>assertCpbotRelayScope(r,manifest,revision)).toThrow("meta_cpbot_scope_invalid")});
 it("flag off sends nothing and reports deferred",async()=>{const {d,spec,list}=setup();const result=await runSocialRelay(d,now,{...spec,cpbotEnabled:false});expect(d.begin).not.toHaveBeenCalled();expect(summarizeFastRelay(list,{eventId,revision,reviewKey:manifest.reviewKey},result).state).toBe("deferred")});
 it("normal scheduled runner skips all unselected placements; only two chosen stories",async()=>{const {d,spec,list}=setup();const result=await runSocialRelay(d,now,spec);expect(result.facebook_feed).toBe("cancelled");expect(result.instagram_feed).toBe("cancelled");expect(vi.mocked(d.begin).mock.calls.map(x=>x[0])).toEqual(selected);expect(list[0].status).toBe("cancelled");await runSocialRelay(d,now,spec);expect(vi.mocked(d.begin).mock.calls).toHaveLength(2);expect(list.filter(x=>x.status==="published").length).toBe(2);expect(summarizeFastRelay(list,{eventId,revision,reviewKey:manifest.reviewKey},{}).state).toBe("terminal")});
 it("legacy manifest remains unchanged",()=>{const legacy=structuredClone(manifest);delete legacy.cpbot_manifest_sha256;delete legacy.cpbot_approval_id;delete legacy.cpbot_selected_placements;delete legacy.cpbot_target_map;expect(assertCpbotRelayScope(rows(),legacy,"social-003-legacytest")).toBeUndefined()});
});

const setupAll=()=>{
 const {list,d,spec}=setup();
 for(const r of list)r.status="queued";
 const all=[...RELAY_ORDER];
 vi.mocked(d.begin).mockImplementation(async(p,journal)=>{
  const id=String(100000+all.indexOf(p));
  await journal(id);
  return p.startsWith("instagram")?{pending:true,uploadId:id}:{providerId:id+"_123456",uploadId:id};
 });
 return {list,d,spec:{...spec,cpbotSelected:all}};
};
describe("CPBot independent placement recovery",()=>{
 it("dispatches all four exact placements and finishes IG containers without duplicate posts",async()=>{
  const {list,d,spec}=setupAll();
  await runSocialRelay(d,now,spec);
  expect(vi.mocked(d.begin).mock.calls.map(x=>x[0])).toEqual(RELAY_ORDER);
  await runSocialRelay(d,now,spec);
  await runSocialRelay(d,now,spec);
  expect(list.every(x=>x.status==="published")).toBe(true);
  expect(d.begin).toHaveBeenCalledTimes(4);
  expect(d.finishIg).toHaveBeenCalledTimes(2);
 });
 it("an ambiguous first send holds only that channel, never resends it and lets three siblings finish",async()=>{
  const {list,d,spec}=setupAll();
  const base=vi.mocked(d.begin).getMockImplementation()!;
  vi.mocked(d.begin).mockImplementation(async(p,journal)=>{
   if(p==="facebook_feed")throw Error("meta_transport_timeout");
   return base(p,journal);
  });
  await runSocialRelay(d,now,spec);await runSocialRelay(d,now,spec);
  expect(list.find(x=>x.placement==="facebook_feed")?.status).toBe("needs_review");
  expect(list.filter(x=>x.status==="published")).toHaveLength(3);
  expect(vi.mocked(d.begin).mock.calls.filter(x=>x[0]==="facebook_feed")).toHaveLength(1);
  expect(d.begin).toHaveBeenCalledTimes(4);
 });
 it("a known receipt with lost readback never triggers a repeated provider POST",async()=>{
  const {list,d,spec}=setupAll();
  vi.mocked(d.verifyPresent).mockImplementation(async p=>p!=="facebook_feed");
  await runSocialRelay(d,now,spec);await runSocialRelay(d,now,spec);
  expect(list.find(x=>x.placement==="facebook_feed")?.status).toBe("published_pending_verification");
  expect(list.filter(x=>x.status==="published")).toHaveLength(3);
  vi.mocked(d.verifyPresent).mockResolvedValue(true);
  await runSocialRelay(d,now,spec);
  expect(list.every(x=>x.status==="published")).toBe(true);
  expect(d.begin).toHaveBeenCalledTimes(4);
 });
 it("retains global canonical fail-closed but isolates a placement hash failure",async()=>{
  const {list,d,spec}=setupAll();
  vi.mocked(d.checkAsset).mockImplementation(async p=>{if(p==="facebook_feed")throw Error("meta_relay_asset_changed")});
  await runSocialRelay(d,now,spec);await runSocialRelay(d,now,spec);
  expect(list.find(x=>x.placement==="facebook_feed")?.status).toBe("queued");
  expect(list.filter(x=>x.status==="published")).toHaveLength(3);
  expect(vi.mocked(d.begin).mock.calls.some(x=>x[0]==="facebook_feed")).toBe(false);
  const fresh=setupAll();vi.mocked(fresh.d.checkCanonical).mockRejectedValue(Error("meta_relay_source_changed"));
  await runSocialRelay(fresh.d,now,fresh.spec);
  expect(fresh.d.begin).not.toHaveBeenCalled();
 });
 it("skips a held channel even with the one-send fast budget",async()=>{
  const {list,d,spec}=setupAll();list[0].status="needs_review";
  await runSocialRelay(d,now,spec,1);
  expect(vi.mocked(d.begin).mock.calls.map(x=>x[0])).toEqual(["instagram_feed"]);
 });
});
