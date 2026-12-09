// Pure adapter: these functions do not call Telegram, Supabase or the Worker.
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const stages={top7:[1,2,3,4,5,6,7],8:[8],9:[9],10:[10]};
const bad=code=>{throw Error('sr_owner_'+code)};
const id=v=>Number.isSafeInteger(v)&&v>0;
const rowsMatch=(rows,scope)=>Object.hasOwn(stages,scope)&&Array.isArray(rows)&&
  rows.length===stages[scope].length&&new Set(rows.map(r=>r?.id)).size===rows.length&&
  rows.every((r,i)=>r&&r.rank===stages[scope][i]&&uuid.test(r.id??'')&&Number.isFinite(Date.parse(r.updated_at)));
const escapeHtml=s=>String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const prefix='sr:v2:';
const token=s=>typeof s==='string'&&s.startsWith(prefix)&&uuid.test(s.slice(prefix.length))?s.slice(prefix.length):null;

export function makeIntentRequest(report,config,scope='top7') {
  if (!id(config.ownerId)||!id(config.botId)||!Object.hasOwn(stages,scope)) bad('config');
  if (report.contract!=='sr_fresh_week_report_preview_v1'||report.city_id!=='olomouc'||
      report.publication_authorized!==false||report.telegram_send_authorized!==false||
      report.films!==10||report.localizations!==60||!Number.isSafeInteger(report.screenings)||report.screenings<10||
      typeof report.week!=='string'||report.week!==report.lo+'..'+report.hi||
      !/^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(report.week)||
      !/^kino-weekly-olomouc-[0-9T:.Z+-]+$/.test(report.source_run_id)||!Array.isArray(report.individual)) bad('report');
  const rows=scope==='top7'?report.top7:report.individual.filter(r=>String(r.rank)===scope);
  if(!rowsMatch(rows,scope)||rows.some(r=>typeof r.title!=='string'||!r.title.trim()||!Number.isSafeInteger(r.screenings)||r.screenings<1)) bad('rank_manifest');
  return {
    request:{p_week_start:report.lo,p_week_end:report.hi,p_source_run_id:report.source_run_id,p_scope:scope,
      p_owner_id:config.ownerId,p_chat_id:config.ownerId,p_manifest:rows.map(({id,rank,updated_at})=>({id,rank,updated_at}))},
    scope,week:report.week,rows
  };
}

export function makeOwnerPrompt(prepared,intentId,config) {
  if(intentId===null) return null; // already issued; never send another message automatically
  if(!uuid.test(intentId??'')||!id(config.ownerId)||prepared.request.p_owner_id!==config.ownerId||
     !rowsMatch(prepared.rows,prepared.scope)) bad('intent_receipt');
  return {
    chat_id:config.ownerId,parse_mode:'HTML',
    text:['<b>Киноафиша · Оломоуц</b>',prepared.week,'',
      ...prepared.rows.map(r=>r.rank+'. '+escapeHtml(r.title)+' · '+r.screenings+' сеансов'),
      '','Публикация только после твоего подтверждения в четверг.'].join('\n'),
    reply_markup:{inline_keyboard:[[{text:prepared.scope==='top7'?'Опубликовать топ‑7':'Опубликовать №'+prepared.scope,callback_data:prefix+intentId}]]}
  };
}

export function bindVerifiedTelegramMessage(response,prompt,config) {
  const msg=response?.result??response;
  const expected=prompt?.reply_markup?.inline_keyboard?.flat();
  const actual=msg?.reply_markup?.inline_keyboard?.flat();
  const intent=token(expected?.[0]?.callback_data);
  if(!intent||expected.length!==1||actual?.length!==1||actual[0]?.callback_data!==expected[0]?.callback_data||
     !id(config.ownerId)||!id(config.botId)||msg.chat?.id!==config.ownerId||msg.chat?.type!=='private'||
     msg.from?.id!==config.botId||msg.from?.is_bot!==true||!id(msg.message_id)) bad('telegram_send_receipt');
  return {p_intent_id:intent,p_chat_id:config.ownerId,p_telegram_message_id:msg.message_id};
}

export function readOwnerCallback(update,config) {
  const q=update?.callback_query,msg=q?.message,intent=token(q?.data);
  if(!intent||!id(config.ownerId)||!id(config.botId)||q.from?.id!==config.ownerId||
     msg?.chat?.id!==config.ownerId||msg.chat?.type!=='private'||msg.from?.id!==config.botId||
     msg.from?.is_bot!==true||!id(msg.message_id)||typeof q.id!=='string'||!q.id) bad('callback_identity');
  return {p_intent_id:intent,p_owner_id:config.ownerId,p_chat_id:config.ownerId,p_telegram_message_id:msg.message_id};
}

// Do not call dispatch until the current Worker release has been independently verified.
export function verifyClaimForWorker(result,request) {
  if(!result||result.intent_id!==request.p_intent_id||!rowsMatch(result.people,result.scope)||
     !/^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(result.week)||
     !/^kino-weekly-olomouc-[0-9T:.Z+-]+$/.test(result.source_run_id)||
     result.people.some(r=>r.approved_by!=='telegram:'+request.p_owner_id||!Number.isFinite(Date.parse(r.approved_at)))) bad('atomic_claim_receipt');
  return result.people.map(({id,rank})=>({id,rank}));
}
