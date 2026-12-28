import {createHash} from "node:crypto";
import sharp from "sharp";
import {beforeAll,describe,expect,it,vi} from "vitest";
import {advanceCompactFeed,claimCompactPreview,parseCompactAdvance,productionCompactRelease,type CompactAdvance,type CompactDeps} from "./meta-prepared-compact.js";
import {RELAY_ORDER,type ApprovedRelayRow} from "./meta-social-relay.js";
const now=Date.parse("2026-12-28T17:00:00Z"),id="3b172dd9-d5e2-4328-86a4-d4107a6359fc",profile="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",service="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",rev="social-003-prepared-"+"c".repeat(32);
const iso=(n:number)=>new Date(n).toISOString(),digest=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
let feed:Buffer,x:CompactAdvance;
beforeAll(async()=>{
 feed=await sharp({create:{width:1200,height:900,channels:3,background:"blue"}}).jpeg().toBuffer();
 const caption="Fixture masáže\nhttps://go-irl.fun/master/massage/fixture/cs";
 x={request:{campaignId:id,profileId:profile,caption,sourceFingerprint:"a".repeat(64),feedSha256:digest(feed)},revision:rev,expiresAt:iso(now+86400000),manifest:{reviewKey:"s0review-"+BigInt("0x"+"c".repeat(16)).toString(),locale:"cs",caption,sourceUpdatedAt:iso(now-60000),feedSha256:digest(feed),storySha256:"",approvedAt:iso(now-1000),sourceKind:"master",sourceSlug:"fixture",occurrenceId:service,sourceFingerprint:"a".repeat(64),preparedFeed:true,masterProfession:"massage",catalogFingerprint:"b".repeat(64)}};
});
const fixture=()=>{
 const rows:ApprovedRelayRow[]=[], trace:string[]=[];
 const d:CompactDeps={
 read:vi.fn(async()=>structuredClone(rows)),
 preflight:vi.fn(async()=>({...x.manifest,preparedFeed:true,publicationAllowed:false,id,profileId:profile,revision:rev,expiresAt:x.expiresAt})),
 privateRead:vi.fn(async()=>feed),
 publicPutExact:vi.fn(async(path)=>{trace.push(path)}),
 publicRead:vi.fn(async()=>feed),
 enqueue:vi.fn(async(o)=>{for(const p of RELAY_ORDER)rows.push({event_id:id,revision:rev,placement:p,status:p.endsWith("_story")?"cancelled":"queued",event_expires_at:x.expiresAt,expires_at:x.expiresAt,upload_id:null,provider_id:null,created_at:iso(now),updated_at:iso(now),approval_manifest:o.manifest});}),
 step:vi.fn(async()=>{const r=rows.find(p=>p.status==="queued");if(r){trace.push(r.placement);r.status="published";r.provider_id=r.placement==="facebook_feed"?"123456_123456":"123456789";}}),
 };
 return {d,rows,trace};
};
describe("SOCIAL018 compact prepared feed, all external dependencies mocked",()=>{
 it("1/2 then 2/2; exact replay reports terminal, never resends or restages",async()=>{
  const {d,rows,trace}=fixture();
  expect(await advanceCompactFeed(x,d,now)).toMatchObject({state:"pending",published:1});
  expect(await advanceCompactFeed(x,d,now+1000)).toMatchObject({state:"published_verified_feeds_stories_skipped",published:2});
  expect(await advanceCompactFeed(x,d,now+2000)).toMatchObject({published:2});
  expect(trace).toEqual(["meta-social/olomouc/"+id+"/"+rev+"/feed.jpg","facebook_feed","instagram_feed"]);
  expect(d.enqueue).toHaveBeenCalledTimes(1);expect(d.preflight).toHaveBeenCalledTimes(1);expect(d.step).toHaveBeenCalledTimes(2);
  expect(rows.filter(r=>r.placement.endsWith("_story")).every(r=>r.status==="cancelled"&&r.provider_id===null)).toBe(true);
 });
 it.each(["caption","feedSha256","storySha256","reviewKey","sourceFingerprint"] as const)("rejects mismatched %s",async k=>{
  const {d}=fixture();const y=structuredClone(x);y.manifest[k]="bad";
  expect(parseCompactAdvance(y)).toBeNull();await expect(advanceCompactFeed(y,d,now)).rejects.toThrow();expect(d.publicPutExact).not.toHaveBeenCalled();expect(d.step).not.toHaveBeenCalled();
 });
 it("refuses changed source, expired approvals and unverified preflight",async()=>{
  const {d}=fixture();vi.mocked(d.preflight).mockResolvedValue({...x.manifest,id,profileId:profile,revision:rev,expiresAt:x.expiresAt,publicationAllowed:false,preparedFeed:false});
  await expect(advanceCompactFeed(x,d,now)).rejects.toThrow("compact_preflight_changed");expect(d.publicPutExact).not.toHaveBeenCalled();
  await expect(advanceCompactFeed(x,d,now+86400000)).rejects.toThrow("compact_expired_approval");
 });
 it("hash changes or read-back failure cannot enqueue",async()=>{
  const {d}=fixture();vi.mocked(d.privateRead).mockResolvedValue(Buffer.from("wrong"));await expect(advanceCompactFeed(x,d,now)).rejects.toThrow();expect(d.publicPutExact).not.toHaveBeenCalled();
  vi.mocked(d.privateRead).mockResolvedValue(feed);vi.mocked(d.publicRead).mockResolvedValue(Buffer.from("wrong"));await expect(advanceCompactFeed(x,d,now)).rejects.toThrow("compact_public_readback_mismatch");expect(d.enqueue).not.toHaveBeenCalled();expect(d.step).not.toHaveBeenCalled();
 });
 it("wrong stored manifest and uncancelled story block before provider",async()=>{
  const {d,rows}=fixture();await advanceCompactFeed(x,d,now);vi.mocked(d.step).mockClear();
  rows[2].status="queued";await expect(advanceCompactFeed(x,d,now)).rejects.toThrow("meta_prepared_feed_story_scope_invalid");expect(d.step).not.toHaveBeenCalled();
  rows[2].status="cancelled";rows[0].approval_manifest={...rows[0].approval_manifest,caption:"changed"};await expect(advanceCompactFeed(x,d,now)).rejects.toThrow();expect(d.step).not.toHaveBeenCalled();
 });
});

describe("SOCIAL018 immutable private preview reservation",()=>{
 it("blocks duplicate review claims and does not mutate prepared input",async()=>{
  const path=new Set<string>();const deps={preflight:vi.fn(async()=>({...x.manifest,id,revision:rev,preparedFeed:true,publicationAllowed:false})),readExact:vi.fn(async()=>feed),claim:vi.fn(async(p:string,b:Uint8Array)=>{expect(digest(b)).toBe(x.request.feedSha256);if(path.has(p))return false;path.add(p);return true;})};
  expect(await claimCompactPreview(x.request,deps)).toMatchObject({previewClaimed:true,publicationAllowed:false});
  await expect(claimCompactPreview(x.request,deps)).rejects.toThrow("compact_preview_already_reserved");
  expect([...path]).toEqual(["social-approval/"+x.manifest.reviewKey+"/feed.jpg"]);
 });
 it("blocks tampered preview before reservation",async()=>{
  const deps={preflight:vi.fn(async()=>({...x.manifest,id,revision:rev,preparedFeed:true,publicationAllowed:false})),readExact:vi.fn(async()=>Buffer.from("tamper")),claim:vi.fn(async()=>true)};
  await expect(claimCompactPreview(x.request,deps)).rejects.toThrow();expect(deps.claim).not.toHaveBeenCalled();
 });
});


describe("SOCIAL018 recovery and release scope",()=>{
 it("takes the exact parent only from an explicit wrapper",async()=>{
  const deps={preflight:vi.fn(async()=>({...x.manifest,id,revision:rev,preparedFeed:true,publicationAllowed:false})),readExact:vi.fn(async()=>feed),claim:vi.fn(async()=>true)};
  await claimCompactPreview({request:x.request,parentReviewKey:"s0review-123"},deps);
  expect(deps.claim).toHaveBeenCalledWith(expect.any(String),feed,expect.any(Object),"s0review-123");
  await expect(claimCompactPreview({request:x.request,parentReviewKey:"bad"},deps)).rejects.toThrow("compact_preview_invalid_parent");
  await expect(claimCompactPreview({request:x.request,jpegBase64:"tamper"},deps)).rejects.toThrow("compact_preview_invalid_jpeg");
 });
 it("partial cleanup cannot call release RPC",async()=>{
  const rpc=vi.fn(async()=>({data:true,error:null}));const db={rpc} as unknown as Parameters<typeof productionCompactRelease>[0];
  const proof={eventId:id,revision:rev,reviewKey:x.manifest.reviewKey,cleanupDone:false};
  expect(await productionCompactRelease(db,proof)).toMatchObject({released:false});expect(rpc).not.toHaveBeenCalled();
  expect(await productionCompactRelease(db,{...proof,cleanupDone:true})).toMatchObject({released:true});expect(rpc).toHaveBeenCalledTimes(1);
  await expect(productionCompactRelease(db,{...proof,reviewKey:"s0review-1",cleanupDone:true})).rejects.toThrow("compact_release_scope");expect(rpc).toHaveBeenCalledTimes(1);
 });
});
