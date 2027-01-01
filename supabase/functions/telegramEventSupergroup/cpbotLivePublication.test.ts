import {describe,it,expect,vi} from "vitest";
import {createHmac} from "node:crypto";
import { cpbotSyntheticJpeg } from "./cpbotSyntheticJpegFixture";
import {canonicalJson,sha256} from "./cpbotChannelTransport.ts";
import {handleCpbotLive,readSealedAsset,readEventCatalogue} from "./cpbotLivePublication.ts";
const projectUrl="https://tygfsvjkznypilfyyvdc.supabase.co",root=projectUrl+"/storage/v1/object/public/city-posters-media/";
const now=()=>Date.parse("2027-01-01T00:00:00Z"),secret="a".repeat(64),id="a1111111-1111-4111-8111-111111111111";
const bytes=new Uint8Array(cpbotSyntheticJpeg);
const identity={eventId:id,cityId:"olomouc",slug:"isolated",startsAt:"2099-01-01T10:00:00Z",endsAt:"2099-01-01T11:00:00Z",coverUrl:root+"cover.jpg",portraitUrl:root+"portrait.jpg",officialUrl:"https://example.invalid/event",timezone:"Europe/Prague"};
const apiRow={event_id:id,city_id:"olomouc",canonical_slug:"isolated",starts_at:identity.startsAt,ends_at:identity.endsAt,hero_media_url:identity.coverUrl,occurrence_url:identity.officialUrl,timezone:identity.timezone};
async function fixture(ch:"site"|"telegram"){
 const asset=await sha256(bytes),caption=await sha256("approved");
 const target=ch==="site"?"site:olomouc/isolated":"telegram:-1000000000001:9";
 const manifest=canonicalJson({schema_version:2,canonical_event_uuid:id,event_revision:"r1",media_revision:"m1",selected_channels:[ch],channels:[{channel:ch,target,rights_verified:true,caption_sha256:caption,asset_sha256:asset}]});
 const wire={schema_version:2,origin:"afishi",service:ch==="site"?"existing_goirl_site":"existing_telegram",operation:"publish.channel",request_id:"request",canonical_manifest_json:manifest,attempt:1,testOnly:false,publicationAllowed:true,service_envelope:{schema_version:2,request_id:"request",origin:"afishi",operation:"publish.channel",canonical_event_uuid:id,event_revision:"r1",media_revision:"m1",manifest_sha256:await sha256(manifest),approval_id:"a1",approval_revision:2,queue_key:"live-isolated",expected_queue_version:4,queue_revision:"q4r2",queue_claim:"q4r2",channel:ch,target,caption_sha256:caption,asset_sha256:asset,publication_key:"b".repeat(64),expected_journal_version:3,claim_token:"a1111111-1111-4111-8111-111111111112",testOnly:false,publicationAllowed:true}};
 const seal={site:identity,kind:"event",coverSha:asset,portraitSha:asset,telegramAssetUrl:root+"telegram.jpg",caption:"approved",telegram:{chatId:-1000000000001,threadId:9}};
 let reserved=false,ledger:Record<string,unknown>|null=null,promoted=ch==="telegram";
 const port=vi.fn(async(op:string,_w:unknown,_d:string,p?:Record<string,unknown>)=>{
  if(op==="reserve"){if(reserved)return {status:"HOLD"};reserved=true;return {status:"RESERVED",seal,leaseUntil:new Date(now()+60000).toISOString(),siteReceiptVerified:promoted};}
  if(op==="promote_site"){promoted=true;return {status:"STORED",eventId:id};}
  if(op==="read_site")return promoted?{status:"READ",seal}:{status:"HOLD"};
  if(op==="read_telegram")return ledger?{status:"READ",ledger}:{status:"ABSENT"};
  if(op==="record_telegram"){ledger={...p,eventId:id,publicationKey:wire.service_envelope.publication_key,deletedAt:null,lastError:null};return {status:"STORED"};}
  return {status:"STORED"};
 });
 const telegram=vi.fn(async()=>({chat:{id:-1000000000001},message_thread_id:9,message_id:123}));
 const fetcher=vi.fn(async (url:RequestInfo|URL)=>String(url).includes("/rpc/")?Response.json([apiRow]):new Response(Uint8Array.from(bytes),{headers:{"content-type":"image/jpeg"}}));
 const cfg={enabled:true,projectUrl,secret,port,anonKey:"local-fake-anon",telegram:telegram as never,fetcher:fetcher as typeof fetch,now};
 const signed=async (w=wire,signature?:string)=>{
  const raw=canonicalJson({action:"cpbot_live_channel_dispatch",wire_request:w,request_sha256:await sha256(canonicalJson(w))}),ts=String(now());
  const sig=signature??createHmac("sha256",secret).update("cpbot-c065-live-v1\n"+ts+"\n"+await sha256(raw)).digest("hex");
  return new Request("https://example.invalid/edge",{method:"POST",body:raw,headers:{"content-type":"application/json","x-cpbot-live-time":ts,"x-cpbot-live-signature":sig}});
 };
 return {cfg,wire,signed,port,telegram,fetcher};
}
describe("C06.5 signed live boundary, local mock provider",()=>{
 it("disabled or wrong project performs no IO",async()=>{const f=await fixture("site");expect((await handleCpbotLive(await f.signed(),{...f.cfg,enabled:false})).status).toBe(503);expect((await handleCpbotLive(await f.signed(),{...f.cfg,projectUrl:"https://fgajrdwtpvmhgnxhwjqs.supabase.co"})).status).toBe(503);expect(f.port).not.toHaveBeenCalled()});
 it("bad HMAC performs no IO",async()=>{const f=await fixture("site");expect((await handleCpbotLive(await f.signed(f.wire,"b".repeat(64)),f.cfg)).status).toBe(403);expect(f.port).not.toHaveBeenCalled()});
 it("site-only: public RPC and exact asset bytes, no Telegram",async()=>{const f=await fixture("site");const r=await handleCpbotLive(await f.signed(),f.cfg);expect(r.status).toBe(200);expect((await r.json()).receipt).toMatchObject({proof:"verified",independent_readback:true});expect(f.telegram).not.toHaveBeenCalled();expect(f.port.mock.calls.map(x=>x[0])).toEqual(["reserve","promote_site","read_site","finish"]);expect(f.fetcher.mock.calls.some(x=>String(x[0]).includes("/rpc/city_posters_event_by_slug"))).toBe(true)});
 it("Telegram only: one strict provider call; independent receipt readback",async()=>{const f=await fixture("telegram");const r=await handleCpbotLive(await f.signed(),f.cfg);expect(r.status).toBe(200);expect((await r.json()).receipt).toMatchObject({proof:"verified",provider_ref:"telegram:-1000000000001:123"});expect(f.telegram).toHaveBeenCalledTimes(1);expect(f.port.mock.calls.map(x=>x[0])).toEqual(["reserve","read_site","read_telegram","begin_telegram","record_telegram","read_telegram","finish"]);expect((await handleCpbotLive(await f.signed(),f.cfg)).status).toBe(409);expect(f.telegram).toHaveBeenCalledTimes(1)});
 it("provider timeout produces unknown and no second send",async()=>{const f=await fixture("telegram");f.telegram.mockRejectedValueOnce(Error("timeout"));const r=await handleCpbotLive(await f.signed(),f.cfg);expect((await r.json()).receipt.proof).toBe("unknown");expect((await handleCpbotLive(await f.signed(),f.cfg)).status).toBe(409);expect(f.telegram).toHaveBeenCalledTimes(1)});
 it("wrong original bytes block Site before promotion",async()=>{const f=await fixture("site");f.fetcher.mockResolvedValueOnce(new Response("not image",{headers:{"content-type":"image/jpeg"}}));expect((await handleCpbotLive(await f.signed(),f.cfg)).status).toBe(409);expect(f.port.mock.calls.map(x=>x[0])).toEqual(["reserve"])});
 it("rejects arbitrary media URL",async()=>{const fetcher=vi.fn();expect(await readSealedAsset("https://example.invalid/file.jpg","a".repeat(64),fetcher as never)).toBeNull();expect(fetcher).not.toHaveBeenCalled()});
 it("public RPC wrong event fails closed",async()=>{expect(await readEventCatalogue(identity,"fake",async()=>Response.json([{...apiRow,event_id:"wrong"}]))).toBeNull()});
});
