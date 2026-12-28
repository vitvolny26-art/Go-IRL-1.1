/* SOCIAL017: deterministic patch for the exact existing SOCIAL000 graph.
 * Apply only to a fresh export with credentials intact after review; no API
 * calls, workflow mutations, credentials, or executable workflow deployment.
 * Existing automatic content, Telegram callback/CAS/dispatch and cleanup
 * remain in place. The prepared lane receives only server-verified metadata.
 */
const {createHash}=require("node:crypto");
const VERSION="66d5be04-b0c0-4558-9380-0ca839d3714a";
const ID="ZPqiy2KJh1xRlkd7";
const ROOT="https://go-irl.fun/api/reminders/run?mode=meta-master-prepared-preview";
const names={
 mode:"SOCIAL017 — Готовая пара?",request:"SOCIAL017 — Принять точный запрос",
 head:"SOCIAL017 — Проверить версию приёма",headCheck:"SOCIAL017 — Приём доступен?",
 preflight:"SOCIAL017 — Проверить согласие и JPEG",response:"SOCIAL017 — Проверить ответ сервера",
 ready:"SOCIAL017 — Вход готовой пары?",split:"SOCIAL017 — Разделить точную пару",
 download:"SOCIAL017 — Скачать исходные JPEG",restore:"SOCIAL017 — Вернуть точные JPEG",
 approveMode:"SOCIAL017 — Это готовая пара?",approvalInput:"SOCIAL017 — Повторная проверка запроса",
 approveHead:"SOCIAL017 — Проверить версию перед отправкой",approveHeadCheck:"SOCIAL017 — Проверить версию повторно",
 approvePost:"SOCIAL017 — Повторно проверить согласие",approveResponse:"SOCIAL017 — Сверить точное согласование"
};
function patchWorkflow(input){
 if(input.id!==ID||input.activeVersionId!==VERSION||input.nodes.length!==133)throw Error("SOCIAL017_ACTIVE_VERSION_MISMATCH");
 const g=structuredClone(input),lookup=n=>{const a=g.nodes.filter(x=>x.name===n);if(a.length!==1)throw Error("SOCIAL017_NODE_MISSING: "+n);return a[0]};
 const clone=n=>structuredClone(lookup(n));
 const replace=(n,old,next)=>{const a=lookup(n);if(typeof a.parameters.jsCode!=="string"||!a.parameters.jsCode.includes(old)||a.parameters.jsCode.split(old).length!==2)throw Error("SOCIAL017_NODE_DRIFT: "+n);a.parameters.jsCode=a.parameters.jsCode.replace(old,next)};
 const ref=(node,index=0)=>({node,type:"main",index});
 const wire=(from,...outputs)=>{g.connections[from]={main:outputs.map(to=>to?[ref(to)]:[])}};
 const change=(from,index,expected,next)=>{const a=g.connections[from]?.main?.[index];if(a?.length!==1||a[0].node!==expected)throw Error("SOCIAL017_EDGE_DRIFT: "+from);a[0]=ref(next)};
 const node=(name,template,parameters,pos)=>{
  if(g.nodes.some(n=>n.name===name))throw Error("SOCIAL017_DUPLICATE_NODE");
  const a=clone(template),sha=createHash("sha256").update(name).digest("hex");
  a.id=sha.slice(0,8)+"-"+sha.slice(8,12)+"-4"+sha.slice(13,16)+"-a"+sha.slice(17,20)+"-"+sha.slice(20,32);
  a.name=name;a.parameters=parameters;a.position=pos;
  delete a.onError;delete a.continueOnFail;delete a.disabled;delete a.notes;delete a.notesInFlow;
  g.nodes.push(a);
 };
 const code=(n,js,pos)=>node(n,"Защита входа — без публичных действий",{mode:"runOnceForAllItems",language:"javaScript",jsCode:js},pos);
 const iff=(n,expr,pos)=>{const p=clone("Вход — это callback SOCIAL000?").parameters;p.conditions.conditions[0].leftValue=expr;node(n,"Вход — это callback SOCIAL000?",p,pos)};
 const head=(n,pos)=>{const p=clone("Проверить доступность ускоренного режима").parameters;p.url=ROOT;node(n,"Проверить доступность ускоренного режима",p,pos)};
 const post=(n,reqNode,pos)=>{const p=clone("Сделать один точный шаг Meta Relay").parameters;p.url=ROOT;p.jsonBody="={{ $('"+reqNode+"').first().json.request }}";node(n,"Сделать один точный шаг Meta Relay",p,pos)};
 const headerCode="const x=$input.first().json;const h=x.headers??{};if(x.statusCode!==204||String(h['x-go-irl-prepared-master-version']??h['X-Go-Irl-Prepared-Master-Version'])!=='1')throw Error('SOCIAL017_ENDPOINT_NOT_READY');return [{json:{ready:true}}];";
 // Ingress is only reachable by the existing internal workflow trigger, not a
 // new unauthenticated webhook. Revision replacement needs the existing parent.
 iff(names.mode,"={{ $json.mode === 'prepared-master-feed-v1' }}",[-2200,1900]);
 code(names.request,"const a=$input.all();if(a.length!==1)throw Error('SOCIAL017_ONE_REQUEST');const x=a[0].json;if(x.mode!=='prepared-master-feed-v1'||!x.request||typeof x.request!=='object'||Array.isArray(x.request)||Object.keys(x).some(k=>!['mode','request','parentReviewKey','jpegBase64'].includes(k))||(x.jpegBase64!==undefined&&(typeof x.jpegBase64!=='string'||x.jpegBase64.length>2666668))||(x.parentReviewKey!==undefined&&!/^s0review-[0-9]{1,20}$/.test(x.parentReviewKey)))throw Error('SOCIAL017_BAD_REQUEST');return [{json:{request:x.request,parentReviewKey:x.parentReviewKey??null,...(x.jpegBase64!==undefined?{jpegBase64:x.jpegBase64}:{})}}];",[-2000,1900]);
 head(names.head,[-1800,1900]);code(names.headCheck,headerCode,[-1600,1900]);
 post(names.preflight,names.request,[-1400,1900]);
 const stage="https://go-irl.fun/api/reminders/run?mode=meta-master-prepared-stage";
 const urlExpr="={{ $('"+names.request+"').first().json.jpegBase64 !== undefined ? '"+stage+"' : '"+ROOT+"' }}";
 lookup(names.head).parameters.url=urlExpr;lookup(names.preflight).parameters.url=urlExpr;
 lookup(names.preflight).parameters.jsonBody="={{ $('"+names.request+"').first().json.jpegBase64 !== undefined ? {request:$('"+names.request+"').first().json.request,jpegBase64:$('"+names.request+"').first().json.jpegBase64} : $('"+names.request+"').first().json.request }}";
 code(names.response,"const r=$input.first().json,q=$('"+names.request+"').first().json,x=r.body;if(r.statusCode!==200||!x||x.preparedFeed!==true||x.publicationAllowed!==false||x.kind!=='master'||x.id!==q.request.campaignId||x.profileId!==q.request.profileId||x.sourceFingerprint!==q.request.sourceFingerprint||x.caption!==q.request.caption||x.feedSha256!==q.request.feedSha256||!/^social-003-prepared-[a-f0-9]{32}$/.test(x.revision)||!(/^[a-f0-9]{64}$/).test(x.catalogFingerprint??'')||x.locale!=='cs')throw Error('SOCIAL017_PREFLIGHT_BLOCKED');return [{json:{...x,...(q.parentReviewKey?{parentReviewKey:q.parentReviewKey}:{})}}];",[-1200,1900]);
 change("Вход — ответ на запрос правки?",1,"Защита входа — без публичных действий",names.mode);
 wire(names.mode,names.request,"Защита входа — без публичных действий");
 wire(names.request,names.head);wire(names.head,names.headCheck);wire(names.headCheck,names.preflight);wire(names.preflight,names.response);wire(names.response,"Защита входа — без публичных действий");
 replace("Защита входа — без публичных действий","const x=a[0].json;","const x=a[0].json;if(x.preparedFeed===true){if(!$('"+names.response+"').isExecuted||JSON.stringify($('"+names.response+"').first().json)!==JSON.stringify(x))throw Error('SOCIAL017_UNVERIFIED_INGRESS');}else if(x.preparedFeed!==undefined||x.masterProfession!==undefined||x.catalogFingerprint!==undefined)throw Error('SOCIAL017_UNVERIFIED_INGRESS');");
 // Manual campaigns cannot be accidentally picked by the generic scheduled renderer.
 const auto=lookup("Прочитать согласованные кампании мастеров");
 if(!auto.parameters.url.endsWith("/int009_social_008_masters"))throw Error("SOCIAL017_AUTO_SOURCE_DRIFT");
 auto.parameters.url=auto.parameters.url.replace("int009_social_008_masters","int009_social_017_auto_masters");
 auto.parameters.jsonBody="={{ {} }}";
 // Explicit new editorial revision must belong to the same master. The prior
 // revision remains locked until the new exact preview and keyboard are saved.
 replace("Пропустить только текущую карточку","if(x.parentReviewKey){","if(x.parentReviewKey){if(x.preparedFeed===true){let old;try{old=JSON.parse(active[0]?.source_json??'');}catch{}if(!old?.sourceInput?.preparedFeed||old.sourceInput.profileId!==x.profileId||old.sourceInput.id!==x.id||old.revision===x.revision)throw Error('SOCIAL017_PARENT_SCOPE_CHANGED');}");
 iff(names.ready,"={{ $json.preparedFeed === true }}",[200,1900]);
 change("Пропустить только текущую карточку",0,"Renderer — две фирменные картинки",names.ready);
 code(names.split,"const x=$input.first().json;const root='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/social-prepared/';if(x.preparedFeed!==true||!(/^[a-f0-9]{64}$/).test(x.feedSha256??'')||x.feedImage!==root+x.id+'/'+x.feedSha256+'.jpg'||x.templateVersion!=='goirl-prepared-feed-v1'||x.publicationAllowed!==false)throw Error('SOCIAL017_WRONG_ASSET_SCOPE');return [{json:{...x,format:'feed',asset:x.feedImage,verifiedWidth:1200,verifiedHeight:900,link:x.sourceUrl}}];",[400,1900]);
 const privateDownload=clone("Прочитать точные приватные JPEG").parameters;
 privateDownload.url="={{ $json.asset }}";
 node(names.download,"Прочитать точные приватные JPEG",privateDownload,[600,1900]);
 code(names.restore,"const a=$input.all(),p=$('"+names.split+"').all();if(a.length!==1||p.length!==1||a.some(i=>!i.binary?.data))throw Error('SOCIAL017_PAIR_INCOMPLETE');return a.map((r,i)=>({json:p[i].json,binary:{data:r.binary.data},pairedItem:{item:i}}));",[800,1900]);
 wire(names.ready,names.split,"Renderer — две фирменные картинки");wire(names.split,names.download);wire(names.download,names.restore);wire(names.restore,"Проверить пару и сформировать пакет");
 // Use the proven existing identical SHA-256 implementation. Prepared final
 // media never has or needs background binaries; no renderer or resizing.
 replace("Проверить пару и сформировать пакет","const link=kind==='offer'","const prepared=sorted[0].json.preparedFeed===true;const link=prepared?sorted[0].json.sourceUrl:kind==='offer'");
 replace("Проверить пару и сформировать пакет","sorted.every(i=>i.json.templateVersion==='goirl-social-003-no-faux-cta')","sorted.every(i=>i.json.templateVersion===(prepared?'goirl-prepared-feed-v1':'goirl-social-003-no-faux-cta'))&&(!prepared||(input.preparedFeed===true&&link===input.sourceUrl&&hash.feed===input.feedSha256&&sorted.every(i=>i.json.caption===input.caption)))");
 replace("Проверить пару и сформировать пакет","if(generic&&sorted.some(i=>!i.binary?.background))","if(generic&&!prepared&&sorted.some(i=>!i.binary?.background))");
 // Same deterministic private object key per prepared revision: concurrent
 // retries collide on upsert:false before sending a duplicate Telegram preview.
 replace("Проверить пару и сформировать пакет","const reviewKey='s0review-'+$execution.id;","const reviewKey=prepared?'s0review-'+BigInt('0x'+input.revision.slice(-32,-16)).toString():'s0review-'+$execution.id;");
 replace("Проверить пару и сформировать пакет","visualEdit:input.visualEdit??null}:null;","visualEdit:input.visualEdit??null,...(prepared?{preparedFeed:true,masterProfession:input.masterProfession,catalogFingerprint:input.catalogFingerprint,sourceUrl:input.sourceUrl,feedSha256:input.feedSha256,caption:input.caption}: {})}:null;");
 replace("Проверить пару и сформировать пакет","...(generic?{background:i.binary.background}:{})","...(generic&&!prepared?{background:i.binary.background}:{})");
 replace("Сформировать неизменяемые пути приватного preview","if(!r.binary?.background)","if(x.preparedFeed!==true&&!r.binary?.background)");
 replace("Сформировать неизменяемые пути приватного preview","for(const role of ['final','background'])","for(const role of (x.preparedFeed===true?['final']:['final','background']))");
 replace("Приватная загрузка должна быть полной","if(a.length!==4||p.length!==4||","if(a.length!==p.length||![1,4].includes(p.length)||");
 replace("Проверить хеши перед показом","if(a.length!==4||p.length!==4)","if(a.length!==p.length||![1,4].includes(p.length))");
 replace("Проверить хеши перед показом","for(let i=0;i<4;i++)","for(let i=0;i<p.length;i++)");
 // Edits invalidate the exact version, not permission to re-render a supplied
 // final image. The operator supplies a new pair with parentReviewKey.
 replace("Подготовить новую ревизию из комментария","const f=feedback.trim();","if(stored.sourceInput.preparedFeed===true)return [{json:{rebuild:false,reason:'Готовый пост не перерисовывается. Пришлите новый утверждённый JPEG с ключом предыдущего согласования '+original.review_key+'. До этого публикация остановлена.'}}];const f=feedback.trim();");
 replace("Сформировать одобренный неизменяемый пакет","sourceFingerprint:src.sourceInput.sourceFingerprint}:{})};","sourceFingerprint:src.sourceInput.sourceFingerprint}:{}) ,...(src.sourceInput?.preparedFeed===true?{preparedFeed:true,masterProfession:src.sourceInput.masterProfession,catalogFingerprint:src.sourceInput.catalogFingerprint}:{})};");
 // Recheck owner/rights/catalog and source hashes AGAIN before public upload.
 iff(names.approveMode,"={{ $json.manifest.preparedFeed === true }}",[1000,2200]);
 change("Сформировать одобренный неизменяемый пакет",0,"Скачать согласованные приватные JPEG",names.approveMode);
 code(names.approvalInput,"const a=$input.all(),row=$('Найти единственную версию для решения').first().json,src=JSON.parse(row.source_json);if(a.length!==1||a.some(i=>i.json.manifest.preparedFeed!==true)||src.sourceInput?.preparedFeed!==true)throw Error('SOCIAL017_BAD_APPROVAL');const m=a[0].json.manifest;return [{json:{request:{campaignId:row.event_id,profileId:src.sourceInput.profileId,sourceFingerprint:m.sourceFingerprint,caption:m.caption,feedSha256:m.feedSha256}}}];",[1200,2200]);
 head(names.approveHead,[1400,2200]);code(names.approveHeadCheck,headerCode,[1600,2200]);
 post(names.approvePost,names.approvalInput,[1800,2200]);
 code(names.approveResponse,"const r=$input.first().json,x=r.body,p=$('Сформировать одобренный неизменяемый пакет').all(),m=p[0]?.json.manifest;if(r.statusCode!==200||p.length!==1||!m||x?.preparedFeed!==true||x.id!==p[0].json.eventId||x.revision!==p[0].json.revision||x.catalogFingerprint!==m.catalogFingerprint||x.masterProfession!==m.masterProfession||x.sourceFingerprint!==m.sourceFingerprint||x.caption!==m.caption||x.feedSha256!==m.feedSha256||Date.parse(x.sourceUpdatedAt)!==Date.parse(m.sourceUpdatedAt)||Date.parse(x.expiresAt)!==Date.parse(p[0].json.expiresAt))throw Error('SOCIAL017_APPROVAL_CHANGED');return p.map(i=>({json:i.json}));",[2000,2200]);
 // IF in n8n runs on each item; branch receives both items in a single run.
 wire(names.approveMode,names.approvalInput,"Скачать согласованные приватные JPEG");
 wire(names.approvalInput,names.approveHead);wire(names.approveHead,names.approveHeadCheck);wire(names.approveHeadCheck,names.approvePost);wire(names.approvePost,names.approveResponse);wire(names.approveResponse,"Скачать согласованные приватные JPEG");
 // FEED ONLY: one JPEG, one private preview, one immutable publication copy.
 replace("Проверить пару и сформировать пакет","const a=$input.all();if(a.length!==2)throw Error('NEED_TWO_FORMATS');const formats=new Set(a.map(i=>i.json.format));if(!formats.has('feed')||!formats.has('story'))throw Error('FORMAT_MISMATCH');const sorted=[a.find(i=>i.json.format==='feed'),a.find(i=>i.json.format==='story')];","const a=$input.all(),single=a[0]?.json?.preparedFeed===true;if(a.length!==(single?1:2))throw Error('NEED_EXPECTED_FORMATS');const formats=new Set(a.map(i=>i.json.format));if(!formats.has('feed')||(!single&&!formats.has('story'))||a.some(i=>(i.json.preparedFeed===true)!==single))throw Error('FORMAT_MISMATCH');const sorted=single?[a[0]]:[a.find(i=>i.json.format==='feed'),a.find(i=>i.json.format==='story')];");
 replace("Проверить пару и сформировать пакет","const hash={};","const hash=single?{story:''}:{};");
 replace("Сформировать неизменяемые пути приватного preview","if(a.length!==2)throw Error('TWO_FORMATS_REQUIRED');","if(a.length!==(a[0]?.json?.preparedFeed===true?1:2))throw Error('EXPECTED_FORMATS_REQUIRED');");
 replace("Проверить хеши перед показом","if(out.length!==2)","if(out.length!==(p[0]?.json?.preparedFeed===true?1:2))");
 replace("Подтвердить обе доставки","const a=$input.all();if(a.length!==2)throw Error('PREVIEW_SEND_INCOMPLETE');","const a=$input.all(),expected=$('Проверить пару и сформировать пакет').first().json;if(a.length!==(expected.preparedFeed===true?1:2))throw Error('PREVIEW_SEND_INCOMPLETE');");
 replace("Подтвердить обе доставки","legacyPilot:p.legacyPilot,","legacyPilot:p.legacyPilot,preparedFeed:p.preparedFeed===true,");
 replace("Решение только для ожидающей точной версии","const r=rows[0];if(r.status","const r=rows[0];let prep=false;try{prep=JSON.parse(r.source_json).sourceInput?.preparedFeed===true}catch{};if(r.status");
 replace("Решение только для ожидающей точной версии","!(/^[a-f0-9]{64}$/).test(r.story_sha256??'')","(prep?(r.story_sha256??'')!=='':!(/^[a-f0-9]{64}$/).test(r.story_sha256??''))");
 replace("Сформировать одобренный неизменяемый пакет","return ['feed','story'].map(format=>","return (src.sourceInput?.preparedFeed===true?['feed']:['feed','story']).map(format=>");
 for(const n of ["Хеши повторно до публичной загрузки","Проверить обе публикационные копии"]){
  const a=lookup(n);a.parameters.jsCode=a.parameters.jsCode.replace("if(a.length!==2||p.length!==2)","if(a.length!==p.length||p.length!==(p[0]?.json?.manifest?.preparedFeed===true?1:2))").replace("for(let i=0;i<2;i++)","for(let i=0;i<p.length;i++)");
 }
 // The public upload receipt restoration is count-aware, including collision recovery.
 for(const n of ["Привязать сообщение для правки","Связать комментарий с версией","Привязать повторный запрос","Запомнить новый запрос после ошибки"]){
  replace(n,"a.previewIds.length!==2","a.previewIds.length!==(source.sourceInput?.preparedFeed===true?1:2)");
 }
 replace("Собрать точные сообщения всей цепочки","!(/^[a-f0-9]{64}$/).test(cur.story_sha256??'')","(!(/^social-003-prepared-[a-f0-9]{32}$/).test(cur.revision??'')&&!(/^[a-f0-9]{64}$/).test(cur.story_sha256??''))");
 replace("Собрать точные сообщения всей цепочки","a.previewIds.length!==2","a.previewIds.length!==(src.sourceInput?.preparedFeed===true?1:2)");
 replace("Вывести только терминальный результат","text='✅ Обе ленты опубликованы и проверены. Stories пропущены, потому что они пережили бы окончание события.';","text=/^social-003-prepared-[a-f0-9]{32}$/.test(row.revision)?'✅ Facebook + Instagram: оба поста (2/2) опубликованы и проверены. Stories не отправлялись по решению владельца.':'✅ Обе ленты опубликованы и проверены. Stories пропущены, потому что они пережили бы окончание события.';");
 const notice=lookup("Прикрепить кнопки после сохранения версии");
 notice.parameters.text=notice.parameters.text.replace("Проверь обе картинки. Выбери","Проверь "+ "'+($('Подтвердить обе доставки').first().json.preparedFeed?'одну карточку (только два поста, без Stories).':'обе картинки.')+' " +"Выбери");
 replace("Подтвердить четыре записи очереди без ложной публикации","return [{json:{eventId:packet.eventId","if(packet.manifest.preparedFeed===true&&rows.some(r=>r.placement.endsWith('_story')&&r.status!=='cancelled'))throw Error('SOCIAL017_STORY_NOT_DISABLED');return [{json:{eventId:packet.eventId");
 replace("Подтвердить четыре записи очереди без ложной публикации","queued:4,published:","queued:packet.manifest.preparedFeed===true?2:4,published:");
 replace("Вывести только терминальный результат","text='⚠️ Meta требует проверки. Подтверждено '+pub+'/4, повторных POST не делаю.';","text='⚠️ Meta требует проверки. Подтверждено '+pub+(/^social-003-prepared-[a-f0-9]{32}$/.test(row.revision)?'/2':'/4')+', повторных POST не делаю.';");
 notice.parameters.text=notice.parameters.text.replace("; Stories максимум 24 часа, не позже окончания события. Если до окончания меньше 24 часов, Stories не отправляются.","'+($('Подтвердить обе доставки').first().json.preparedFeed?'; Stories отключены.':'; Stories максимум 24 часа, не позже окончания события. Если до окончания меньше 24 часов, Stories не отправляются.')+'");
 const enqueue=lookup("Поставить точную версию в существующий Meta Relay");
 const old="$json.manifest.sourceKind==='master'?'int009_enqueue_social_008_master'";
 if(!enqueue.parameters.url.includes(old))throw Error("SOCIAL017_ENQUEUE_DRIFT");
 enqueue.parameters.url=enqueue.parameters.url.replace(old,"$json.manifest.sourceKind==='master'?($json.manifest.preparedFeed===true?'int009_enqueue_social_017_prepared_master':'int009_enqueue_social_008_master')");
 return g;
}
module.exports={patchWorkflow,names};
if(require.main===module){
 const fs=require("node:fs");const g=patchWorkflow(JSON.parse(fs.readFileSync(process.argv[2],"utf8")));
 fs.writeFileSync(process.argv[3],JSON.stringify(g,null,2));
 console.log("SOCIAL017 draft:",g.nodes.length,"nodes; no live writes");
}
