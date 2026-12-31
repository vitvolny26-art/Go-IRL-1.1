import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";

vi.mock("../supabase/functions/telegramEventSupergroup/activityJoinCallbackBase.ts", () => ({ resolveTelegramUser: vi.fn() }));
vi.mock("../supabase/functions/telegramEventSupergroup/communicationVerification.ts", () => ({ sendCommunicationVerificationRequests: vi.fn() }));
const publisherModule = "../supabase/functions/telegramEventSupergroup/cityPostersPublication.ts";
type Repair = (args:{supabase:SupabaseClient;telegramApi:<T>(method:string,body?:unknown)=>Promise<T>;input:unknown;serviceRoleAuthorized:boolean;now:number})=>Promise<{status:number;body:Record<string,unknown>}>;
const { repairCinemaTelegramCaption }: { repairCinemaTelegramCaption:Repair } = await import(publisherModule);

const eventId = "00000000-0000-4000-8000-000000000022";
const title = "Тестовый фильм";
const date = "Сеансы пока до 10 января";
const old = [title,("Длинное описание сюжета. ").repeat(35).trim(),date].join("\n\n");
const proposed = [title,"Герои встречаются в городе и отправляются в путешествие.",date+"."].join("\n\n");
const now = Date.parse("2099-01-01T10:00:00Z");
const base = {
  action:"repair_cinema_telegram_caption",eventId,expectedChatId:-1004451765209,expectedMessageId:123456,
  expectedTopicId:4,expectedBotId:987654321,expectedPublicationUpdatedAt:"2099-01-01T09:00:00Z",
  language:"ru",expectedOldCaption:old,newCaption:proposed,mode:"edit",
};

function fixture(opts:{input?:Record<string,unknown>;event?:Record<string,unknown>;ledger?:Record<string,unknown>;botId?:number;memberStatus?:string;edited?:Record<string,unknown>;beforeEditDrift?:boolean;afterEditDrift?:boolean;editError?:string;title?:string;authorized?:boolean}={}) {
  const calls:Array<{method:string;body:Record<string,unknown>}>=[];
  const reads:string[]=[];
  let ledgerReads=0;
  let eventReads=0;
  const event={id:eventId,city_id:"olomouc",canonical_slug:"cinema-synthetic",status:"published",vertical:"cinema",subcategory:"movie",
    hero_media_url:"https://example.com/image.jpg",metadata:{telegram_text:old},...opts.event};
  const ledger={event_id:eventId,city_id:"olomouc",telegram_chat_id:base.expectedChatId,telegram_message_id:base.expectedMessageId,
    language:"ru",updated_at:base.expectedPublicationUpdatedAt,expires_at:"2099-01-10T12:00:00Z",deleted_at:null,
    delete_state:"pending",delete_attempts:0,mtproto_required:false,next_delete_at:null,...opts.ledger};
  const supabase={from(table:string){
    const query={
      select(){return query},eq(){return query},
      maybeSingle(){
        reads.push(table);
        if(table==="city_posters_telegram_publications"){
          ledgerReads++;
          const changed=(opts.beforeEditDrift&&ledgerReads===2)||(opts.afterEditDrift&&ledgerReads===3);
          return Promise.resolve({error:null,data:changed?{...ledger,telegram_message_id:999}:ledger});
        }
        if(table==="city_posters_events"){eventReads++;return Promise.resolve({error:null,data:event});}
        if(table==="city_posters_event_translations")return Promise.resolve({error:null,data:{title:opts.title??title}});
        throw Error("unexpected table: "+table);
      },
      update(){throw Error("unexpected DB write")},insert(){throw Error("unexpected DB insert")},delete(){throw Error("unexpected DB delete")},
    };
    return query;
  }} as unknown as SupabaseClient;
  const telegramApi=async <T>(method:string,body?:unknown):Promise<T>=>{
    const params=body as Record<string,unknown>;calls.push({method,body:params});
    switch(method){
      case "getMe":return {id:opts.botId??base.expectedBotId,is_bot:true} as T;
      case "getChat":return {id:base.expectedChatId,type:"supergroup",is_forum:true} as T;
      case "getChatMember":return {user:{id:base.expectedBotId,is_bot:true},status:opts.memberStatus??"administrator"} as T;
      case "editMessageCaption":
        if(opts.editError)throw new Error(opts.editError);
        return {message_id:base.expectedMessageId,chat:{id:base.expectedChatId},from:{id:base.expectedBotId},
          message_thread_id:4,caption:proposed,photo:[{file_unique_id:"original-photo-identity"}],
          reply_markup:params.reply_markup,...opts.edited} as T;
      default:throw Error("unexpected Telegram method "+method);
    }
  };
  return {args:{supabase,telegramApi,input:{...base,...opts.input},serviceRoleAuthorized:opts.authorized??true,now},
    calls,reads,event,ledger,get eventReads(){return eventReads}};
}

describe("caption-only existing cinema repair — isolated DB/Telegram fixtures",()=>{
  it("edits exactly the existing photo caption, preserves all three buttons, reads back unchanged ledger",async()=>{
    const f=fixture();const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ok:true,editedInPlace:true,messageId:base.expectedMessageId,keyboardVerified:true,photoVerified:true,ledgerUnchanged:true,metadataUnchanged:true});
    expect(f.calls.map(x=>x.method)).toEqual(["getMe","getChat","getChatMember","editMessageCaption"]);
    expect(f.calls.at(-1)?.body).toEqual({chat_id:base.expectedChatId,message_id:base.expectedMessageId,caption:proposed,reply_markup:{inline_keyboard:[
      [{text:"Подробнее",url:"https://t.me/GOirl_bot?startapp=city-poster-cinema-synthetic"},{text:"Хочу пойти",callback_data:"cpplan:"+eventId}],
      [{text:"Поделиться событием",url:"https://t.me/share/url?url=https%3A%2F%2Ft.me%2FGoIRL_Olomouc%2F123456"}]
    ]}});
    expect(f.event.metadata.telegram_text).toBe(old);
    expect(f.eventReads).toBe(3);
  });
  it("observe performs preflight only and never edits",async()=>{
    const f=fixture({input:{mode:"observe"}});const r=await repairCinemaTelegramCaption(f.args);
    expect(r.body).toMatchObject({ok:true,observed:true,mutationAttempted:false});
    expect(f.calls.map(x=>x.method)).toEqual(["getMe","getChat","getChatMember"]);
  });
  it("rejects unauthorized requests before DB or Telegram",async()=>{
    const f=fixture({authorized:false});const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(403);expect(f.reads).toEqual([]);expect(f.calls).toEqual([]);
  });
  it.each([
    {mode:undefined},{mode:["edit"]},{expectedMessageId:"123456"},{expectedBotId:0},{eventId:"not-a-uuid"},{unexpected:true},
    {newCaption:proposed.replace(title,"Другая лента")},{newCaption:proposed.replace("10 января","11 января")},
    {newCaption:[title,"X".repeat(251),date].join("\n\n")},{expectedOldCaption:"short"},
  ])("rejects malformed or out-of-scope input %j",async input=>{
    const f=fixture({input});const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(400);expect(f.reads).toEqual([]);expect(f.calls).toEqual([]);
  });
  it.each([
    {ledger:{telegram_message_id:999}},{ledger:{telegram_chat_id:-1000000000000}},{ledger:{deleted_at:"2099-01-01T09:01:00Z"}},
    {ledger:{expires_at:"2098-12-31T23:59:59Z"}},{ledger:{language:"cs"}},{ledger:{updated_at:"2099-01-01T09:00:01Z"}},
    {ledger:{delete_state:"fallback_pending"}},{ledger:{delete_attempts:1}},{ledger:{mtproto_required:true}},{ledger:{next_delete_at:"2099-01-01T10:05:00Z"}},
    {event:{status:"ready"}},{event:{vertical:"sport"}},{event:{subcategory:"promotion"}},{event:{hero_media_url:null}},
    {event:{metadata:{telegram_text:"different caption"}}},{title:"Other title"},{input:{expectedTopicId:8}},
  ])("rejects stale/unsafe target %j before any edit",async opts=>{
    const f=fixture(opts);const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(409);expect(f.calls).toEqual([]);
  });
  it("rejects wrong bot before getChat or edit",async()=>{
    const f=fixture({botId:111});expect((await repairCinemaTelegramCaption(f.args)).status).toBe(409);
    expect(f.calls.map(x=>x.method)).toEqual(["getMe"]);
  });
  it("rejects non-admin bot",async()=>{
    const f=fixture({memberStatus:"member"});expect((await repairCinemaTelegramCaption(f.args)).status).toBe(409);
    expect(f.calls.map(x=>x.method)).toEqual(["getMe","getChat","getChatMember"]);
  });
  it("fails closed if the target changes between preflight and edit",async()=>{
    const f=fixture({beforeEditDrift:true});const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(409);expect(f.calls.map(x=>x.method)).not.toContain("editMessageCaption");
  });
  it.each([
    {edited:{message_id:999}},{edited:{chat:{id:-1000000000000}}},{edited:{from:{id:111}}},
    {edited:{caption:"wrong"}},{edited:{photo:[]}},{edited:{reply_markup:{inline_keyboard:[]}}},
    {edited:{message_thread_id:8}},{afterEditDrift:true},{editError:"network failure"},
  ])("never retries or falls back to send/delete when edit proof fails %j",async opts=>{
    const f=fixture(opts);const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(502);expect(r.body).toMatchObject({ok:false,mutationAttempted:true,automaticRetry:false});
    expect(f.calls.map(x=>x.method)).toEqual(["getMe","getChat","getChatMember","editMessageCaption"]);
  });
  it("returns independent-readback-required for an already-matching retry instead of synthetic PASS",async()=>{
    const f=fixture({editError:"Bad Request: message is not modified"});const r=await repairCinemaTelegramCaption(f.args);
    expect(r.status).toBe(409);expect(r.body).toMatchObject({ok:false,automaticRetry:false,error:"cinema_caption_repair_already_matches_requires_independent_readback"});
    expect(f.calls.filter(x=>x.method==="editMessageCaption")).toHaveLength(1);
  });
  it("wire route requires existing service-role auth, with no public entrypoint or fallback",()=>{
    const src=readFileSync(new URL("../supabase/functions/telegramEventSupergroup/index.ts",import.meta.url),"utf8");
    const start=src.indexOf('if (action === "repair_cinema_telegram_caption")');
    const end=src.indexOf('if (action === "publish_city_poster_events")',start);
    expect(start).toBeGreaterThan(-1);
    const block=src.slice(start,end);
    expect(block.indexOf("!exactCityPostersServiceRoleAuthorized")).toBeLessThan(block.indexOf("createClient("));
    expect(block).toContain("status: 403");
    expect(block).toContain("repairCinemaTelegramCaption(");
    expect(block).not.toContain("publishCityPosterEvent(");
  });
});
