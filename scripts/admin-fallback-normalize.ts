// Normalization of pinned mtcute Message objects; intentionally rejects unknown shapes.
import type {Message,Actor,Chat} from "./admin-fallback-core.ts";
const rec=(x:unknown):Record<string,unknown>|null=>x&&typeof x==="object"?x as Record<string,unknown>:null;
const num=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)?v:typeof v==="bigint"&&Number.isSafeInteger(Number(v))?Number(v):null;
export function normalizeActor(v:unknown):Actor{
 const u=rec(v);const id=num(u?.id);
 if(!u||id===null||id<=0||typeof u.isBot!=="boolean")throw new Error("admin_actor_invalid");
 return {id,isBot:u.isBot};
}
export function normalizeChat(v:unknown):Chat{
 const c=rec(v),rights=rec(c?.adminRights);const id=num(c?.id);
 if(!c||id===null||typeof c.isCreator!=="boolean"||typeof c.isAdmin!=="boolean")throw new Error("admin_chat_invalid");
 return {id,isCreator:c.isCreator,isAdmin:c.isAdmin,canDelete:rights?.deleteMessages===true};
}
export function normalizeMessages(v:unknown):Message[]|[null]{
 if(!Array.isArray(v)||v.length!==1)throw new Error("admin_message_reply_invalid");
 if(v[0]===null)return [null];
 const m=rec(v[0]),raw=rec(m?.raw),chat=rec(m?.chat),sender=rec(m?.sender),markup=rec(raw?.replyMarkup);
 const id=num(m?.id),chatId=num(chat?.id),senderId=num(sender?.id);
 if(!m||!raw||raw._!=="message"||id===null||chatId===null||senderId===null||typeof sender?.isBot!=="boolean"||m.isService!==false||typeof m.isPinned!=="boolean"||!("forward" in m))throw new Error("admin_message_schema_invalid");
 if(raw.fwdFrom!=null||m.forward!=null)return [{id,chatId,senderId,senderIsBot:sender.isBot,isService:false,isForwarded:true,isPinned:m.isPinned,urls:[]}];
 if(!markup||markup._!=="replyInlineMarkup"||!Array.isArray(markup.rows))throw new Error("admin_markup_invalid");
 const urls:string[]=[];
 for(const r of markup.rows){
  const row=rec(r);if(!row||row._!=="keyboardButtonRow"||!Array.isArray(row.buttons))throw new Error("admin_markup_invalid");
  for(const b of row.buttons){const button=rec(b);if(!button)throw new Error("admin_markup_invalid");if(button._==="keyboardButtonUrl"){if(typeof button.url!=="string")throw new Error("admin_markup_invalid");urls.push(button.url);}}
 }
 return [{id,chatId,senderId,senderIsBot:sender.isBot,isService:false,isForwarded:false,isPinned:m.isPinned,urls}];
}
