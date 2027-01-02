import {createClient} from '@supabase/supabase-js';
import {requireEnv} from './env.js';
import {prepareMasterTelegram,moderateMasterTelegram} from './master-telegram-worker.js';
const json=(status:number,payload:unknown)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
export async function handleMasterTelegramAdmin(body:Record<string,unknown>,admin:string){
 try{
  const db=createClient(requireEnv('SUPABASE_URL'),requireEnv('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
  if(body.action==='master_telegram_prepare'&&body.confirmed===true&&typeof body.profileId==='string'&&typeof body.caption==='string'){
   return json(200,await prepareMasterTelegram(db,body.profileId,body.caption,admin,Number(requireEnv('MASTER_TELEGRAM_EXPECTED_BOT_ID'))));
  }
  if(body.action==='master_telegram_moderate'&&typeof body.id==='string'&&typeof body.fingerprint==='string'&&body.confirmRights===true){
   return json(200,{approved:await moderateMasterTelegram(db,body.id,body.fingerprint,admin,true)});
  }
  return json(400,{error:'master_tg_input'});
 }catch{return json(409,{error:'master_tg_held'});}
}
