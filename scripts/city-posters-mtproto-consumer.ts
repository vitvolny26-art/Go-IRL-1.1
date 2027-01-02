import { buildFallbackQueueUrl, canReconcile, deletionEvidence, deletionReconcileBody, exactTargetCasUrl, isDueFallbackTarget, isExactReconcileReceipt, exactMessagePresent, fallbackDisposition, isExactDispositionReceipt, isDeleteForbidden, type FallbackReviewReason, type FallbackTarget } from "./city-posters-mtproto-consumer-core.ts";
import { MemoryStorage } from "jsr:@mtcute/core@0.32.2";
import { TelegramClient } from "jsr:@mtcute/deno@0.32.2";
import { resolveCityTelegramChatId, resolveCityTelegramUsername, resolveCityTelegramBeautyHealthTopicId } from "../api/_shared/telegram-city-publication-core.ts";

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
let deleted=0,initiallyAbsent=0,present=0,ambiguous=0,failed=0,review=0,blocked403=0,deferred=0,conflicts=0;
async function disposition(row:Row,reason:FallbackReviewReason|"retryable"){
 const now=new Date().toISOString();
 const body=fallbackDisposition(row,now,reason);
 const pr=await fetch(exactTargetCasUrl(base,row),{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify(body)});
 if(!pr.ok){failed++;return}
 const receipt=await pr.json() as unknown;
 if(!isExactDispositionReceipt(row,receipt,body)){conflicts++;return}
 if(body.delete_state==="needs_review")review++;else deferred++;
}
try{
 await telegram.start({botToken:env("TELEGRAM_BOT_TOKEN")});
 for(const row of rows){
  if(!isDueFallbackTarget(row,new Date().toISOString())){ambiguous++;continue}
  let reason:FallbackReviewReason|"retryable"|null=null;
  let stage:"identity"|"read"|"preflight"|"delete"|"readback"|"reconcile"="identity";
  try{
   const expected=resolveCityTelegramChatId(row.city_id),username=resolveCityTelegramUsername(row.city_id);
   if(!expected||!username||row.telegram_chat_id!==expected){reason="identity_mismatch";}
   else{
    const chat=await telegram.getChat(username);
    if(chat.id!==expected){reason="identity_mismatch";}
    else{
     stage="read";
     const before=exactMessagePresent(await telegram.getMessages(chat.id,[row.telegram_message_id]),row.telegram_message_id);
     if(!before){initiallyAbsent++;reason="initially_absent";}
     else{
      present++;
      // Recheck the entire open snapshot before attempting external deletion.
      stage="preflight";
      const patch=exactTargetCasUrl(base,row);
      const preflight=await fetch(patch,{headers});
      if(!preflight.ok)throw new Error("del000_ledger_preflight_failed");
      const current=await preflight.json() as Row[];
      if(!Array.isArray(current)||current.length!==1||!isDueFallbackTarget(current[0],new Date().toISOString())||
         exactTargetCasUrl(base,current[0]).href!==patch.href){conflicts++;continue}
      stage="delete";
      await telegram.deleteMessagesById(chat.id,[row.telegram_message_id]);
      stage="readback";
      const after=exactMessagePresent(await telegram.getMessages(chat.id,[row.telegram_message_id]),row.telegram_message_id);
      const evidence=deletionEvidence(true,after,true);
      if(!canReconcile(evidence)){reason="retryable";}
      else{
       stage="reconcile";
       const now=new Date().toISOString();
       const pr=await fetch(patch,{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify(deletionReconcileBody(now))});
       if(!pr.ok){failed++;continue}
       const reconciled=await pr.json() as unknown;
       if(!isExactReconcileReceipt(row,reconciled,now)){conflicts++;continue}
       deleted++;
      }
     }
    }
   }
  }catch(error){
   if(stage==="delete"&&isDeleteForbidden(error)){blocked403++;reason="delete_forbidden";}
   else if(stage==="reconcile"){failed++;continue}
   else{reason="retryable";}
  }
  if(reason!==null){
   // Never log provider error strings, credentials or message contents.
   try{await disposition(row,reason)}catch{failed++}
  }
 }
  // MASTERS001 durable Telegram receipts share the existing DEL000 transport.
  if(Deno.env.get("DEL000_MASTER_TELEGRAM_ENABLED")==="true"){
    const call=async(name:string,args:Record<string,unknown>)=>{const r=await fetch(base+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args)});if(!r.ok)throw Error("master_tg_rpc");return await r.json()};
    const masters=await call("master_tg_del_queue",{p_limit:limit});
    if(!Array.isArray(masters)||masters.length>limit)throw Error("master_tg_queue");
    const me=await telegram.getMe();
    for(const row of masters){
      const chatId=resolveCityTelegramChatId(row.city_id),topicId=resolveCityTelegramBeautyHealthTopicId(row.city_id),username=resolveCityTelegramUsername(row.city_id);
      if(!chatId||!topicId||!username||row.chat_id!==chatId||row.topic_id!==topicId||row.bot_id!==me.id||!Number.isSafeInteger(row.message_id)||row.message_id<=0){review++;continue;}
      const exact={p_id:row.id,p_fingerprint:row.fingerprint,p_chat:chatId,p_topic:topicId,p_bot:row.bot_id,p_message:row.message_id};
      let token:string|null=null;
      try{
        const destination=await telegram.getChat(username);if(destination.id!==chatId){review++;continue;}
        token=await call("master_tg_del_claim",{...exact,p_version:row.version});if(typeof token!=="string"){conflicts++;continue;}
        const before=exactMessagePresent(await telegram.getMessages(chatId,[row.message_id]),row.message_id);
        if(!before){await call("master_tg_del_finish",{...exact,p_token:token,p_evidence:"needs_review"});review++;continue;}
        await telegram.deleteMessagesById(chatId,[row.message_id]);
        const after=exactMessagePresent(await telegram.getMessages(chatId,[row.message_id]),row.message_id);
        if(!canReconcile(deletionEvidence(before,after,true))){await call("master_tg_del_finish",{...exact,p_token:token,p_evidence:"needs_review"});review++;continue;}
        if(await call("master_tg_del_finish",{...exact,p_token:token,p_evidence:"confirmed_deleted"})!==true){conflicts++;continue;}
        deleted++;
      }catch{if(token)try{await call("master_tg_del_finish",{...exact,p_token:token,p_evidence:"needs_review"});}catch{/* Exact claim remains held for manual review. */}failed++;}
    }
  }
}finally{await telegram.destroy()}
const ok=ambiguous===0&&failed===0&&review===0&&deferred===0&&conflicts===0;
console.log(JSON.stringify({ok,limit,checked:rows.length,deleted,initiallyAbsent,present,ambiguous,failed,review,blocked403,deferred,conflicts}));
if(!ok) Deno.exitCode=1;
