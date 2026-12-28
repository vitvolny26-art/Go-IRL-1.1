import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// An editorially prepared feed is admitted only from the existing verified
// manual master campaign registry. Only an exact, rights-verified feed may be staged privately; no
// consent mutation, no renderer, and no provider publication capability.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest = /^[a-f0-9]{64}$/;
const slug = /^[a-z0-9][a-z0-9-]{1,119}$/;
const professions = ["nails", "barber", "massage", "hairdresser"] as const;
export type MasterProfession = typeof professions[number];
export const isMasterProfession = (x: unknown): x is MasterProfession => professions.some(p => p === x);
export function preparedMasterUrl(profession: unknown, sourceSlug: unknown, locale: unknown) {
  if (!isMasterProfession(profession) || typeof sourceSlug !== "string" || !slug.test(sourceSlug) || locale !== "cs") {
    throw Error("meta_prepared_master_invalid_link");
  }
  return `https://go-irl.fun/master/${profession}/${sourceSlug}/cs`;
}
const root = "https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/";
const pathFor = (id: string, hash: string) => `social-prepared/${id}/${hash}.jpg`;
const sha = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
export type PreparedMasterRequest = {
  campaignId: string; profileId: string; sourceFingerprint: string;
  caption: string; feedSha256: string;
};
export function parsePreparedMasterRequest(value: unknown): PreparedMasterRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const x = value as Record<string, unknown>;
  if (Object.keys(x).sort().join(",") !== "campaignId,caption,feedSha256,profileId,sourceFingerprint" ||
    typeof x.campaignId !== "string" || !uuid.test(x.campaignId) ||
    typeof x.profileId !== "string" || !uuid.test(x.profileId) ||
    typeof x.sourceFingerprint !== "string" || !digest.test(x.sourceFingerprint) ||
    typeof x.feedSha256 !== "string" || !digest.test(x.feedSha256) ||
    typeof x.caption !== "string" || x.caption.length < 1 || x.caption.length > 2200 ||
    Array.from(x.caption).some(c=>{const code=c.codePointAt(0)??0;return (code<32&&![9,10,13].includes(code))||code===127;})) return null;
  return {campaignId:x.campaignId,profileId:x.profileId,sourceFingerprint:x.sourceFingerprint,caption:x.caption,feedSha256:x.feedSha256};
}
type SourceCard = Record<string, unknown>;
type ManualCampaign = {
  id: string; profileId: string; serviceId: string; profession: string;
  manual: boolean; verified: boolean; ownerEvidence: boolean; catalogFingerprint: string; feedSha256: string;
};
export type PreparedMasterDeps = {
  source: (campaignId: string) => Promise<SourceCard | null>;
  manualCampaign: (campaignId: string) => Promise<ManualCampaign | null>;
  download: (path: string) => Promise<Uint8Array>;
  alreadyQueued: (campaignId: string) => Promise<boolean>;
  putExact?: (path: string, bytes: Uint8Array) => Promise<void>;
};
export async function assertPreparedJpeg(bytes: Uint8Array, format: "feed" | "story", expected: string) {
  // The byte hash is over the unmodified upload. Decoding validates dimensions
  // and a valid fully decodable JPEG; bytes are never re-encoded or resized.
  if (bytes.length < 4 || bytes.length > 8_000_000 ||
     bytes[0] !== 255 || bytes[1] !== 216 || sha(bytes) !== expected) throw Error("meta_prepared_asset_hash");
  const {default:sharp}=await import("sharp");
  const img = sharp(bytes, {failOn:"error", limitInputPixels:3_000_000});
  const m = await img.metadata();
  const [width,height] = format === "feed" ? [1200,900] : [1080,1920];
  if (m.format !== "jpeg" || m.width !== width || m.height !== height ||
    (m.pages ?? 1) !== 1 || (m.orientation ?? 1) !== 1) throw Error("meta_prepared_asset_dimensions");
  await img.stats(); // force complete decoding, not just SOF header inspection
}
export function assertPreparedCaption(caption: string, canonical: string) {
  const links = caption.match(/https?:\/\/[^\s]+/giu) ?? [];
  if (links.length !== 1 || links[0] !== canonical || !caption.split(/\s+/).includes(canonical) || /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+\d[\d ()-]{7,}\d)|\b\d{9,}\b/u.test(caption)) {
    throw Error("meta_prepared_master_caption_link");
  }
}
export async function preflightPreparedMasterPair(request: PreparedMasterRequest, deps: PreparedMasterDeps, now = Date.now(), upload?: Uint8Array) {
  const x = parsePreparedMasterRequest(request);
  if (!x) throw Error("meta_prepared_master_invalid_input");
  const [source,campaign] = await Promise.all([deps.source(x.campaignId),deps.manualCampaign(x.campaignId)]);
  if (!source || !campaign || campaign.id !== x.campaignId || !campaign.manual ||
      !campaign.verified || !campaign.ownerEvidence || !digest.test(campaign.catalogFingerprint) || campaign.feedSha256 !== x.feedSha256 || campaign.profileId !== x.profileId ||
      source.id !== x.campaignId || source.profileId !== x.profileId || source.occurrenceId !== campaign.serviceId ||
      source.kind !== "master" || source.cityId !== "olomouc" || source.status !== "published" ||
      source.legacyRetired !== true || source.locale !== "cs" || source.sourceFingerprint !== x.sourceFingerprint ||
      !Number.isFinite(Date.parse(String(source.sourceUpdatedAt))) ||
      !(Date.parse(String(source.startsAt)) <= now && Date.parse(String(source.expiresAt)) > now + 60_000) ||
      source.feedImage !== root + pathFor(x.campaignId,x.feedSha256)) {
    throw Error("meta_prepared_master_consent_or_source_required");
  }
  if (await deps.alreadyQueued(x.campaignId)) throw Error("meta_prepared_master_already_queued");
  if(source.lifetime===true&&(typeof source.ownerCaptionSha256!=="string"||sha(x.caption)!==source.ownerCaptionSha256)) throw Error("meta_prepared_master_caption_not_consented");
  const link = preparedMasterUrl(campaign.profession,source.sourceSlug,source.locale);
  assertPreparedCaption(x.caption,link);
  const path=pathFor(x.campaignId,x.feedSha256);
  if(upload){
    if(!deps.putExact||upload.length>2_000_000)throw Error("meta_prepared_feed_upload_invalid");
    await assertPreparedJpeg(upload,"feed",x.feedSha256);
    await deps.putExact(path,upload);
  }
  const feed = await deps.download(path);
  await assertPreparedJpeg(feed,"feed",x.feedSha256);
  // Re-read consent and immutable fingerprint after expensive storage work (fail closed).
  const [fresh,verification] = await Promise.all([deps.source(x.campaignId),deps.manualCampaign(x.campaignId)]);
  if (!fresh || fresh.sourceFingerprint !== x.sourceFingerprint || !verification || !verification.manual || !verification.verified ||
      !verification.ownerEvidence || verification.profileId !== x.profileId ||
      verification.serviceId !== campaign.serviceId || verification.profession !== campaign.profession ||
      verification.catalogFingerprint !== campaign.catalogFingerprint || verification.feedSha256 !== x.feedSha256 ||
      await deps.alreadyQueued(x.campaignId)) throw Error("meta_prepared_master_source_changed");
  const revision = "social-003-prepared-" + sha(JSON.stringify([x.campaignId,x.sourceFingerprint,campaign.catalogFingerprint,x.caption,x.feedSha256])).slice(0,32);
  return {...source,revision,sourceUrl:link,preparedFeed:true,masterProfession:campaign.profession,
    catalogFingerprint:campaign.catalogFingerprint,caption:x.caption,feedSha256:x.feedSha256,publicationAllowed:false,feedOnly:true,templateVersion:"goirl-prepared-feed-v1"};
}
export function parsePreparedMasterStage(value: unknown): {request:PreparedMasterRequest; jpeg:Uint8Array}|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const x=value as Record<string,unknown>,request=parsePreparedMasterRequest(x.request);
  if(Object.keys(x).sort().join(",")!=="jpegBase64,request"||!request||typeof x.jpegBase64!=="string"||
    x.jpegBase64.length>2_666_668||x.jpegBase64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(x.jpegBase64))return null;
  const jpeg=Buffer.from(x.jpegBase64,"base64");
  if(jpeg.length<4||jpeg.length>2_000_000||jpeg.toString("base64")!==x.jpegBase64)return null;
  return {request,jpeg};
}
export async function productionPreparedMasterPreflight(db: SupabaseClient, request: PreparedMasterRequest, upload?:Uint8Array) {
  return preflightPreparedMasterPair(request,{
    source:async campaignId=>{
      const r=await db.rpc("int009_social_017_prepared_feed_source",{p_event_id:campaignId});
      if(r.error || !Array.isArray(r.data) || r.data.length!==1) return null;
      return r.data[0]?.card ?? null;
    },
    manualCampaign:async campaignId=>{
      const r=await db.rpc("int009_social_017_manual_master_evidence",{p_campaign_id:campaignId});
      if(r.error || !Array.isArray(r.data) || r.data.length!==1) return null;
      const c=r.data[0];
      return {id:c.campaign_id,profileId:c.profile_id,serviceId:c.service_id,
        profession:c.profession,manual:true,verified:true,ownerEvidence:true,catalogFingerprint:c.catalog_fingerprint,feedSha256:c.feed_sha256};
    },
    download:async path=>{
      const r=await db.storage.from("activity-share-cards").download(path);
      if(r.error || !r.data || r.data.size>8_000_000) throw Error("meta_prepared_asset_unavailable");
      return new Uint8Array(await r.data.arrayBuffer());
    },
    putExact:async(path,bytes)=>{
      // Only after verified owner consent, explicit exact feed-rights evidence
      // and validation of the actual bytes. Never overwrite an existing object.
      const bucket=db.storage.from("activity-share-cards");
      const put=await bucket.upload(path,bytes,{contentType:"image/jpeg",cacheControl:"0",upsert:false});
      if(put.error){const existing=await bucket.download(path);if(existing.error||!existing.data||
        sha(new Uint8Array(await existing.data.arrayBuffer()))!==sha(bytes))throw Error("meta_prepared_feed_storage_collision");}
    },
    alreadyQueued:async campaignId=>{
      const r=await db.from("int009_meta_social_relay").select("event_id").eq("event_id",campaignId).limit(1);
      if(r.error) throw Error("meta_prepared_relay_unavailable");
      return !!r.data?.length;
    }
  },Date.now(),upload);
}
