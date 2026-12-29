import { MemoryStorage } from "jsr:@mtcute/core@0.32.2";
import { TelegramClient } from "jsr:@mtcute/deno@0.32.2";
import { resolveCityTelegramChatId, resolveCityTelegramUsername } from "../api/_shared/telegram-city-publication-core.ts";

type Row={event_id:string;city_id:string;telegram_chat_id:number;telegram_message_id:number;expires_at:string;last_error:string};
const env=(n:string)=>{const v=Deno.env.get(n)?.trim();if(!v)throw new Error(`del000_missing_env:${n}`);return v};
const integer=(n:string)=>{const v=Number(env(n));if(!Number.isSafeInteger(v)||v<=0)throw new Error(`del000_invalid_integer:${n}`);return v};
const limit=Math.min(25,Math.max(1,integer("DEL000_MTProto_LIMIT")));
const base=env("SUPABASE_URL").replace(/\/$/,""),key=env("SUPABASE_SERVICE_ROLE_KEY");
const headers={apikey:key,Authorization:`Bearer ${key}`,"Content-Type":"application/json"};
const prefix="terminal_telegram_delete:";
const url=new URL(`${base}/rest/v1/city_posters_telegram_publications`);
url.searchParams.set("select","event_id,city_id,telegram_chat_id,telegram_message_id,expires_at,last_error");
url.searchParams.set("deleted_at","is.null");url.searchParams.set("expires_at",`lte.${new Date().toISOString()}`);
url.searchParams.set("last_error",`like.${prefix}*`);url.searchParams.set("order","expires_at.asc");
url.searchParams.set("limit",String(limit));
const response=await fetch(url,{headers});if(!response.ok)throw new Error(`del000_queue_lookup_failed:${response.status}`);
const rows=await response.json() as Row[];
const telegram=new TelegramClient({apiId:integer("TELEGRAM_API_ID"),apiHash:env("TELEGRAM_API_HASH"),storage:new MemoryStorage(),disableUpdates:true});
let deleted=0,alreadyAbsent=0,present=0,ambiguous=0,failed=0;
try{
 await telegram.start({botToken:env("TELEGRAM_BOT_TOKEN")});
 for(const row of rows){
  const expected=resolveCityTelegramChatId(row.city_id),username=resolveCityTelegramUsername(row.city_id);
  if(!expected||!username||row.telegram_chat_id!==expected){ambiguous++;continue}
  try{
   const chat=await telegram.getChat(username);if(chat.id!==expected){ambiguous++;continue}
   const before=(await telegram.getMessages(chat.id,[row.telegram_message_id]))[0]??null;
   if(before){present++;await telegram.deleteMessagesById(chat.id,[row.telegram_message_id])}
   const after=(await telegram.getMessages(chat.id,[row.telegram_message_id]))[0]??null;
   if(after!==null){failed++;continue}
   const patch=new URL(`${base}/rest/v1/city_posters_telegram_publications`);
   patch.searchParams.set("event_id",`eq.${row.event_id}`);patch.searchParams.set("telegram_message_id",`eq.${row.telegram_message_id}`);
   patch.searchParams.set("deleted_at","is.null");patch.searchParams.set("last_error",`eq.${row.last_error}`);
   const now=new Date().toISOString();const pr=await fetch(patch,{method:"PATCH",headers:{...headers,Prefer:"return=representation"},body:JSON.stringify({deleted_at:now,updated_at:now,last_error:null})});
   if(!pr.ok)throw new Error(`del000_ledger_reconcile_failed:${pr.status}`);
   const reconciled=await pr.json() as Row[];if(reconciled.length!==1)throw new Error("del000_ledger_cas_miss");
   if(before)deleted++;else alreadyAbsent++;
  }catch(error){ambiguous++;console.error(`del000_ambiguous event_id=${row.event_id} reason=${error instanceof Error?error.message.slice(0,180):"unknown"}`)}
 }
}finally{await telegram.destroy()}
console.log(JSON.stringify({ok:true,limit,checked:rows.length,deleted,alreadyAbsent,present,ambiguous,failed}));
