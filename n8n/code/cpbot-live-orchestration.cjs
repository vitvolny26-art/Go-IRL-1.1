// C06.7: pure candidate glue for EXISTING CPBot000 / GoIT router.
// No SQL, HTTP, media generation, actual sends, credentials or workflow state changes here.
const {createHash}=require("crypto");
const channels=["site","telegram","fb_feed","fb_story","ig_feed","ig_story"];
const labels={site:"Сайт (обязательно)",telegram:"Telegram",fb_feed:"Facebook Feed",fb_story:"Facebook Stories",ig_feed:"Instagram Feed",ig_story:"Instagram Stories"};
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const raw=x=>JSON.stringify(canonical(x));
const sha=x=>createHash("sha256").update(x).digest("hex");
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const prodAsset=x=>typeof x==="string"&&/^https:\/\/tygfsvjkznypilfyyvdc\.supabase\.co\/storage\/v1\/object\/public\/city-posters-media\/[A-Za-z0-9_./-]+\.jpg$/.test(x)&&!x.split("/").some(p=>p===".."||p===".");
function buildManifest(ready,source,renderer,selected,targets){
 if(ready?.status!=="READY"||ready.actual_publication!==false||ready.telegram_auto_publish!==false||
 !source?.event_revision||!source?.media_revision||!source.rights_evidence||!hash(source.source_sha256)||
 !Array.isArray(source.six_localizations)||source.six_localizations.length!==6||new Set(source.six_localizations.map(x=>x.lang)).size!==6||
 renderer?.status!=="verified"||renderer.simulated!==false||renderer.renderer_version!=="3.3"||
 renderer.source_sha256!==source.source_sha256||typeof renderer.actual_generation!=="boolean"||
 !Array.isArray(renderer.assets)||renderer.assets.length!==6||
 !Array.isArray(selected)||!selected.includes("site")||selected.some(x=>!channels.includes(x))||new Set(selected).size!==selected.length)
 throw Error("CPBOT_SOURCE_OR_RENDERER_HOLD");
 const sb=renderer.site_asset_binding;
 if(!sb||sb.cover_url!==ready.site_cover||sb.portrait_url!==ready.portrait||!hash(sb.portrait_sha256)||!prodAsset(sb.cover_url)||!prodAsset(sb.portrait_url))throw Error("CPBOT_PORTRAIT_BINDING_HOLD");
 const ref=renderer.reference_proof_v1,d=ref?.derivation,side=d?.source_width;
 const dims={site:[1200,900],telegram:[1080,1080],fb_feed:[1080,1350],ig_feed:[1080,1350],fb_story:[1080,1920],ig_story:[1080,1920]};
 const roles={site:'cover',telegram:'telegram',fb_feed:'feed',ig_feed:'feed',fb_story:'story',ig_story:'story'};
 if(ref?.media_standard!=='AFISHI_3SRC_4OUT_V1'||d?.standard!==ref.media_standard||d?.method!=='center_crop_10_each_v1'||
 !Number.isSafeInteger(side)||side<1350||side>6000||side%10!==0||side!==d.source_height||d.crop_x!==side/10||d.crop_y!==0||d.crop_width!==side*8/10||d.crop_height!==side||
 d.safe_left_pct!==15||d.safe_right_pct!==15||d.physical_outputs!==4||d.actual_generation_count!==0||renderer.actual_generation!==false||
 !hash(d.parent_square_sha256)||d.parent_square_sha256!==d.source_hashes?.square||d.source_hashes?.cover!==ref.variants?.cover?.sha256||d.source_hashes?.story!==ref.variants?.story?.sha256||
 d.telegram_sha256!==ref.variants?.telegram?.sha256||d.feed_sha256!==ref.variants?.feed?.sha256||
 !Array.isArray(d.important_bbox)||d.important_bbox.length!==4||!d.important_bbox.every(Number.isFinite)||d.important_bbox[0]<.15||d.important_bbox[2]>.85||d.important_bbox[1]<0||d.important_bbox[3]>1||d.important_bbox[2]<=d.important_bbox[0]||d.important_bbox[3]<=d.important_bbox[1]||
 source.media_revision!=='afishi-v2-'+sha(JSON.stringify([d.source_hashes.cover,d.source_hashes.square,d.source_hashes.story,d.method,side])).slice(0,32))throw Error('CPBOT_AFISHI_CROP_HOLD');
 const specs=channels.map(channel=>{
  const a=renderer.assets.filter(x=>x.channel===channel);
  if(a.length!==1||!prodAsset(a[0].asset_url)||!hash(a[0].asset_sha256)||typeof a[0].caption!=="string"||!a[0].caption||
   !a[0].asset_id||!Number.isInteger(a[0].width)||!Number.isInteger(a[0].height)||
   !targets[channel]||typeof targets[channel]!=="string"||targets[channel].startsWith("fixture:"))throw Error("CPBOT_ASSET_BINDING_HOLD");
  const x=a[0];
  if(x.width!==dims[channel][0]||x.height!==dims[channel][1]||x.asset_sha256!==ref.variants[roles[channel]]?.sha256)throw Error("CPBOT_AFISHI_FORMAT_HOLD");
  if(channel==="telegram"&&x.asset_url===ready.site_cover)throw Error("CPBOT_AFISHI_TELEGRAM_HOLD");
  if(channel==="site"&&x.asset_url!==ready.site_cover)throw Error("CPBOT_COVER_BINDING_HOLD");
  return {channel,target:targets[channel],caption_sha256:sha(x.caption),asset_sha256:x.asset_sha256,source_sha256:source.source_sha256,asset_id:x.asset_id,width:x.width,height:x.height,rights_verified:true};
 });
 const manifest={schema_version:2,proposal_id:source.proposal_id,canonical_event_uuid:ready.event_id,event_revision:source.event_revision,media_revision:source.media_revision,
 source_asset_id:source.source_asset_id,source_sha256:source.source_sha256,provenance:source.provenance,rights_status:"verified",rights_evidence:source.rights_evidence,renderer_version:"3.3",
 starts_at:source.starts_at,ends_at:source.ends_at,timezone:source.timezone,six_localizations:source.six_localizations,channels:specs,selected_channels:channels.filter(x=>selected.includes(x)),render_receipt:renderer};
 if(Object.values(manifest).some(x=>x===undefined))throw Error("CPBOT_MANIFEST_MISSING");
 const m=raw(manifest);return {canonical_manifest:m,manifest_sha256:sha(m)};
}
function ownerView(staged){
 if(!["STAGED","RESTAGED"].includes(staged?.status)||!(/^[a-f0-9]{32}$/.test(staged.token??""))||
 !Number.isSafeInteger(staged.owner_id)||!Number.isSafeInteger(staged.bot_id)||!Array.isArray(staged.selected_channels)||
 !staged.manifest||sha(raw(staged.manifest))!==staged.manifest_sha256)throw Error("CPBOT_VIEW_HOLD");
 const m=staged.manifest,selected=staged.selected_channels;
 if(raw(selected)!==raw(m.selected_channels))throw Error("CPBOT_VIEW_SELECTION_HOLD");
 const title=m.six_localizations.find(x=>x.lang==="cs")?.title;
 const lines=["GO IRL • Афиша",title,m.starts_at+" — "+m.ends_at,"", "Выбранные каналы:"];
 const captionGroups=new Map();
 for(const channel of channels){
  const asset=m.render_receipt.assets.find(x=>x.channel===channel);
  if(!asset||!prodAsset(asset.asset_url))throw Error("CPBOT_VIEW_ASSET_HOLD");
  lines.push((selected.includes(channel)?"✅ ":"⬜ ")+labels[channel]+" — "+asset.asset_url);
  if(selected.includes(channel)){const group=captionGroups.get(asset.caption)??[];group.push(labels[channel]);captionGroups.set(asset.caption,group);}
 }
 lines.push("","Тексты для выбранных каналов:");
 for(const [caption,group] of captionGroups.entries())lines.push(group.join(", ")+":",caption,"");
 lines.push("Портрет — "+m.render_receipt.site_asset_binding.portrait_url,"Версия "+staged.package_version+" · "+staged.manifest_sha256.slice(0,12));
 const text=lines.join("\n");
 if(text.length>4000)throw Error("CPBOT_OWNER_VIEW_TOO_LONG"); // never truncate approved text
 const inline_keyboard=channels.slice(1).map((c,i)=>[{text:(selected.includes(c)?"✅ ":"⬜ ")+labels[c],callback_data:"cp3:t"+(i+1)+":"+staged.token}]);
 inline_keyboard.push([{text:"Опубликовать выбранное ("+selected.length+")",callback_data:"cp3:a:"+staged.token},{text:"Отклонить",callback_data:"cp3:n:"+staged.token}]);
 return {chat_id:staged.owner_id,text,reply_markup:{inline_keyboard},disable_web_page_preview:true};
}
function bindReceipt(staged,response){
 const m=response?.result??response;
 if(m?.chat?.id!==staged.owner_id||m.chat.type!=="private"||m.from?.id!==staged.bot_id||m.from.is_bot!==true||!Number.isSafeInteger(m.message_id)||m.message_id<1)throw Error("CPBOT_DELIVERY_HOLD");
 return {simulated:false,actual_sent:true,chat_id:m.chat.id,chat_type:m.chat.type,bot_id:m.from.id,message_id:m.message_id,approval_id:staged.approval_id,package_version:staged.package_version,manifest_sha256:staged.manifest_sha256};
}
function routeUpdate(update){
 const s=update?.callback_query?.data;
 if(typeof s==="string"&&(/^(?:cp3:(?:a|n|t[1-5])|cpe:(?:s|e|v|n|t[1-5])):[a-f0-9]{32}$/.test(s))||typeof update?.message?.reply_to_message?.text==="string"&&update.message.reply_to_message.text.startsWith("CPBot • Предпросмотр"))return "CPBOT"; // DB resolves exact owner/bot/token/revision
 if(typeof s==="string"&&s.startsWith("af:")||typeof update?.message?.reply_to_message?.text==="string"&&update.message.reply_to_message.text.startsWith("АФИШИ: что исправить?"))return "LEGACY_AFISHI";
 return "OTHER";
}
function dispatchRequest(signed){
 if(signed?.status!=="SIGNED"||typeof signed.raw!=="string"||!hash(signed.signature)||!/^[0-9]{13}$/.test(signed.timestamp))throw Error("CPBOT_SIGNATURE_HOLD");
 const body=JSON.parse(signed.raw);if(body.action!=="cpbot_live_channel_dispatch"||sha(raw(body.wire_request))!==body.request_sha256||body.wire_request.testOnly!==false||body.wire_request.publicationAllowed!==true)throw Error("CPBOT_WIRE_HOLD");
 return {method:"POST",url:"https://tygfsvjkznypilfyyvdc.supabase.co/functions/v1/telegramEventSupergroup",headers:{"Content-Type":"application/json","x-cpbot-live-time":signed.timestamp,"x-cpbot-live-signature":signed.signature},body:signed.raw};
}
module.exports={buildManifest,ownerView,bindReceipt,routeUpdate,dispatchRequest};
