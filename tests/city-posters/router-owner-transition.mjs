// TEST-only pure adapter; no network or publication side effects.
export function buildOwnerTransition(row, e, ctx) {
 const fail = x => { throw new Error(x); };
 const parse = (v, fallback) => {const x=typeof v==='string'?JSON.parse(v):v;return x==null?fallback:x;};
 const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
 const s=parse(row.snapshot??row.snapshot_json,null), o=parse(row.outbox??row.outbox_json,{}), keys=parse(row.used_keys??row.used_keys_json,[]);
 if(!obj(s)||!obj(o)||!Array.isArray(keys)||keys.some(x=>typeof x!=='string')||new Set(keys).size!==keys.length||keys.length>=499)fail('JSON_SHAPE');
 if(!id(row.queue_key)||!id(row.snapshot_revision)||!Number.isSafeInteger(row.state_version)||row.state_version<1||s.queue_id!==row.queue_key||s.snapshot_revision!==row.snapshot_revision||!Array.isArray(s.items)||!s.items.length||s.items.length>50||s.items.some(x=>!obj(x)||!id(x.id)||!id(x.revision))||new Set(s.items.map(x=>x.id)).size!==s.items.length)fail('QUEUE_IDENTITY');
 if(ctx.testOnly!==true||ctx.ownerVerified!==true||!Number.isSafeInteger(ctx.ownerChatId)||s.owner_chat_id!==ctx.ownerChatId||o.owner_chat_id!==ctx.ownerChatId)fail('OWNER');
 if(e.kind!=='owner_queue_action'||!['prepare','skip','publish'].includes(e.action)||!/^q[0-9]+r[0-9]+$/.test(e.claim_id)||!Number.isSafeInteger(e.message_id)||e.message_id<=0||typeof e.callback_id!=='string'||!/^[0-9]{6,32}$/.test(e.callback_id))fail('CALLBACK');
 const key='callback:'+e.callback_id;
 if(keys.includes(key))fail('REPLAY');
 if(o.status!=='delivered'||o.claim_id!==e.claim_id||o.message_id!==e.message_id||!keys.includes(o.key))fail('OUTBOX');
 const c=s.items.find(x=>!['published_verified','rejected'].includes(x.state));
 if(!c||c.id!==o.card_id||c.revision!==o.revision)fail('CARD');
 if(!Number.isFinite(c.expires_ms)||c.expires_ms<=Date.now())fail('EXPIRED');
 const claim=ctx.newClaim;
 if(!/^q[0-9]+r[0-9]+$/.test(claim)||claim===row.claim_id||claim===row.snapshot_revision||claim===o.claim_id)fail('CLAIM');
 let next;
 if(o.action==='preparation_permission'&&c.state==='approved_for_preparation'&&!o.owner_decision&&c.approved_revision===c.revision&&['prepare','skip'].includes(e.action)){
 if(e.action==='prepare'&&o.prepare_supported!==true)fail('UNSUPPORTED');
 next={...c,state:e.action==='prepare'?'preparation_authorized':'rejected',owner_queue_decision:{action:e.action,message_id:e.message_id}};
 }else if(o.action==='preparation_permission'&&c.state==='preparation_failed'&&o.owner_decision==='prepare'&&e.action==='skip'){
 next={...c,state:'rejected',owner_queue_decision:{action:'skip',message_id:e.message_id}};
 }else if(o.action==='publication_permission'&&c.state==='ready'&&!o.owner_decision&&['publish','skip'].includes(e.action)){
 if(e.action==='publish'&&(c.production_ready!==true||c.preflight_ok!==true||c.approved_revision!==c.revision||typeof c.event_id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(c.event_id)))fail('NOT_READY');
 next=e.action==='publish'?{...c,state:'publishing',publication_claim:claim,owner_publication_decision:{message_id:e.message_id}}:{...c,state:'rejected',owner_queue_decision:{action:'skip',message_id:e.message_id}};
 }else fail('INVALID_TRANSITION');
 return {testOnly:true,publicationAllowed:false,rpc:'city_posters_queue_transition',body:{p_queue_key:row.queue_key,p_expected_version:row.state_version,p_expected_revision:row.snapshot_revision,p_new_revision:claim,p_snapshot:{...s,snapshot_revision:claim,items:s.items.map(x=>x.id===c.id?next:x)},p_outbox:{...o,owner_decision:e.action},p_used_keys:[...keys,key],p_claim_id:claim,p_receipt:{message_id:e.message_id,action:e.action,callback_id:e.callback_id}}};
}
