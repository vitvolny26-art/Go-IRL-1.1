import { cpbotSyntheticJpeg } from "./cpbotSyntheticJpegFixture";
import { describe, expect, it, vi } from "vitest";
import { canonicalJson, createApprovedPhotoSender, dispatchCpbotChannel, readExactPublicSite,
  sha256, type CpbotTransportPorts, type Reservation } from "./cpbotChannelTransport";

const bytes = new Uint8Array(cpbotSyntheticJpeg);
const caption="TEST fixture only";
const eventId="00000000-0000-4061-8000-000000000001";
const token="00000000-0000-4061-8007-000000000001";
const identity={eventId,cityId:"olomouc",slug:"cpbot-c061-fixture-example",startsAt:"2099-01-01T10:00:00Z",
  endsAt:"2099-01-01T11:00:00Z",coverUrl:"https://example.invalid/cover.jpg",
  portraitUrl:"https://example.invalid/portrait.jpg",officialUrl:"https://example.invalid/event",timezone:"Europe/Prague"};
const target={chatId:-1000000000001,threadId:9};
const time=Date.parse("2026-12-31T20:00:00Z"),leaseUntil="2026-12-31T20:01:00Z";
const options={now:()=>time};

async function fixture(ch:"site"|"telegram", mode:"test"|"live"="test"){
  const currentIdentity=mode==="test"?identity:{...identity,eventId:"a1111111-1111-4111-8111-111111111111"};
  const targetKey=mode==="test"?"fixture:"+ch:ch==="site"?"site:olomouc/"+currentIdentity.slug:"telegram:-1000000000001:9";
  const media={bytes,mime:"image/jpeg" as const,caption,width:1080,height:1080};
  const assetSha=await sha256(bytes),captionSha=await sha256(caption);
  const manifest=canonicalJson({schema_version:2, canonical_event_uuid:currentIdentity.eventId,event_revision:"r1",media_revision:"m1",
    selected_channels:[ch],channels:[{channel:ch,target:targetKey,rights_verified:true,asset_sha256:assetSha,caption_sha256:captionSha}]});
  const hash=await sha256(manifest);
  const requestId="test:"+ch;
  const wire={schema_version:2,origin:"afishi",service:ch==="site"?"existing_goirl_site":"existing_telegram",
    operation:"publish.channel",request_id:requestId,canonical_manifest_json:manifest,attempt:1,testOnly:mode==="test",publicationAllowed:mode==="live",
    service_envelope:{schema_version:2,request_id:requestId,origin:"afishi",operation:"publish.channel",
      canonical_event_uuid:currentIdentity.eventId,event_revision:"r1",media_revision:"m1",manifest_sha256:hash,approval_id:"approval-1",
      approval_revision:2,queue_key:mode==="test"?"cpbot-c03-fixture-c05-c061-example":"cpbot-live-example",expected_queue_version:4,queue_revision:"q4r2",queue_claim:"q4r2",
      channel:ch,target:targetKey,caption_sha256:captionSha,asset_sha256:assetSha,publication_key:"a".repeat(64),
      expected_journal_version:3,claim_token:token,testOnly:mode==="test",publicationAllowed:mode==="live"}};
  const digest=await sha256(canonicalJson(wire));
  let reserved=false;
  let ledger:Awaited<ReturnType<CpbotTransportPorts["readTelegramReceipt"]>>=null;
  const reserve=vi.fn<CpbotTransportPorts["reserve"]>(async (_w,_d,b)=>{
    if(reserved)return null;reserved=true;
    return {...b,status:"RESERVED",durable:true,leaseUntil,site:currentIdentity,telegramAutoPublish:false,
      siteReceiptVerified:true,telegram:target};
  });
  const ports={
    mode,reserve,
    promoteSiteOnly:vi.fn<CpbotTransportPorts["promoteSiteOnly"]>(async()=>({eventId:currentIdentity.eventId,status:"published",telegramAutoPublish:false})),
    readPublicSite:vi.fn<CpbotTransportPorts["readPublicSite"]>(async()=>({...currentIdentity,visible:true})),
    readApprovedTelegramMedia:vi.fn<CpbotTransportPorts["readApprovedTelegramMedia"]>(async()=>media),
    sendTelegramPhoto:vi.fn<CpbotTransportPorts["sendTelegramPhoto"]>(async()=>({...target,messageId:123})),
    recordTelegramReceipt:vi.fn<CpbotTransportPorts["recordTelegramReceipt"]>(async(r,p)=>{
      ledger={...p,eventId:r.eventId,publicationKey:r.publicationKey,deletedAt:null,lastError:null};return true;
    }),
    readTelegramReceipt:vi.fn<CpbotTransportPorts["readTelegramReceipt"]>(async()=>ledger),
  };
  const run=()=>dispatchCpbotChannel(wire,digest,ports,options);
  const resign=async(v:unknown)=>dispatchCpbotChannel(v,await sha256(canonicalJson(v)),ports,options);
  return {wire,digest,ports,run,resign,media};
}
describe("CPBot independent transport and durable one-shot boundary",()=>{
  it("site only promotes and verifies visibility, never uses Telegram",async()=>{
    const f=await fixture("site");
    const r=await f.run();
    expect(r).toMatchObject({status:"verified",externalSends:0,actualPublication:false,independentReadback:true});
    expect(f.ports.promoteSiteOnly).toHaveBeenCalledTimes(1);
    expect(f.ports.sendTelegramPhoto).not.toHaveBeenCalled();
    expect(f.ports.recordTelegramReceipt).not.toHaveBeenCalled();
  });
  it("telegram only uses existing visible site and one approved send",async()=>{
    const f=await fixture("telegram");
    expect(await f.run()).toMatchObject({status:"verified",code:"TELEGRAM_VERIFIED",externalSends:0,actualPublication:false});
    expect(f.ports.promoteSiteOnly).not.toHaveBeenCalled();
    expect(f.ports.sendTelegramPhoto).toHaveBeenCalledExactlyOnceWith(target,f.media);
    expect(f.ports.readTelegramReceipt).toHaveBeenCalledTimes(2);
  });
  it("rejects a simultaneous duplicate when only one reservation succeeds",async()=>{
    const f=await fixture("telegram");
    const results=await Promise.all([f.run(),f.run()]);
    expect(results.map(r=>r.status).sort()).toEqual(["hold","verified"]);
    expect(f.ports.sendTelegramPhoto).toHaveBeenCalledTimes(1);
  });
  it("rejects wrong request hash before reserving",async()=>{
    const f=await fixture("site");
    expect(await dispatchCpbotChannel(f.wire,"0".repeat(64),f.ports,options)).toMatchObject({status:"hold",code:"BOUNDARY"});
    expect(f.ports.reserve).not.toHaveBeenCalled();
  });
  it("rejects cross-channel service even when digest recomputed",async()=>{
    const f=await fixture("site");expect(await f.resign({...f.wire,service:"existing_telegram"})).toMatchObject({code:"BOUNDARY"});
    expect(f.ports.reserve).not.toHaveBeenCalled();
  });
  it("rejects a reconciliation presented as a new send",async()=>{
    const f=await fixture("telegram");expect(await f.resign({...f.wire,operation:"publish.reconcile"})).toMatchObject({code:"BOUNDARY"});
  });
  it("rejects forged context outside the contract",async()=>{
    const f=await fixture("telegram");expect(await f.resign({...f.wire,fixture_context:{durable:true}})).toMatchObject({code:"BOUNDARY"});
  });
  it("rejects a channel not selected in canonical manifest",async()=>{
    const f=await fixture("telegram"), m=JSON.parse(f.wire.canonical_manifest_json);m.selected_channels=["site"];
    const raw=canonicalJson(m);
    expect(await f.resign({...f.wire,canonical_manifest_json:raw,service_envelope:{...f.wire.service_envelope,manifest_sha256:await sha256(raw)}})).toMatchObject({code:"BOUNDARY"});
  });
  it("never uses a failed durable reservation",async()=>{
    const f=await fixture("site");f.ports.reserve.mockResolvedValue(null);
    expect(await f.run()).toMatchObject({code:"RESERVATION"});expect(f.ports.promoteSiteOnly).not.toHaveBeenCalled();
  });
  it("rejects a reservation returned for a different token",async()=>{
    const f=await fixture("site");f.ports.reserve.mockImplementation(async(_w,_d,b)=>({...b,claimToken:"wrong",status:"RESERVED",durable:true,leaseUntil,site:identity,telegramAutoPublish:false,siteReceiptVerified:true} as Reservation));
    expect(await f.run()).toMatchObject({code:"RESERVATION"});
  });
  it("rejects expired reservation before provider effects",async()=>{
    const f=await fixture("site");expect(await dispatchCpbotChannel(f.wire,f.digest,f.ports,{now:()=>time+120000})).toMatchObject({code:"RESERVATION"});
    expect(f.ports.promoteSiteOnly).not.toHaveBeenCalled();
  });
  it("site promotion uncertain never triggers Telegram or blind retry",async()=>{
    const f=await fixture("site");f.ports.promoteSiteOnly.mockRejectedValue(Error("network timeout"));
    expect(await f.run()).toMatchObject({status:"unknown",retryAllowed:false});expect(f.ports.sendTelegramPhoto).not.toHaveBeenCalled();
  });
  it("site needs independent public readback",async()=>{
    const f=await fixture("site");f.ports.readPublicSite.mockResolvedValue(null);
    expect(await f.run()).toMatchObject({status:"unknown",code:"SITE_PUBLIC_READBACK_UNCONFIRMED"});
  });
  it("telegram cannot cause site promotion if site not visible",async()=>{
    const f=await fixture("telegram");f.ports.readPublicSite.mockResolvedValue(null);
    expect(await f.run()).toMatchObject({status:"hold",code:"SITE_RECEIPT_REQUIRED"});
    expect(f.ports.promoteSiteOnly).not.toHaveBeenCalled();expect(f.ports.sendTelegramPhoto).not.toHaveBeenCalled();
  });
  it("telegram refuses existing receipt even if it looks reusable",async()=>{
    const f=await fixture("telegram");f.ports.readTelegramReceipt.mockResolvedValue({eventId,...target,messageId:999,publicationKey:"a".repeat(64),deletedAt:null,lastError:null});
    expect(await f.run()).toMatchObject({code:"EXISTING_RECEIPT_RECONCILE"});expect(f.ports.sendTelegramPhoto).not.toHaveBeenCalled();
  });
  it("rejects approved image with different bytes",async()=>{
    const f=await fixture("telegram");const changed=Uint8Array.from(bytes);changed[100]^=1;
    f.ports.readApprovedTelegramMedia.mockResolvedValue({...f.media,bytes:changed});
    expect(await f.run()).toMatchObject({code:"APPROVED_MEDIA_MISMATCH"});expect(f.ports.sendTelegramPhoto).not.toHaveBeenCalled();
  });
  it("rejects alternate caption even though image matches",async()=>{
    const f=await fixture("telegram");f.ports.readApprovedTelegramMedia.mockResolvedValue({...f.media,caption:"changed"});
    expect(await f.run()).toMatchObject({code:"APPROVED_MEDIA_MISMATCH"});
  });
  it("rejects wrong dimensions from approved JPEG bytes",async()=>{
    const f=await fixture("telegram");const changed=Uint8Array.from(bytes);
    const p=changed.findIndex((v,i)=>v===255 && changed[i+1]===192);expect(p).toBeGreaterThan(0);
    changed[p+7]=0;changed[p+8]=100; // SOF actual width 100 despite reported 1080
    const m=JSON.parse(f.wire.canonical_manifest_json);const h=await sha256(changed);m.channels[0].asset_sha256=h;
    const raw=canonicalJson(m);f.ports.readApprovedTelegramMedia.mockResolvedValue({...f.media,bytes:changed});
    expect(await f.resign({...f.wire,canonical_manifest_json:raw,service_envelope:{...f.wire.service_envelope,asset_sha256:h,manifest_sha256:await sha256(raw)}})).toMatchObject({code:"APPROVED_MEDIA_MISMATCH"});
  });
  it("one Telegram timeout is unknown without fallback, deletion, or resend",async()=>{
    const f=await fixture("telegram");f.ports.sendTelegramPhoto.mockRejectedValue(Error("timeout after provider request"));
    expect(await f.run()).toMatchObject({status:"unknown",retryAllowed:false});
    expect(f.ports.sendTelegramPhoto).toHaveBeenCalledTimes(1);expect(f.ports.recordTelegramReceipt).not.toHaveBeenCalled();
  });
  it("wrong Telegram response target is unknown; no ledger write",async()=>{
    const f=await fixture("telegram");f.ports.sendTelegramPhoto.mockResolvedValue({...target,threadId:99,messageId:123});
    expect(await f.run()).toMatchObject({status:"unknown"});expect(f.ports.recordTelegramReceipt).not.toHaveBeenCalled();
  });
  it("provider success without insert-only ledger is unknown",async()=>{
    const f=await fixture("telegram");f.ports.recordTelegramReceipt.mockResolvedValue(false);
    expect(await f.run()).toMatchObject({status:"unknown",code:"TELEGRAM_PROVIDER_OR_LEDGER_UNCONFIRMED"});
  });
  it("provider success without independent ledger readback is unknown",async()=>{
    const f=await fixture("telegram");f.ports.readTelegramReceipt.mockResolvedValue(null);
    expect(await f.run()).toMatchObject({status:"unknown",code:"TELEGRAM_RECEIPT_READBACK_UNCONFIRMED"});
  });
  it("real mode is disabled by default even when request flags are live",async()=>{
    const f=await fixture("telegram","live");expect(await f.run()).toMatchObject({code:"LIVE_DISABLED"});
    expect(f.ports.reserve).not.toHaveBeenCalled();
  });
  it("live-mode fixture with simulated network error reports actual outcome unknown, not false",async()=>{
    const f=await fixture("telegram","live");f.ports.sendTelegramPhoto.mockRejectedValue(Error("timeout"));
    expect(await dispatchCpbotChannel(f.wire,f.digest,f.ports,{...options,allowLive:true})).toMatchObject({status:"unknown",externalSends:1,actualPublication:null});
  });
  it("live reserved destination must equal the approved chat and topic",async()=>{
    const f=await fixture("telegram","live");
    f.ports.reserve.mockImplementation(async(_w,_d,b)=>({...b,status:"RESERVED",durable:true,leaseUntil,site:{...identity,eventId:b.eventId},telegramAutoPublish:false,siteReceiptVerified:true,telegram:{...target,threadId:99}}));
    expect(await dispatchCpbotChannel(f.wire,f.digest,f.ports,{...options,allowLive:true})).toMatchObject({code:"DESTINATION_BINDING"});
    expect(f.ports.sendTelegramPhoto).not.toHaveBeenCalled();
  });
});
describe("concrete existing provider ports (mock network)",()=>{
  it("sends exactly one sendPhoto with exact approved caption and destination",async()=>{
    const api=vi.fn(async(method:string,form:FormData)=>{
      expect(method).toBe("sendPhoto");expect(form.get("chat_id")).toBe(String(target.chatId));
      expect(form.get("message_thread_id")).toBe("9");expect(form.get("caption")).toBe(caption);
      expect(await sha256(new Uint8Array(await (form.get("photo") as Blob).arrayBuffer()))).toBe(await sha256(bytes));
      return {chat:{id:target.chatId},message_thread_id:9,message_id:123};
    });
    const sender=createApprovedPhotoSender(api as never);
    expect(await sender(target,{bytes,mime:"image/jpeg",caption,width:1080,height:1080})).toEqual({...target,messageId:123});
    expect(api).toHaveBeenCalledTimes(1);
  });
  it("throws if provider returns the wrong thread, without a second send",async()=>{
    const api=vi.fn(async()=>({chat:{id:target.chatId},message_thread_id:99,message_id:123}));
    await expect(createApprovedPhotoSender(api as never)(target,{bytes,mime:"image/jpeg",caption,width:1080,height:1080})).rejects.toThrow("telegram_exact_target_receipt_missing");
    expect(api).toHaveBeenCalledTimes(1);
  });
  const publicRow={eventId,cityId:identity.cityId,canonicalSlug:identity.slug,startsAt:identity.startsAt,endsAt:identity.endsAt,coverUrl:identity.coverUrl,portraitUrl:identity.portraitUrl,officialUrl:identity.officialUrl,timezone:identity.timezone};
  it("public independent GET matches exact event and source fields",async()=>{
    const f=vi.fn(async(url:URL, init:RequestInit)=>{expect(url.origin).toBe("https://go-irl.fun");expect(url.pathname).toBe("/api/meta/offers");expect(url.searchParams.get("event")).toBe(identity.slug);expect(init.method).toBe("GET");return Response.json({offers:[publicRow]});});
    expect(await readExactPublicSite(identity,f as never)).toEqual({...identity,visible:true});
  });
  it("duplicate public event rows cannot verify",async()=>{
    expect(await readExactPublicSite(identity,async()=>Response.json({offers:[publicRow,publicRow]}))).toBeNull();
  });
  it("mismatching public cover cannot verify",async()=>{
    expect(await readExactPublicSite(identity,async()=>Response.json({offers:[{...publicRow,coverUrl:"https://example.invalid/wrong"}]}))).toBeNull();
  });
  it("public HTTP error cannot verify",async()=>{
    expect(await readExactPublicSite(identity,async()=>new Response("",{status:503}))).toBeNull();
  });
});
