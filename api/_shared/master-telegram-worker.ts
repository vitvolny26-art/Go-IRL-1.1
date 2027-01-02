import {createHash} from 'node:crypto';
import type {SupabaseClient} from '@supabase/supabase-js';
import {resolveCityTelegramChatId,resolveCityTelegramBeautyHealthTopicId} from './telegram-city-publication-core.js';
import {assertPreparedCaption} from './meta-prepared-master.js';

type Row = {id:string;profile_id:string;city_id:string;chat_id:number;topic_id:number;bot_id:number;fingerprint:string;source_revision:string;card_sha256:string;caption:string;state:string;source?:{sourceRevision:string;assetPath:string;profession:string;slug:string}};
const hash=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
const isId=(s:unknown):s is string=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0;
const route=(city:string)=>({chat:resolveCityTelegramChatId(city),topic:resolveCityTelegramBeautyHealthTopicId(city)});
async function rpc(db:SupabaseClient,name:string,args:Record<string,unknown>={}){const r=await db.rpc(name,args);if(r.error)throw Error('master_tg_rpc');return r.data;}
async function asset(db:SupabaseClient,path:string){
 const r=await db.storage.from('beauty-share-cards').download(path);
 if(r.error||!r.data||r.data.size>8_000_000)throw Error('master_tg_asset');
 const bytes=new Uint8Array(await r.data.arrayBuffer());
 const {default:sharp}=await import('sharp');const img=sharp(bytes,{failOn:'error',limitInputPixels:3_000_000}),m=await img.metadata();
 if(m.format!=='jpeg'||m.height!==900||![1080,1200].includes(m.width??0)||(m.pages??1)!==1||(m.orientation??1)!==1)throw Error('master_tg_asset_dimensions');
 await img.stats();return bytes;
}
export async function prepareMasterTelegram(db:SupabaseClient,profileId:string,caption:string,admin:string,botId:number){
 if(!isId(profileId)||!positive(botId)||typeof caption!=='string'||caption.length>1024)throw Error('master_tg_input');
 const s=await rpc(db,'master_tg_source',{p_profile:profileId});
 if(!s||s.profileId!==profileId||typeof s.assetPath!=='string'||typeof s.sourceRevision!=='string')throw Error('master_tg_source');
 const r=route(s.cityId);if(!r.chat||!r.topic)throw Error('master_tg_destination');
 const canonical='https://go-irl.fun/master/'+s.profession+'/'+s.slug+'/cs';assertPreparedCaption(caption,canonical);
 const bytes=await asset(db,s.assetPath);
 const id=await rpc(db,'master_tg_prepare',{p_profile:profileId,p_source:s.sourceRevision,p_card:hash(bytes),p_caption:caption,p_chat:r.chat,p_topic:r.topic,p_bot:botId,p_admin:admin});
 if(!isId(id))throw Error('master_tg_prepare');
 const result=await rpc(db,'master_tg_load',{p_id:id}) as Row;
 if(result?.id!==id||result.profile_id!==profileId||result.card_sha256!==hash(bytes)||result.source_revision!==s.sourceRevision||result.state!=='pending')throw Error('master_tg_readback');
 return {id,fingerprint:result.fingerprint,state:result.state};
}
export async function moderateMasterTelegram(db:SupabaseClient,id:string,fingerprint:string,admin:string,rights:boolean){
 if(!isId(id)||! /^[a-f0-9]{64}$/.test(fingerprint)||rights!==true)throw Error('master_tg_input');
 return await rpc(db,'master_tg_moderate',{p_id:id,p_fingerprint:fingerprint,p_admin:admin,p_rights:true})===true;
}
type Receipt={message_id?:number;message_thread_id?:number;chat?:{id:number;type:string};from?:{id:number;is_bot:boolean}};
export async function publishMasterTelegram(db:SupabaseClient,id:string,expectedBotId:number,send:(row:Row,bytes:Uint8Array,url:string)=>Promise<Receipt>){
 if(!isId(id)||!positive(expectedBotId)||await rpc(db,'master_tg_enabled')!==true)return {state:'disabled'};
 const row=await rpc(db,'master_tg_load',{p_id:id}) as Row;
 if(!row||row.id!==id||row.state!=='ready'||row.bot_id!==expectedBotId||!row.source||row.source.sourceRevision!==row.source_revision)return {state:'held'};
 const target=route(row.city_id);
 if(target.chat!==row.chat_id||target.topic!==row.topic_id)return {state:'held'};
 const bytes=await asset(db,row.source.assetPath);
 if(hash(bytes)!==row.card_sha256)return {state:'held'};
 const url='https://go-irl.fun/master/'+row.source.profession+'/'+row.source.slug+'/cs';
 if(!row.caption.split(/\s+/).includes(url))return {state:'held'};
 const base={p_id:id,p_fingerprint:row.fingerprint}, token=await rpc(db,'master_tg_claim',base);
 if(!isId(token))return {state:'held'};
 const exact={...base,p_token:token,p_chat:row.chat_id,p_topic:row.topic_id,p_bot:row.bot_id};
 const finish=(outcome:string,message:number|null)=>rpc(db,'master_tg_finish',{...exact,p_outcome:outcome,p_message:message});
 if(await rpc(db,'master_tg_claim_current',{...base,p_token:token})!==true){await finish('cancelled',null);return {state:'held'};}
 try{
  const result=await send(row,bytes,url);
  if(!positive(result.message_id)||result.chat?.id!==row.chat_id||result.chat.type!=='supergroup'||result.message_thread_id!==row.topic_id||result.from?.id!==row.bot_id||result.from.is_bot!==true){await finish('unknown',null);return {state:'unknown'};}
  if(await finish('published',result.message_id)!==true)return {state:'unknown'};
  return {state:'published',messageId:result.message_id};
 }catch{try{await finish('unknown',null)}catch{/* held claim, no retry */}return {state:'unknown'};}
}
export async function sendMasterTelegramOnce(token:string,expectedBotId:number,row:Row,bytes:Uint8Array,url:string,fetcher:typeof fetch=fetch):Promise<Receipt>{
 const endpoint='https://api.telegram.org/bot'+token+'/';
 const who=await fetcher(endpoint+'getMe',{redirect:'error',signal:AbortSignal.timeout(10000)});
 const identity=await who.json();if(!who.ok||identity.ok!==true||identity.result?.id!==expectedBotId||identity.result?.is_bot!==true)throw Error('master_tg_bot');
 const form=new FormData();form.set('chat_id',String(row.chat_id));form.set('message_thread_id',String(row.topic_id));form.set('caption',row.caption);form.set('photo',new Blob([new Uint8Array(bytes)],{type:'image/jpeg'}),'card.jpg');
 form.set('reply_markup',JSON.stringify({inline_keyboard:[[{text:'GO IRL',url}]]}));
 const sent=await fetcher(endpoint+'sendPhoto',{method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(20000)});
 const response=await sent.json();if(!sent.ok||response.ok!==true)throw Error('master_tg_send');return response.result;
}
