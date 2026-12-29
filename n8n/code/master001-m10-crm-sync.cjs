// M10: metadata-only native CRM fields. No credentials or personal data in code.
// For new records the intake form contact channels are transformed in n8n and never persisted in GO IRL.
function crmContactFields(channels){
  const c=channels&&typeof channels==='object'?channels:{};
  const out={};
  const phone=v=>typeof v==='string'&&/^\+[1-9][\d ()-]{6,20}$/.test(v) ? '+'+v.replace(/\D/g,'') : null;
  const t=typeof c.telegram==='string'?c.telegram.trim():'';
  const p=phone(t);
  if(p)out.Telegram_Mini_App='https://t.me/'+p;
  else if(/^@?[A-Za-z][A-Za-z0-9_]{4,31}$/.test(t))out.Telegram_Mini_App='https://t.me/'+t.replace(/^@/,'');
  else if(/^https:\/\/(?:t\.me|telegram\.me)\/(?:\+[1-9]\d{6,14}|[A-Za-z][A-Za-z0-9_]{4,31})$/.test(t))out.Telegram_Mini_App=t;
  const w=typeof c.whatsapp==='string'?c.whatsapp.trim():'', wp=phone(w);
  if(wp)out.WhatsApp='https://wa.me/'+wp.slice(1);
  else if(/^https:\/\/wa\.me\/[1-9]\d{6,14}$/.test(w))out.WhatsApp=w;
  const m=typeof c.messenger==='string'?c.messenger.trim():'';
  if(/^https:\/\/m\.me\/[A-Za-z0-9_.-]{2,100}$/.test(m))out.Messenger=m;
  else if(/^@?[A-Za-z0-9_.]{2,100}$/.test(m))out.Messenger='https://m.me/'+m.replace(/^@/,'');
  // Zoho website fields reject viber://. Never route a phone through third-party
  // redirect services or invent an HTTPS Viber account. Preserve submitted
  // phone in existing CRM-only contact_channels JSON.
  const v=typeof c.viber==='string'?c.viber.trim():'';
  if(/^https:\/\/(?:www\.)?viber\.com\/[A-Za-z0-9_./-]{1,150}$/.test(v))out.Viber=v;
  return out;
}
// Native CRM columns are populated from validated application data only.
// The complete structured application remains in the existing CRM Description,
// with no new PII storage or speculative publication/contact values.
function crmApplicationFields(profile){
  const out=crmContactFields(profile?.contact_channels);
  const address=profile?.profile_details?.exact_address;
  if(typeof address==='string'&&address.trim()&&address.length<=255)out.Street=address.trim();
  out.GO_IRL_Cabinet_Status='Заявка получена';
  return out;
}
function parseClaim(r){
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
  if(r?.statusCode!==200||r.body?.contract!=='master001-crm-sync-v1')throw Error('M10_CLAIM_UNAVAILABLE');
  if(!r.body.job)return null;
  const j=r.body.job;
  if(!['Кабинет передан','Владелец подтверждён'].includes(j.cabinet_status)||!uuid.test(j.transfer_id)||!uuid.test(j.lease_token)||!uuid.test(j.profile_id)||!/^\d{10,24}$/.test(j.zoho_lead_id)||!/^https:\/\/go-irl\.fun\/master\/[a-z0-9-]+\/[a-z0-9-]+\/ru$/.test(j.website)||j.request_id!==null&&!/^GOIRL-[0-9A-F-]{36}$/.test(j.request_id)||j.notification_channel!==null&&!['telegram','messenger','whatsapp','instagram'].includes(j.notification_channel))throw Error('M10_CLAIM_INVALID');
  return j;
}
function finish(j,verified,errorCode){return {action:'finish',transferId:j.transfer_id,leaseToken:j.lease_token,verified,errorCode};}
function plan(j,r,publicContacts){
  const done=(errorCode)=>({write:false,finish:{action:'finish',transferId:j.transfer_id,leaseToken:j.lease_token,verified:errorCode===null,errorCode}});
  if(r?.statusCode!==200||!Array.isArray(r.body?.data)||r.body.data.length!==1)return done('read_failed');
  const rec=r.body.data[0];
  if(String(rec.id)!==j.zoho_lead_id)return done('identity_mismatch');
  const profile=rec.GO_IRL_Profile_ID||'';
  // CRM-created leads match the unique External Request ID; legacy records
  // require the existing exact GO IRL Profile ID already bound in Zoho itself.
  if(j.request_id?rec.External_Request_ID!==j.request_id||profile&&profile!==j.profile_id:profile!==j.profile_id)return done('identity_mismatch');
  const web=rec.Website||'';
  const base=j.website.slice(0,-3);
  if(web&&web!==base&&!['/ru','/cs','/en','/uk','/pl','/sk','/'].some(l=>web===base+l))return done('field_conflict');
  const status=rec.GO_IRL_Cabinet_Status||'';
  if(status&&!['Заявка получена','Ожидает передачи','Кабинет передан','Черновик','Подтверждение ожидается','Владелец подтверждён'].includes(status))return done('field_conflict');
  const expected={GO_IRL_Profile_ID:j.profile_id,GO_IRL_Cabinet_Status:status==='Кабинет передан'?'Кабинет передан':j.cabinet_status,Website:web||j.website};
  const hasPublicViber=publicContacts?.statusCode===200&&Array.isArray(publicContacts.body?.contacts)&&publicContacts.body.contacts.some(c=>c?.channel==='viber'&&typeof c.href==='string'&&/^viber:\/\/chat\?number=%2B[1-9]\d{6,14}$/i.test(c.href));
  // Existing explicit HTTPS Viber links are not overwritten; a verified
  // published phone can instead be opened via our own profile contact button.
  if(hasPublicViber&&!rec.Viber)expected.Viber=j.website+'?contact=viber';
  const channel={telegram:'Telegram',whatsapp:'WhatsApp',messenger:'Messenger',instagram:'Instagram'}[j.notification_channel];
  expected.Notification_Channel=channel||null;
  if(Object.entries(expected).every(([k,v])=>(v===null?(rec[k]===null||rec[k]===''):rec[k]===v)))return done(null);
  if(typeof rec.Modified_Time!=='string'||!Number.isFinite(Date.parse(rec.Modified_Time)))return done('read_failed');
  const data={id:j.zoho_lead_id,...expected};
  return {write:true,modifiedTime:rec.Modified_Time,expected,body:{data:[data],trigger:[],skip_feature_execution:[{name:'cadences'},{name:'connected_workflows'}]}};
}
function verify(j,p,r){
  const row=r?.statusCode===200&&Array.isArray(r.body?.data)&&r.body.data.length===1?r.body.data[0]:null;
  const ok=Boolean(row&&String(row.id)===j.zoho_lead_id&&Object.entries(p.expected).every(([k,v])=>(v===null?(row[k]===null||row[k]===''):row[k]===v)));
  return {action:'finish',transferId:j.transfer_id,leaseToken:j.lease_token,verified:ok,errorCode:ok?null:'readback_failed'};
}
module.exports={crmContactFields,crmApplicationFields,parseClaim,finish,plan,verify};
