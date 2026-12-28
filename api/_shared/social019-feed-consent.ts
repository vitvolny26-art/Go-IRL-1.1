import { createHash, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import type { AuthorizedAdmin } from './admin-authorization.js';
import { requireEnv } from './env.js';
import { assertPreparedCaption, assertPreparedJpeg } from './meta-prepared-master.js';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const digest=/^[a-f0-9]{64}$/;
const json=(status:number,payload:unknown)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export const social019Actions=new Set(['social019_prepare','social019_status']);
export function parseSocial019Input(b:Record<string,unknown>) {
 if(b.confirmed!==true||b.consentVersion!=='meta-social-feed-only-lifetime-v1'||typeof b.profileId!=='string'||!uuid.test(b.profileId)||typeof b.expectedOwner!=='string'||b.expectedOwner.length<1||b.expectedOwner.length>200||typeof b.canonical!=='string'||!/^https:\/\/go-irl\.fun\/master\/(nails|barber|massage|hairdresser)\/[a-z0-9][a-z0-9-]{1,119}\/cs$/.test(b.canonical)||typeof b.caption!=='string'||b.caption.length<1||b.caption.length>2200||typeof b.jpegBase64!=='string'||b.jpegBase64.length>2_666_668||b.jpegBase64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.jpegBase64)||typeof b.feedSha256!=='string'||!digest.test(b.feedSha256))return null;
 const jpeg=Buffer.from(b.jpegBase64,'base64');if(jpeg.length<4||jpeg.length>2_000_000||jpeg.toString('base64')!==b.jpegBase64||createHash('sha256').update(jpeg).digest('hex')!==b.feedSha256)return null;
 try{assertPreparedCaption(b.caption,b.canonical)}catch{return null;}
 return {profileId:b.profileId,expectedOwner:b.expectedOwner,caption:b.caption,feedSha256:b.feedSha256,jpeg};
}
export async function handleSocial019Consent(body:Record<string,unknown>,admin:AuthorizedAdmin,dbFactory=()=>createClient(requireEnv('SUPABASE_URL'),requireEnv('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}})) {
 if(admin.role!=='superadmin')return json(403,{error:'access_denied'});
 if(typeof body.profileId!=='string'||!uuid.test(body.profileId))return json(400,{error:'social019_invalid'});
 try{
  const db=dbFactory();
  const withDelivery=async(items:Record<string,unknown>[])=>{
   if(!items[0]||typeof items[0].id!=='string')return items;
   const report=await db.rpc('int009_social021_delivery_status',{p_id:items[0].id,p_admin:admin.userKey});
   return [{...items[0],notifications:report.error?null:report.data},...items.slice(1)];
  };

  if(body.action==='social019_status'){
   const r=await db.rpc('int009_social_020_admin_status',{p_profile_id:body.profileId,p_admin:admin.userKey});
   if(r.error||!Array.isArray(r.data))throw Error('social019_status');return json(200,{items:await withDelivery(r.data)});
  }
  if(body.action!=='social019_prepare')return json(400,{error:'social019_invalid'});
  const x=parseSocial019Input(body);if(!x)return json(400,{error:'social019_invalid'});
  await assertPreparedJpeg(x.jpeg,'feed',x.feedSha256);
  // Avoid duplicate uploads; final RPC serializes concurrent prepares.
  const status=await db.rpc('int009_social_020_admin_status',{p_profile_id:x.profileId,p_admin:admin.userKey});
  if(status.error||!Array.isArray(status.data))throw Error('social019_status');
  if(status.data[0]?.consent_version==='meta-social-feed-only-lifetime-v1'&&!status.data[0].revoked_at&&!status.data[0].terminated_at&&status.data[0].is_current)return json(409,{error:'social019_request_exists'});
  const id=randomUUID();const path=`social-consent/${id}/${x.feedSha256}.jpg`;
  const bucket=db.storage.from('activity-share-cards');const put=await bucket.upload(path,x.jpeg,{contentType:'image/jpeg',cacheControl:'0',upsert:false});if(put.error)throw Error('social019_upload');
  const got=await bucket.download(path);if(got.error||!got.data)throw Error('social019_readback');await assertPreparedJpeg(new Uint8Array(await got.data.arrayBuffer()),'feed',x.feedSha256);
  const r=await db.rpc('int009_social_020_prepare',{p_id:id,p_profile_id:x.profileId,p_owner:x.expectedOwner,p_hash:x.feedSha256,p_caption:x.caption,p_admin:admin.userKey});
  // Do not delete on ambiguous write outcomes. Unlinked assets are inaccessible to masters.
  if(r.error||r.data!==id)return json(409,{error:'social019_prepare_blocked'});
  const result=await db.rpc('int009_social_020_admin_status',{p_profile_id:x.profileId,p_admin:admin.userKey});
  if(result.error||result.data?.[0]?.id!==id||result.data[0].feed_sha256!==x.feedSha256||!result.data[0].is_current||result.data[0].consent_version!=='meta-social-feed-only-lifetime-v1')throw Error('social019_readback');
  return json(200,{items:await withDelivery(result.data)});
 }catch{return json(503,{error:'social019_unavailable'});}
}
