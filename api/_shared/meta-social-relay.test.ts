import {describe,it,expect,vi} from "vitest";
import {parseFastRelayTarget,assertFastRelayScope,summarizeFastRelay,runSocialRelay,approvedActivityCard,verifyApprovedActivityAsset,RELAY_ORDER,RELAY_EXPIRY,RELAY_REVISION,type RelayRow,type RelayDeps} from "./meta-social-relay.js";
import {PILOT_ACTIVITY_ID} from "./instagram-city-poster-pilot.js";
const now=Date.parse("2026-12-26T05:00:00Z");
function initial():RelayRow[]{return RELAY_ORDER.map(placement=>({event_id:PILOT_ACTIVITY_ID,revision:RELAY_REVISION,placement,status:"queued",event_expires_at:RELAY_EXPIRY,expires_at:RELAY_EXPIRY,provider_id:null,upload_id:null,created_at:new Date(now).toISOString(),updated_at:new Date(now).toISOString()}));}
function deps(rows=initial()):RelayDeps{return {list:vi.fn().mockResolvedValue(rows),checkCanonical:vi.fn(),checkAsset:vi.fn(),preflight:vi.fn(),update:vi.fn().mockResolvedValue(true),begin:vi.fn(async(p,journal)=>{await journal("123456");return p.startsWith("instagram")?{pending:true as const,uploadId:"123456"}:{providerId:"123456_123457",uploadId:"123456"};}),poll:vi.fn().mockResolvedValue("FINISHED"),finishIg:vi.fn().mockResolvedValue({providerId:"123458",uploadId:"123456"}),verifyPresent:vi.fn().mockResolvedValue(true)};}
describe("Owner-approved Meta social relay",()=>{
 it("does not publish without the queued exact job",async()=>{const d=deps([]);expect(await runSocialRelay(d,now)).toEqual({});expect(d.begin).not.toHaveBeenCalled();});
 it("Facebook first; journals Instagram as uploaded and stops",async()=>{const d=deps();expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"published",instagram_feed:"uploaded"});expect(vi.mocked(d.begin).mock.calls.map(x=>x[0])).toEqual(["facebook_feed","instagram_feed"]);expect(d.finishIg).not.toHaveBeenCalled();});
 it("uses existing exact container after FINISHED and continues to stories",async()=>{const r=initial();r[0].status="published";r[1].status="uploaded";r[1].upload_id="123456";const d=deps(r);expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"published",instagram_feed:"published",facebook_story:"published",instagram_story:"uploaded"});expect(d.finishIg).toHaveBeenCalledWith("123456");expect(vi.mocked(d.begin).mock.calls.map(x=>x[0])).toEqual(["facebook_story","instagram_story"]);});
 it("does not publish unready container, nor allocate a duplicate",async()=>{const r=initial();r[0].status="published";r[1].status="uploaded";r[1].upload_id="123456";const d=deps(r);vi.mocked(d.poll).mockResolvedValue("IN_PROGRESS");expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"published",instagram_feed:"uploaded"});expect(d.finishIg).not.toHaveBeenCalled();expect(d.begin).not.toHaveBeenCalled();});
 it("losing claim avoids any transport",async()=>{const d=deps();vi.mocked(d.update).mockResolvedValue(false);expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"already_claimed"});expect(d.begin).not.toHaveBeenCalled();});
 it("blocks tampered asset and changed canonical source",async()=>{const d=deps();vi.mocked(d.checkAsset).mockRejectedValue(new Error("digest"));expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"prerequisite_pending"});expect(d.begin).not.toHaveBeenCalled();});
 it("checks exact provider presence before any next placement",async()=>{const d=deps();vi.mocked(d.verifyPresent).mockResolvedValue(false);expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"published_pending_verification"});expect(d.begin).toHaveBeenCalledTimes(1);});
 it("readback retry never recreates an existing post",async()=>{const r=initial();r[0].status="published_pending_verification";r[0].provider_id="123456_123457";const d=deps(r);vi.mocked(d.verifyPresent).mockResolvedValue(false);expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"published_pending_verification"});expect(d.begin).not.toHaveBeenCalled();});
 it("ambiguous POST is not repeated",async()=>{const d=deps();vi.mocked(d.begin).mockRejectedValue(new Error("timeout"));expect(await runSocialRelay(d,now)).toEqual({facebook_feed:"needs_review"});expect(d.begin).toHaveBeenCalledTimes(1);});
 it("rejects foreign revision",async()=>{const r=initial();r[0].revision="other";const d=deps(r);await expect(runSocialRelay(d,now)).rejects.toThrow("meta_relay_scope_invalid");expect(d.begin).not.toHaveBeenCalled();});
 it("skips expired jobs",async()=>{const d=deps();await runSocialRelay(d,Date.parse(RELAY_EXPIRY));expect(d.begin).not.toHaveBeenCalled();});
});

describe("SOCIAL003 approved manifest",()=>{
 const spec={eventId:"3b172dd9-d5e2-4328-86a4-d4107a6359fc",revision:"social-003-review-123456",expiresAt:RELAY_EXPIRY};
 const m={reviewKey:"s0review-999",locale:"cs",caption:"Volejbal\n\nhttps://go-irl.fun/e/"+spec.eventId,sourceUpdatedAt:"2026-12-25T12:00:00Z",approvedAt:"2026-12-25T13:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64)};
 it("builds exact revision assets and a native Facebook link",()=>{const c=approvedActivityCard(spec,m);expect(c.imageUrl).toContain(spec.eventId+"/"+spec.revision+"/feed.jpg");expect(c.facebookFeedLink).toBe("https://go-irl.fun/e/"+spec.eventId+"/cs?source=facebook&medium=post");});
 it("rejects unrelated links, altered revision or invalid hashes",()=>{expect(()=>approvedActivityCard(spec,{...m,caption:"https://other.example"})).toThrow();expect(()=>approvedActivityCard({...spec,revision:"../bad"},m)).toThrow();expect(()=>approvedActivityCard(spec,{...m,feedSha256:"x"})).toThrow();});
 it("runs exact approved group through existing journal and never crosses identity",async()=>{const rows=initial().map(r=>({...r,event_id:spec.eventId,revision:spec.revision}));const d=deps(rows);expect(await runSocialRelay(d,now,spec)).toEqual({facebook_feed:"published",instagram_feed:"uploaded"});await expect(runSocialRelay(d,now)).rejects.toThrow("meta_relay_scope_invalid");});
 it("refuses mismatching bytes before publishing",async()=>{const f=vi.fn().mockResolvedValue(new Response(new Uint8Array([255,216,255,217]),{headers:{"content-type":"image/jpeg"}}));await expect(verifyApprovedActivityAsset(spec,m,"facebook_feed",f)).rejects.toThrow("meta_relay_asset_changed");});
});

describe("SOCIAL006 exhibition manifest",()=>{
 const spec={eventId:"3bc82571-fad6-43eb-9420-c8ca4e76d903",revision:"social-003-exhibition-123456",expiresAt:"2027-03-21T23:00:00Z"};
 const slug="kvarky-a-skvarky-olomouc-756aebe78e";
 const link="https://go-irl.fun/city-posters?detail="+slug;
 const m={reviewKey:"s0review-999",locale:"cs",caption:"Kvarky a škvarky\n\n"+link,sourceUpdatedAt:"2026-12-19T12:15:16Z",approvedAt:"2026-12-26T08:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64),sourceKind:"event" as const,sourceSlug:slug,occurrenceId:"40cf95d5-0c48-42ab-a6f2-76a5130bbf2a",sourceFingerprint:"c".repeat(64)};
 it("uses exact Afisha detail route and occurrence expiry",()=>{const card=approvedActivityCard(spec,m);expect(card.facebookFeedLink).toBe(link+"&source=facebook&medium=post");expect(card.expiresAt).toBe(spec.expiresAt);expect(card.imageUrl).toContain(spec.eventId+"/"+spec.revision+"/feed.jpg");});
 it("rejects noncanonical activity or altered source metadata",()=>{expect(()=>approvedActivityCard(spec,{...m,caption:"https://go-irl.fun/e/"+spec.eventId})).toThrow();expect(()=>approvedActivityCard(spec,{...m,sourceSlug:"../foreign"})).toThrow();expect(()=>approvedActivityCard(spec,{...m,occurrenceId:"unknown"})).toThrow();expect(()=>approvedActivityCard(spec,{...m,sourceFingerprint:"bad"})).toThrow();});
});

describe("Fast exact review publication",()=>{
 const target={eventId:"3b172dd9-d5e2-4328-86a4-d4107a6359fc",revision:"social-003-review-123456",reviewKey:"s0review-999"};
 const spec={eventId:target.eventId,revision:target.revision,expiresAt:RELAY_EXPIRY};
 const manifest={reviewKey:target.reviewKey,locale:"cs",caption:"Volejbal\n\nhttps://go-irl.fun/e/"+target.eventId,sourceUpdatedAt:"2026-12-25T12:00:00Z",approvedAt:"2026-12-25T13:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64)};
 const packet=()=>initial().map(r=>({...r,event_id:target.eventId,revision:target.revision,approval_manifest:{...manifest}}));
 it("rejects broad, foreign, legacy, malformed targets and altered manifests",()=>{
  expect(parseFastRelayTarget(target)).toEqual(target);
  for(const v of [null,[],{}, {...target,all:true},{...target,revision:RELAY_REVISION},{...target,eventId:"../foreign"},{...target,reviewKey:"x"}])expect(parseFastRelayTarget(v)).toBeNull();
  expect(()=>assertFastRelayScope([],target)).toThrow();
  expect(()=>assertFastRelayScope(packet(),{...target,reviewKey:"s0review-1000"})).toThrow();
  const r=packet();r[1].approval_manifest.caption="changed";
  expect(()=>assertFastRelayScope(r,target)).toThrow();
  const foreign=packet();foreign[1].event_id=PILOT_ACTIVITY_ID;
  expect(()=>assertFastRelayScope(foreign,target)).toThrow();
 });
 it("advances the four placements in sequence with readback and never recreates IG containers",async()=>{
  const db=packet(),actions:string[]=[];
  const d=deps();
  d.list=async()=>structuredClone(db);
  d.update=async(row,expected,patch)=>{
   const current=db.find(r=>r.placement===row.placement)!;
   if(current.status!==expected||current.upload_id!==row.upload_id||current.provider_id!==row.provider_id)return false;
   Object.assign(current,patch);return true;
  };
  d.begin=async(p,journal)=>{actions.push("begin:"+p);const id=String(123456+RELAY_ORDER.indexOf(p));await journal(id);return p.startsWith("instagram")?{pending:true,uploadId:id}:{uploadId:id,providerId:"123456_"+id};};
  d.poll=async(id)=>{actions.push("poll:"+id);return "FINISHED";};
  d.finishIg=async(id)=>{actions.push("finish:"+id);return {uploadId:id,providerId:id};};
  d.verifyPresent=async(p)=>{actions.push("verify:"+p);return true;};
  const states=[];
  for(let i=0;i<6;i++){
   const results=await runSocialRelay(d,now,spec,1);
   states.push(summarizeFastRelay(db,target,results));
  }
  expect(states.map(x=>x.published)).toEqual([1,1,2,3,3,4]);
  expect(states.map(x=>x.retryAfterSeconds)).toEqual([0,15,0,0,15,0]);
  expect(states.at(-1)?.state).toBe("terminal");
  expect(actions).toEqual(["begin:facebook_feed","verify:facebook_feed","begin:instagram_feed","poll:123457","finish:123457","verify:instagram_feed","begin:facebook_story","verify:facebook_story","begin:instagram_story","poll:123459","finish:123459","verify:instagram_story"]);
  await runSocialRelay(d,now,spec,1);
  expect(actions).toHaveLength(12);
 });
 it("concurrent normal cron + fast step only claim one transport and require successful readback",async()=>{
  const db=packet(),d=deps();d.list=async()=>structuredClone(db);
  d.update=async(row,expected,patch)=>{
   const current=db.find(r=>r.placement===row.placement)!;
   if(current.status!==expected||current.upload_id!==row.upload_id||current.provider_id!==row.provider_id)return false;
   Object.assign(current,patch);return true;
  };
  vi.mocked(d.verifyPresent).mockResolvedValue(false);
  await Promise.all([runSocialRelay(d,now,spec,1),runSocialRelay(d,now,spec)]);
  expect(d.begin).toHaveBeenCalledTimes(1);
  expect(db[0].status).toBe("published_pending_verification");
  expect(summarizeFastRelay(db,target,{})).toMatchObject({state:"continue",published:0,retryAfterSeconds:15});
  await runSocialRelay(d,now,spec,1);
  expect(d.begin).toHaveBeenCalledTimes(1);
 });
 it("reports no success for ambiguous or retired/invalid receipts; cancellation preserves expiry guards",async()=>{
  const db=packet(); const d=deps(db); db[0].status="needs_review";
  expect(summarizeFastRelay(db,target,{})).toMatchObject({state:"terminal",published:0});
  db[0].status="queued";
  expect(summarizeFastRelay(db,target,{facebook_feed:"prerequisite_pending"})).toMatchObject({state:"deferred"});
  db[0].status="published";
  expect(summarizeFastRelay(db,target,{})).toMatchObject({state:"deferred",published:0});
  await runSocialRelay(d,now,spec,1);expect(d.begin).not.toHaveBeenCalled();
  for(const r of db)r.status="cancelled";
  expect(summarizeFastRelay(db,target,{})).toMatchObject({state:"terminal",published:0});
 });
 it("stale claimed transport becomes needs_review without a repeated POST",async()=>{
  const db=packet();db[0].status="claimed";db[0].updated_at=new Date(now-901000).toISOString();
  const d=deps(db);d.update=vi.fn(async(row,expected,patch)=>{expect(row.placement).toBe("facebook_feed");expect(expected).toBe("claimed");Object.assign(db[0],patch);return true;});
  expect(await runSocialRelay(d,now,spec,1)).toEqual({facebook_feed:"needs_review"});
  expect(d.begin).not.toHaveBeenCalled();expect(d.finishIg).not.toHaveBeenCalled();
  expect(summarizeFastRelay(db,target,{})).toMatchObject({state:"terminal",published:0});
 });
 it("never finishes an IN_PROGRESS IG container, allows only a delayed exact poll",async()=>{
  const db=packet();db[0].status="published";db[0].provider_id="123456_123457";db[1].status="uploaded";db[1].upload_id="123458";
  const d=deps(db);vi.mocked(d.poll).mockResolvedValue("IN_PROGRESS");
  expect(await runSocialRelay(d,now,spec,1)).toEqual({facebook_feed:"published",instagram_feed:"uploaded"});
  expect(d.begin).not.toHaveBeenCalled();expect(d.finishIg).not.toHaveBeenCalled();
  expect(summarizeFastRelay(db,target,{})).toMatchObject({state:"continue",retryAfterSeconds:15,published:1});
 });
});

describe("SOCIAL007 offers and Afisha exact source kinds",()=>{
 const spec={eventId:"2cfe27c4-b67d-42e0-ab13-f2dc6af42ace",revision:"social-003-offer-123456",expiresAt:"2027-01-31T23:00:00Z"};
 const slug="ccc-sleva-40-na-tasky-batohy-a-kufry-olomouc-cea4640fa5",link="https://go-irl.fun/offers?event="+slug+"&city=olomouc";
 const m={reviewKey:"s0review-999",locale:"cs",caption:"CCC\n\n"+link,sourceUpdatedAt:"2026-12-19T11:40:58Z",approvedAt:"2026-12-26T08:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64),sourceKind:"offer" as const,sourceSlug:slug,occurrenceId:"8f4ec2d1-5dc9-4f97-809b-4af51a4114f2",sourceFingerprint:"609332f815a8d0c6c0366303ebb33bdd2a7e35f25945837cfce82adc7fd4c157"};
 it("keeps exact offer city/detail canonical URL and expiry",()=>{const card=approvedActivityCard(spec,m);expect(card.facebookFeedLink).toBe(link+"&source=facebook&medium=post");expect(card.expiresAt).toBe(spec.expiresAt);});
 it("rejects wrong city, missing campaign fingerprint, foreign detail routes",()=>{expect(()=>approvedActivityCard(spec,{...m,caption:"https://go-irl.fun/offers?event="+slug+"&city=brno"})).toThrow();expect(()=>approvedActivityCard(spec,{...m,sourceFingerprint:""})).toThrow();expect(()=>approvedActivityCard(spec,{...m,sourceSlug:"../foreign"})).toThrow();});
 it("supports ordinary Afisha detail without impersonating exhibition or activity",()=>{const caption="concert\nhttps://go-irl.fun/city-posters?detail="+slug;expect(approvedActivityCard(spec,{...m,sourceKind:"afisha",caption}).facebookFeedLink).toBe("https://go-irl.fun/city-posters?detail="+slug+"&source=facebook&medium=post");});
});


describe("SOCIAL008 exact movie and consent-backed master sources",()=>{
 const spec={eventId:"2cfe27c4-b67d-42e0-ab13-f2dc6af42ace",revision:"social-003-source-123456",expiresAt:"2027-01-31T23:00:00Z"};
 const m={reviewKey:"s0review-999",locale:"cs",sourceUpdatedAt:"2026-12-19T11:40:58Z",approvedAt:"2026-12-26T08:00:00Z",feedSha256:"a".repeat(64),storySha256:"b".repeat(64),occurrenceId:"8f4ec2d1-5dc9-4f97-809b-4af51a4114f2",sourceFingerprint:"c".repeat(64)};
 it("preserves exact master landing route without activity locale suffix",()=>{const sourceSlug="beauty-example",link="https://go-irl.fun/beauty/"+sourceSlug;expect(approvedActivityCard(spec,{...m,sourceKind:"master",sourceSlug,caption:"Master\n"+link}).facebookFeedLink).toBe(link+"?source=facebook&medium=post");});
 it("preserves exact cinema deep link and rejects malformed public movie UUID",()=>{const sourceSlug="4b4e2d10-5dc9-4f97-809b-4af51a4114f2",link="https://go-irl.fun/city-posters?movie="+sourceSlug+"&city=olomouc";expect(approvedActivityCard(spec,{...m,sourceKind:"movie",sourceSlug,caption:"Movie\n"+link}).facebookFeedLink).toBe(link+"&source=facebook&medium=post");expect(()=>approvedActivityCard(spec,{...m,sourceKind:"movie",sourceSlug:"not-movie",caption:"https://go-irl.fun/city-posters?movie=not-movie&city=olomouc"})).toThrow();});
 it("rejects absent exact master source proof and wrong city movie link",()=>{expect(()=>approvedActivityCard(spec,{...m,sourceKind:"master",sourceSlug:"beauty-example",caption:"https://go-irl.fun/beauty/beauty-example",sourceFingerprint:""})).toThrow();expect(()=>approvedActivityCard(spec,{...m,sourceKind:"movie",sourceSlug:spec.eventId,caption:"https://go-irl.fun/city-posters?movie="+spec.eventId+"&city=brno"})).toThrow();});
});
