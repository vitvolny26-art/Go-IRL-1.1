import { createClient } from '@supabase/supabase-js';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthorizedAdmin } from './admin-authorization.js';
import { requireEnv } from './env.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const cabinetHandoffActions = new Set(['master001_list_handoff_cabinets','master001_search_handoff_candidates','master001_search_handoff_telegram_candidates','master001_prepare_handoff','master001_prepare_telegram_handoff','master001_prepare_owner_confirmation','master001_revoke_handoff','master001_cabinet_state','master001_cabinet_audit','master001_crm_handoff_link','master001_crm_handoff_status']);
type Rpc = (name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown,error:unknown}>;
const productionRpc: Rpc = (name,args) => createClient(requireEnv('SUPABASE_URL'),requireEnv('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}}).rpc(name,args);
const json = (status:number,payload:unknown) => ({status,payload});
const isUuid=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const isRevision=(v:unknown):v is string=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export async function handleCabinetHandoff(body:Record<string,unknown>|null,admin:AuthorizedAdmin,rpc:Rpc=productionRpc) {
  if(admin.role!=='superadmin') return json(403,{error:'access_denied'});
  const action=body?.action;
  let name:string,args:Record<string,unknown>={p_superadmin_user_key:admin.userKey};let token:string|undefined;
  if(action==='master001_list_handoff_cabinets') {
    const query=typeof body?.query==='string'?body.query.trim():'';if(query.length>180)return json(400,{error:'invalid_query'});
    name='go_irl_admin_list_master001_handoff_cabinets';args={...args,p_query:query};
  } else if(action==='master001_search_handoff_candidates'||action==='master001_search_handoff_telegram_candidates') {
    const query=typeof body?.query==='string'?body.query.trim():'';
    if(query.length<2||query.length>180)return json(400,{error:'invalid_query'});
    name=action==='master001_search_handoff_telegram_candidates'?'go_irl_admin_search_master001_telegram_candidates':'go_irl_admin_search_master001_handoff_candidates';args={...args,p_query:query};
  } else if(action==='master001_prepare_handoff'||action==='master001_prepare_telegram_handoff') {
    if(body?.confirmed!==true||!isUuid(body.profileId)||!isUuid(body.candidateId)||typeof body.expectedOwner!=='string'||!body.expectedOwner||body.expectedOwner.length>200||!isRevision(body.expectedRevision)) return json(400,{error:'confirmation_required'});
    token=randomBytes(32).toString('base64url');
    name=action==='master001_prepare_telegram_handoff'?'go_irl_admin_prepare_master001_telegram_handoff':'go_irl_admin_prepare_master001_handoff';args={...args,p_profile_id:body.profileId,p_expected_owner:body.expectedOwner,p_expected_revision:body.expectedRevision,p_candidate_id:body.candidateId,p_token_hash:createHash('sha256').update(token).digest('hex')};
    if(action==='master001_prepare_telegram_handoff'){
      if(!isUuid(body.telegramIdentityId)||typeof body.telegramId!=='string'||! /^[1-9][0-9]{0,15}$/.test(body.telegramId))return json(400,{error:'invalid_candidate'});
      args={...args,p_telegram_identity_id:body.telegramIdentityId,p_telegram_id:body.telegramId};
    }
  } else if(action==='master001_prepare_owner_confirmation') {
    if(body?.confirmed!==true||!isUuid(body.profileId)||typeof body.expectedOwner!=='string'||!body.expectedOwner||body.expectedOwner.length>200||!isRevision(body.expectedRevision)) return json(400,{error:'confirmation_required'});
    token=randomBytes(32).toString('base64url');
    name='go_irl_admin_prepare_master001_owner_confirmation';args={...args,p_profile_id:body.profileId,p_expected_owner:body.expectedOwner,p_expected_revision:body.expectedRevision,p_token_hash:createHash('sha256').update(token).digest('hex')};
  } else if(action==='master001_revoke_handoff') {
    if(body?.confirmed!==true||!isUuid(body.transferId))return json(400,{error:'confirmation_required'});
    name='go_irl_admin_revoke_master001_handoff';args={...args,p_transfer_id:body.transferId};
  } else if(action==='master001_cabinet_state') {
    if(body?.confirmed!==true||!isUuid(body.profileId)||!isRevision(body.expectedRevision)||!['disable','enable','archive','restore'].includes(String(body.operation))||typeof body.reason!=='string'||body.reason.trim().length<3||body.reason.length>250)return json(400,{error:'confirmation_required'});
    name='go_irl_admin_master001_cabinet_state';args={...args,p_profile_id:body.profileId,p_expected_revision:body.expectedRevision,p_action:body.operation,p_reason:body.reason.trim()};
  } else if(action==='master001_crm_handoff_link') {
    if(body?.confirmed!==true||!isUuid(body.profileId)||!isUuid(body.candidateId)||!isRevision(body.expectedRevision)||typeof body.zohoLeadId!=='string'||!/^\d{10,24}$/.test(body.zohoLeadId))return json(400,{error:'confirmation_required'});
    name='go_irl_admin_master001_crm_link';args={...args,p_profile_id:body.profileId,p_candidate_id:body.candidateId,p_zoho_lead_id:body.zohoLeadId,p_expected_revision:body.expectedRevision};
  } else if(action==='master001_crm_handoff_status'){
    if(!isUuid(body?.profileId))return json(400,{error:'invalid_request'});
    name='go_irl_admin_master001_crm_handoff_status';args={...args,p_profile_id:body.profileId};
  } else if(action==='master001_cabinet_audit') {
    if(!isUuid(body?.profileId))return json(400,{error:'invalid_request'});
    name='go_irl_admin_master001_cabinet_audit';args={...args,p_profile_id:body.profileId};
  } else return json(400,{error:'invalid_action'});
  const result=await rpc(name,args);
  if(result.error) return json(503,{error:'master001_handoff_unavailable'});
  if(!Array.isArray(result.data)) return json(503,{error:'master001_handoff_invalid_result'});
  if(action==='master001_crm_handoff_link'){const row=result.data[0] as {status?:string}|undefined;return json(row?.status==='linked'?200:409,{result:row??{status:'invalid_result'}});}
  if(action==='master001_prepare_handoff'||action==='master001_prepare_telegram_handoff'||action==='master001_prepare_owner_confirmation'||action==='master001_cabinet_state'||action==='master001_revoke_handoff'){
    const row=result.data[0] as {status?:string;transfer_id?:string;profile_id?:string;expires_at?:string}|undefined;
    if(action==='master001_prepare_telegram_handoff'&&row?.status==='prepared'&&isUuid(row.transfer_id)&&row.expires_at)return json(200,{result:row,claimUrl:'https://t.me/GOirl_bot?startapp=m1-claim-'+row.transfer_id});
    if((action==='master001_prepare_handoff'||action==='master001_prepare_owner_confirmation')&&row?.status==='prepared'&&token&&row.transfer_id&&row.expires_at) return json(200,{result:row,claimUrl:`https://go-irl.fun/beauty/claim?owner_transfer=${encodeURIComponent(token)}`});
    if(action==='master001_revoke_handoff'&&row?.status==='revoked')return json(200,{result:row});
    if(action==='master001_cabinet_state'&&['disabled','enabled','archived','restored'].includes(row?.status||''))return json(200,{result:row});
    return json(409,{result:row??{status:'invalid_result'}});
  }
  return json(200,{items:result.data});
}
