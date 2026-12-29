import { buildFallbackQueueUrl, canReconcile, deletionEvidence, deletionReconcileBody, exactTargetCasUrl, isDueFallbackTarget, isExactReconcileReceipt, type FallbackTarget } from "./city-posters-mtproto-consumer-core.ts";
import { MemoryStorage } from "jsr:@mtcute/core@0.32.2";
import { TelegramClient } from "jsr:@mtcute/deno@0.32.2";
import { resolveCityTelegramChatId, resolveCityTelegramUsername } from "../api/_shared/telegram-city-publication-core.ts";

type Row=FallbackTarget;
const env=(n:string)=>{const v=Deno.env.get(n)?.trim();if(!v)throw new Error(`del000_missing_env:${n}`);return v};
const integer=(n:string)=>{const v=Number(env(n));if(!Number.isSafeInteger(v)||v<=0)throw new Error(`del000_invalid_integer:${n}`);return v};
const limit=Math.min(25,Math.max(1,integer("DEL000_MTProto_LIMIT")));
const base=env("SUPABASE_URL").replace(/\/$/,""),key=env("SUPABASE_SERVICE_ROLE_KEY");
const headers={apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json"};
const url=buildFallbackQueueUrl(base,new Date().toISOString(),limit);
const response=await fetch(url,{headers});if(!response.ok)throw new Error(`del000_queue_lookup_failed:${response.status}`);
const rows=await response.json() as Row[];
if(!Array.isArray(rows)||rows.length>limit)throw new Error("del000_invalid_queue_response");
const telegram=new TelegramClient({apiId:integer("TELEGRAM_API_ID"),apiHash:env("TELEGRAM_API_HASH"),storage:new MemoryStorage(),disableUpdates:true});
let deleted=0,initiallyAbsent=0,present=0,ambiguous=0,failed=0;
try{
 await telegram.start({botToken:env("TELEGRAM_BOT_TOKEN")});
 for(const row of rows){
  if(!isDueFallbackTarget(row,new Date().toISOString())){ambiguous++;continue}
  const expected=resolveCityTelegramChatId(row.city_id),username=resolveCityTelegramUsername(row.city_id);
  if(!expected||!username||row.telegram_chat_id!==expected){ambiguous++;continue}
  try{
   const chat=await telegram.getChat(username);if(chat.id!==expected){ambiguous++;continue}
   const before=(await telegram.getMessages(chat.id,[row.telegram_message_id]))[0]??null;
   if (!before) { initiallyAbsent++; ambiguous++; continue; }
   present++;
   // Recheck the exact open snapshot before attempting external deletion.
   const patch=exactTargetCasUrl(base,row);
   const preflight=await fetch(patch,{headers});
   if(!preflight.ok)throw new Error(`del000_ledger_preflight_failed:${preflight.status}`);
   const current=await preflight.json() as Row[];
   if(!Array.isArray(current)||current.length!==1||!isDueFallbackTarget(current[0],new Date().toISOString())||
      exactTargetCasUrl(base,current[0]).href!==patch.href)throw new Error("del000_ledger_preflight_cas_miss");
   await telegram.deleteMessagesById(chat.id,[row.telegram_message_id]);
   const after=(await telegram.getMessages(chat.id,[row.telegram_message_id]))[0]??null;
   const evidence=deletionEvidence(true,after!==null,true);
   if(!canReconcile(evidence)){failed++;continue}
   const now=new Date().toISOString();const pr=await fetch(patch,{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify(deletionReconcileBody(now))});
   if(!pr.ok)throw new Error(`del000_ledger_reconcile_failed:${pr.status}`);
   const reconciled=await pr.json() as unknown;if(!isExactReconcileReceipt(row,reconciled,now))throw new Error("del000_ledger_cas_miss");
   deleted++;
  }catch(error){ambiguous++;console.error(`del000_ambiguous event_id=${row.event_id} reason=${error instanceof Error?error.message.slice(0,180):"unknown"}`)}
 }
}finally{await telegram.destroy()}
console.log(JSON.stringify({ok:ambiguous===0&&failed===0,limit,checked:rows.length,deleted,initiallyAbsent,present,ambiguous,failed}));
if(ambiguous>0||failed>0) Deno.exitCode=1;
