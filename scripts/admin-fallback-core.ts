// DEL000 staged admin fallback; intentionally no auth/session or network access.
// One message, one bounded claim, no retry after uncertainty.
export type Row = {
 event_id:string;city_id:string;telegram_chat_id:number;telegram_message_id:number;
 expires_at:string;updated_at:string;deleted_at:string|null;next_delete_at:string|null;
 delete_state:string;mtproto_required:boolean;delete_attempts:number;last_error:string|null;
 publication_fingerprint:string|null;published_at:string;language:string;
};
export type Policy = {
 mode:"off"|"observe"|"delete"; activatedAfter:string; now:()=>string;
 operatorId:number; publisherBotId:number; routes:Readonly<Record<string,{chatId:number;username:string}>>;
};
export type Actor={id:number;isBot:boolean};
export type Chat={id:number;isCreator:boolean;isAdmin:boolean;canDelete:boolean};
export type Event={id:string;city_id:string;canonical_slug:string};
export type Message={id:number;chatId:number;senderId:number;senderIsBot:boolean;isService:boolean;isForwarded:boolean;isPinned:boolean;urls:string[]};
export type ReviewOutcome="admin_claimed"|"admin_already_absent"|"admin_identity_mismatch"|"admin_forbidden"|"admin_transport_uncertain"|"admin_still_present";
export type Result="off"|"ineligible"|"observed"|"unsafe_actor"|"unsafe_route"|"conflict"|"deleted"|ReviewOutcome;
export const PREFIX="terminal_telegram_delete:";
export const BOT_FORBIDDEN=PREFIX+"mtproto_delete_forbidden";
export const CLAIMED=PREFIX+"admin_claimed";
export const FIELDS=["event_id","city_id","telegram_chat_id","telegram_message_id","expires_at","updated_at","deleted_at","next_delete_at","delete_state","mtproto_required","delete_attempts","last_error","publication_fingerprint","published_at","language"] as const;
const validDate=(s:unknown):s is string=>typeof s==="string"&&Number.isFinite(Date.parse(s));
const isUuid=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const pos=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0;
const validId=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&/^-100[0-9]{10,12}$/.test(String(v));
const route=(r:Row,p:Policy)=>Object.hasOwn(p.routes,r.city_id)?p.routes[r.city_id]:undefined;
export function eligible(r:Row,p:Policy):boolean {
 const binding=route(r,p),now=p.now();
 return (p.mode==="observe"||p.mode==="delete")&&validDate(now)&&validDate(p.activatedAfter)&&validDate(r.expires_at)&&validDate(r.updated_at)&&validDate(r.published_at)&&
  Date.parse(p.activatedAfter)<=Date.parse(r.updated_at)&&Date.parse(r.updated_at)<=Date.parse(now)&&
  Date.parse(r.expires_at)<=Date.parse(now)&&Date.parse(r.published_at)<=Date.parse(r.expires_at)&&isUuid(r.event_id)&&
  !!binding&&validId(binding.chatId)&&binding.chatId===r.telegram_chat_id&&/^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(binding.username)&&pos(r.telegram_message_id)&&
  r.delete_state==="needs_review"&&r.last_error===BOT_FORBIDDEN&&r.deleted_at===null&&r.next_delete_at===null&&!r.mtproto_required&&
  pos(r.delete_attempts)&&r.delete_attempts<=8&&["ru","uk","cs","en","pl","sk"].includes(r.language)&&
  (r.publication_fingerprint===null||typeof r.publication_fingerprint==="string");
}
const dateFields=new Set<string>(["expires_at","updated_at","deleted_at","next_delete_at","published_at"]);
const instantKey=(s:unknown)=>{
 if(!validDate(s))return null;
 const parts=s.match(/(?:T| )\d{2}:\d{2}:\d{2}(?:\.(\d{1,6}))?(?:Z|[+-]\d{2}(?::?\d{2})?)$/);
 if(!parts)return null;
 return String(Date.parse(s))+":"+String((parts[1]??"").padEnd(6,"0").slice(3));
};
export function exactRow(a:Row,b:Row):boolean {
 return FIELDS.every(k=>dateFields.has(k)&&a[k]!==null&&b[k]!==null?instantKey(a[k])!==null&&instantKey(a[k])===instantKey(b[k]):a[k]===b[k]);
}
export function sameActor(a:Actor,p:Policy):boolean {
 return pos(p.operatorId)&&pos(p.publisherBotId)&&p.operatorId!==p.publisherBotId&&a.id===p.operatorId&&a.isBot===false;
}
export function sameChat(c:Chat,r:Row,p:Policy):boolean {
 const binding=route(r,p);return !!binding&&c.id===binding.chatId&&c.id===r.telegram_chat_id&&c.isCreator===false&&c.isAdmin===true&&c.canDelete===true;
}
export function messageProof(m:Message,e:Event,r:Row,p:Policy):boolean {
 const binding=route(r,p);
 if(!binding||e.id!==r.event_id||e.city_id!==r.city_id||typeof e.canonical_slug!=="string"||!e.canonical_slug||
    m.id!==r.telegram_message_id||m.chatId!==r.telegram_chat_id||m.senderId!==p.publisherBotId||m.senderIsBot!==true||
    m.isService!==false||m.isForwarded!==false||m.isPinned!==false||!Array.isArray(m.urls))return false;
 const details="https://t.me/GOirl_bot?startapp="+encodeURIComponent("city-poster-"+e.canonical_slug);
 const share="https://t.me/share/url?url="+encodeURIComponent("https://t.me/"+binding.username+"/"+r.telegram_message_id);
 return m.urls.filter(x=>x===details).length===1&&m.urls.filter(x=>x===share).length===1;
}
export type Ledger={
 // Server validates expiry/reason/approved routes and exact full snapshot atomically.
 claim:(row:Row,next:Row)=>Promise<Row[]>;
 read:(eventId:string)=>Promise<Row[]>;
 finish:(claimed:Row,next:Row)=>Promise<Row[]>;
 event:(eventId:string)=>Promise<Event[]>;
};
export type Telegram={
 me:()=>Promise<Actor>;
 chat:(username:string)=>Promise<Chat>;
 message:(chatId:number,id:number)=>Promise<Message[]|[null]>;
 // This adapter MUST call only channels.deleteMessages for exactly one message.
 deleteOne:(chatId:number,id:number)=>Promise<void>;
};
function oneMessage(result:Message[]|[null]):Message|null {
 if(!Array.isArray(result)||result.length!==1||result[0]===undefined||typeof result[0]!=="object")throw new Error("ambiguous_read");
 return result[0];
}
const expectedRow=(row:Row,out:ReviewOutcome,at:string):Row=>({...row,updated_at:at,last_error:PREFIX+out});
export async function processAdminFallback(row:Row,p:Policy,db:Ledger,tg:Telegram):Promise<Result> {
 if(p.mode==="off")return "off";
 if(!eligible(row,p))return "ineligible";
 // Actor & group checked before a claim or a message read.
 let actor:Actor,chat:Chat;
 try {actor=await tg.me();if(!sameActor(actor,p))return "unsafe_actor";chat=await tg.chat(route(row,p)!.username);if(!sameChat(chat,row,p))return "unsafe_route";}
 catch{return "unsafe_route";}
 if(p.mode==="observe"){
  try{const events=await db.event(row.event_id);if(events.length!==1||events[0].id!==row.event_id||events[0].city_id!==row.city_id)return "admin_identity_mismatch";const msg=oneMessage(await tg.message(row.telegram_chat_id,row.telegram_message_id));return msg===null?"admin_already_absent":messageProof(msg,events[0],row,p)?"observed":"admin_identity_mismatch";}
  catch{return "admin_transport_uncertain";}
 }
 if(!eligible(row,p))return "ineligible"; // expiry and fresh approval again before write
 const claimed=expectedRow({...row,delete_attempts:row.delete_attempts+1},"admin_claimed",p.now());
 let claim:Row[];
 try{claim=await db.claim(row,claimed);}catch{return "conflict";}
 if(claim.length!==1||!exactRow(claim[0],claimed))return "conflict";
 const finish=async(next:Row,result:Result):Promise<Result>=>{
  try{const receipt=await db.finish(claimed,next);return receipt.length===1&&exactRow(receipt[0],next)?result:"conflict";}catch{return "conflict";}
 };
 const quarantine=(reason:ReviewOutcome)=>finish(expectedRow(claimed,reason,p.now()),reason);
 // No second deletion attempt or auto-requeue after claiming, including crash/timeout.
 try{
  const cur=await db.read(row.event_id);if(cur.length!==1||!exactRow(cur[0],claimed))return "conflict";
  const e=await db.event(row.event_id);
  if(e.length!==1||e[0].id!==row.event_id||e[0].city_id!==row.city_id)return quarantine("admin_identity_mismatch");
  if(!sameActor(await tg.me(),p)||!sameChat(await tg.chat(route(row,p)!.username),row,p))return quarantine("admin_identity_mismatch");
  const before=oneMessage(await tg.message(row.telegram_chat_id,row.telegram_message_id));
  if(before===null)return quarantine("admin_already_absent");
  if(!messageProof(before,e[0],row,p))return quarantine("admin_identity_mismatch");
  const fresh=await db.read(row.event_id);if(fresh.length!==1||!exactRow(fresh[0],claimed))return "conflict";
  try{await tg.deleteOne(row.telegram_chat_id,row.telegram_message_id);}catch(err){
   const rpc=err instanceof Error?err as Error&{code?:unknown;text?:unknown}:null;
   return quarantine(rpc?.code===403&&rpc.text==="MESSAGE_DELETE_FORBIDDEN"?"admin_forbidden":"admin_transport_uncertain");
  }
  const after=oneMessage(await tg.message(row.telegram_chat_id,row.telegram_message_id));
  if(after!==null)return quarantine("admin_still_present");
  const at=p.now();
  return finish({...claimed,updated_at:at,deleted_at:at,delete_state:"deleted",last_error:null,mtproto_required:false,next_delete_at:null},"deleted");
 }catch{return quarantine("admin_transport_uncertain");}
}

export async function runAdminBatch(rows:Row[],p:Policy,db:Ledger,tg:Telegram):Promise<{checked:number;results:Result[];stopped:boolean}> {
 if(p.mode==="off")return {checked:0,results:[],stopped:false};
 if(!Array.isArray(rows)||rows.length>10||new Set(rows.map(r=>r.event_id)).size!==rows.length||
    new Set(rows.map(r=>r.telegram_chat_id+":"+r.telegram_message_id)).size!==rows.length)throw new Error("invalid_admin_batch");
 const results:Result[]=[];
 for(const row of rows){
  const result=await processAdminFallback(row,p,db,tg);results.push(result);
  if(!["deleted","observed","admin_already_absent"].includes(result))return {checked:results.length,results,stopped:true};
 }
 return {checked:results.length,results,stopped:false};
}
