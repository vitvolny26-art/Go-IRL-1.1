import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.108.2";
import { cinemaTelegramRoutesEnvironment, resolveCinemaTelegramRoute, resolveCityTelegramChatId, resolveCityTelegramPromotionsTopicId, resolveCityTelegramTopicId, resolveCityTelegramTopicIdForKind, resolveCityTelegramUsername, type CityTelegramPublicationKind } from "../../../api/_shared/telegram-city-publication-core.ts";
import { parseCityPostersSportTeams, resolveCityPostersSportTeamRendererEmblem } from "../../../api/_shared/city-posters-sport-team-emblems.ts";
import { appendTelegramPostShareButton } from "../../../api/_shared/telegram-event-card.ts";
import { buildCinemaTelegramCaption, CINEMA_TELEGRAM_CAPTION_MAX, CINEMA_TELEGRAM_SYNOPSIS_MAX } from "../../../api/_shared/cinema-telegram-caption.ts";
import { checkCinemaBotMembership } from "./cinemaRoutePreflight.ts";
import { resolveTelegramUser, type TelegramCallbackUser } from "./activityJoinCallbackBase.ts";
import { sendCommunicationVerificationRequests } from "./communicationVerification.ts";

type TelegramRequestBody = Record<string, unknown> | FormData;
type TelegramApi = <T>(method: string, body?: TelegramRequestBody) => Promise<T>;
type UiLanguage = "ru"|"uk"|"cs"|"en"|"pl"|"sk";
type CallbackQuery = { id?:string; data?:string; from?:TelegramCallbackUser; message?:{chat?:{id?:number;type?:string};message_id?:number} };
const uuid="([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})";
const callbackPattern=new RegExp(`^(cpplan|cpunplan):${uuid}$`,"i");
const lang=(v:string|null|undefined):UiLanguage=>{const n=(v||"").toLowerCase();if(n.startsWith("uk"))return"uk";if(n.startsWith("cs"))return"cs";if(n.startsWith("en"))return"en";if(n.startsWith("pl"))return"pl";if(n.startsWith("sk"))return"sk";return"ru"};
const copy={
 ru:{details:"Подробнее",plan:"Хочу пойти",planned:"Запланировано",remove:"Убрать из запланированного",saved:"✅ Добавлено в Афиши → Запланировано",removed:"Убрано из Запланировано",failed:"Не удалось обновить Запланировано"},
 uk:{details:"Докладніше",plan:"Хочу піти",planned:"Заплановано",remove:"Прибрати із запланованого",saved:"✅ Додано в Афіші → Заплановано",removed:"Прибрано із Запланованого",failed:"Не вдалося оновити Заплановане"},
 cs:{details:"Podrobnosti",plan:"Chci jít",planned:"Naplánováno",remove:"Odebrat z plánů",saved:"✅ Přidáno do Afishi → Naplánováno",removed:"Odebráno z plánů",failed:"Plán se nepodařilo aktualizovat"},
 en:{details:"Details",plan:"Want to go",planned:"Planned",remove:"Remove from plans",saved:"✅ Added to Afishi → Planned",removed:"Removed from Planned",failed:"Could not update Planned"},
 pl:{details:"Szczegóły",plan:"Chcę iść",planned:"Zaplanowane",remove:"Usuń z planów",saved:"✅ Dodano do Afishi → Zaplanowane",removed:"Usunięto z Zaplanowanych",failed:"Nie udało się zaktualizować planu"},
 sk:{details:"Podrobnosti",plan:"Chcem ísť",planned:"Naplánované",remove:"Odobrať z plánov",saved:"✅ Pridané do Afishi → Naplánované",removed:"Odstránené z plánov",failed:"Plán sa nepodarilo aktualizovať"}
} as const;
const parse=(v:string|undefined)=>{const m=v?.match(callbackPattern);return m?{action:m[1].toLowerCase() as "cpplan"|"cpunplan",eventId:m[2].toLowerCase()}:null};
const detailsUrl=(canonicalSlug:string)=>`https://t.me/GOirl_bot?startapp=${encodeURIComponent(`city-poster-${canonicalSlug}`)}`;
const postUrl=(cityId:string|null|undefined,messageId:number)=>{const username=resolveCityTelegramUsername(cityId);return username?`https://t.me/${username}/${messageId}`:null};
const telegramMediaUrl=(canonicalSlug:string,language:UiLanguage,sport=false)=>sport
 ?`https://go-irl-1-1.vercel.app/api/telegram/event-share-card?slug=${encodeURIComponent(canonicalSlug)}&variant=catalog&mode=city-posters-sport`
 :`https://go-irl-1-1.vercel.app/api/telegram/city-posters-share-card?slug=${encodeURIComponent(canonicalSlug)}&language=${encodeURIComponent(language)}`;
const isTelegramMessageNotModified=(error:unknown)=>error instanceof Error&&/message is not modified/i.test(error.message);
const isTelegramPhotoProcessingFailure=(error:unknown)=>error instanceof Error&&/IMAGE_PROCESS_FAILED|PHOTO_INVALID_DIMENSIONS|wrong type of the web page content|failed to get HTTP URL content/i.test(error.message);
const telegramDeleteTerminalPrefix="terminal_telegram_delete:";
const isTelegramDeleteTerminal=(error:unknown)=>error instanceof Error&&/message (?:can't be deleted|to delete not found)/i.test(error.message);
const cacheBustedMediaUrl=(url:string,version:string|null|undefined)=>{try{const parsed=new URL(url);parsed.searchParams.set("v",version||"1");return parsed.toString()}catch{return url}};
const telegramPhotoUpload=async(url:string,version:string,jpegRequired=false)=>{
 const response=await fetch(cacheBustedMediaUrl(url,version),{cache:"no-store"});if(!response.ok)throw new Error(`city_poster_media_fetch_failed:${response.status}`);
 const contentType=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();if(!contentType.startsWith("image/"))throw new Error("city_poster_media_type_invalid");
 const blob=await response.blob();if(blob.size<=0||blob.size>10*1024*1024)throw new Error("city_poster_media_size_invalid");
 if(jpegRequired){
  if(contentType!=="image/jpeg"||blob.size<5)throw new Error("city_poster_sport_jpeg_required");
  const head=new Uint8Array(await blob.slice(0,3).arrayBuffer()),tail=new Uint8Array(await blob.slice(-2).arrayBuffer());
  if(head[0]!==255||head[1]!==216||head[2]!==255||tail[0]!==255||tail[1]!==217)throw new Error("city_poster_sport_jpeg_invalid");
 }
 const fallbackFilename=`city-poster.${contentType==="image/png"?"png":contentType==="image/webp"?"webp":"jpg"}`;
 let filename:string;try{const candidate=decodeURIComponent(new URL(url).pathname.split("/").pop()||"");filename=/\.(?:jpe?g|png|webp)$/i.test(candidate)?candidate:fallbackFilename}catch{filename=fallbackFilename}
 return{blob,filename};
};
const monthNames:Record<UiLanguage,string[]>={ru:["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"],uk:["січня","лютого","березня","квітня","травня","червня","липня","серпня","вересня","жовтня","листопада","грудня"],cs:["ledna","února","března","dubna","května","června","července","srpna","září","října","listopadu","prosince"],en:["January","February","March","April","May","June","July","August","September","October","November","December"],pl:["stycznia","lutego","marca","kwietnia","maja","czerwca","lipca","sierpnia","września","października","listopada","grudnia"],sk:["januára","februára","marca","apríla","mája","júna","júla","augusta","septembra","októbra","novembra","decembra"]};
const formatAllDayRange=(startsAt:string,endsAt:string|null|undefined,language:UiLanguage)=>{if(!endsAt)return"";const start=new Date(startsAt),exclusiveEnd=new Date(endsAt),end=new Date(exclusiveEnd.getTime()-86400000);if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime()))return"";const sd=start.getUTCDate(),ed=end.getUTCDate(),sm=start.getUTCMonth(),em=end.getUTCMonth();if(start.getUTCFullYear()===end.getUTCFullYear()&&sm===em)return`${sd===ed?sd:`${sd}–${ed}`} ${monthNames[language][sm]}`;return`${sd} ${monthNames[language][sm]} – ${ed} ${monthNames[language][em]}`};
const formatDateOnlyRange=(from:string,to:string,language:UiLanguage)=>{const parse=(value:string)=>{const m=value.match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?{y:Number(m[1]),m:Number(m[2])-1,d:Number(m[3])}:null};const start=parse(from),end=parse(to);if(!start||!end)return"";if(start.y===end.y&&start.m===end.m)return`${start.d===end.d?start.d:`${start.d}–${end.d}`} ${monthNames[language][start.m]}`;return`${start.d} ${monthNames[language][start.m]} – ${end.d} ${monthNames[language][end.m]}`};
const loadEvent=async(db:SupabaseClient,eventId:string,language:UiLanguage)=>{
 const e=await db.from("city_posters_events").select("id,city_id,canonical_slug,status,vertical,subcategory,hero_media_url,organizer_name,metadata").eq("id",eventId).maybeSingle();if(e.error)throw e.error;if(!e.data)return null;
 const tr=await db.from("city_posters_event_translations").select("language,title,description").eq("event_id",eventId);if(tr.error)throw tr.error;
 const rows=(tr.data||[]) as Array<{language:string;title:string;description:string}>;const t=rows.find(x=>x.language===language)||rows.find(x=>x.language==="en")||rows.find(x=>x.language==="ru")||rows[0];
 const occurrenceQuery=db.from("city_posters_occurrences").select("starts_at,ends_at,timezone,occurrence_url,venue_id,status").eq("event_id",eventId).in("status",["scheduled","postponed","rescheduled"]).or(`ends_at.gte.${new Date().toISOString()},and(ends_at.is.null,starts_at.gte.${new Date().toISOString()})`);
 const o=await occurrenceQuery.order("starts_at",{ascending:true}).limit(1).maybeSingle();if(o.error)throw o.error;
 const last=await db.from("city_posters_occurrences").select("starts_at,ends_at,timezone,occurrence_url,venue_id,status").eq("event_id",eventId).in("status",["scheduled","postponed","rescheduled"]).or(`ends_at.gte.${new Date().toISOString()},and(ends_at.is.null,starts_at.gte.${new Date().toISOString()})`).order("starts_at",{ascending:false}).limit(1).maybeSingle();if(last.error)throw last.error;
 let venue:{canonical_name:string|null;address:string|null}|null=null;
 if(e.data.vertical==="sport"&&o.data?.venue_id){const v=await db.from("city_posters_venues").select("canonical_name,address").eq("id",o.data.venue_id).maybeSingle();if(v.error)throw v.error;venue=v.data}
 return {...e.data,title:t?.title||"GO IRL",sportTitle:rows.find(x=>x.language==="cs")?.title||t?.title||"",description:t?.description||"",occurrence:o.data,lastOccurrence:last.data,venue};
};
const keyboard=(eventId:string,detailsUrl:string,language:UiLanguage,planned:boolean)=>({inline_keyboard:[[
 {text:copy[language].details,url:detailsUrl},
 planned?{text:copy[language].remove,callback_data:`cpunplan:${eventId}`}:{text:copy[language].plan,callback_data:`cpplan:${eventId}`}
]]});
/** Exact, caption-only repair of an existing overlong cinema photo post.
 * See Telegram Bot API editMessageCaption: no media, send, delete or DB write.
 * The caller must independently verify the old public post and current keyboard.
 */
export async function repairCinemaTelegramCaption({supabase,telegramApi,input,serviceRoleAuthorized,routeConfig,now=Date.now()}:{
 supabase:SupabaseClient;telegramApi:TelegramApi;input:unknown;serviceRoleAuthorized:boolean;routeConfig?:string|null;now?:number;
}):Promise<{status:number;body:Record<string,unknown>}>{
 const reply=(status:number,body:Record<string,unknown>)=>({status,body});
 const fail=(status:number,error:string)=>reply(status,{ok:false,error});
 if(!serviceRoleAuthorized)return fail(403,"city_posters_service_role_required");
 const record=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
 const args=record(input);
 const {eventId,expectedChatId,expectedMessageId,expectedTopicId,expectedBotId,expectedPublicationUpdatedAt,language,expectedOldCaption,newCaption,mode}=args;
 const allowed=new Set(["action","eventId","expectedChatId","expectedMessageId","expectedTopicId","expectedBotId","expectedPublicationUpdatedAt","language","expectedOldCaption","newCaption","mode"]);
 const positive=(value:unknown):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>0;
 const timestamp=(value:unknown)=>typeof value==="string"?Date.parse(value):NaN;
 const blocks=(value:string)=>value.trim().split(/\r?\n\s*\r?\n/u).map(x=>x.replace(/\s+/gu," ").trim()).filter(Boolean);
 const dateText=(value:string)=>value.replace(/\.$/u,"");
 if(Object.keys(args).some(key=>!allowed.has(key))||(mode!=="observe"&&mode!=="edit")||
    typeof eventId!=="string"||!new RegExp("^"+uuid+"$","i").test(eventId)||
    typeof expectedChatId!=="number"||!Number.isSafeInteger(expectedChatId)||expectedChatId>=0||
    !positive(expectedMessageId)||!positive(expectedTopicId)||!positive(expectedBotId)||
    !Number.isFinite(timestamp(expectedPublicationUpdatedAt))||
    typeof language!=="string"||!Object.hasOwn(copy,language)||
    typeof expectedOldCaption!=="string"||expectedOldCaption.length<=CINEMA_TELEGRAM_CAPTION_MAX||expectedOldCaption.length>4096||
    typeof newCaption!=="string"||newCaption.length>CINEMA_TELEGRAM_CAPTION_MAX||newCaption.trim()!==newCaption||
    Array.from(newCaption).some(ch=>{const code=ch.charCodeAt(0);return code!==10&&(code<32||code===127)}))return fail(400,"cinema_caption_repair_invalid");
 const oldBlocks=blocks(expectedOldCaption),newBlocks=blocks(newCaption);
 if(oldBlocks.length<3||newBlocks.length!==3||newCaption!==newBlocks.join("\n\n")||
    newBlocks[0]!==oldBlocks[0]||dateText(newBlocks[2])!==dateText(oldBlocks.at(-1)!)||
    !/\d/u.test(newBlocks[2])||newBlocks[2].length>100||newBlocks[1].length>CINEMA_TELEGRAM_SYNOPSIS_MAX||
    newBlocks[1].length===0)return fail(400,"cinema_caption_repair_scope_invalid");
 const ui=language as UiLanguage;
 const select="event_id,city_id,telegram_chat_id,telegram_message_id,language,updated_at,expires_at,deleted_at,delete_state,delete_attempts,mtproto_required,next_delete_at";
 const readLedger=async()=>{
  const result=await supabase.from("city_posters_telegram_publications").select(select).eq("event_id",eventId).maybeSingle();
  if(result.error)throw new Error("ledger_unavailable");
  return result.data;
 };
 const readEvent=async()=>{
  const result=await supabase.from("city_posters_events").select("id,city_id,canonical_slug,status,vertical,subcategory,hero_media_url,metadata").eq("id",eventId).maybeSingle();
  if(result.error)throw new Error("event_unavailable");
  return result.data;
 };
 const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
 let ledger:Awaited<ReturnType<typeof readLedger>>,event:Awaited<ReturnType<typeof readEvent>>;
 let markup:{inline_keyboard:Array<Array<Record<string,unknown>>>};
 try{
  ledger=await readLedger();event=await readEvent();
  if(!ledger||!event||event.id!==eventId||event.status!=="published"||event.vertical!=="cinema"||event.subcategory!=="movie"||
     !event.hero_media_url||record(event.metadata).telegram_text!==expectedOldCaption||
     ledger.event_id!==eventId||ledger.city_id!==event.city_id||Number(ledger.telegram_chat_id)!==expectedChatId||
     Number(ledger.telegram_message_id)!==expectedMessageId||ledger.language!==language||ledger.deleted_at!==null||
     ledger.delete_state!=="pending"||ledger.delete_attempts!==0||ledger.mtproto_required!==false||ledger.next_delete_at!==null||
     timestamp(ledger.updated_at)!==timestamp(expectedPublicationUpdatedAt)||!(timestamp(ledger.expires_at)>now))
   return fail(409,"cinema_caption_repair_target_changed");
  const translation=await supabase.from("city_posters_event_translations").select("title").eq("event_id",eventId).eq("language",language).maybeSingle();
  if(translation.error)throw new Error("translation_unavailable");
  if(!translation.data||typeof translation.data.title!=="string"||translation.data.title.replace(/\s+/gu," ").trim()!==newBlocks[0])
   return fail(409,"cinema_caption_repair_title_changed");
  const route=resolveCinemaTelegramRoute(event.city_id,routeConfig);
  const url=postUrl(event.city_id,expectedMessageId);
  if(!route||route.chatId!==expectedChatId||route.topicId!==expectedTopicId||!url)
   return fail(409,"cinema_caption_repair_destination_changed");
  markup=appendTelegramPostShareButton(keyboard(eventId,detailsUrl(event.canonical_slug),ui,false),ui,url);
  const member=await checkCinemaBotMembership(expectedChatId,async(method,params)=>{
   const result=await telegramApi<unknown>(method,params);
   if(method==="getMe"&&record(result).id!==expectedBotId)return{};
   return result;
  });
  if(!member)return fail(409,"cinema_caption_repair_bot_mismatch");
  if(!same(ledger,await readLedger())||!same(event,await readEvent()))
   return fail(409,"cinema_caption_repair_target_changed");
 }catch{return fail(502,"cinema_caption_repair_preflight_unavailable")}
 if(mode==="observe")return reply(200,{ok:true,observed:true,eventId,messageId:expectedMessageId,chatId:expectedChatId,captionLength:newCaption.length,mutationAttempted:false});
 try{
  const edited=record(await telegramApi<unknown>("editMessageCaption",{
   chat_id:expectedChatId,message_id:expectedMessageId,caption:newCaption,reply_markup:markup,
  }));
  const photo=Array.isArray(edited.photo)?edited.photo:[];
  const photoIdentity=record(photo.at(-1));
  // Compare only Telegram's canonical button fields; property order in a response is not evidence.
  const comparableMarkup=(value:unknown)=>{const rows=record(value).inline_keyboard;return Array.isArray(rows)?rows.map(row=>Array.isArray(row)?row.map(button=>{const b=record(button);return [b.text,b.url??null,b.callback_data??null]}):null):null};
  if(edited.message_id!==expectedMessageId||record(edited.chat).id!==expectedChatId||record(edited.from).id!==expectedBotId||
     (edited.message_thread_id!==undefined&&edited.message_thread_id!==expectedTopicId)||edited.caption!==newCaption||
     typeof photoIdentity.file_unique_id!=="string"||!photoIdentity.file_unique_id||
     !same(comparableMarkup(edited.reply_markup),comparableMarkup(markup))||
     !same(ledger,await readLedger())||!same(event,await readEvent()))
   return reply(502,{ok:false,error:"cinema_caption_repair_readback_uncertain",mutationAttempted:true,automaticRetry:false});
  return reply(200,{ok:true,editedInPlace:true,eventId,messageId:expectedMessageId,chatId:expectedChatId,
   captionLength:newCaption.length,photoVerified:true,keyboardVerified:true,ledgerUnchanged:true,metadataUnchanged:true});
 }catch(error){
  if(isTelegramMessageNotModified(error))return reply(409,{ok:false,error:"cinema_caption_repair_already_matches_requires_independent_readback",mutationAttempted:true,automaticRetry:false});
  return reply(502,{ok:false,error:"cinema_caption_repair_edit_uncertain",mutationAttempted:true,automaticRetry:false});
 }
}

export async function publishCityPosterEvent({supabase,telegramApi,eventId,language="cs"}:{supabase:SupabaseClient;telegramApi:TelegramApi;eventId:string;language?:string}){
 const requestedUi=lang(language),isNocVedy2026=(canonicalSlug:string)=>canonicalSlug.startsWith("noc-vedy-2026-");
 const event=await loadEvent(supabase,eventId,requestedUi);if(!event||event.status!=="published"||!event.occurrence)return{published:false,skipped:"inactive"} as const;
 if(event.metadata?.cpbot_transport_v1||event.metadata?.cpbot_approval_pending_v1===true)return{published:false,skipped:"cpbot_sealed_event"} as const;
 const ui:UiLanguage=isNocVedy2026(event.canonical_slug)?"ru":requestedUi;
 const cinemaDaily=event.metadata&&typeof event.metadata==="object"&&event.metadata.cinemaDaily&&typeof event.metadata.cinemaDaily==="object"?event.metadata.cinemaDaily as Record<string,unknown>:null;
 const expiresAt=event.lastOccurrence?.ends_at||event.lastOccurrence?.starts_at||event.occurrence.ends_at||event.occurrence.starts_at;if(new Date(expiresAt).getTime()<=Date.now())return{published:false,skipped:"expired"} as const;
 const cinemaRoute=event.vertical==="cinema"?resolveCinemaTelegramRoute(event.city_id,Deno.env.get(cinemaTelegramRoutesEnvironment)):null;
 if(event.vertical==="cinema"&&!cinemaRoute)return{published:false,skipped:"cinema_route"} as const;
 const chatId=cinemaRoute?.chatId??resolveCityTelegramChatId(event.city_id);if(!chatId)return{published:false,skipped:"city"} as const;
 const metadata=event.metadata&&typeof event.metadata==="object"?event.metadata as Record<string,unknown>:{};
 const afishi022Sports=new Set([
  "0676f095-61c3-41ec-b670-1cdcd4868214","fc04bfd5-b77d-4fde-a477-d12f761e536c",
  "982aadd6-86c6-4f43-92d2-a5365766a2e2","8be0ce69-5b11-4131-9eff-7e5378c33b2f",
  "b5e9b3bb-99d7-4882-95d8-3eddfae8d895","59372640-639d-41fc-9ab2-a609ebd5a60e",
  "a31ac6a3-c5d3-41a0-8755-c0942d1b4de6",
 ]);
 const isLegacyAfishi022SportEvent=event.vertical==="sport"&&afishi022Sports.has(eventId);
 const teams=event.city_id==="olomouc"&&event.vertical==="sport"?parseCityPostersSportTeams(event.sportTitle):null;
 const localHome=event.subcategory==="ice_hockey"?"HC Olomouc":event.subcategory==="football"?"SK Sigma Olomouc":null;
 // Phase 1: known Olomouc home teams only; never send a text fallback for these matches.
 const isNewOlomoucSportMatch=Boolean(!isLegacyAfishi022SportEvent&&teams&&localHome&&
  teams.homeTeamName.toLocaleLowerCase("cs-CZ")===localHome.toLocaleLowerCase("cs-CZ")&&
  teams.homeTeamName.toLocaleLowerCase("cs-CZ")!==teams.awayTeamName.toLocaleLowerCase("cs-CZ")&&
  ["scheduled","rescheduled"].includes(event.occurrence.status));
 const isAfishi022SportEvent=isLegacyAfishi022SportEvent||isNewOlomoucSportMatch;
 const hasPostArtwork=Boolean(event.hero_media_url)||isAfishi022SportEvent;
 const topicSetting=typeof metadata.telegram_topic_kind==="string"&&metadata.telegram_topic_kind!=="auto"?metadata.telegram_topic_kind:isNewOlomoucSportMatch?"sport":"auto";
 const explicitTopic=["chat","music","culture","sport","outdoor","education","games","kids","festival"].includes(topicSetting)?topicSetting as CityTelegramPublicationKind:null;
 const messageThreadId=cinemaRoute?.topicId??(topicSetting==="promotions"
  ?resolveCityTelegramPromotionsTopicId(event.city_id)
  :explicitTopic?resolveCityTelegramTopicIdForKind(event.city_id,explicitTopic):resolveCityTelegramTopicId(event.city_id,{title_cs:event.title,description_cs:event.description}));
 const existing=await supabase.from("city_posters_telegram_publications").select("telegram_chat_id,telegram_message_id,deleted_at,published_at").eq("event_id",eventId).maybeSingle();if(existing.error)throw existing.error;
 const eventDetailsUrl=detailsUrl(event.canonical_slug);
 const showingFrom=typeof cinemaDaily?.showingFrom==="string"?cinemaDaily.showingFrom:"";
 const showingUntil=typeof cinemaDaily?.showingUntil==="string"?cinemaDaily.showingUntil:"";
 const dateRange=showingFrom&&showingUntil?formatDateOnlyRange(showingFrom,showingUntil,ui):formatAllDayRange(event.occurrence.starts_at,event.occurrence.ends_at,ui);
 const telegramText=typeof metadata.telegram_text==="string"?metadata.telegram_text.trim():"";
 const sportDate=isAfishi022SportEvent?new Intl.DateTimeFormat("cs-CZ",{dateStyle:"full",timeStyle:"short",timeZone:event.occurrence.timezone||"Europe/Prague"}).format(new Date(event.occurrence.starts_at)):"";
 const sportLabel:Record<string,string>={football:"Fotbal",ice_hockey:"Hokej",basketball:"Basketbal",volleyball:"Volejbal",rugby:"Ragby"};
 const sportCaption=isAfishi022SportEvent?[
  `${sportLabel[String(event.subcategory||"")]||"Sport"} | Olomouc`,event.title,
  `📅 ${sportDate}`,
  event.venue?.canonical_name?`📍 ${event.venue.canonical_name}`:"",
  event.venue?.address?`📌 ${event.venue.address}`:"",
  event.occurrence.occurrence_url?`Oficiální rozpis: ${event.occurrence.occurrence_url}`:"",
 ].filter(Boolean).join("\n\n"):"";
 const caption=event.vertical==="cinema"&&event.subcategory==="movie"
  ?buildCinemaTelegramCaption({title:event.title,description:event.description,dateRange,telegramText,language:ui})
  :sportCaption||telegramText||(isNocVedy2026(event.canonical_slug)
  ?["🔬 Noc vědy — ночь науки для всей семьи","25 сентября можно заглянуть в лаборатории, попробовать эксперименты и показать детям науку вживую.","🎟 Вход бесплатно","👉 Подробнее — площадки, время и полная программа в вашем городе."].join("\n\n")
  :[event.title,event.description,dateRange].filter(Boolean).join("\n\n"));
 const reply_markup=keyboard(eventId,eventDetailsUrl,ui,false);
 if(existing.data&&!existing.data.deleted_at){
  const existingChatId=Number(existing.data.telegram_chat_id),messageId=Number(existing.data.telegram_message_id),destinationChanged=existingChatId!==chatId,replacementChatId=destinationChanged?chatId:existingChatId;
  // Do not assume that a pre-existing Telegram message already contains a photo.
  // Leave old posts intact; a photo repair or destination move is separately governed.
  if(isNewOlomoucSportMatch){
   if(destinationChanged||!Number.isSafeInteger(messageId)||messageId<=0)throw new Error("city_poster_sport_existing_post_requires_review");
   return{published:true,reused:true,refreshed:false,photoUnverified:true,chatId,messageId} as const;
  }
  const refreshVersion=new Date().toISOString();
  if(hasPostArtwork){
   const publishedAt=Date.parse(existing.data.published_at||"");
   if(isAfishi022SportEvent&&(!Number.isFinite(publishedAt)||Date.now()-publishedAt>=47*60*60*1000)){
    // Telegram text posts cannot be changed into photo posts; avoid undeletable duplicates.
    if(destinationChanged)throw new Error("city_poster_sport_destination_change_requires_manual_cleanup");
    const url=postUrl(event.city_id,messageId),markup=url?appendTelegramPostShareButton(reply_markup,ui,url):reply_markup;
    let noop=false;
    try{await telegramApi("editMessageText",{chat_id:existingChatId,message_id:messageId,text:caption,reply_markup:markup})}
    catch(error){if(!isTelegramMessageNotModified(error))throw error;noop=true}
    const updated=await supabase.from("city_posters_telegram_publications").update({language:ui,expires_at:expiresAt,updated_at:refreshVersion,last_error:null}).eq("event_id",eventId).eq("telegram_message_id",messageId);
    if(updated.error)throw updated.error;
    return{published:true,reused:true,refreshed:true,noop,photoPending:true,chatId:existingChatId,messageId} as const;
   }
   if(Number.isFinite(publishedAt)&&Date.now()-publishedAt>=48*60*60*1000){
    if(destinationChanged)throw new Error("city_poster_old_message_move_requires_manual_cleanup");
    const upload=await telegramPhotoUpload(telegramMediaUrl(event.canonical_slug,ui,isAfishi022SportEvent),refreshVersion),formData=new FormData();
    const url=postUrl(event.city_id,messageId);
    formData.set("chat_id",String(existingChatId));formData.set("message_id",String(messageId));
    formData.set("photo",upload.blob,upload.filename);
    formData.set("media",JSON.stringify({type:"photo",media:"attach://photo",caption}));
    formData.set("reply_markup",JSON.stringify(url?appendTelegramPostShareButton(reply_markup,ui,url):reply_markup));
    const edited=await telegramApi<{message_id:number;photo?:Array<{file_id?:string;file_unique_id?:string}>}>("editMessageMedia",formData);
    const identity=edited.photo?.[edited.photo.length-1];
    if(edited.message_id!==messageId||!identity?.file_id||!identity.file_unique_id)throw new Error("city_poster_edited_photo_identity_missing");
    const saved=await supabase.from("city_posters_telegram_publications").update({language:ui,expires_at:expiresAt,updated_at:refreshVersion,last_error:null}).eq("event_id",eventId).eq("telegram_message_id",messageId);if(saved.error)throw saved.error;
    return{published:true,reused:true,refreshed:true,photoIdentityVerified:true,editedInPlace:true,existingThreadPreserved:true,chatId:existingChatId,messageId} as const;
   }
   const upload=await telegramPhotoUpload(telegramMediaUrl(event.canonical_slug,ui,isAfishi022SportEvent),refreshVersion),formData=new FormData();
   formData.set("chat_id",String(replacementChatId));formData.set("photo",upload.blob,upload.filename);formData.set("caption",caption);
   formData.set("reply_markup",JSON.stringify(reply_markup));if(messageThreadId)formData.set("message_thread_id",String(messageThreadId));
   const sent=await telegramApi<{message_id:number;photo?:Array<{file_id?:string;file_unique_id?:string}>}>("sendPhoto",formData);
   if(!Number.isSafeInteger(sent.message_id)||sent.message_id<=0)throw new Error("city_poster_telegram_message_invalid");
   const photoIdentity=Array.isArray(sent.photo)&&sent.photo.length?sent.photo[sent.photo.length-1]:null;
   if(!photoIdentity?.file_id||!photoIdentity.file_unique_id){
    try{await telegramApi("deleteMessage",{chat_id:replacementChatId,message_id:sent.message_id})}catch{console.warn("city_poster_replacement_cleanup_failed")}
    throw new Error("city_poster_telegram_photo_identity_missing");
   }
   let replacementCleanupAttempted=false;
   try{
    const replacementUrl=postUrl(event.city_id,sent.message_id);
    if(replacementUrl)await telegramApi("editMessageReplyMarkup",{chat_id:replacementChatId,message_id:sent.message_id,reply_markup:appendTelegramPostShareButton(reply_markup,ui,replacementUrl)});
    const replaced=await supabase.from("city_posters_telegram_publications").update({telegram_chat_id:replacementChatId,telegram_message_id:sent.message_id,language:ui,expires_at:expiresAt,updated_at:refreshVersion,last_error:null}).eq("event_id",eventId).eq("telegram_message_id",messageId).select("event_id").maybeSingle();
    if(replaced.error)throw replaced.error;if(!replaced.data)throw new Error("city_poster_publication_state_changed");
    if(destinationChanged){
     try{await telegramApi("deleteMessage",{chat_id:existingChatId,message_id:messageId})}catch{console.warn("city_poster_old_destination_cleanup_failed")}
    }else{
     try{
      const deleted=await telegramApi<boolean>("deleteMessage",{chat_id:existingChatId,message_id:messageId});if(deleted!==true)throw new Error("city_poster_old_message_delete_failed");
     }catch(error){
      const detail=error instanceof Error?error.message.slice(0,500):"city_poster_old_message_delete_failed";
      const restored=await supabase.from("city_posters_telegram_publications").update({telegram_chat_id:existingChatId,telegram_message_id:messageId,updated_at:new Date().toISOString(),last_error:detail}).eq("event_id",eventId).eq("telegram_message_id",sent.message_id);if(restored.error)console.error("city_poster_replacement_ledger_restore_failed",restored.error);
      replacementCleanupAttempted=true;
      try{await telegramApi("deleteMessage",{chat_id:replacementChatId,message_id:sent.message_id})}catch{console.warn("city_poster_replacement_cleanup_failed")}
      throw error;
     }
    }
    return{published:true,reused:true,refreshed:true,replaced:true,photoIdentityVerified:true,chatId:replacementChatId,messageId:sent.message_id,oldMessageId:messageId} as const;
   }catch(error){
    const current=await supabase.from("city_posters_telegram_publications").select("telegram_message_id").eq("event_id",eventId).maybeSingle();
    if(!replacementCleanupAttempted&&!current.error&&Number(current.data?.telegram_message_id)===messageId){
     try{await telegramApi("deleteMessage",{chat_id:replacementChatId,message_id:sent.message_id})}catch{console.warn("city_poster_replacement_cleanup_failed")}
    }
    throw error;
   }
  }
  const url=postUrl(event.city_id,messageId),refreshedMarkup=url?appendTelegramPostShareButton(reply_markup,ui,url):reply_markup;
  if(destinationChanged){
   const moved=await telegramApi<{message_id:number}>("sendMessage",{chat_id:chatId,text:caption,reply_markup,...(messageThreadId?{message_thread_id:messageThreadId}:{})});
   if(!Number.isSafeInteger(moved.message_id)||moved.message_id<=0)throw new Error("city_poster_telegram_message_invalid");
   try{
    const movedUrl=postUrl(event.city_id,moved.message_id);
    if(movedUrl)await telegramApi("editMessageReplyMarkup",{chat_id:chatId,message_id:moved.message_id,reply_markup:appendTelegramPostShareButton(reply_markup,ui,movedUrl)});
    const migrated=await supabase.from("city_posters_telegram_publications").update({telegram_chat_id:chatId,telegram_message_id:moved.message_id,language:ui,expires_at:expiresAt,updated_at:refreshVersion,last_error:null}).eq("event_id",eventId).eq("telegram_message_id",messageId).select("event_id").maybeSingle();
    if(migrated.error)throw migrated.error;if(!migrated.data)throw new Error("city_poster_publication_state_changed");
   }catch(error){
    try{await telegramApi("deleteMessage",{chat_id:chatId,message_id:moved.message_id})}catch{console.warn("city_poster_replacement_cleanup_failed")}
    throw error;
   }
   try{await telegramApi("deleteMessage",{chat_id:existingChatId,message_id:messageId})}catch{console.warn("city_poster_old_destination_cleanup_failed")}
   return{published:true,reused:true,refreshed:true,replaced:true,chatId,messageId:moved.message_id,oldMessageId:messageId} as const;
  }
  let noop=false;try{await telegramApi("editMessageText",{chat_id:existingChatId,message_id:messageId,text:caption,reply_markup:refreshedMarkup})}catch(error){if(!isTelegramMessageNotModified(error))throw error;noop=true}
  const refreshed=await supabase.from("city_posters_telegram_publications").update({language:ui,expires_at:expiresAt,updated_at:refreshVersion,last_error:null}).eq("event_id",eventId);if(refreshed.error)throw refreshed.error;
  return{published:true,reused:true,refreshed:true,noop,chatId:existingChatId,messageId} as const;
 }
 let sent:{message_id:number};
 if(isNewOlomoucSportMatch){
  if(!teams||!resolveCityPostersSportTeamRendererEmblem(teams.homeTeamName)||!resolveCityPostersSportTeamRendererEmblem(teams.awayTeamName))throw new Error("city_poster_sport_emblem_missing");
  // Fetch and upload the verified image, avoiding Telegram's ambiguous URL-to-photo fallback.
  const upload=await telegramPhotoUpload(telegramMediaUrl(event.canonical_slug,ui,true),"olomouc-sport-1",true);
  const formData=new FormData();
  formData.set("chat_id",String(chatId));
  formData.set("photo",upload.blob,upload.filename);
  formData.set("caption",caption);
  formData.set("reply_markup",JSON.stringify(reply_markup));
  if(messageThreadId)formData.set("message_thread_id",String(messageThreadId));
  sent=await telegramApi<{message_id:number}>("sendPhoto",formData);
 }else if(hasPostArtwork){
  try{sent=await telegramApi<{message_id:number}>("sendPhoto",{chat_id:chatId,photo:telegramMediaUrl(event.canonical_slug,ui,isAfishi022SportEvent),caption,reply_markup,...(messageThreadId?{message_thread_id:messageThreadId}:{})})}
  catch(error){if(isAfishi022SportEvent||!isTelegramPhotoProcessingFailure(error))throw error;sent=await telegramApi<{message_id:number}>("sendMessage",{chat_id:chatId,text:caption,reply_markup,...(messageThreadId?{message_thread_id:messageThreadId}:{})})}
 }else sent=await telegramApi<{message_id:number}>("sendMessage",{chat_id:chatId,text:caption,reply_markup,...(messageThreadId?{message_thread_id:messageThreadId}:{})});
 if(!Number.isSafeInteger(sent.message_id)||sent.message_id<=0)throw new Error("city_poster_telegram_message_invalid");
 try{
  const saved=await supabase.from("city_posters_telegram_publications").upsert({event_id:eventId,city_id:event.city_id,telegram_chat_id:chatId,telegram_message_id:sent.message_id,language:ui,expires_at:expiresAt,published_at:new Date().toISOString(),updated_at:new Date().toISOString(),deleted_at:null,last_error:null},{onConflict:"event_id"});
  if(saved.error)throw saved.error;
  const url=postUrl(event.city_id,sent.message_id);
  if(url)await telegramApi("editMessageReplyMarkup",{chat_id:chatId,message_id:sent.message_id,reply_markup:appendTelegramPostShareButton(reply_markup,ui,url)});
 }catch(error){
  try{await telegramApi("deleteMessage",{chat_id:chatId,message_id:sent.message_id})}catch{console.warn("city_poster_cleanup_failed")}
  await supabase.from("city_posters_telegram_publications").update({deleted_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:error instanceof Error?error.message.slice(0,500):"city_poster_publish_failed"}).eq("event_id",eventId).eq("telegram_message_id",sent.message_id);
  throw error;
 }
 return{published:true,reused:false,chatId,messageId:sent.message_id,expiresAt} as const;
}

export async function rollbackCityPosterPublication({supabase,telegramApi,eventId,chatId,messageId}:{supabase:SupabaseClient;telegramApi:TelegramApi;eventId:string;chatId:number;messageId:number}){
 await telegramApi("deleteMessage",{chat_id:chatId,message_id:messageId});
 const rolledBack=await supabase.from("city_posters_telegram_publications").update({deleted_at:new Date().toISOString(),updated_at:new Date().toISOString(),last_error:"exact_publish_batch_rolled_back"}).eq("event_id",eventId).eq("telegram_message_id",messageId);
 if(rolledBack.error)throw rolledBack.error;
}
export async function handleCityPostersPlanCallback({supabase,telegramApi,callbackQuery}:{supabase:SupabaseClient;telegramApi:TelegramApi;callbackQuery:CallbackQuery}){
 const parsed=parse(callbackQuery.data);if(!parsed)return{handled:false} as const;const callbackId=callbackQuery.id,user=callbackQuery.from;if(!callbackId||!user)return{handled:true,rejected:"invalid_callback"} as const;
 try{
  const resolved=await resolveTelegramUser(supabase,user);if("rejected" in resolved)throw new Error("user_rejected");
  const ui=lang(resolved.languageCode),event=await loadEvent(supabase,parsed.eventId,ui);if(!event||!event.occurrence||event.status!=="published")throw new Error("event_inactive");
  const activeUntil=new Date(event.occurrence.ends_at||event.occurrence.starts_at).getTime();if(activeUntil<=Date.now())throw new Error("event_expired");
  if(parsed.action==="cpunplan"){const d=await supabase.from("city_posters_user_plans").delete().eq("user_key",resolved.userKey).eq("event_id",parsed.eventId);if(d.error)throw d.error}
  else {const u=await supabase.from("city_posters_user_plans").upsert({user_key:resolved.userKey,event_id:parsed.eventId,updated_at:new Date().toISOString()},{onConflict:"user_key,event_id"});if(u.error)throw u.error}
  const planned=parsed.action==="cpplan",msg=planned?copy[ui].saved:copy[ui].removed;await telegramApi("answerCallbackQuery",{callback_query_id:callbackId,text:msg});
  if(planned&&resolved.isNew){
   try{await sendCommunicationVerificationRequests({supabase,telegramApi,userKeys:[resolved.userKey]})}
   catch{console.warn("city_poster_communication_verification_failed")}
  }
  const chatId=callbackQuery.message?.chat?.id;if(Number.isSafeInteger(chatId)&&["group","supergroup"].includes(callbackQuery.message?.chat?.type||"")){
   const eventDetailsUrl=detailsUrl(event.canonical_slug);
   await telegramApi("sendMessage",{chat_id:chatId,text:msg,ephemeral_message_parameters:{receiver_user_id:Number(user.id),callback_query_id:callbackId,replace_callback_query_message:true},reply_markup:keyboard(parsed.eventId,eventDetailsUrl,ui,planned)});
  }
  return{handled:true,eventId:parsed.eventId,userKey:resolved.userKey,status:planned?"planned":"removed"} as const;
 }catch{try{await telegramApi("answerCallbackQuery",{callback_query_id:callbackId,text:copy[lang(user.language_code)].failed,show_alert:true})}catch{console.warn("city_poster_callback_answer_failed")}return{handled:true,rejected:"plan_failed"} as const}
}
type ExpiryQueueRow = {
 event_id:string;city_id:string;telegram_chat_id:number;telegram_message_id:number;
 published_at:string;expires_at:string;updated_at:string;next_delete_at:string|null;
 delete_attempts:number;delete_state:string;mtproto_required:boolean;publication_fingerprint:string|null;
 last_error:string|null;deleted_at:string|null;
};
const expiryQueueColumns="event_id,city_id,telegram_chat_id,telegram_message_id,published_at,expires_at,updated_at,next_delete_at,delete_attempts,delete_state,mtproto_required,publication_fingerprint,last_error,deleted_at";

export async function maintainExpiredCityPosterPublications({supabase,telegramApi,limit=100,dryRun=false}:{supabase:SupabaseClient;telegramApi:TelegramApi;limit?:number;dryRun?:boolean}){
 const now=new Date().toISOString();
 const table="city_posters_telegram_publications";
 // A dry-run must not recover claims, mutate rows, call Telegram or schedule
 // anything. Stale claims are bounded to expired rows only.
 if(!dryRun){
  const stale=await supabase.from(table).update({delete_state:"pending",next_delete_at:now,updated_at:now}).is("deleted_at",null).eq("delete_state","claimed").lte("expires_at",now).lt("updated_at",new Date(Date.now()-15*60*1000).toISOString()).select("event_id");
  if(stale.error)throw stale.error;
 }
 const due=await supabase.from(table).select(expiryQueueColumns).is("deleted_at",null).lte("expires_at",now).or(`next_delete_at.is.null,next_delete_at.lte.${now}`).eq("delete_state","pending").order("expires_at",{ascending:true}).limit(Math.max(1,Math.min(Number.isInteger(limit)?limit:100,200)));
 if(due.error)throw due.error;
 const rows=(due.data||[]) as ExpiryQueueRow[];
 if(dryRun)return{checked:rows.length,deleted:0,terminal:0,failed:0,fallback:0,dryRun:true,targets:rows.map(row=>({event_id:row.event_id,telegram_chat_id:row.telegram_chat_id,telegram_message_id:row.telegram_message_id,expires_at:row.expires_at,delete_state:row.delete_state,delete_attempts:row.delete_attempts}))} as const;

 // Modify only the exact snapshot selected or claimed, including revision,
 // expiry, retry deadline and fingerprint. A moved/refreshed publication
 // must never be closed by an older attempt.
 const matchExact=async(row:ExpiryQueueRow,patch?:Record<string,unknown>)=>{
  const base=patch===undefined?supabase.from(table).select("event_id"):supabase.from(table).update(patch).select("event_id");
  let q=base.eq("event_id",row.event_id).eq("city_id",row.city_id).eq("telegram_chat_id",row.telegram_chat_id).eq("telegram_message_id",row.telegram_message_id).eq("published_at",row.published_at).eq("expires_at",row.expires_at).lte("expires_at",new Date().toISOString()).eq("updated_at",row.updated_at).eq("delete_state",row.delete_state).eq("delete_attempts",row.delete_attempts).eq("mtproto_required",row.mtproto_required).is("deleted_at",null);
  q=row.next_delete_at===null?q.is("next_delete_at",null):q.eq("next_delete_at",row.next_delete_at);
  q=row.publication_fingerprint===null?q.is("publication_fingerprint",null):q.eq("publication_fingerprint",row.publication_fingerprint);
  q=row.last_error===null?q.is("last_error",null):q.eq("last_error",row.last_error);
  const result=await q.maybeSingle();if(result.error)throw result.error;
  return result.data?.event_id===row.event_id;
 };
 let deleted=0,terminal=0,failed=0,fallback=0,conflicts=0;
 for(const row of rows){
  const published=Date.parse(row.published_at),expiry=Date.parse(row.expires_at);
  if(!Number.isFinite(published)||!Number.isFinite(expiry)||expiry>Date.now()||!Number.isSafeInteger(row.telegram_chat_id)||row.telegram_chat_id>=0||!Number.isSafeInteger(row.telegram_message_id)||row.telegram_message_id<=0||!Number.isSafeInteger(row.delete_attempts)||row.delete_attempts<0){failed++;continue;}
  const stamp=new Date().toISOString(),legacyTerminal=row.last_error?.startsWith(telegramDeleteTerminalPrefix)===true;
  // The legacy terminal marker stranded the queue. Move the exact due
  // target to MTProto without retrying an API that already rejected it.
  // The same rule applies to old messages outside Bot API's deletion window.
  if(legacyTerminal||row.mtproto_required||Date.now()-published>=48*60*60*1000||row.delete_attempts>=4){
   if(await matchExact(row,{delete_state:"fallback_pending",mtproto_required:true,next_delete_at:stamp,updated_at:stamp})){fallback++;if(legacyTerminal)terminal++;}
   else conflicts++;
   continue;
  }
  const claim:ExpiryQueueRow={...row,delete_state:"claimed",delete_attempts:row.delete_attempts+1,updated_at:stamp};
  if(!await matchExact(row,{delete_state:claim.delete_state,delete_attempts:claim.delete_attempts,updated_at:claim.updated_at})){conflicts++;continue;}
  // Re-read the claimed revision before the external call. A refresh or
  // another worker that won between selection and claim must not be deleted.
  if(!await matchExact(claim)){conflicts++;continue;}
  let telegramError:unknown=null;
  try{
   if(await telegramApi("deleteMessage",{chat_id:row.telegram_chat_id,message_id:row.telegram_message_id})!==true)throw new Error("telegram_delete_not_acknowledged");
  }catch(error){telegramError=error;}
  const finished=new Date().toISOString();
  if(telegramError===null){
   if(await matchExact(claim,{deleted_at:finished,updated_at:finished,last_error:null,delete_state:"deleted",mtproto_required:false,next_delete_at:null}))deleted++;
   else {conflicts++;failed++;}
   continue;
  }
  const terminalError=isTelegramDeleteTerminal(telegramError),useFallback=terminalError||claim.delete_attempts>=4||Date.now()-published>=48*60*60*1000;
  const message=telegramError instanceof Error?telegramError.message.slice(0,450):"telegram_delete_failed";
  const next=new Date(Date.now()+(useFallback?60*60*1000:15*60*1000)).toISOString();
  if(await matchExact(claim,{updated_at:finished,next_delete_at:next,delete_state:useFallback?"fallback_pending":"pending",mtproto_required:useFallback,last_error:`${terminalError?telegramDeleteTerminalPrefix:""}${message}` })){
   if(useFallback)fallback++;if(terminalError)terminal++;else failed++;
  }else {conflicts++;failed++;}
 }
 return{checked:rows.length,deleted,terminal,failed,fallback,conflicts} as const;
}

export async function publishDueCityPosterEvents({supabase,telegramApi,limit=50}:{supabase:SupabaseClient;telegramApi:TelegramApi;limit?:number}){
 const bounded=Math.max(1,Math.min(limit,200)), now=new Date().toISOString();
 const occurrences=await supabase.from("city_posters_occurrences").select("event_id").in("status",["scheduled","postponed","rescheduled"]).or(`ends_at.gte.${now},and(ends_at.is.null,starts_at.gte.${now})`).order("starts_at",{ascending:true}).limit(bounded*3);if(occurrences.error)throw occurrences.error;
 const eventIds=[...new Set((occurrences.data||[]).map((row)=>String(row.event_id||"")).filter(Boolean))].slice(0,bounded);if(!eventIds.length)return{checked:0,published:0,reused:0,skipped:0,failed:0} as const;
 const events=await supabase.from("city_posters_events").select("id,status,metadata").in("id",eventIds).eq("status","published");if(events.error)throw events.error;
 const activePublications=await supabase.from("city_posters_telegram_publications").select("event_id").in("event_id",eventIds).is("deleted_at",null);if(activePublications.error)throw activePublications.error;
 const activeEventIds=new Set((activePublications.data||[]).map((row)=>String(row.event_id||"")).filter(Boolean));
 let published=0,reused=0,skipped=0,failed=0;for(const event of events.data||[]){if(activeEventIds.has(String(event.id))){published++;reused++;continue}const metadata=event.metadata&&typeof event.metadata==="object"?event.metadata as Record<string,unknown>:{};if(metadata.telegram_auto_publish===false){skipped++;continue}try{const result=await publishCityPosterEvent({supabase,telegramApi,eventId:String(event.id),language:"cs"});if(result.published){published++;if("reused" in result&&result.reused)reused++}else skipped++}catch(error){failed++;console.warn("city_poster_autopublish_failed",String(event.id),error instanceof Error?error.message:"unknown")}}
 return{checked:(events.data||[]).length,published,reused,skipped,failed} as const;
}
