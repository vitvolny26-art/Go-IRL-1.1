// Staged only; requires separate protected admin environment and narrow ledger RPC.
// Never source session from Telegram Desktop/Web or export the operator's personal account.
import {TelegramClient} from "jsr:@mtcute/deno@0.32.2";
import {MemoryStorage} from "jsr:@mtcute/core@0.32.2";
import {normalizeActor,normalizeChat,normalizeMessages} from "./admin-fallback-normalize.ts";
import {runAdminBatch,type Row,type Event,type Policy,type Ledger,type Telegram,type Result} from "./admin-fallback-core.ts";
import {resolveCityTelegramChatId,resolveCityTelegramUsername} from "../api/_shared/telegram-city-publication-core.ts";
const env=(n:string)=>{const v=Deno.env.get(n)?.trim();if(!v)throw Error("del000_missing_"+n);return v};
const id=(n:string)=>{const x=Number(env(n));if(!Number.isSafeInteger(x)||x<=0)throw Error("del000_invalid_"+n);return x};
import {validateConnection,validateWorkerToken} from "./admin-fallback-connection.ts";
async function main(){
const mode=Deno.env.get("DEL000_ADMIN_MODE")??"off";
if(mode==="off"){console.log(JSON.stringify({mode,checked:0}));Deno.exit(0);}
if(mode!=="observe"&&mode!=="delete")throw Error("del000_admin_invalid_mode");
const approvedCities=env("DEL000_ADMIN_CITIES").split(",").map(s=>s.trim());
if(!approvedCities.length||approvedCities.length>5||new Set(approvedCities).size!==approvedCities.length)throw Error("del000_admin_invalid_cities");
const routes:Record<string,{chatId:number;username:string}>=Object.create(null);
for(const city of approvedCities){const chatId=resolveCityTelegramChatId(city),username=resolveCityTelegramUsername(city);if(!chatId||!username)throw Error("del000_unverified_route");routes[city]={chatId,username};}
const policy:Policy={mode,activatedAfter:env("DEL000_ADMIN_ACTIVATED_AFTER"),now:()=>new Date().toISOString(),operatorId:id("DEL000_ADMIN_USER_ID"),publisherBotId:id("DEL000_PUBLISHER_BOT_ID"),routes};
if(!Number.isFinite(Date.parse(policy.activatedAfter))||Date.parse(policy.activatedAfter)>Date.now())throw Error("del000_admin_invalid_activation");
const {base,apikey}=validateConnection(env("DEL000_ADMIN_PROJECT"),env("SUPABASE_URL"),env("DEL000_ADMIN_PUBLIC_API_KEY"));
// Only a dedicated technical Supabase Auth account: mint an ordinary short-lived
// token for the narrow RPC each run. No service_role / no shared personal account.
const workerUid=env("DEL000_ADMIN_WORKER_UID");
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workerUid))throw Error("del000_worker_uid_invalid");
const auth=await fetch(base+"/auth/v1/token?grant_type=password",{method:"POST",redirect:"error",headers:{apikey,"Content-Type":"application/json"},body:JSON.stringify({email:env("DEL000_ADMIN_LEDGER_EMAIL"),password:env("DEL000_ADMIN_LEDGER_PASSWORD")})});
if(!auth.ok)throw Error("del000_admin_auth_failed:"+auth.status);
const authData=await auth.json() as {access_token?:unknown;user?:{id?:unknown}};
if(typeof authData.access_token!=="string"||authData.user?.id!==workerUid)throw Error("del000_admin_worker_identity_mismatch");
const token=validateWorkerToken(authData.access_token,workerUid);
const rpc=async<T>(action:string,body:Record<string,unknown>):Promise<T>=>{
 const r=await fetch(base+"/rest/v1/rpc/del000_admin_dispatch",{method:"POST",redirect:"error",headers:{apikey,Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({p_action:action,p_payload:body})});
 if(!r.ok)throw Error("del000_admin_rpc_failed:"+r.status);return await r.json() as T;
};
const rows=await rpc<Row[]>("list",{cities:approvedCities,limit:10,activatedAfter:policy.activatedAfter,mode});
if(!Array.isArray(rows)||rows.length>10)throw Error("del000_admin_bad_list");
if(rows.length===0){console.log(JSON.stringify({mode,checked:0}));Deno.exit(0);}
const telegram=new TelegramClient({apiId:id("TELEGRAM_API_ID"),apiHash:env("TELEGRAM_API_HASH"),storage:new MemoryStorage(),disableUpdates:true});
try{
 // No interactive login, no OTP/password prompts, no fallback to bot.
 await telegram.importSession(env("DEL000_ADMIN_SESSION"));
 await telegram.connect();
 const db:Ledger={claim:async(row,next)=>rpc<Row[]>("claim",{row,next}),read:async(eventId)=>rpc<Row[]>("read",{eventId}),finish:async(claimed,next)=>rpc<Row[]>("finish",{claimed,next}),event:async(eventId)=>rpc<Event[]>("event",{eventId})};
 const tg:Telegram={me:async()=>normalizeActor(await telegram.getMe()),chat:async(username)=>normalizeChat(await telegram.getChat(username)),message:async(chatId,messageId)=>normalizeMessages(await telegram.getMessages(chatId,[messageId])),deleteOne:async(chatId,messageId)=>{await telegram.deleteMessagesById(chatId,[messageId]);}};
 const result=await runAdminBatch(rows,policy,db,tg);
 const summary=result.results.reduce<Partial<Record<Result,number>>>((a,k)=>{a[k]=(a[k]??0)+1;return a;},{});
 console.log(JSON.stringify({mode,checked:result.checked,summary,stopped:result.stopped}));
 if(result.stopped||result.results.some(x=>x!=="deleted"&&x!=="observed"))Deno.exitCode=1;
}finally{await telegram.destroy();}
}
try{await main();}catch{
 // Never print exception text or raw provider errors; they can contain secrets.
 console.error(JSON.stringify({status:"failed",reason:"del000_admin_worker_failed_closed"}));
 Deno.exitCode=1;
}
