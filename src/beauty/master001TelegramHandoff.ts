import {getCurrentAuthSession} from '../authSession';
import {supabase} from '../supabase';
import {isMaster001OwnerRequestId} from './beautyWorkspaceOwnerTransfer';

const states=['pending_candidate','pending_superadmin','approved','rejected'] as const;
type State=typeof states[number];
export async function requestTelegramHandoff(requestId:string,action:'claim'|'status'):Promise<{status:State}>{
  const session=getCurrentAuthSession();
  if(session?.source!=='trusted-telegram'||!isMaster001OwnerRequestId(requestId))throw Error('beauty_owner_transfer_invalid');
  const result=await supabase.rpc('master001_telegram_handoff_action',{p_request_id:requestId,p_action:action});
  if(getCurrentAuthSession()?.accessToken!==session.accessToken||result.error)throw Error('beauty_owner_transfer_unavailable');
  const row=Array.isArray(result.data)&&result.data.length===1?result.data[0]:null;
  if(!row||row.transfer_id!==requestId||!isMaster001OwnerRequestId(String(row.profile_id||''))||!states.includes(row.status))throw Error('beauty_owner_transfer_'+(typeof row?.status==='string'?row.status:'invalid'));
  if(action==='claim'&&row.status==='pending_candidate')throw Error('beauty_owner_transfer_invalid');
  return {status:row.status};
}
