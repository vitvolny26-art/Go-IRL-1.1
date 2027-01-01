// C06.5: private Site/Telegram adapter. One existing Edge action; no public endpoint.
// All authoritative state comes from the scoped SQL port, never from HTTP input.
import { canonicalJson, sha256, dispatchCpbotChannel, createApprovedPhotoSender,
  readExactPublicSite, type CpbotTransportPorts, type Reservation } from "./cpbotChannelTransport.ts";
type Obj = Record<string, unknown>;
type Port = (op:string,wire:Obj,digest:string,payload?:Obj)=>Promise<Obj>;
type Provider = <T>(method:string,body:FormData)=>Promise<T>;
type Identity = Reservation["site"];
type Sealed = {site:Identity; kind:"event"|"offer"; coverSha:string; portraitSha:string;
  telegramAssetUrl?:string; caption?:string; telegram?:{chatId:number;threadId:number|null}};
const PROD = "https://tygfsvjkznypilfyyvdc.supabase.co";
const ACTION = "cpbot_live_channel_dispatch";
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const hex=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const exact=(x:Obj,keys:string)=>Object.keys(x).sort().join(",")===keys.split(",").sort().join(",");
const reply=(code:string,status:number)=>Response.json({status:"hold",code,externalSends:0,retryAllowed:false},{status,headers:{"Cache-Control":"no-store"}});
export async function verifyLiveSignature(secret:string,ts:string,sig:string,raw:string,now:number) {
  if (!hex(secret)||!hex(sig)||!/^\d{13}$/.test(ts)||Math.abs(now-Number(ts))>30_000)return false;
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  return crypto.subtle.verify("HMAC",key,Uint8Array.from(sig.match(/../g)!,x=>parseInt(x,16)),enc.encode("cpbot-c065-live-v1\n"+ts+"\n"+await sha256(raw)));
}
const timestamp=(x:unknown,y:string)=>typeof x==="string"&&Date.parse(x)===Date.parse(y);
export async function readEventCatalogue(identity:Identity,anonKey:string,fetcher:typeof fetch=fetch) {
  if(!anonKey)return null;
  const res=await fetcher(PROD+"/rest/v1/rpc/city_posters_event_by_slug",{method:"POST",redirect:"error",cache:"no-store",
    headers:{apikey:anonKey,"Content-Type":"application/json"},
    body:JSON.stringify({p_canonical_slug:identity.slug,p_language:"cs"})});
  if(!res.ok)return null;
  const rows:unknown=await res.json();
  if(!Array.isArray(rows)||rows.length!==1||!obj(rows[0]))return null;
  const o=rows[0];
  if(o.event_id!==identity.eventId||o.city_id!==identity.cityId||o.canonical_slug!==identity.slug||
    o.hero_media_url!==identity.coverUrl||o.occurrence_url!==identity.officialUrl||o.timezone!==identity.timezone||
    !timestamp(o.starts_at,identity.startsAt)||!timestamp(o.ends_at,identity.endsAt))return null;
  return {...identity,visible:true as const};
}
export async function readSealedAsset(url:string,hash:string,fetcher:typeof fetch=fetch):Promise<Uint8Array|null>{
  // Fixed existing public bucket; no arbitrary URL, redirects, or credentials.
  const u=new URL(url);
  if(u.origin!==PROD||u.username||u.password||u.search||u.hash||
    !/^\/storage\/v1\/object\/public\/city-posters-media\/[A-Za-z0-9_./-]+$/.test(u.pathname)||
    u.pathname.split("/").includes("..")||!hex(hash))return null;
  const r=await fetcher(u,{redirect:"error",cache:"no-store"});
  if(!r.ok||!/^image\/(jpeg|png|webp)$/i.test(r.headers.get("content-type")??""))return null;
  const reader=r.body?.getReader();if(!reader)return null;
  const parts:Uint8Array[]=[];let n=0;
  try{while(true){const next=await reader.read();if(next.done)break;n+=next.value.length;if(n>10*1024*1024){await reader.cancel();return null;}parts.push(next.value);}}
  finally{reader.releaseLock();}
  const data=new Uint8Array(n);let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length;}
  return n>0&&await sha256(data)===hash?data:null;
}
export function createLivePorts(port:Port,wire:Obj,digest:string,anonKey:string,telegram:Provider,fetcher:typeof fetch=fetch):CpbotTransportPorts {
  let seal:Sealed|undefined;
  const call=(op:string,payload:Obj={})=>port(op,wire,digest,payload);
  return {
    mode:"live",
    reserve:async (_w,_d,b)=>{
      const r=await call("reserve");
      if(r.status!=="RESERVED"||!obj(r.seal))return null;
      seal=r.seal as unknown as Sealed;
      if(!seal.site||!hex(seal.coverSha)||!hex(seal.portraitSha)||!["event","offer"].includes(seal.kind))return null;
      // Check exact stored assets BEFORE any Site promotion or Telegram send.
      if(!await readSealedAsset(seal.site.coverUrl,seal.coverSha,fetcher)||!await readSealedAsset(seal.site.portraitUrl,seal.portraitSha,fetcher))return null;
      return {...b,status:"RESERVED",durable:true,leaseUntil:String(r.leaseUntil),site:seal.site,
        telegramAutoPublish:false,siteReceiptVerified:r.siteReceiptVerified===true,telegram:seal.telegram};
    },
    promoteSiteOnly:async()=>{const p=await call("promote_site");return p.status==="STORED"?{eventId:String(p.eventId),status:"published",telegramAutoPublish:false}:null;},
    readPublicSite:async identity=>{
      if(!seal)return null;
      // Check DB projection (including portrait/metadata) independently of write response.
      const db=await call("read_site");if(db.status!=="READ"||canonicalJson(db.seal)!==canonicalJson(seal))return null;
      if(!await readSealedAsset(identity.coverUrl,seal.coverSha,fetcher)||!await readSealedAsset(identity.portraitUrl,seal.portraitSha,fetcher))return null;
      return seal.kind==="offer"?readExactPublicSite(identity,fetcher):readEventCatalogue(identity,anonKey,fetcher);
    },
    readApprovedTelegramMedia:async r=>{
      if(!seal?.telegramAssetUrl||typeof seal.caption!=="string")return null;
      const bytes=await readSealedAsset(seal.telegramAssetUrl,r.assetSha256,fetcher);
      return bytes?{bytes,mime:"image/jpeg",caption:seal.caption,width:1080,height:1080}:null;
    },
    sendTelegramPhoto:async (target,media)=>{
      // Recheck durable authorization immediately before the only provider call.
      const gate=await call("begin_telegram");
      if(gate.status!=="STORED")throw Error("telegram_cas_closed");
      return createApprovedPhotoSender(telegram)(target,media);
    },
    recordTelegramReceipt:async (_r,p)=>(await call("record_telegram",p)).status==="STORED",
    readTelegramReceipt:async()=>{
      const p=await call("read_telegram");
      if(p.status==="ABSENT")return null;
      if(p.status!=="READ"||!obj(p.ledger))throw Error("telegram_ledger_unconfirmed");
      return p.ledger as unknown as Awaited<ReturnType<CpbotTransportPorts["readTelegramReceipt"]>>;
    },
  };
}
export async function handleCpbotLive(request:Request, cfg:{enabled:boolean;projectUrl:string;secret:string;port:Port;anonKey:string;telegram:Provider;fetcher?:typeof fetch;now?:()=>number}) {
  if(!cfg.enabled||cfg.projectUrl!==PROD||!hex(cfg.secret)||!cfg.anonKey)return reply("LIVE_DISABLED",503);
  if(request.method!=="POST")return reply("METHOD",405);
  if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return reply("CONTENT_TYPE",415);
  const ts=request.headers.get("x-cpbot-live-time")??"",sig=request.headers.get("x-cpbot-live-signature")??"";
  if(!hex(sig)||!/^\d{13}$/.test(ts)||Math.abs((cfg.now??Date.now)()-Number(ts))>30_000)return reply("AUTH",403);
  try {
    const reader=request.body?.getReader();if(!reader)return reply("BODY",400);
    const chunks:Uint8Array[]=[];let len=0;
    try{while(true){const x=await reader.read();if(x.done)break;len+=x.value.length;if(len>120000){await reader.cancel();return reply("BODY_LIMIT",413);}chunks.push(x.value);}}finally{reader.releaseLock();}
    const bytes=new Uint8Array(len);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}
    const raw=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    if(!await verifyLiveSignature(cfg.secret,ts,sig,raw,(cfg.now??Date.now)()))return reply("AUTH",403);
    const body:unknown=JSON.parse(raw);
    if(!obj(body)||!exact(body,"action,wire_request,request_sha256")||body.action!==ACTION||
       !hex(body.request_sha256)||!obj(body.wire_request))return reply("BOUNDARY",400);
    const w=body.wire_request,d=body.request_sha256,e=w.service_envelope;
    if(w.testOnly!==false||w.publicationAllowed!==true||!obj(e)||e.testOnly!==false||e.publicationAllowed!==true||
       await sha256(canonicalJson(w))!==d)return reply("BOUNDARY",400);
    const result=await dispatchCpbotChannel(w,d,createLivePorts(cfg.port,w,d,cfg.anonKey,cfg.telegram,cfg.fetcher),{allowLive:true,now:cfg.now});
    // An ambiguous or interrupted call remains in-flight/unknown. Never turn it into a retry.
    if(result.status==="hold")return reply(result.code,409);
    const receipt={simulated:false,actual_publication:result.actualPublication,publication_key:e.publication_key,
      target:e.target,channel:e.channel,claim_token:e.claim_token,attempt:w.attempt,manifest_sha256:e.manifest_sha256,
      proof:result.status,independent_readback:result.independentReadback,provider_ref:result.status==="verified"?
        (e.channel==="site"?"site:"+e.canonical_event_uuid:"telegram:"+result.receipt?.chatId+":"+result.receipt?.messageId):null,
      transport:result.receipt??null};
    const final=await cfg.port("finish",w,d,receipt);
    if(final.status!=="STORED")return Response.json({status:"unknown",code:"RECEIPT_CAS_UNCONFIRMED",retryAllowed:false},{status:409});
    return Response.json({schema_version:2,origin:"afishi",service:w.service,operation:w.operation,request_id:w.request_id,
      request_sha256:d,simulated:false,publicationAllowed:true,externalSends:result.externalSends,receipt},{headers:{"Cache-Control":"no-store"}});
  } catch {return Response.json({status:"unknown",code:"LIVE_OUTCOME_UNCONFIRMED",retryAllowed:false},{status:502});}
}
