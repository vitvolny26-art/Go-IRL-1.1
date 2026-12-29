import {createClient} from '@supabase/supabase-js';
import {readEnv,requireEnv} from './env.js';
import {isReminderWorkerAuthorized} from './worker-authorization.js';
type Rpc=(name:string,args?:Record<string,unknown>)=>PromiseLike<{data:unknown;error:unknown}>;
const dbRpc:Rpc=(name,args)=>createClient(requireEnv('SUPABASE_URL'),requireEnv('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}}).rpc(name,args);
const json=(status:number,payload:unknown)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const id=(v:unknown):v is string=>typeof v==='string'&&uuid.test(v);
const errors=['read_failed','identity_mismatch','field_conflict','write_failed','readback_failed'];
export async function handleMaster001CrmHandoffWorker(req:Request,rpc:Rpc=dbRpc){
 if(!isReminderWorkerAuthorized(req))return json(401,{error:'unauthorized'});
 if(readEnv('VERCEL_ENV')!=='production'||readEnv('REMINDER_WORKER_ENABLED')!=='true')return json(503,{error:'worker_disabled'});
 if(req.method!=='HEAD'&&req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'HEAD, POST'}});
 try{
  const ctl=await rpc('master001_crm_handoff_enabled');
  if(ctl.error||typeof ctl.data!=='boolean')return json(503,{error:'crm_sync_unavailable'});
  if(req.method==='HEAD')return new Response(null,{status:204,headers:{'X-Go-Irl-Master001-CRM-Sync-Version':'1','X-Go-Irl-Master001-CRM-Sync-Enabled':String(ctl.data),'Cache-Control':'no-store'}});
  if(!ctl.data)return json(200,{contract:'master001-crm-sync-v1',enabled:false,job:null});
  const raw=await req.text();if(raw.length>512)return json(400,{error:'invalid_request'});
  let body:Record<string,unknown>;try{body=JSON.parse(raw)}catch{return json(400,{error:'invalid_request'});}
  if(!body||typeof body!=='object'||Array.isArray(body))return json(400,{error:'invalid_request'});
  if(body.action==='claim'&&Object.keys(body).length===1){
   const result=await rpc('master001_crm_handoff_claim');
   if(result.error||!Array.isArray(result.data)||result.data.length>1)return json(503,{error:'crm_sync_unavailable'});
   const job=result.data[0];
   if(job&&(!['Кабинет передан','Владелец подтверждён'].includes(job.cabinet_status)||!id(job.transfer_id)||!id(job.lease_token)||!id(job.profile_id)||!/^\d{10,24}$/.test(job.zoho_lead_id)||typeof job.website!=='string'||!/^https:\/\/go-irl\.fun\/master\/[a-z0-9-]+\/[a-z0-9-]+\/ru$/.test(job.website)))return json(503,{error:'crm_sync_unavailable'});
   return json(200,{contract:'master001-crm-sync-v1',enabled:true,job:job??null});
  }
  if(body.action==='finish'&&Object.keys(body).every(k=>['action','transferId','leaseToken','verified','errorCode'].includes(k))&&id(body.transferId)&&id(body.leaseToken)&&typeof body.verified==='boolean'&&(body.verified?body.errorCode===null:typeof body.errorCode==='string'&&errors.includes(body.errorCode))){
   const r=await rpc('master001_crm_handoff_finish',{p_transfer_id:body.transferId,p_lease_token:body.leaseToken,p_verified:body.verified,p_error_code:body.errorCode});
   if(r.error)return json(503,{error:'crm_sync_unavailable'});
   return r.data===true?json(200,{contract:'master001-crm-sync-v1',settled:true}):json(409,{error:'stale_lease'});
  }
  return json(400,{error:'invalid_request'});
 }catch{return json(503,{error:'crm_sync_unavailable'});}
}
