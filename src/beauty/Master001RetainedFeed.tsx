import {useEffect,useState} from 'react';
import type {Language} from '../types';
import {supabase} from '../supabase';
import {hashBeautyWorkspaceOwnerTransferToken,isMaster001OwnerRequestId} from './beautyWorkspaceOwnerTransfer';
import {assertBeautyWorkspaceScope} from './beautyWorkspaceAccountSession';
import type {BeautyWorkspaceScope} from './beautyWorkspaceAccountScope';
import {beautyWorkspaceSupabase} from './beautyWorkspaceSupabase';

type Feed={transferId:string;campaignId:string;feedSha256:string;captionSha256:string;caption:string};
export type HandoffFeedOffer=({required:true;accepted:boolean}&Feed)|{required:false};
type RetainedFeed=Feed&{current:boolean;revoked:boolean};
const uuid=/^[a-f0-9-]{36}$/i,hash=/^[a-f0-9]{64}$/;
function validFeed(v:unknown):v is Feed {if(!v||typeof v!=='object')return false;const f=v as Feed;return typeof f.transferId==='string'&&uuid.test(f.transferId)&&typeof f.campaignId==='string'&&uuid.test(f.campaignId)&&typeof f.feedSha256==='string'&&hash.test(f.feedSha256)&&typeof f.captionSha256==='string'&&hash.test(f.captionSha256)&&typeof f.caption==='string'&&f.caption.length<=4000;}
export async function getHandoffFeedOffer(token:string):Promise<HandoffFeedOffer>{
 const id=isMaster001OwnerRequestId(token)?token:null;
 const r=await supabase.rpc('master001_get_handoff_feed_offer',{p_request_id:id,p_token_hash:id?null:await hashBeautyWorkspaceOwnerTransferToken(token)});
 if(r.error||!r.data||typeof r.data.required!=='boolean')throw Error('master001_feed_offer_unavailable');
 if(!r.data.required)return {required:false};
 if(!validFeed(r.data)||typeof (r.data as {accepted?:unknown}).accepted!=='boolean')throw Error('master001_feed_offer_invalid');
 return {...r.data,required:true} as HandoffFeedOffer;
}
export async function acceptHandoffFeed(offer:Feed){const r=await supabase.rpc('master001_accept_handoff_feed',{p_transfer_id:offer.transferId,p_campaign_id:offer.campaignId,p_feed_hash:offer.feedSha256,p_caption_hash:offer.captionSha256});if(r.error||r.data!==true)throw Error('master001_feed_consent_failed');}
const text:Record<Language,string[]>={
 ru:['Ранее опубликованные посты','Разрешаю сохранить именно эти два уже опубликованных поста Facebook и Instagram до отзыва согласия или снятия кабинета с публикации. Это не разрешение на новые посты.','Подтвердить сохранение постов','Сохранение подтверждено. Теперь можно принять кабинет.','Не удалось подтвердить материалы.','Снять существующие посты','Посты сохраняются по отдельному согласию; новых публикаций нет.','Согласие отозвано или карточка изменилась. Удаление выполняется существующей очередью.','Снять эти два ранее опубликованных поста?'],
 uk:['Раніше опубліковані дописи','Дозволяю зберегти саме ці два опубліковані дописи Facebook та Instagram до відкликання згоди або зняття кабінету з публікації. Це не дозвіл на нові дописи.','Підтвердити збереження','Збереження підтверджено. Тепер можна прийняти кабінет.','Не вдалося перевірити матеріали.','Зняти наявні дописи','Дописи збережено за окремою згодою; нових публікацій немає.','Згоду відкликано або картку змінено. Видалення виконує наявна черга.','Зняти ці два раніше опубліковані дописи?'],
 cs:['Dříve zveřejněné příspěvky','Souhlasím s ponecháním právě těchto dvou již zveřejněných příspěvků na Facebooku a Instagramu do odvolání souhlasu nebo stažení profilu. Nejde o souhlas s novými příspěvky.','Potvrdit ponechání','Ponechání potvrzeno. Nyní lze převzít kabinet.','Podklady nelze ověřit.','Stáhnout existující příspěvky','Zachování příspěvků je samostatně potvrzeno; žádné nové publikace.','Souhlas odvolán nebo profil změněn. Odstranění zajistí stávající fronta.','Stáhnout tyto dva dříve zveřejněné příspěvky?'],
 en:['Previously published posts','I agree to keep these exact two existing Facebook and Instagram feed posts until I withdraw consent or the profile is unpublished. This does not authorize new posts.','Confirm keeping posts','Retention confirmed. You can now accept the workspace.','Unable to verify the materials.','Remove existing posts','Existing posts are retained under separate consent; no new publication.','Consent withdrawn or profile changed. Removal is handled by the existing queue.','Remove these two previously published posts?'],
 pl:['Wcześniej opublikowane posty','Zgadzam się na pozostawienie dokładnie tych dwóch postów na Facebooku i Instagramie do cofnięcia zgody lub wycofania profilu. Nie zezwalam na nowe posty.','Potwierdź pozostawienie','Potwierdzono. Możesz teraz przyjąć gabinet.','Nie można zweryfikować materiałów.','Usuń istniejące posty','Posty pozostają za odrębną zgodą; bez nowych publikacji.','Zgoda cofnięta lub profil zmieniony. Usunięcie obsłuży istniejąca kolejka.','Usunąć te dwa wcześniejsze posty?'],
 sk:['Skôr zverejnené príspevky','Súhlasím s ponechaním presne týchto dvoch zverejnených príspevkov na Facebooku a Instagrame do odvolania súhlasu alebo stiahnutia profilu. Nie je to súhlas s novými príspevkami.','Potvrdiť ponechanie','Ponechanie potvrdené. Teraz možno prevziať kabinet.','Podklady nemožno overiť.','Odstrániť existujúce príspevky','Ponechanie je samostatne potvrdené; bez nových publikácií.','Súhlas odvolaný alebo profil zmenený. Odstránenie zabezpečí existujúci rad.','Odstrániť tieto dva skôr zverejnené príspevky?'],
};
async function sha(b:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');}
function HandoffFeedPreview({feed,scope,onVerified,language}:{feed:Feed;scope?:BeautyWorkspaceScope;onVerified?:(ok:boolean)=>void;language:Language}){
 const [img,setImg]=useState(''),[error,setError]=useState(false);
 useEffect(()=>{let active=true,url='';setImg('');setError(false);onVerified?.(false);void(async()=>{try{
  if(scope)assertBeautyWorkspaceScope(scope);const db=scope?beautyWorkspaceSupabase(scope):supabase;
  if(await sha(new TextEncoder().encode(feed.caption).buffer)!==feed.captionSha256)throw Error('caption');
  const r=await db.storage.from('activity-share-cards').download('social-consent/'+feed.campaignId+'/'+feed.feedSha256+'.jpg');
  if(scope)assertBeautyWorkspaceScope(scope);if(!active)return;if(r.error||!r.data||r.data.size>2_000_000||await sha(await r.data.arrayBuffer())!==feed.feedSha256)throw Error('image');if(!active)return;url=URL.createObjectURL(r.data);setImg(url);onVerified?.(true);
 }catch{if(active)setError(true)}})();return()=>{active=false;if(url)URL.revokeObjectURL(url)};},[feed,scope,onVerified]);
 return <>{img&&<img src={img} alt={text[language][0]} style={{width:'100%',maxWidth:360,aspectRatio:'4/3',objectFit:'contain'}}/>}<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}} lang="cs">{feed.caption}</p>{error&&<p role="alert">{text[language][4]}</p>}</>;
}
export function HandoffFeedConsent({offer,language,onAccepted}:{offer:Extract<HandoffFeedOffer,{required:true}>;language:Language;onAccepted:()=>void}){
 const t=text[language];const [verified,setVerified]=useState(false),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 return <section className="beauty-workspace-subsection"><h3>{t[0]}</h3><HandoffFeedPreview feed={offer} language={language} onVerified={setVerified}/>{offer.accepted?<p role="status">{t[3]}</p>:<><label><input type="checkbox" checked={checked} disabled={!verified||busy} onChange={e=>setChecked(e.target.checked)}/>{t[1]}</label><button type="button" className="beauty-secondary" disabled={!checked||!verified||busy} onClick={()=>{setBusy(true);setError(false);void acceptHandoffFeed(offer).then(onAccepted).catch(()=>setError(true)).finally(()=>setBusy(false));}}>{t[2]}</button></>}{error&&<p role="alert">{t[4]}</p>}</section>;
}
export function RetainedFeedPanel({scope,slug,language}:{scope:BeautyWorkspaceScope;slug:string;language:Language}){
 const t=text[language];const [feed,setFeed]=useState<RetainedFeed|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{let active=true;setFeed(null);setError(false);void(async()=>{try{assertBeautyWorkspaceScope(scope);const r=await beautyWorkspaceSupabase(scope).rpc('master001_my_retained_feed',{p_slug:slug});assertBeautyWorkspaceScope(scope);if(!active)return;if(r.error)throw Error('load');if(r.data!==null){if(!validFeed(r.data)||typeof (r.data as Partial<RetainedFeed>).current!=='boolean'||typeof (r.data as Partial<RetainedFeed>).revoked!=='boolean')throw Error('format');setFeed(r.data as RetainedFeed);}}catch{if(active)setError(true)}})();return()=>{active=false};},[scope,slug]);
 if(!feed)return error?<p role="alert">{t[4]}</p>:null;
 return <section className="beauty-workspace-subsection"><h3>{t[0]}</h3><p role="status">{feed.current?t[6]:t[7]}</p>{feed.current&&<HandoffFeedPreview feed={feed} scope={scope} language={language}/>} {!feed.revoked&&<button type="button" className="beauty-secondary" disabled={busy} onClick={()=>{if(!window.confirm(t[8]))return;setBusy(true);setError(false);void(async()=>{try{assertBeautyWorkspaceScope(scope);const r=await beautyWorkspaceSupabase(scope).rpc('master001_revoke_retained_feed',{p_transfer_id:feed.transferId});assertBeautyWorkspaceScope(scope);if(r.error||r.data!==true)throw Error('revoke');const actual=await beautyWorkspaceSupabase(scope).rpc('master001_my_retained_feed',{p_slug:slug});assertBeautyWorkspaceScope(scope);if(actual.error||actual.data?.transferId!==feed.transferId||actual.data.revoked!==true)throw Error('readback');setFeed(actual.data as RetainedFeed);}catch{setError(true)}finally{setBusy(false)}})();}}>{t[5]}</button>}{error&&<p role="alert">{t[4]}</p>}</section>;
}
