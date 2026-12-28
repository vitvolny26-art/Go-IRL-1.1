import {PreparedFeedConsentPanel} from './PreparedFeedConsentPanel';
import { useEffect, useRef, useState } from "react";
import type { Language } from "../types";
import type { BeautyWorkspace } from "./beautySetupModel";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import { getBeautyProfessionalPhoto } from "./beautyProfessionalPhoto";
import { beautySlugFromPublicLink } from "./beautyPublicSlug";
import { serviceArtworkByProfession } from "../services/serviceArtwork";

type Copy={title:string;hint:string;service:string;photo:string;cover:string;consent:string;onPublish:string;staged:string;send:string;queued:string;review:string;revoke:string;revoked:string;handoff:string;media:string;locales:string;retry:string};
const copy:Record<Language,Copy>={
 ru:{title:"Продвижение в Facebook и Instagram",hint:"Одна кампания на 14 дней. GO IRL проверит карточку в Telegram перед публикацией. Stories действуют до 24 часов.",service:"Услуга",photo:"Моё публичное фото",cover:"Иллюстрация услуги GO IRL",consent:"Согласен на четыре размещения (посты и Stories Facebook и Instagram) с выбранным изображением, публичным именем, услугой, ценой и районом; имею право использовать изображение. Могу отозвать согласие.",onPublish:"При публикации кабинета автоматически отправим на проверку.",staged:"Согласие сохранено до 7 дней. Ждём опубликованный кабинет и подтверждённые данные; кампания начнётся на 14 дней.",send:"Отправить на согласование",queued:"Согласие сохранено. Готовим изображения; публикация ещё не состоялась.",review:"Материалы готовы для проверки. Фактический отчёт о публикации смотрите в Telegram.",revoke:"Отозвать согласие",revoked:"Согласие отозвано; новые размещения остановлены. Уже опубликованные Stories могут оставаться до 24 часов.",handoff:"Сначала завершите передачу кабинета владельцу и проверьте локацию.",media:"Загрузите собственное публичное фото или выберите доступную пару иллюстраций услуги.",locales:"Сохраните название, цену и длительность услуги. Для произвольных названий используйте перевод в редакторе кабинета.",retry:"Не удалось подготовить кампанию. Повторите после проверки данных."},
 uk:{title:"Просування у Facebook та Instagram",hint:"Одна кампанія на 14 днів. GO IRL перевірить картку в Telegram перед публікацією. Stories діють до 24 годин.",service:"Послуга",photo:"Моє публічне фото",cover:"Ілюстрація послуги GO IRL",consent:"Погоджуюся на чотири розміщення (дописи та Stories Facebook і Instagram) з обраним зображенням, публічним ім’ям, послугою, ціною та районом; маю право використовувати зображення. Можу відкликати згоду.",onPublish:"При публікації кабінету автоматично надішлемо на перевірку.",staged:"Згоду збережено до 7 днів. Чекаємо опублікований кабінет і перевірені дані; кампанія триватиме 14 днів.",send:"Надіслати на погодження",queued:"Згоду збережено. Готуємо зображення, ще не опубліковано.",review:"Матеріали готові до перевірки. Фактичний звіт про публікацію дивіться у Telegram.",revoke:"Відкликати згоду",revoked:"Згоду відкликано; нові розміщення зупинено. Stories можуть залишатися до 24 годин.",handoff:"Завершіть передачу кабінету власнику та перевірте локацію.",media:"Завантажте власне публічне фото або оберіть доступні ілюстрації.",locales:"Збережіть назву, ціну і тривалість; для інших назв використайте переклад у редакторі.",retry:"Не вдалося підготувати кампанію. Перевірте дані та повторіть."},
 cs:{title:"Propagace na Facebooku a Instagramu",hint:"Jedna kampaň na 14 dní. GO IRL před zveřejněním zkontroluje kartu v Telegramu. Stories trvají až 24 hodin.",service:"Služba",photo:"Moje veřejná fotografie",cover:"Ilustrace služby GO IRL",consent:"Souhlasím se čtyřmi umístěními (příspěvky a Stories na Facebooku a Instagramu) s vybraným obrázkem, veřejným jménem, službou, cenou a oblastí; mám práva k obrázku. Souhlas mohu odvolat.",onPublish:"Při zveřejnění profilu automaticky odešleme ke kontrole.",staged:"Souhlas uložen na 7 dní. Čekáme na zveřejněný profil a ověřené údaje; kampaň potrvá 14 dní.",send:"Odeslat ke schválení",queued:"Souhlas uložen. Připravujeme obrázky, zatím nezveřejněno.",review:"Podklady připraveny ke kontrole. Stav zveřejnění ověřte v Telegramu.",revoke:"Odvolat souhlas",revoked:"Souhlas odvolán, další umístění zastavena. Stories mohou zůstat až 24 hodin.",handoff:"Nejprve dokončete předání profilu majiteli a ověřte lokalitu.",media:"Nahrajte vlastní veřejnou fotografii nebo vyberte dostupnou dvojici ilustrací.",locales:"Uložte název, cenu a délku služby; jiné názvy přeložte v editoru.",retry:"Kampaň se nepodařilo připravit. Zkontrolujte data a zkuste znovu."},
 en:{title:"Facebook and Instagram promotion",hint:"One 14-day campaign. GO IRL reviews the card in Telegram before publishing. Stories last up to 24 hours.",service:"Service",photo:"My public professional photo",cover:"GO IRL service illustration",consent:"I agree to four placements (Facebook and Instagram posts and Stories) with the selected image, public name, service, price and area; I have the right to use the image. I can revoke consent.",onPublish:"When the profile is published, automatically submit it for review.",staged:"Consent saved for 7 days. Waiting for the published profile and verified details; the campaign will last 14 days.",send:"Submit for approval",queued:"Consent saved. Preparing images; not yet published.",review:"Assets ready for review. Check actual publication receipts in Telegram.",revoke:"Revoke consent",revoked:"Consent revoked; new placements stopped. Existing Stories may remain for up to 24 hours.",handoff:"Complete the owner handover and verify the location first.",media:"Upload your public photo or choose an available service illustration pair.",locales:"Save the service name, price and duration; use the cabinet translation editor for other names.",retry:"Could not prepare the campaign. Check the details and retry."},
 pl:{title:"Promocja na Facebooku i Instagramie",hint:"Jedna kampania na 14 dni. GO IRL sprawdzi kartę w Telegramie przed publikacją. Stories trwają do 24 godzin.",service:"Usługa",photo:"Moje publiczne zdjęcie",cover:"Ilustracja usługi GO IRL",consent:"Wyrażam zgodę na cztery publikacje (posty i Stories na Facebooku i Instagramie) z wybranym obrazem, publicznym imieniem, usługą, ceną i lokalizacją; mam prawo do obrazu. Mogę cofnąć zgodę.",onPublish:"Po publikacji profilu automatycznie wyślemy do sprawdzenia.",staged:"Zgoda zapisana na 7 dni. Czekamy na opublikowany profil i zweryfikowane dane; kampania potrwa 14 dni.",send:"Wyślij do zatwierdzenia",queued:"Zgoda zapisana. Przygotowujemy obrazy, jeszcze nie opublikowano.",review:"Materiały gotowe do sprawdzenia. Potwierdzenie publikacji sprawdź w Telegramie.",revoke:"Cofnij zgodę",revoked:"Zgoda cofnięta; nowe publikacje wstrzymane. Stories mogą pozostać do 24 godzin.",handoff:"Najpierw przekaż profil właścicielowi i sprawdź lokalizację.",media:"Dodaj własne publiczne zdjęcie lub wybierz dostępne ilustracje.",locales:"Zapisz nazwę, cenę i czas trwania; inne nazwy przetłumacz w edytorze.",retry:"Nie udało się przygotować kampanii. Sprawdź dane i spróbuj ponownie."},
 sk:{title:"Propagácia na Facebooku a Instagrame",hint:"Jedna kampaň na 14 dní. GO IRL skontroluje kartu v Telegrame pred zverejnením. Stories trvajú najviac 24 hodín.",service:"Služba",photo:"Moja verejná fotografia",cover:"Ilustrácia služby GO IRL",consent:"Súhlasím so štyrmi umiestneniami (príspevky a Stories na Facebooku a Instagrame) s vybraným obrázkom, verejným menom, službou, cenou a lokalitou; mám právo použiť obrázok. Súhlas môžem odvolať.",onPublish:"Po zverejnení profilu automaticky odošleme na kontrolu.",staged:"Súhlas uložený na 7 dní. Čakáme na zverejnený profil a overené údaje; kampaň potrvá 14 dní.",send:"Odoslať na schválenie",queued:"Súhlas uložený. Pripravujeme obrázky, zatiaľ nezverejnené.",review:"Podklady pripravené na kontrolu. Stav zverejnenia overte v Telegrame.",revoke:"Odvolať súhlas",revoked:"Súhlas odvolaný, ďalšie umiestnenia zastavené. Stories môžu zostať do 24 hodín.",handoff:"Najprv dokončite odovzdanie profilu vlastníkovi a overte lokalitu.",media:"Nahrajte vlastnú verejnú fotografiu alebo vyberte dostupné ilustrácie.",locales:"Uložte názov, cenu a trvanie služby; ďalšie názvy preložte v editore.",retry:"Kampaň sa nepodarilo pripraviť. Skontrolujte údaje a skúste znova."},
};
type Campaign={intent_id:string;campaign_id:string|null;expires_at:string;verified:boolean};
type Choice={serviceKey:string;mediaKind:"photo"|"cover";photoUrl:string|null;binding:string};
export function masterLaunchChoice(workspace:BeautyWorkspace,serviceKey:string,mediaKind:"photo"|"cover"):Choice|null{
 const s=workspace.services.find(x=>x.id===serviceKey&&x.active&&x.priceCzk>0&&x.durationMinutes>0);
 if(!s || s.specialization === "hairdresser" || s.priceKind === "from")return null;
 const photoUrl=getBeautyProfessionalPhoto(workspace.portfolio)?.imageUrl??"";
 const ownedPhoto=/^https:\/\/tygfsvjkznypilfyyvdc\.supabase\.co\/storage\/v1\/object\/public\/beauty-share-cards\/[A-Za-z0-9:_-]+\/beauty-portfolio\/[a-f0-9-]{36}\.jpg$/i.test(photoUrl);
 if(mediaKind==="photo"&&!ownedPhoto)return null;
 if(mediaKind==="cover"&&s.specialization!=="nails"&&s.specialization!=="barber")return null;
 return {serviceKey,mediaKind,photoUrl:mediaKind==="photo"?photoUrl:null,binding:JSON.stringify([serviceKey,mediaKind,mediaKind==="photo"?photoUrl:s.specialization,s.priceCzk,s.durationMinutes,s.nameByLanguage,workspace.profile.displayName,workspace.profile.publicLocation])};
}
const errorCopy=(message:string,t:Copy)=>/master_launch_(handoff|profile_not_owned|auth_required)/.test(message)?t.handoff:/master_launch_(photo|cover)/.test(message)?t.media:/master_launch_service_or_locales/.test(message)?t.locales:t.retry;
function LegacyMasterSocialLaunchPanel({workspace,scope,language,disabled}:{workspace:BeautyWorkspace;scope:BeautyWorkspaceScope;language:Language;disabled:boolean}){
 const t=copy[language];const eligibleServices=workspace.services.filter(x=>x.active&&x.priceCzk>0&&x.durationMinutes>0);
 const [selected,setSelected]=useState("");const [media,setMedia]=useState<"photo"|"cover">("photo");
 const [campaign,setCampaign]=useState<Campaign|null>(null),[message,setMessage]=useState(""),[error,setError]=useState("");
 const [busy,setBusy]=useState(false);const operation=useRef(false),generation=useRef(0);

 const service=eligibleServices.find(x=>x.id===selected)??eligibleServices[0];
 const choice=service?masterLaunchChoice(workspace,service.id,media):null;
 const photo=service?masterLaunchChoice(workspace,service.id,"photo"):null;
 const cover=service?masterLaunchChoice(workspace,service.id,"cover"):null;
 const slug=beautySlugFromPublicLink(workspace.publicLink);
 const trusted=scope.key.startsWith("trusted:");
 useEffect(()=>{
  if(!trusted||!slug)return;
  const current=++generation.current;
  void (async()=>{
   try{
    assertBeautyWorkspaceScope(scope);
    const r=await beautyWorkspaceSupabase(scope).rpc("go_irl_my_master_social_launch",{p_slug:slug});
    assertBeautyWorkspaceScope(scope);
    if(!r.error&&Array.isArray(r.data)&&generation.current===current&&!operation.current)setCampaign((r.data[0] as Campaign|undefined)??null);
   }catch{/* No false success; consent must be explicitly requested. */}
  })();
  return ()=>{generation.current++};
 },[trusted,scope,slug,workspace.published]);
 const stage=async()=>{
  if(!trusted||!slug||disabled||operation.current||!choice||!service)return;
  operation.current=true;generation.current++;setBusy(true);setError("");setMessage("");
  try{
   assertBeautyWorkspaceScope(scope);
   // Save consent before the normal Publish action. The server owns the later
   // durable transition into Social Publisher, even if this browser closes.
   const r=await beautyWorkspaceSupabase(scope).rpc("go_irl_stage_master_social_launch",{
    p_slug:slug,p_service_key:choice.serviceKey,p_media_kind:choice.mediaKind,p_photo_url:choice.photoUrl,
    p_public_name:workspace.profile.displayName.trim(),p_public_location:workspace.profile.publicLocation.trim(),
    p_profession:service.specialization,p_price:service.priceCzk,p_duration:service.durationMinutes,
    p_service_names:service.nameByLanguage,p_confirmed:true});
   assertBeautyWorkspaceScope(scope);
   const c=Array.isArray(r.data)?r.data[0]:null;
   if(r.error||!c||!["staged","already_staged"].includes(c.status)||typeof c.intent_id!=="string")throw Error(r.error?.message??"master_launch_failed");
   setCampaign({intent_id:c.intent_id,campaign_id:null,expires_at:c.expires_at,verified:false});setMessage(t.staged);
   const readback=await beautyWorkspaceSupabase(scope).rpc("go_irl_my_master_social_launch",{p_slug:slug});
   assertBeautyWorkspaceScope(scope);
   if(!readback.error&&Array.isArray(readback.data)&&readback.data[0]?.intent_id===c.intent_id)setCampaign(readback.data[0] as Campaign);
  }catch(e){setError(errorCopy(e instanceof Error?e.message:"",t))}finally{operation.current=false;setBusy(false)}
 };
 const revoke=async()=>{
  if(!campaign||operation.current)return;operation.current=true;generation.current++;setBusy(true);setError("");
  try{assertBeautyWorkspaceScope(scope);const r=await beautyWorkspaceSupabase(scope).rpc("go_irl_revoke_master_social_launch",{p_intent_id:campaign.intent_id});
   assertBeautyWorkspaceScope(scope);if(r.error||r.data!==true)throw Error("master_launch_revoke_failed");
   setCampaign(null);setMessage(t.revoked);
  }catch{setError(t.retry)}finally{operation.current=false;setBusy(false)}
 };
 if(!trusted)return null;
 return <section className="beauty-workspace-subsection" aria-label={t.title} data-master-social-launch>
  <h3>{t.title}</h3><p>{t.hint}</p>
  {campaign?<><p role="status">{campaign.verified?t.review:campaign.campaign_id?t.queued:t.staged} {campaign.campaign_id?new Date(campaign.expires_at).toLocaleDateString(language==="cs"?"cs-CZ":language):""}</p><button className="beauty-secondary" type="button" disabled={busy} onClick={()=>{void revoke()}}>{t.revoke}</button></>:<>
   <label>{t.service}<select value={service?.id??""} disabled={busy||eligibleServices.length===0} onChange={e=>setSelected(e.target.value)}>{eligibleServices.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <div role="group" aria-label={t.title}>
    <label><input type="radio" name="master-launch-media" checked={media==="photo"} disabled={!photo||busy} onChange={()=>setMedia("photo")}/>{t.photo}</label>
    <label><input type="radio" name="master-launch-media" checked={media==="cover"} disabled={!cover||busy} onChange={()=>setMedia("cover")}/>{t.cover}</label>
   </div>
   {media==="photo"&&photo?.photoUrl&&<img src={photo.photoUrl} alt={t.photo} width={128} height={128} style={{objectFit:"cover"}}/>}
   {media==="cover"&&cover&&service&&(service.specialization==="nails"||service.specialization==="barber")&&<div><img src={serviceArtworkByProfession[service.specialization].share} alt={t.cover+" 4:3"} width={160}/><img src={serviceArtworkByProfession[service.specialization].sheet} alt={t.cover+" 9:16"} width={80}/></div>}
   {!choice&&<p>{t.media}</p>}
   <label><input type="checkbox" checked={false} disabled={!slug||!choice||busy||disabled} onChange={e=>{if(e.target.checked)void stage()}}/>{t.consent}</label>
   <p>{t.onPublish}</p>
  </>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert" className="beauty-error">{error}</p>}
 </section>;
}

export function MasterSocialLaunchPanel(props:{workspace:BeautyWorkspace;scope:BeautyWorkspaceScope;language:Language;disabled:boolean}) {
 const slug=beautySlugFromPublicLink(props.workspace.publicLink);
 return <PreparedFeedConsentPanel key={`${props.scope.key}:${props.scope.generation}:${slug||''}`} scope={props.scope} slug={slug??''} language={props.language} disabled={props.disabled}><LegacyMasterSocialLaunchPanel {...props}/></PreparedFeedConsentPanel>;
}
