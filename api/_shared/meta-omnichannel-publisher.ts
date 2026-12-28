import { readEnv, requireEnv } from "./env.js";
export const PAGE_ID = "1140926245780489";
export const IG_ID = "17841480191590968";
export type Placement = "facebook_feed" | "instagram_feed" | "facebook_story" | "instagram_story";
export type Credentials = { pageToken: string; userToken: string; version: string };
export type Card = { caption: string; imageUrl: string; storyUrl?: string; expiresAt: string; facebookFeedLink?: string };
export type Receipt = { providerId: string; uploadId?: string };
export type PublishResult = Receipt | { pending: true; uploadId: string };
const idPattern = /^\d{5,30}(?:_\d{5,30})?$/;
const id = (v: unknown) => { if (typeof v !== "string" || !idPattern.test(v)) throw new Error("meta_invalid_id"); return v; };
const mediaUrl = (v: string) => { const url = new URL(v); if (url.protocol !== "https:" || url.username || url.password || !["go-irl.fun", "tygfsvjkznypilfyyvdc.supabase.co"].includes(url.hostname)) throw new Error("meta_untrusted_media"); return url.href; };
// Only our documented event landing routes; no user-supplied arbitrary URLs.
const socialEventLink = (v: string) => {
  const url = new URL(v);
  const activity=/^\/e\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(?:ru|uk|cs|en|pl|sk)$/i.test(url.pathname);
  const exhibition=url.pathname==="/city-posters"&&/^[a-z0-9][a-z0-9-]{1,119}$/.test(url.searchParams.get("detail")??"");
  const offer=url.pathname==="/offers"&&/^[a-z0-9][a-z0-9-]{1,119}$/.test(url.searchParams.get("event")??"")&&url.searchParams.get("city")==="olomouc";
  const movie=url.pathname==="/city-posters"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(url.searchParams.get("movie")??"")&&url.searchParams.get("city")==="olomouc";
  const master=/^\/beauty\/[a-z0-9][a-z0-9-]{1,119}$/.test(url.pathname)||/^\/master\/(?:nails|barber|massage|hairdresser)\/[a-z0-9][a-z0-9-]{1,119}\/cs$/.test(url.pathname);
  const keys=Array.from(url.searchParams.keys());
  const expected=exhibition?["detail","source","medium"]:offer?["event","city","source","medium"]:movie?["movie","city","source","medium"]:["source","medium"];
  if (url.origin !== "https://go-irl.fun" || url.username || url.password || url.hash ||
      (!activity&&!exhibition&&!offer&&!movie&&!master) || url.searchParams.get("source") !== "facebook" || url.searchParams.get("medium") !== "post" ||
      keys.length !== expected.length || !expected.every(key=>keys.filter(k=>k===key).length===1)) throw new Error("meta_untrusted_event_link");
  if(movie) return `https://go-irl.fun/city-posters?movie=${url.searchParams.get("movie")}&city=olomouc&source=facebook&medium=post`;
  if(offer) return `https://go-irl.fun/offers?event=${url.searchParams.get("event")}&city=olomouc&source=facebook&medium=post`;
  if(exhibition) return `https://go-irl.fun/city-posters?detail=${url.searchParams.get("detail")}&source=facebook&medium=post`;
  return url.href;
};
function approvedCaptionLink(v:string) {
  const validated=new URL(socialEventLink(v));
  if(validated.pathname==="/offers")return validated.origin+validated.pathname+"?event="+validated.searchParams.get("event")+"&city=olomouc";
  if(validated.pathname==="/city-posters"&&validated.searchParams.has("movie"))return validated.origin+validated.pathname+"?movie="+validated.searchParams.get("movie")+"&city=olomouc";
  if(validated.pathname==="/city-posters")return validated.origin+validated.pathname+"?detail="+validated.searchParams.get("detail");
  if(validated.pathname.startsWith("/beauty/")||validated.pathname.startsWith("/master/"))return validated.origin+validated.pathname;
  return validated.origin+validated.pathname.replace(/\/(?:ru|uk|cs|en|pl|sk)$/,"");
}
export function productionCredentials(): Credentials {
  if (readEnv("VERCEL_ENV") !== "production" || requireEnv("FACEBOOK_PAGE_PUBLISH_ID") !== PAGE_ID || requireEnv("META_LINKED_INSTAGRAM_ID") !== IG_ID) throw new Error("meta_production_binding_required");
  return {pageToken: requireEnv("FACEBOOK_PAGE_PUBLISH_ACCESS_TOKEN"), userToken: requireEnv("FACEBOOK_USER_CONTENT_ACCESS_TOKEN"), version: requireEnv("META_CONTENT_GRAPH_VERSION")};
}
function endpoint(c: Credentials, path: string) { if (!/^v\d{2}\.\d$/.test(c.version)) throw new Error("meta_invalid_version"); return `https://graph.facebook.com/${c.version}/${path}`; }
type GraphResult = Record<string, unknown> & { error?: { code?: number; error_subcode?: number } };
async function request(fetcher: typeof fetch, c: Credentials, path: string, token: string, step: string, method = "GET", body?: Record<string, string>) {
  let response: Response;
  try { response = await fetcher(endpoint(c,path), {method, headers:{authorization:`Bearer ${token}`, ...(body ? {"content-type":"application/x-www-form-urlencoded"}: {})}, ...(body ? {body:new URLSearchParams(body)} : {}), signal:AbortSignal.timeout(8000)}); }
  catch { throw new Error(`meta_transport:${step}`); }
  const data = await response.json().catch(() => null) as GraphResult | null;
  if (!response.ok || !data || data.error) throw new Error(`meta_provider:${step}:${response.status}:${Number.isSafeInteger(data?.error?.code)?data?.error?.code:0}:${Number.isSafeInteger(data?.error?.error_subcode)?data?.error?.error_subcode:0}`);
  return data;
}
export async function verifyMetaBindings(c: Credentials, fetcher: typeof fetch = fetch) {
  const result = await request(fetcher,c,"me?fields=id,instagram_business_account%7Bid,username%7D",c.pageToken,"page_binding");
  const linked = result.instagram_business_account as {id?: unknown;username?: unknown} | undefined;
  if (result.id !== PAGE_ID || linked?.id !== IG_ID || linked.username !== "go_irl_olomouc") throw new Error("meta_binding_mismatch");
  const result2 = await request(fetcher,c,"me/permissions",c.userToken,"permissions");
  const permissions = Array.isArray(result2.data) ? result2.data as Array<{permission:string;status:string}> : [];
  const required = ["pages_manage_posts","pages_read_engagement","pages_show_list","instagram_basic","instagram_content_publish","instagram_manage_contents"];
  if (!required.every(p => permissions.some(x=>x.permission===p && x.status==="granted"))) throw new Error("meta_required_permission_missing");
  return {pageId:PAGE_ID,instagramId:IG_ID,username:linked.username};
}
export async function publishMetaPlacement(c: Credentials, card: Card, placement: Placement, onUpload: (id: string)=>Promise<void>, fetcher: typeof fetch=fetch, now=Date.now()):Promise<PublishResult> {
  const expires = Date.parse(card.expiresAt);
  if (!Number.isFinite(expires) || expires <= now) throw new Error("meta_event_expired");
  const story = placement.endsWith("_story");
  // No early Facebook Story deletion endpoint is documented. Avoid a Story
  // that remains public after the event. Stories can safely expire naturally.
  if (story && expires-now<86400000) throw new Error("meta_story_would_outlive_event");
  if (story && !card.storyUrl) throw new Error("meta_story_asset_missing");
  const image = mediaUrl(story ? card.storyUrl! : card.imageUrl);
  if (placement==="facebook_feed") {
    // Preserve the exact approved photo and caption. Facebook link posts can
    // replace or reject supplied artwork; use the proven single photo POST.
    if (card.facebookFeedLink) {
      const canonical=approvedCaptionLink(card.facebookFeedLink);
      if(!card.caption.split(/\s+/).includes(canonical))throw new Error("meta_approved_caption_link_missing");
    }
    const result = await request(fetcher,c,`${PAGE_ID}/photos`,c.pageToken,"fb_feed","POST",{url:image,message:card.caption,published:"true"});
    const photoId=id(result.id); await onUpload(photoId);
    // Photo ID is distinct from Page post ID. A missing post ID is ambiguous;
    // never report success until the published object can be reconciled.
    const providerId=id(result.post_id);
    if(!providerId.startsWith(PAGE_ID+"_"))throw new Error("meta_photo_post_owner_mismatch");
    return {providerId,uploadId:photoId};
  }
  if (placement==="facebook_story") {
    const result=await request(fetcher,c,`${PAGE_ID}/photos`,c.pageToken,"fb_story_upload","POST",{url:image,published:"false"});
    const photoId=id(result.id); await onUpload(photoId);
    const receipt=await request(fetcher,c,`${PAGE_ID}/photo_stories`,c.pageToken,"fb_story_publish","POST",{photo_id:photoId});
    if (receipt.success!==true) throw new Error("meta_story_receipt_invalid");
    return {providerId:id(receipt.post_id),uploadId:photoId};
  }
  // /media only creates a private container. A lost response may leave an
  // orphan container, never a public post. Retry exactly once before journaling;
  // the distinct /media_publish continuation must never be retried blindly.
  const createStarted=Date.now();
  const createContainer=()=>request(fetcher,c,`${IG_ID}/media`,c.pageToken,"ig_create","POST",story?{image_url:image,media_type:"STORIES"}:{image_url:image,caption:card.caption});
  let container:GraphResult;
  try { container=await createContainer(); }
  catch(error) {
    if(!(error instanceof Error)||error.message!=="meta_transport:ig_create")throw error;
    const remaining=expires-now-(Date.now()-createStarted);
    if(remaining<=0||(story&&remaining<86400000))throw error;
    container=await createContainer();
  }
  const containerId=id(container.id); await onUpload(containerId);
  // The continuation owns the only media_publish call, guarded by a ledger CAS.
  return {pending:true,uploadId:containerId};
}
export async function instagramContainerStatus(c:Credentials,containerId:string,fetcher:typeof fetch=fetch) {
  const status=await request(fetcher,c,id(containerId)+"?fields=status_code",c.pageToken,"ig_status");
  return status.status_code;
}
export async function publishFinishedInstagramContainer(c:Credentials,containerId:string,fetcher:typeof fetch=fetch):Promise<Receipt> {
  const receipt=await request(fetcher,c,IG_ID+"/media_publish",c.userToken,"ig_publish","POST",{creation_id:id(containerId)});
  return {providerId:id(receipt.id),uploadId:containerId};
}
export function dueAt(placement: Placement, publishedAt: string, expiresAt: string) {
  const publication=Date.parse(publishedAt), expiry=Date.parse(expiresAt);
  if (!Number.isFinite(publication)||!Number.isFinite(expiry)) throw new Error("meta_invalid_expiry");
  return new Date(placement.endsWith("_story") ? Math.min(publication+86400000, expiry) : expiry).toISOString();
}
export async function removeMetaFeed(c:Credentials, placement:"facebook_feed"|"instagram_feed", receipt:Receipt, expiresAt:string, fetcher:typeof fetch=fetch, now=Date.now()) {
  if (!Number.isFinite(Date.parse(expiresAt)) || Date.parse(expiresAt)>now) throw new Error("meta_not_expired");
  const target=id(receipt.providerId);
  await verifyMetaBindings(c,fetcher);
  if (placement==="facebook_feed") {
    const meta=await request(fetcher,c,`${target}?fields=id,from%7Bid%7D`,c.pageToken,"fb_delete_guard");
    if (meta.id!==target || (meta.from as {id?:unknown}|undefined)?.id!==PAGE_ID) throw new Error("meta_delete_owner_mismatch");
    const result=await request(fetcher,c,target,c.pageToken,"fb_delete","DELETE");
    if (result.success!==true) throw new Error("meta_delete_receipt_invalid");
  } else {
    const meta=await request(fetcher,c,`${target}?fields=id,owner%7Bid%7D`,c.userToken,"ig_delete_guard");
    if (meta.id!==target || (meta.owner as {id?:unknown}|undefined)?.id!==IG_ID) throw new Error("meta_delete_owner_mismatch");
    const result=await request(fetcher,c,target,c.userToken,"ig_delete","DELETE");
    if (result.success!==true || result.deleted_id!==target) throw new Error("meta_delete_receipt_invalid");
  }
  return {providerId:target, deletionAcknowledged:true as const};
}

export async function assertNoMatchingInstagramPost(c:Credentials,caption:string,fetcher:typeof fetch=fetch){
 const result=await request(fetcher,c,`${IG_ID}/media?fields=id,caption,timestamp&limit=100`,c.pageToken,"ig_reconcile");
 const rows=result.data; const pagination=result.paging as {next?:unknown}|undefined;
 if(!Array.isArray(rows)||pagination?.next)throw new Error("meta_reconcile_incomplete");
 const title=caption.split("\n")[0].trim().toLowerCase();
 if(!title||rows.some(row=>typeof row?.caption!=="string"||row.caption.toLowerCase().includes(title)))throw new Error("meta_reconcile_possible_duplicate");
 return true;
}

export async function verifyPlacementAbsent(c:Credentials,placement:Placement,providerId:string,fetcher:typeof fetch=fetch){
 const target=id(providerId); const path=placement==="facebook_feed"?`${PAGE_ID}/feed?fields=id&limit=100`:placement==="instagram_feed"?`${IG_ID}/media?fields=id&limit=100`:placement==="facebook_story"?`${PAGE_ID}/stories?status=PUBLISHED&limit=100`:`${IG_ID}/stories?fields=id&limit=100`;
 const result=await request(fetcher,c,path,c.pageToken,"expiry_readback");
 const rows=result.data; const pagination=result.paging as {next?:unknown}|undefined;
 if(!Array.isArray(rows)||pagination?.next)throw new Error("meta_expiry_readback_incomplete");
 if(rows.some(r=>r.id===target||r.post_id===target))throw new Error("meta_expiry_still_visible");
 return true;
}

// Provider receipt is not final until its exact object is readable on the bound account.
export async function verifyMetaPlacementPresent(c:Credentials,placement:Placement,providerId:string,fetcher:typeof fetch=fetch,expectedLink?:string){
 const target=id(providerId);
 if(placement==="facebook_feed"){
  const fields=expectedLink?"id,from%7Bid%7D,message":"id,from%7Bid%7D";
  const r=await request(fetcher,c,target+"?fields="+fields,c.pageToken,"fb_feed_readback");
  if(r.id!==target||(r.from as {id?:unknown}|undefined)?.id!==PAGE_ID)return false;
  if(!expectedLink)return true;
  return typeof r.message==="string"&&r.message.split(/\s+/).includes(approvedCaptionLink(expectedLink));
 }
 if(placement==="instagram_feed"){
  const r=await request(fetcher,c,target+"?fields=id,owner%7Bid%7D",c.userToken,"ig_feed_readback");
  return r.id===target&&(r.owner as {id?:unknown}|undefined)?.id===IG_ID;
 }
 const path=placement==="facebook_story"?PAGE_ID+"/stories?status=PUBLISHED&limit=100":IG_ID+"/stories?fields=id&limit=100";
 const rows=(await request(fetcher,c,path,c.pageToken,"story_readback")).data;
 return Array.isArray(rows)&&rows.some(r=>r.id===target||r.post_id===target);
}
