import {createHash} from "node:crypto";
import sharp from "sharp";
import {describe,it,expect,vi,beforeAll} from "vitest";
import {assertPreparedJpeg,parsePreparedMasterStage,parsePreparedMasterRequest,preflightPreparedMasterPair,preparedMasterUrl,type PreparedMasterDeps,type PreparedMasterRequest} from "./meta-prepared-master.js";
import {approvedActivityCard,assertPreparedFeedScope,verifyApprovedActivityAsset,runSocialRelay,RELAY_ORDER,type RelayRow,type RelayDeps} from "./meta-social-relay.js";
import {publishMetaPlacement,verifyMetaPlacementPresent,PAGE_ID} from "./meta-omnichannel-publisher.js";

const now=Date.parse("2026-12-28T15:00:00Z");
const id="3b172dd9-d5e2-4328-86a4-d4107a6359fc",profile="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",service="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const sourceFingerprint="a".repeat(64), catalogFingerprint="b".repeat(64);
const url=preparedMasterUrl("massage","viktor","cs");
const root="https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/social-prepared/";
const sha=(x:Uint8Array)=>createHash("sha256").update(x).digest("hex");
let feed:Buffer,story:Buffer,request:PreparedMasterRequest;
beforeAll(async()=>{
 feed=await sharp({create:{width:1200,height:900,channels:3,background:"blue"}}).jpeg().toBuffer();
 story=await sharp({create:{width:1080,height:1920,channels:3,background:"green"}}).jpeg().toBuffer();
 request={campaignId:id,profileId:profile,sourceFingerprint,caption:"Masáže od 500 Kč\n"+url,feedSha256:sha(feed)};
});
const source=()=>({id,profileId:profile,occurrenceId:service,kind:"master",cityId:"olomouc",city:"Olomouc",status:"published",locale:"cs",legacyRetired:true,sourceSlug:"viktor",sourceFingerprint,sourceUpdatedAt:"2026-12-28T10:00:00Z",startsAt:"2026-12-28T10:00:00Z",expiresAt:"2027-01-11T10:00:00Z",feedImage:root+id+"/"+sha(feed)+".jpg",translations:{}});
const campaign=()=>({id,profileId:profile,serviceId:service,profession:"massage",manual:true,verified:true,ownerEvidence:true,catalogFingerprint,feedSha256:sha(feed)});
const deps=():PreparedMasterDeps=>({source:vi.fn(async()=>source()),manualCampaign:vi.fn(async()=>campaign()),download:vi.fn(async path=>path.endsWith(sha(feed)+".jpg")?feed:story),alreadyQueued:vi.fn(async()=>false)});
describe("SOCIAL017 manual prepared master ingress",()=>{
 it("binds exact campaign and public Czech URL, preserves unmodified bytes and deterministic revision, never sends",async()=>{
  const d=deps(),r=await preflightPreparedMasterPair(request,d,now),r2=await preflightPreparedMasterPair(request,deps(),now);
  expect(r).toMatchObject({preparedFeed:true,publicationAllowed:false,sourceUrl:url,caption:request.caption,feedSha256:request.feedSha256,catalogFingerprint,templateVersion:"goirl-prepared-feed-v1"});
  expect(r2.revision).toBe(r.revision);expect(r).not.toHaveProperty("storySha256");expect(r.feedOnly).toBe(true);expect(d.download).toHaveBeenCalledTimes(1);
  expect(d.download).toHaveBeenCalledWith("social-prepared/"+id+"/"+sha(feed)+".jpg");
 });
 it.each(["ownerEvidence","verified","manual"] as const)("fails closed before any download without %s",async field=>{
  const d=deps();vi.mocked(d.manualCampaign).mockResolvedValue({...campaign(),[field]:false});
  await expect(preflightPreparedMasterPair(request,d,now)).rejects.toThrow("meta_prepared_master_consent_or_source_required");expect(d.download).not.toHaveBeenCalled();
 });
 it("does not accept absent, foreign or stale campaign",async()=>{
  const d=deps();vi.mocked(d.source).mockResolvedValue(null);
  await expect(preflightPreparedMasterPair(request,d,now)).rejects.toThrow();
  vi.mocked(d.source).mockResolvedValue({...source(),sourceFingerprint:"c".repeat(64)});
  await expect(preflightPreparedMasterPair(request,d,now)).rejects.toThrow();
  vi.mocked(d.source).mockResolvedValue({...source(),feedImage:"https://evil.example/feed.jpg"});
  await expect(preflightPreparedMasterPair(request,d,now)).rejects.toThrow();
  expect(d.download).not.toHaveBeenCalled();
 });
 it("rejects old or foreign link, both links, non-standalone canonical",async()=>{
  for(const caption of ["https://go-irl.fun/beauty/viktor",url+"?foo=1",url+"\nhttps://evil.example",url+".",url+"\n"+url]){
   const d=deps();await expect(preflightPreparedMasterPair({...request,caption},d,now)).rejects.toThrow("meta_prepared_master_caption_link");expect(d.download).not.toHaveBeenCalled();
  }
 });
 it("rejects tampered bytes, invalid JPEG, swapped and wrong dimensions",async()=>{
  await expect(assertPreparedJpeg(story,"feed",sha(story))).rejects.toThrow("meta_prepared_asset_dimensions");
  await expect(assertPreparedJpeg(feed,"feed","0".repeat(64))).rejects.toThrow("meta_prepared_asset_hash");
  const invalid=Buffer.from([255,216,255,217]);await expect(assertPreparedJpeg(invalid,"feed",sha(invalid))).rejects.toThrow();
  const d=deps();vi.mocked(d.download).mockResolvedValue(story);await expect(preflightPreparedMasterPair(request,d,now)).rejects.toThrow();
 });
 it("blocks replays after enqueue and consent/catalog changes during download",async()=>{
  const d=deps();vi.mocked(d.alreadyQueued).mockResolvedValue(true);await expect(preflightPreparedMasterPair(request,d,now)).rejects.toThrow("already_queued");expect(d.download).not.toHaveBeenCalled();
  const e=deps();vi.mocked(e.manualCampaign).mockResolvedValueOnce(campaign()).mockResolvedValueOnce({...campaign(),catalogFingerprint:"c".repeat(64)});
  await expect(preflightPreparedMasterPair(request,e,now)).rejects.toThrow("source_changed");
 });
 it("validates strict request and refuses any Story fields",()=>{
  expect(parsePreparedMasterRequest(request)).toEqual(request);
  expect(parsePreparedMasterRequest({...request,storySha256:"c".repeat(64)})).toBeNull();
  expect(parsePreparedMasterRequest({...request,imageUrl:"https://evil.example"})).toBeNull();
  expect(()=>preparedMasterUrl("wrong","viktor","cs")).toThrow();
 });
 it("stages only exact approved feed in private storage after verified rights; no Story fields",async()=>{
  const parsed=parsePreparedMasterStage({request,jpegBase64:feed.toString("base64")});expect(parsed?.jpeg).toEqual(feed);
  expect(parsePreparedMasterStage({request,jpegBase64:"broken"})).toBeNull();
  const d=deps();d.putExact=vi.fn();await preflightPreparedMasterPair(request,d,now,feed);
  expect(d.putExact).toHaveBeenCalledOnce();expect(d.putExact).toHaveBeenCalledWith("social-prepared/"+id+"/"+sha(feed)+".jpg",feed);expect(d.download).toHaveBeenCalledOnce();
  const denied=deps();denied.putExact=vi.fn();vi.mocked(denied.manualCampaign).mockResolvedValue({...campaign(),ownerEvidence:false});
  await expect(preflightPreparedMasterPair(request,denied,now,feed)).rejects.toThrow();expect(denied.putExact).not.toHaveBeenCalled();
 });
 it("keeps localized link in the provider POST and verified readback",async()=>{
  const r=await preflightPreparedMasterPair(request,deps(),now);
  const manifest={reviewKey:"s0review-123",locale:"cs",caption:r.caption,sourceUpdatedAt:String(r.sourceUpdatedAt),approvedAt:new Date(now).toISOString(),
   feedSha256:r.feedSha256,storySha256:"",sourceKind:"master" as const,sourceSlug:"viktor",occurrenceId:service,sourceFingerprint,
   preparedFeed:true as const,masterProfession:"massage",catalogFingerprint:r.catalogFingerprint};
  const spec={eventId:id,revision:r.revision,expiresAt:String(r.expiresAt)},card=approvedActivityCard(spec,manifest);
  expect(card.facebookFeedLink).toBe(url+"?source=facebook&medium=post");expect(card.storyUrl).toBeUndefined();
  const fetcher=vi.fn();await expect(verifyApprovedActivityAsset(spec,manifest,"instagram_story",fetcher)).rejects.toThrow("story_disabled");expect(fetcher).not.toHaveBeenCalled();
  const rows:RelayRow[]=RELAY_ORDER.map(placement=>({event_id:id,revision:spec.revision,event_expires_at:spec.expiresAt,expires_at:spec.expiresAt,placement,status:placement.endsWith("_story")?"cancelled":"queued",provider_id:null,upload_id:null,created_at:new Date(now).toISOString(),updated_at:new Date(now).toISOString()}));
  assertPreparedFeedScope(rows,manifest);expect(()=>assertPreparedFeedScope(rows.map(x=>({...x,status:"queued"})),manifest)).toThrow("story_scope_invalid");
  const journal:RelayDeps={list:vi.fn(async()=>rows),checkCanonical:vi.fn(),checkAsset:vi.fn(),preflight:vi.fn(),update:vi.fn(async()=>true),begin:vi.fn(async(p,onUpload)=>{await onUpload("123456");return {providerId:p.startsWith("facebook")?"123456_123457":"123458",uploadId:"123456"};}),poll:vi.fn(),finishIg:vi.fn(),verifyPresent:vi.fn(async()=>true)};
  await runSocialRelay(journal,now,spec,4);expect(vi.mocked(journal.begin).mock.calls.map(x=>x[0])).toEqual(["facebook_feed","instagram_feed"]);
  expect(()=>approvedActivityCard(spec,{...manifest,caption:"https://go-irl.fun/beauty/viktor"})).toThrow();
  const c={pageToken:"test",userToken:"test",version:"v25.0"};
  const ok=(x:unknown)=>new Response(JSON.stringify(x),{status:200});
  const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:PAGE_ID+"_123457"}));
  await publishMetaPlacement(c,card,"facebook_feed",vi.fn(),f,now);
  expect(new URLSearchParams(f.mock.calls[0][1].body).get("message")).toBe(manifest.caption);
  const read=vi.fn().mockResolvedValue(ok({id:PAGE_ID+"_123457",from:{id:PAGE_ID},message:manifest.caption}));
  expect(await verifyMetaPlacementPresent(c,"facebook_feed",PAGE_ID+"_123457",read,card.facebookFeedLink)).toBe(true);
 });
});
