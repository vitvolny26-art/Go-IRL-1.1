import test from "node:test";
import assert from "node:assert/strict";
import {processAdminFallback,runAdminBatch,eligible,exactRow,messageProof,BOT_FORBIDDEN,CLAIMED} from "./admin-fallback-core.ts";
const now="2026-12-29T22:30:00.000Z",fence="2026-12-29T22:00:00.000Z";
const row={event_id:"00000000-0000-4000-8000-000000000001",city_id:"olomouc",telegram_chat_id:-1001234567890,telegram_message_id:94,
 expires_at:"2026-12-29T21:50:00.000Z",updated_at:"2026-12-29T22:05:00.000Z",deleted_at:null,next_delete_at:null,delete_state:"needs_review",
 mtproto_required:false,delete_attempts:1,last_error:BOT_FORBIDDEN,publication_fingerprint:null,published_at:"2026-12-01T00:00:00.000Z",language:"cs"};
const policy={mode:"delete",activatedAfter:fence,now:()=>now,operatorId:12345,publisherBotId:54321,routes:{olomouc:{chatId:row.telegram_chat_id,username:"GoIRL_Test"}}};
const event={id:row.event_id,city_id:"olomouc",canonical_slug:"fixture-post"};
const msg={id:94,chatId:row.telegram_chat_id,senderId:54321,senderIsBot:true,isService:false,isForwarded:false,isPinned:false,urls:["https://t.me/GOirl_bot?startapp=city-poster-fixture-post","https://t.me/share/url?url="+encodeURIComponent("https://t.me/GoIRL_Test/94")]};
function fixture(overrides={}){
 let current={...row}, deleted=false, events=[event];
 const calls={read:0,claim:0,finish:0,delete:0,me:0,chat:0,event:0,message:0};
 const db={
  claim:async(a,b)=>{calls.claim++;if(!exactRow(a,current))return [];current={...b};return [current]},
  read:async()=>{calls.read++;return [current]},
  finish:async(a,b)=>{calls.finish++;if(!exactRow(a,current))return [];current={...b};return [current]},
  event:async()=>{calls.event++;return events},
 };
 const tg={
  me:async()=>{calls.me++;return {id:12345,isBot:false}},
  chat:async()=>{calls.chat++;return {id:row.telegram_chat_id,isCreator:false,isAdmin:true,canDelete:true}},
  message:async()=>{calls.message++;return deleted?[null]:[msg]},
  deleteOne:async(chat,id)=>{assert.equal(chat,row.telegram_chat_id);assert.equal(id,94);calls.delete++;deleted=true;},
 };
 return {db,tg,calls, getCurrent:()=>current,setCurrent:r=>{current=r},setEvents:e=>{events=e},setDeleted:d=>{deleted=d},...overrides};
}
const run=(f,r=row,p=policy)=>processAdminFallback(r,p,f.db,f.tg);
test("off/typo and unapproved activation never call any provider",async()=>{for(const mode of ["off","typo"]){const f=fixture();assert.equal(await run(f,row,{...policy,mode}),mode==="off"?"off":"ineligible");assert.equal(Object.values(f.calls).reduce((a,b)=>a+b,0),0)}});
test("observe proves exact bot-origin without mutation",async()=>{const f=fixture();assert.equal(await run(f,row,{...policy,mode:"observe"}),"observed");assert.equal(f.calls.claim+f.calls.delete+f.calls.finish,0)});
test("valid 403 target, exclusive claim, exactly one delete and exact absent receipt",async()=>{const f=fixture();assert.equal(await run(f),"deleted");assert.equal(f.calls.delete,1);assert.equal(f.calls.claim,1);assert.equal(f.calls.finish,1);assert.equal(f.getCurrent().delete_state,"deleted");assert.equal(f.getCurrent().deleted_at,now);assert.equal(f.getCurrent().delete_attempts,2);assert.equal(await run(f,f.getCurrent()),"ineligible");assert.equal(f.calls.delete,1)});
test("reject active, non-403, old, unapproved city/chat, invalid message, invalid time and replay claim",()=>{for(const r of [{...row,expires_at:"2027-01-01T00:00:00Z"},{...row,last_error:"terminal_telegram_delete:mtproto_initially_absent"},{...row,last_error:CLAIMED},{...row,updated_at:"2026-12-29T21:59:59Z"},{...row,city_id:"unexpected"},{...row,telegram_chat_id:-1009999999999},{...row,telegram_message_id:0},{...row,updated_at:"invalid"},{...row,deleted_at:now},{...row,mtproto_required:true},{...row,delete_state:"pending"},{...row,next_delete_at:now},{...row,delete_attempts:9}])assert.equal(eligible(r,policy),false)});
test("wrong account, bot account, same account and owner account are rejected before claim",async()=>{for(const actor of [{id:5,isBot:false},{id:12345,isBot:true},{id:54321,isBot:true}]){const f=fixture();f.tg.me=async()=>actor;assert.equal(await run(f),"unsafe_actor");assert.equal(f.calls.claim+f.calls.delete,0)}const f=fixture();f.tg.chat=async()=>({id:row.telegram_chat_id,isCreator:true,isAdmin:true,canDelete:true});assert.equal(await run(f),"unsafe_route");assert.equal(f.calls.claim+f.calls.delete,0)});
test("wrong group, no admin, no delete rights",async()=>{for(const chat of [{id:-1009999999999,isCreator:false,isAdmin:true,canDelete:true},{id:row.telegram_chat_id,isCreator:false,isAdmin:false,canDelete:true},{id:row.telegram_chat_id,isCreator:false,isAdmin:true,canDelete:false}]){const f=fixture();f.tg.chat=async()=>chat;assert.equal(await run(f),"unsafe_route");assert.equal(f.calls.delete+f.calls.claim,0)}});
test("strict provenance: no service, forwarded, pinned, user, duplicate/share/details mismatch",()=>{for(const m of [{...msg,isService:true},{...msg,isForwarded:true},{...msg,isPinned:true},{...msg,senderIsBot:false},{...msg,senderId:3},{...msg,id:95},{...msg,chatId:-1009999999999},{...msg,urls:[msg.urls[0]]},{...msg,urls:[msg.urls[1]]},{...msg,urls:[...msg.urls,msg.urls[0]]},{...msg,urls:[msg.urls[0],msg.urls[1]+"#bad"]}])assert.equal(messageProof(m,event,row,policy),false)});
test("identity mismatch after claim quarantines with no delete",async()=>{const f=fixture();f.tg.message=async()=>[{...msg,senderId:1}];assert.equal(await run(f),"admin_identity_mismatch");assert.equal(f.calls.delete,0);assert.equal(f.getCurrent().deleted_at,null);assert.equal(eligible(f.getCurrent(),policy),false)});
test("event mismatch and missing event are quarantined",async()=>{for(const e of [[],[{...event,city_id:"praha"}],[event,event]]){const f=fixture();f.setEvents(e);assert.equal(await run(f),"admin_identity_mismatch");assert.equal(f.calls.delete,0)}});
test("initial explicit absent is not claimed deleted or retried",async()=>{const f=fixture();f.setDeleted(true);assert.equal(await run(f),"admin_already_absent");assert.equal(f.getCurrent().deleted_at,null);assert.equal(f.calls.delete,0);assert.equal(eligible(f.getCurrent(),policy),false)});
test("malformed, wrong length and ambiguous read quarantine",async()=>{for(const payload of [[],[null,null],[undefined],null]){const f=fixture();f.tg.message=async()=>payload;assert.equal(await run(f),"admin_transport_uncertain");assert.equal(f.calls.delete,0);assert.equal(f.getCurrent().deleted_at,null)}});
test("CAS conflict before claim stops; no external deletion",async()=>{const f=fixture();f.setCurrent({...row,telegram_message_id:95});assert.equal(await run(f),"conflict");assert.equal(f.calls.delete,0)});
test("duplicate claim receipt stops before delete",async()=>{const f=fixture();f.db.claim=async(a,b)=>[b,b];assert.equal(await run(f),"conflict");assert.equal(f.calls.delete,0)});
test("changed ledger snapshot after claim stops without deletion",async()=>{const f=fixture();f.db.read=async()=>[{...f.getCurrent(),telegram_message_id:95}];assert.equal(await run(f),"conflict");assert.equal(f.calls.delete,0)});
test("last preflight changed snapshot stops without deletion",async()=>{const f=fixture();let i=0;f.db.read=async()=>[++i===1?f.getCurrent():{...f.getCurrent(),expires_at:"2027-01-01T00:00:00Z"}];assert.equal(await run(f),"conflict");assert.equal(f.calls.delete,0)});
test("rights revoked after claim stops before delete",async()=>{const f=fixture();let i=0;f.tg.chat=async()=>({id:row.telegram_chat_id,isCreator:false,isAdmin:true,canDelete:++i===1});assert.equal(await run(f),"admin_identity_mismatch");assert.equal(f.calls.delete,0)});
test("403 admin rejection is terminal, no retry",async()=>{const f=fixture();f.tg.deleteOne=async()=>{f.calls.delete++;throw Object.assign(new Error("private provider"),{code:403,text:"MESSAGE_DELETE_FORBIDDEN"})};assert.equal(await run(f),"admin_forbidden");assert.equal(f.calls.delete,1);assert.equal(await run(f,f.getCurrent()),"ineligible");assert.equal(f.calls.delete,1)});
test("timeout after possible deletion is quarantined, no further attempt",async()=>{const f=fixture();f.tg.deleteOne=async()=>{f.calls.delete++;throw Error("uncertain")};assert.equal(await run(f),"admin_transport_uncertain");assert.equal(f.calls.delete,1);assert.equal(f.getCurrent().deleted_at,null);assert.equal(eligible(f.getCurrent(),policy),false)});
test("delete acknowledgement but stays present is not closed",async()=>{const f=fixture();f.tg.deleteOne=async()=>{f.calls.delete++};assert.equal(await run(f),"admin_still_present");assert.equal(f.getCurrent().deleted_at,null);assert.equal(f.calls.delete,1)});
test("bad readback after deletion remains quarantined",async()=>{const f=fixture();let i=0;f.tg.message=async()=>++i===1?[msg]:[];assert.equal(await run(f),"admin_transport_uncertain");assert.equal(f.getCurrent().deleted_at,null)});
test("failed closing CAS leaves claimed never auto-requeued",async()=>{const f=fixture();f.db.finish=async()=>[];assert.equal(await run(f),"conflict");assert.equal(f.getCurrent().last_error,CLAIMED);assert.equal(await run(f,f.getCurrent()),"ineligible");assert.equal(f.calls.delete,1)});
test("microseconds in snapshots must be exact",()=>{assert.equal(exactRow({...row,updated_at:"2026-12-29T22:05:00.123456Z"},{...row,updated_at:"2026-12-29 22:05:00.123457+00"}),false);assert.equal(exactRow({...row,updated_at:"2026-12-29T22:05:00.123456Z"},{...row,updated_at:"2026-12-29 22:05:00.123456+00"}),true)});
test("batch bounded at ten, duplicate target rejected before action",async()=>{const f=fixture();await assert.rejects(runAdminBatch([row,row],policy,f.db,f.tg));await assert.rejects(runAdminBatch(Array(11).fill(row),policy,f.db,f.tg));assert.equal(f.calls.delete,0)});
test("batch stops on first unsafe outcome",async()=>{const f=fixture();f.tg.me=async()=>({id:7,isBot:false});const r=await runAdminBatch([row,{...row,event_id:"00000000-0000-4000-8000-000000000002",telegram_message_id:95}],policy,f.db,f.tg);assert.deepEqual(r,{checked:1,results:["unsafe_actor"],stopped:true});assert.equal(f.calls.delete,0)});
