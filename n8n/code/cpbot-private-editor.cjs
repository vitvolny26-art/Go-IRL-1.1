// CPBot000 C093: private editor contracts and transport orchestration.
// This module is pure except explicitly injected private delivery adapters.
// No credentials, real network clients, activation, or public publication.
const {createHash}=require("node:crypto");
const hash=x=>createHash("sha256").update(x).digest("hex");
const canon=x=>Array.isArray(x)?x.map(canon):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canon(x[k])])):x;
const sha=x=>hash(JSON.stringify(canon(x)));
const roles=["site","telegram","fb_feed","fb_story","ig_feed","ig_story"];
const labels={site:"Сайт",telegram:"Telegram",fb_feed:"Facebook Feed",fb_story:"Facebook Stories",ig_feed:"Instagram Feed",ig_story:"Instagram Stories"};
const header="CPBot • Предпросмотр";
const uuid=s=>typeof s==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>0;
const hex=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
function makeEditor({ownerId:owner,botId:bot,botUsername="go_irl_master_bot"}) {
 if(!positive(owner)||!positive(bot)||botUsername!=="go_irl_master_bot")throw Error("EDITOR_CONFIG_HOLD");
function selection(rows,token=null){
 const byKey=new Map(),conflicts=new Set(),now=Date.now();
 for(const r of rows){
  if(r.status!=='ready_for_review'||typeof r.candidate_key!=='string'||!r.candidate_key||typeof r.title!=='string'||!r.title.trim()||typeof r.official_url!=='string'||!/^https:\/\//.test(r.official_url)||!Number.isFinite(Date.parse(r.starts_at))||Date.parse(r.ends_at??r.starts_at)<=now)continue;
  let p;try{p=JSON.parse(r.candidate_json)}catch{continue}
  const c=p.normalized,raw=p.raw,city=c?.city_id??raw?.city_id??raw?.city,rawcity=raw?.city_id??raw?.city,hash0=r.content_hash??c?.content_hash;
  if(!c||typeof city!=='string'||! /^[a-z0-9_-]+$/.test(city)||rawcity&&rawcity!==city||typeof hash0!=='string'||! /^(?:[a-f0-9]{8}|[a-f0-9]{64})$/.test(hash0)||raw?.content_hash&&raw.content_hash!==hash0||raw?.source_id&&r.source_id!==raw.source_id||typeof r.proposal_key!=='string'||!r.proposal_key)continue;
  const fingerprint=sha({city,source_id:r.source_id??null,candidate_key:r.candidate_key,content_hash:hash0,title:r.title,starts_at:r.starts_at,ends_at:r.ends_at??null,official_url:r.official_url,venue_name:r.venue_name??null,venue_address:r.venue_address??null,normalized:c,conditions:raw?.conditions??null});
  const key=hash(JSON.stringify([city,r.proposal_key,r.candidate_key,hash0,fingerprint])).slice(0,32);
  const x={city_id:city,category:c.category??c.vertical??r.vertical??'unknown',canonical_event_id:typeof r.canonical_event_id==='string'&&r.canonical_event_id?r.canonical_event_id:null,candidate_key:r.candidate_key,proposal_key:r.proposal_key,content_hash:hash0,content_fingerprint:fingerprint,title:r.title,starts_at:r.starts_at,official_url:r.official_url,selection_token:key};
  const identity=city+'|'+r.candidate_key,t=Date.parse(r.updated_at??r.updatedAt??r.createdAt??'')||0,prev=byKey.get(identity);
  if(!prev||t>prev.t){byKey.set(identity,{x,t});conflicts.delete(identity);}
  else if(t===prev.t&&fingerprint!==prev.x.content_fingerprint)conflicts.add(identity);
  else if(t===prev.t&&fingerprint===prev.x.content_fingerprint&&x.proposal_key>prev.x.proposal_key)byKey.set(identity,{x,t});
 }
 const result=[...byKey.entries()].filter(([k])=>!conflicts.has(k)).map(([,v])=>v.x);
 result.sort((a,b)=>a.city_id.localeCompare(b.city_id)||a.starts_at.localeCompare(b.starts_at)||a.candidate_key.localeCompare(b.candidate_key));
 if(token!==null){const a=result.filter(x=>x.selection_token===token);if(a.length!==1)throw Error('SELECTION_STALE_HOLD');return {status:'EDITOR_EVENT_SELECTED',selected:a[0],publication_authorized:false};}
 const groups={};for(const x of result){(groups[x.city_id]??={})[x.category]??=[];groups[x.city_id][x.category].push(x);}
 return {status:'EDITOR_SELECTION_READY',groups,eligible_count:result.length,conflicts_held:conflicts.size,publication_authorized:false};
}
function input(u){
 const cb=u?.callback_query,m=cb?.message;
 const ownerOk=x=>x?.from?.id===owner&&x.from.is_bot===false;
 const botOk=x=>x?.from?.id===bot&&x.from.is_bot===true;
 const chatOk=x=>x?.chat?.id===owner&&x.chat.type==='private';
 if(cb&&typeof cb.data==='string'&&/^cpe:(s|e|v|n|t[1-5]):[a-f0-9]{32}$/.test(cb.data)&&/^[0-9]{6,40}$/.test(cb.id??'')&&ownerOk(cb)&&chatOk(m)&&botOk(m)&&Number.isSafeInteger(m.message_id)&&m.message_id>0){
 const [,a,token]=cb.data.split(':');return {status:'EDITOR_INPUT_VERIFIED',action:a==='s'?'select':'callback',token,update:u,publication_authorized:false};}
 const x=u?.message,r=x?.reply_to_message;
 if(ownerOk(x)&&chatOk(x)&&botOk(r)&&typeof r.text==='string'&&r.text.startsWith(header)&&Number.isSafeInteger(x.message_id)&&Number.isSafeInteger(r.message_id)&&r.message_id>0&&((typeof x.text==='string'&&x.text.trim())||(typeof x.voice?.file_id==='string'&&x.voice.file_id)))return {status:'EDITOR_INPUT_VERIFIED',action:'resolve_reply',source:x.voice?'voice':'text',update:u,publication_authorized:false};
 return null;
}
function stage(receipt,now=Date.now()){
 const m=receipt?.manifest;
 if(receipt?.status!=='CPBOT_GENERIC_RENDERER_PRIVATE_PASS'||receipt.actual_message_sent!==false||receipt.providerCalls!==0||receipt.externalSends!==0||receipt.actual_bytes_verified!==6||receipt.six_channels!==6||!m||m.publicationAuthorized===true||m.publication_authorized!==false||m.publicationAllowed!==false||m.testOnly!==true||m.rights_status!=='UNVERIFIED'||receipt.manifest_sha256!==sha(m))throw Error('EDITOR_PRIVATE_RECEIPT_HOLD');
 const expires_ms=Math.min(now+23*3600000,Date.parse(m.ends_at));if(!Number.isFinite(expires_ms)||expires_ms<=now)throw Error('EDITOR_EXPIRED');
 return {status:'EDITOR_STAGE_REQUEST',event_id:m.canonical_event_uuid,action:'stage',payload:{manifest:m,manifest_sha256:receipt.manifest_sha256,expires_ms},publication_authorized:false};
}
function view(r){
 const e=r?.editor,m=e?.manifest;
 if(r.status!=='AWAITING_DELIVERY'||!m||r.publication_authorized!==false||!Array.isArray(e.selected_channels)||!e.selected_channels.includes('site')||!/^[a-f0-9]{32}$/.test(e.token)||sha(m)!==e.manifest_sha256)throw Error('EDITOR_VIEW_HOLD');
 const imgs=[['site',1200,900],['telegram',1080,1080],['fb_feed',1080,1350],['fb_story',1080,1920]].map(([c,w,h])=>{const x=m.channels.find(a=>a.channel===c);if(!x||x.width!==w||x.height!==h||!/^[A-Za-z0-9_-]{10,150}$/.test(x.private_drive_file_id))throw Error('EDITOR_IMAGE_HOLD');return {channel:c,file_id:x.private_drive_file_id,sha256:x.sha256,width:w,height:h};});
 const cs=m.six_localizations.find(x=>x.lang==='cs');const caption=roles.map(c=>{const x=m.channels.find(a=>a.channel===c);return (e.selected_channels.includes(c)?'✅ ':'⬜ ')+labels[c]+' — '+x.caption;}).join('\n\n');
 const text=[header,cs.title,m.starts_at+' — '+m.ends_at,'Версия '+m.event_revision+' / '+e.manifest_sha256.slice(0,12),'Четыре изображения, шесть каналов. Только предварительное согласование. Публикация запрещена.',caption,'Для изменения нажмите «Исправить», затем ответьте текстом или голосом на это сообщение.'].join('\n\n');
 if(text.length>4000)throw Error('EDITOR_PREVIEW_TEXT_TOO_LONG');
 const buttons=roles.slice(1).map((c,i)=>[{text:(e.selected_channels.includes(c)?'✅ ':'⬜ ')+labels[c],callback_data:'cpe:t'+(i+1)+':'+e.token}]);buttons.push([{text:'Исправить',callback_data:'cpe:e:'+e.token},{text:'Визуал согласован',callback_data:'cpe:v:'+e.token}],[{text:'Отклонить',callback_data:'cpe:n:'+e.token}]);
 return {text,images:imgs,inline_keyboard:buttons,chat_id:e.owner_id,publication_authorized:false,delivery_authorized:false};
}
function correction(resolved,u,transcribed){
 const b=input(u);if(!b||b.action!=='resolve_reply'||resolved.status!=='REPLY_RESOLVED'||resolved.message_id!==u.message.message_id||resolved.source!==b.source)throw Error('EDITOR_REPLY_UNBOUND');
 const o=u.message;let note=o.text;const payload={update:u};
 if(b.source==='voice'){const z=transcribed?.message;if(transcribed?.update_id!==u.update_id||z?.message_id!==o.message_id||z?.from?.id!==o.from.id||z?.chat?.id!==o.chat.id||z?.reply_to_message?.message_id!==o.reply_to_message.message_id||typeof z?.text!=='string')throw Error('EDITOR_VOICE_IDENTITY_HOLD');note=z.text;payload.transcript_source='verified_voice';payload.transcript_message_id=String(o.message_id);}
 if(typeof note!=='string'||!note.trim()||note.trim().length>600)throw Error('EDITOR_NOTE_HOLD');note=note.trim();
 const factual=/дат[ауые]|цен(?:а|у|ы|е|ой|ник)(?![а-яё])|стоимост|адрес|время|скидк|расписан|перенос|отмен|\b(?:price|date|čas|cena|datum)\b/i.test(note);
 const visual=/хор|забор|центр|композиц|кадр|фон|цвет|свет|постер|картин|изображ|размер|полос|визуал|облож|crop|poster|image|background/i.test(note);
 const kind=factual?'facts_review':visual?'visual':'text';
 return {...payload,note,kind,publication_authorized:false,retain_facts:true,regenerate_media:kind==='visual',requires_source_review:kind==='facts_review'};
}

function candidateFor(selected, rows) {
 // source_id is present in candidate rows, not public selection summary: compare exact fingerprint via selection().
 const matches=rows.filter(r=>{
   if(r.status!=='ready_for_review'||r.candidate_key!==selected.candidate_key||r.proposal_key!==selected.proposal_key)return false;
   try{return selection([r],selected.selection_token).selected.content_fingerprint===selected.content_fingerprint}catch{return false}
 });
 if(matches.length!==1)throw Error('MATERIALIZER_CURRENT_ROW_NOT_UNIQUE');
 const r=matches[0],stored=JSON.parse(r.candidate_json),raw=stored.raw,normalized=stored.normalized;
 const s=v=>typeof v==='string'?v.trim():'',rawKey=s(raw?.source_event_id)||s(raw?.dedupe_key);
 if(!raw||!normalized||r.proposal_key!==r.run_id+'|'+r.candidate_key||rawKey!==r.candidate_key||raw.source_id!==r.source_id||selected.city_id!=='olomouc'||(raw.city_id??raw.city??normalized.city_id)!==selected.city_id||r.canonical_event_id&&r.canonical_event_id!==selected.canonical_event_id)throw Error('MATERIALIZER_IDENTITY_HOLD');
 const v=s(r.vertical||normalized.vertical).toLowerCase(),cat=s(r.subcategory||normalized.subcategory).toLowerCase();
 if(v==='offers')return {status:'EDITOR_MATERIALIZER_HOLD',reason:'OFFERS_REQUIRE_REVIEWED_IMAGE_BEFORE_MATERIALIZATION',selected,publication_authorized:false,generation_authorized:false};
 const culture=new Set(['concerts','concert','festivals','festival','theatre','comedy','exhibitions','family','nightlife']);
 const family=v==='sport'?'sport':v==='education'||v==='city_events'||v==='city_special'||culture.has(v)?'city_events':null;
 const subcategory=v==='sport'?'sport':v==='education'?'vzdelavani':culture.has(v)?'kultura':cat||'city_event';
 if(!family)return {status:'EDITOR_MATERIALIZER_HOLD',reason:'UNSUPPORTED_SOURCE_VERTICAL',selected,publication_authorized:false,generation_authorized:false};
 if(['date_only','date_range','unknown'].includes(normalized.time_precision)||!Number.isFinite(Date.parse(r.starts_at))||!Number.isFinite(Date.parse(r.ends_at))||Date.parse(r.ends_at)<=Math.max(Date.now(),Date.parse(r.starts_at)))throw Error('MATERIALIZER_PERIOD_HOLD');
 const url=s(r.official_url),orig=s(raw.image_url||raw.foto||r.image_url);
 if(!/^https:\/\/[^\s]+$/.test(url)||!/^https:\/\/[^\s]+$/.test(orig))throw Error('MATERIALIZER_SOURCE_URL_HOLD');
 const candidate={candidate_key:r.candidate_key,proposal_key:r.proposal_key,vertical:family,subcategory,source_id:r.source_id,source_name:s(raw.source_name||raw.provider_name||r.source_id),source_kind:s(raw.source_kind||'official_web'),source_url:s(raw.source_url||url),title:s(r.title),description:s(raw.description||raw.popis||raw.conditions||raw.raw_excerpt).slice(0,2000),official_url:url,image_url:'',venue_name:s(r.venue_name||normalized.venue_name||raw.venue_name),venue_address:s(r.venue_address||normalized.venue_address||raw.venue_address),provider_name:s(raw.provider_name||raw.source_name||r.source_id),content_hash:s(r.content_hash),starts_at:new Date(r.starts_at).toISOString(),ends_at:new Date(r.ends_at).toISOString(),source_confidence:r.source_confidence??raw.source_confidence??0};
 return {status:'EDITOR_MATERIALIZER_CANDIDATE',selected,candidate,source_original_url:orig,source_vertical:v,source_subcategory:cat,publication_authorized:false,generation_authorized:false,source_verification_required:true};
}

function materializerRequest(selected,rows,evidence){
 const p=candidateFor(selected,rows);
 if(p.status!=="EDITOR_MATERIALIZER_CANDIDATE")return p;
 const m=p,e=evidence;
 if(e?.status!=="VERIFIED_ORGANIZER_FACTS"||e?.candidate_key!==m.candidate.candidate_key||e.content_fingerprint!==m.selected.content_fingerprint||
 !/^https:\/\/[^\s]+$/.test(e.organizer_page??"")||e.title!==m.candidate.title||e.starts_at!==m.candidate.starts_at||!Number.isFinite(Date.parse(e.ends_at))||Date.parse(e.ends_at)<=Date.parse(e.starts_at)||
 typeof e.description_cs!=="string"||!e.description_cs.trim()||e.description_cs.length>2000||!/^https:\/\/[^\s]+$/.test(e.original_url??"")||e.rights_status!=="UNVERIFIED")
 return {status:"HOLD_SOURCE_VERIFICATION",publication_authorized:false};
 return {status:"EDITOR_RESERVE_PRIVATE_REQUEST",function:"cpbot_live.reserve_private",selected:m.selected,candidate:{...m.candidate,official_url:e.organizer_page,description:e.description_cs,starts_at:e.starts_at,ends_at:new Date(e.ends_at).toISOString(),image_url:""},source_evidence:e,publication_authorized:false,generation_authorized:false};
}
function reservationPlan(x){
 const q=x?.request,r=x?.response;
 if(x?.status!=="EDITOR_PRIVATE_SQL_TRUSTED_RESULT"||x.publication_authorized!==false||q?.status!=="EDITOR_RESERVE_PRIVATE_REQUEST"||r?.status!=="PRIVATE_RESERVED"||!uuid(r.event_id)||!uuid(r.occurrence_id)||
 r.content_fingerprint!==q.selected?.content_fingerprint||r.candidate_sha256!==sha(q.candidate)||r.evidence_sha256!==sha(q.source_evidence)||r.event_status!=="needs_review"||r.has_public_media!==false||r.actual_publication!==false||r.telegram_auto_publish!==false||r.publication_authorized!==false||r.delivery_authorized!==false||r.rights_status!=="UNVERIFIED")throw Error("EDITOR_RESERVATION_HOLD");
 return {status:"EDITOR_PRIVATE_RESERVATION_VERIFIED",event_id:r.event_id,occurrence_id:r.occurrence_id,canonical_slug:r.canonical_slug,event_revision:"afishi-"+r.candidate_sha256.slice(0,20)+"-"+r.evidence_sha256.slice(0,12),source_page:q.source_evidence.organizer_page,source_original_url:q.source_evidence.original_url,starts_at:q.candidate.starts_at,ends_at:q.candidate.ends_at,timezone:"Europe/Prague",title:q.candidate.title,media_standard:"AFISHI_3SRC_4OUT_V1",layouts:["cover","square","story"],registry_binding_required:true,verify_existing_media_first:true,rights_status:"UNVERIFIED",generation_authorized:false,delivery_authorized:false,publication_authorized:false};
}
function resolveRequest(u){
 const x=input(u);
 if(!x||x.action==="select")throw Error("EDITOR_OWNER_HOLD");
 if(u.callback_query&&!u.callback_query.message?.from?.username||u.callback_query&&u.callback_query.message.from.username!==botUsername||!u.callback_query&&u.message?.reply_to_message?.from?.username!==botUsername)throw Error("EDITOR_POST_HOLD");
 return {status:"EDITOR_RESOLVE_REQUEST",function:"cpbot_live.editor_resolve",update:u,publication_authorized:false,provider_calls:0};
}
function applyRequest(event,v,action,payload){
 if(!uuid(event)||!positive(v)||!["callback","resolve_reply","reply","replace"].includes(action))throw Error("EDITOR_CAS_HOLD");
 return {status:"EDITOR_APPLY_REQUEST",function:"cpbot_live.editor_apply",event_id:event,state_version:v,action,payload,publication_authorized:false};
}
function dispatch(x){
 if(x?.status!=="EDITOR_SQL_TRUSTED_RESULT"||x.publication_authorized!==false||!x.request||!x.response)throw Error("EDITOR_SQL_BOUNDARY_HOLD");
 const q=x.request,r=x.response;
 if(r.status==="FOUND"){
  const u=q.update,expected=u?.callback_query?"callback":"resolve_reply";
  if(q.status!=="EDITOR_RESOLVE_REQUEST"||q.function!=="cpbot_live.editor_resolve"||r.action!==expected)throw Error("EDITOR_RESOLVE_SCOPE_HOLD");
  return applyRequest(r.event_id,r.state_version,expected,expected==="callback"?u:{update:u});
 }
 if(r.status==="REPLY_RESOLVED"){
  const u=q.payload?.update,m=u?.message;
  if(q.status!=="EDITOR_APPLY_REQUEST"||q.action!=="resolve_reply"||r.event_id!==q.event_id||r.state_version!==q.state_version||!uuid(r.event_id)||!positive(r.state_version)||r.message_id!==m?.message_id||r.source!==(m?.voice?"voice":"text"))throw Error("EDITOR_REPLY_SCOPE_HOLD");
  return {status:"EDITOR_REPLY_TRUSTED_READBACK",resolved:r,update:u,publication_authorized:false,voice_provider_allowed:false};
 }
 if(r.status==="AWAITING_DELIVERY"){
  if(!["EDITOR_STAGE_REQUEST","EDITOR_APPLY_REQUEST"].includes(q.status)||!["stage","replace","callback"].includes(q.action)||r.publication_authorized!==false||!uuid(q.event_id)||r.queue_key!=="cpbot-live:"+q.event_id||r.state_version!==(q.status==="EDITOR_STAGE_REQUEST"?1:q.state_version+1)||r.editor?.manifest?.canonical_event_uuid!==q.event_id)throw Error("EDITOR_PREVIEW_SCOPE_HOLD");
  return {status:"EDITOR_PRIVATE_PREVIEW_READY",...view(r),event_id:q.event_id,state_version:r.state_version,manifest_sha256:r.editor.manifest_sha256,token:r.editor.token,preview_revision:r.editor.manifest.event_revision};
 }
 if(r.status==="PRIVATE_DELIVERY_CLAIMED"){
  if(q.status!=="EDITOR_PRIVATE_DELIVERY_CLAIM_REQUEST"||r.plan_sha256!==q.plan_sha256||sha(r.plan)!==q.plan_sha256||r.event_id!==q.plan.event_id||r.state_version!==q.plan.state_version+1||!r.claim_token||r.delivery_authorized!==true||r.publication_authorized!==false)throw Error("EDITOR_DELIVERY_CLAIM_HOLD");
  return r;
 }
 return {status:"EDITOR_SQL_TERMINAL",result:r.status,publication_authorized:false,delivery_authorized:false};
}
function stageRequest(receipt){return {...stage(receipt),function:"cpbot_live.editor_apply",state_version:0};}
function correctionRequest(x){
 if(x?.status!=="EDITOR_REPLY_TRUSTED_READBACK"||x.publication_authorized!==false)return {status:"HOLD_REPLY",publication_authorized:false};
 if(x.resolved?.source==="voice"&&(!x.transcribed||x.voice_ok!==true))return {status:"HOLD_VOICE_PROVIDER",publication_authorized:false};
 return applyRequest(x.resolved.event_id,x.resolved.state_version,"reply",correction(x.resolved,x.update,x.transcribed));
}
function privateDeliveryPlan(x){
 const rs=["site","telegram","fb_feed","fb_story"];
 if(x?.status!=="EDITOR_PRIVATE_PREVIEW_READY"||x.publication_authorized!==false||x.delivery_authorized!==false||x.chat_id!==owner||!uuid(x.event_id)||!positive(x.state_version)||!hex(x.manifest_sha256)||!/^[a-f0-9]{32}$/.test(x.token??"")||
 !x.text?.startsWith(header)||x.text.length>4000||!Array.isArray(x.images)||x.images.length!==4||!rs.every(role=>x.images.filter(i=>i.channel===role&&hex(i.sha256)&&/^[A-Za-z0-9_-]{10,150}$/.test(i.file_id)).length===1)||
 !Array.isArray(x.inline_keyboard)||x.inline_keyboard.flat().length!==8||x.inline_keyboard.flat().some(b=>typeof b.callback_data!=="string"||!b.callback_data.endsWith(":"+x.token)))throw Error("EDITOR_DELIVERY_PLAN_HOLD");
 const plan={kind:"EDITOR_PRIVATE_POST_DELIVERY_V1",event_id:x.event_id,state_version:x.state_version,manifest_sha256:x.manifest_sha256,token:x.token,preview_revision:x.preview_revision,chat_id:owner,bot_id:bot,bot_username:botUsername,chat_type:"private",images:x.images,text:x.text,inline_keyboard:x.inline_keyboard,actual_send_required:true,publication_authorized:false,delivery_authorized:false};
 return {status:"EDITOR_PRIVATE_DELIVERY_PLAN_HOLD",plan,plan_sha256:sha(plan),private_media_byte_readback_required:true,actual_sends:0,delivery_authorized:false,publication_authorized:false};
}
function claimRequest(p){
 if(p?.status!=="EDITOR_PRIVATE_DELIVERY_PLAN_HOLD"||p.publication_authorized!==false||p.delivery_authorized!==false||sha(p.plan)!==p.plan_sha256)throw Error("EDITOR_CLAIM_PLAN_HOLD");
 return {status:"EDITOR_PRIVATE_DELIVERY_CLAIM_REQUEST",plan:p.plan,plan_sha256:p.plan_sha256,publication_authorized:false};
}
// Deliberately only JPEG. Derive dimensions from actual bytes; no file metadata trust.
function jpegDimensions(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<24||bytes[0]!==255||bytes[1]!==216)throw Error("EDITOR_JPEG_HOLD");
 let i=2;
 while(i+9<bytes.length){
  if(bytes[i++]!==255)throw Error("EDITOR_JPEG_MARKER_HOLD");
  while(bytes[i]===255)i++;
  const marker=bytes[i++];if(marker===0xda||marker===0xd9)break;
  if(marker>=0xd0&&marker<=0xd7)continue;
  const length=bytes.readUInt16BE(i);if(length<2||i+length>bytes.length)throw Error("EDITOR_JPEG_LENGTH_HOLD");
  if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&length>=8)return {width:bytes.readUInt16BE(i+5),height:bytes.readUInt16BE(i+3)};
  i+=length;
 }
 throw Error("EDITOR_JPEG_DIMENSIONS_HOLD");
}
function exactMessage(response){
 const m=response?.result??response;
 if(m?.chat?.type!=="private"||m.chat.id!==owner||m.from?.id!==bot||m.from.is_bot!==true||m.from.username!==botUsername||!positive(m.message_id))throw Error("EDITOR_POST_RECEIPT_HOLD");
 return m;
}
// Only an authorized transport adapter can perform this step. No automatic retry,
// on a failed or uncertain send the SQL claim remains held. Verify ALL bytes before first send.
async function deliverClaimed(claim,transport){
 const p=claim?.plan;
 if(claim?.status!=="PRIVATE_DELIVERY_CLAIMED"||claim.delivery_authorized!==true||claim.publication_authorized!==false||!positive(claim.state_version)||!uuid(claim.event_id)||
 !/^[a-f0-9]{32}$/.test(claim.claim_token??"")||!p||sha(p)!==claim.plan_sha256||p.event_id!==claim.event_id||claim.state_version!==p.state_version+1||p.chat_id!==owner||p.bot_id!==bot||p.chat_type!=="private"||p.bot_username!==botUsername||
 p.kind!=="EDITOR_PRIVATE_POST_DELIVERY_V1"||p.publication_authorized!==false||p.delivery_authorized!==false||!Array.isArray(p.images)||p.images.length!==4||!["site","telegram","fb_feed","fb_story"].every(role=>p.images.filter(a=>a.channel===role&&hex(a.sha256)&&/^[A-Za-z0-9_-]{10,150}$/.test(a.file_id)).length===1)||!transport||transport.authorizedPrivatePost!==true||typeof transport.testOnly!=="boolean"||!["readPrivateAsset","sendPhoto","sendMessage"].every(k=>typeof transport[k]==="function"))throw Error("EDITOR_DELIVERY_GATE_HOLD");
 const binaries=[];
 for(const a of p.images){
  const bytes=await transport.readPrivateAsset(a.file_id);
  if(!Buffer.isBuffer(bytes)||bytes.length>20*1024*1024||hash(bytes)!==a.sha256)throw Error("EDITOR_PRIVATE_BYTE_HASH_HOLD");
  const dim=jpegDimensions(bytes);if(dim.width!==a.width||dim.height!==a.height)throw Error("EDITOR_PRIVATE_DIMENSIONS_HOLD");
  binaries.push({a,bytes});
 }
 const media=[];let attempted=0;
 try{
  for(const {a,bytes} of binaries){attempted++;const m=exactMessage(await transport.sendPhoto({chat_id:owner,bytes,caption:"CPBot • "+labels[a.channel]+" / "+p.preview_revision}));if(!Array.isArray(m.photo)||m.photo.length===0||media.some(x=>x.message_id===m.message_id))throw Error("EDITOR_PHOTO_RECEIPT_HOLD");media.push({channel:a.channel,sha256:a.sha256,message_id:m.message_id,chat_id:owner,bot_id:bot});}
  attempted++;const m=exactMessage(await transport.sendMessage({chat_id:owner,text:p.text,reply_markup:{inline_keyboard:p.inline_keyboard},disable_web_page_preview:true}));
  // Telegram may omit false/undefined optional markup fields; only exact text/callback buttons are accepted.
  if(m.text!==p.text||sha(m.reply_markup?.inline_keyboard??null)!==sha(p.inline_keyboard)||media.some(x=>x.message_id===m.message_id))throw Error("EDITOR_CONTROL_RECEIPT_HOLD");
  const receipt={plan_sha256:claim.plan_sha256,actual_message_sent:true,actual_publication:false,private_media_byte_readback_verified:true,chat_type:"private",chat_id:owner,bot_id:bot,bot_username:botUsername,manifest_sha256:p.manifest_sha256,token:p.token,media_receipts:media,control_message:{message_id:m.message_id,chat_id:owner,bot_id:bot,text:m.text,inline_keyboard:m.reply_markup.inline_keyboard}};
  return {status:transport.testOnly===true?"EDITOR_PRIVATE_DELIVERY_TEST_RECEIPT":"EDITOR_PRIVATE_DELIVERY_RECEIPT_REQUEST",testOnly:transport.testOnly===true,event_id:claim.event_id,state_version:claim.state_version,claim_token:claim.claim_token,plan_sha256:claim.plan_sha256,receipt,publication_authorized:false};
 }catch{
  return {status:"EDITOR_PRIVATE_DELIVERY_UNKNOWN_HOLD",event_id:claim.event_id,state_version:claim.state_version,claim_token:claim.claim_token,attempted,verified_media_receipts:media.length,retry_allowed:false,publication_authorized:false};
 }
}
return {selection,candidateFor,materializerRequest,reservationPlan,resolveRequest,stageRequest,dispatch,correctionRequest,privateDeliveryPlan,claimRequest,deliverClaimed};
}
module.exports={makeEditor,sha,canon};
