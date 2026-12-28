/* Pure graph patch for exact active SOCIAL000. Do not apply without a separate
 * cutover approval. The existing legacy four-placement pipeline is preserved.
 * Both producers use the same atomic SQL row lock; no additional webhook.
 */
const ID='ZPqiy2KJh1xRlkd7',VERSION='92ced050-636f-4f73-b535-588c9ec98b6b';
const PACK='Проверить пару и сформировать пакет',NEXT='Новая версия — приватное хранение?',SAVE='Сформировать закрытую запись предпросмотра',DONE='Сохранить факт очистки личной переписки',SCAN='Найти завершённые карточки с очисткой',SLOT='Проверить единственный слот согласования',QUEUE='Нет открытого решения — можно искать следующую';
const C='Shared gate — legacy claim input',H='Shared gate — legacy HEAD',R='Shared gate — legacy claim',G='Shared gate — restore exact package',D='Shared gate — cleanup release input',DH='Shared gate — release HEAD',DR='Shared gate — legacy release',DG='Shared gate — release readback',DS='Shared gate — save release receipt';
const stages=[C,H,R,G,D,DH,DR,DG,DS];
const CLAIM=`const a=$input.all(),p=a[0]?.json;if(a.length!==2||!p||p.preparedFeed===true||p.legacyPilot===true||!['activity','event','offer','afisha','movie'].includes(p.sourceInput?.kind)||!(/^[a-f0-9-]{36}$/).test(p.id??'')||!/^social-003-[a-z0-9-]{8,48}$/.test(p.revision??'')||p.revision.startsWith('social-003-prepared-')||!/^s0review-\\d{1,20}$/.test(p.reviewKey??'')||a.some(i=>i.json.id!==p.id||i.json.revision!==p.revision||i.json.reviewKey!==p.reviewKey||!i.binary?.data))return [];return [{json:{action:'claim',eventId:p.id,revision:p.revision,reviewKey:p.reviewKey,parentReviewKey:p.parentReviewKey??null,kind:p.sourceInput.kind}}];`;
const RESTORE=`const x=$input.first().json,p=$('${C}').first().json,b=x.body;if(x.statusCode!==200||b?.claimed!==true||b.eventId!==p.eventId||b.revision!==p.revision||b.reviewKey!==p.reviewKey)return [];const a=$('${PACK}').all();if(a.length!==2||a.some(i=>i.json.id!==p.eventId||i.json.revision!==p.revision||i.json.reviewKey!==p.reviewKey||!i.binary?.data))throw Error('SHARED_RESTORE_SCOPE');return a.map(i=>({json:i.json,binary:i.binary,pairedItem:{item:0}}));`;
const RELEASE=`const a=$input.all().map(i=>i.json),c=[];for(const r of a){if(r.status!=='published_verified'||!r.review_key||!/^social-003-[a-z0-9-]{8,48}$/.test(r.revision??'')||r.revision.startsWith('social-003-prepared-'))continue;let s,receipts;try{s=JSON.parse(r.source_json);receipts=JSON.parse(r.receipt_json)}catch{continue;}if(s.sharedGate!==true||s.sharedGateReleased===true||s.id!==r.event_id||s.revision!==r.revision||s.cleanup?.state!=='done'||!Array.isArray(receipts)||receipts.length!==4||!['facebook_feed','instagram_feed','facebook_story','instagram_story'].every(p=>receipts.filter(t=>t.placement===p&&t.status==='published'&&/^\\d{5,30}(?:_\\d{5,30})?$/.test(t.provider_id??'')).length===1))continue;c.push(r);}if(!c.length||c.some(r=>!Number.isSafeInteger(Number(r.id))||Number(r.id)<1)||new Set(c.map(r=>r.review_key)).size!==c.length)return [];c.sort((a,b)=>Number(a.id)-Number(b.id));const r=c[0];return [{json:{row:r,action:'release',eventId:r.event_id,revision:r.revision,reviewKey:r.review_key,cleanupDone:true}}];`;
const RELEASE_ACK=`const q=$input.first().json,p=$('${D}').first().json,b=q.body,r=p.row;if(q.statusCode!==200||b?.released!==true||b.eventId!==p.eventId||b.revision!==p.revision||b.reviewKey!==p.reviewKey)return [];const s=JSON.parse(r.source_json);s.sharedGateReleased=true;return [{json:{id:r.id,event_id:r.event_id,revision:r.revision,review_key:r.review_key,status:r.status,prior_source_json:r.source_json,source_json:JSON.stringify(s)}}];`;
const edge=node=>({node,type:'main',index:0});
function buildLegacyGatePatch(w,workerCredential){
 if(w?.id!==ID||w.activeVersionId!==VERSION||w.active!==true)throw Error('legacy active version drift');
 if(!workerCredential?.id||!workerCredential?.name)throw Error('exact worker credential required');
 const g=structuredClone(w.activeVersion),find=n=>g.nodes.find(x=>x.name===n);
 if(g.nodes.length!==149||stages.some(n=>find(n))||g.connections[PACK]?.main?.[0]?.[0]?.node!==NEXT||g.connections[SCAN]?.main?.[0]?.[0]?.node!=='Восстановить только ожидающую очистку'||find(SLOT)?.id!=='aa80c050-13fb-4fce-aaf6-1750bce39fc0'||find(DONE)?.id!=='3aeb0c26-84ac-4ff9-8875-b26d2190df81')throw Error('legacy graph drift');
 const mk=(name,k,type,version,parameters,credentials)=>({name,id:'01810000-0000-4000-8000-'+String(k).padStart(12,'0'),type,typeVersion:version,parameters,position:[220*k,1100],...(credentials?{credentials}:{})});
 const cd=s=>({mode:'runOnceForAllItems',language:'javaScript',jsCode:s});
 const creds={httpHeaderAuth:{id:workerCredential.id,name:workerCredential.name}};
 const opts={redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}},timeout:8000};
 const url='https://go-irl.fun/api/reminders/run?mode=meta-social-legacy-shared-slot';
 const head={method:'HEAD',url,authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',options:{...opts,response:{response:{fullResponse:true,neverError:true,responseFormat:'text'}}}};
 const post=(ref,body)=>({method:'POST',url:`={{ (()=>{if($json.statusCode!==204||String($json.headers?.['x-go-irl-shared-gate-version'])!=='1')throw Error('SHARED_GATE_NOT_READY');return '${url}'})() }}`,authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',sendBody:true,specifyBody:'json',jsonBody:body,options:opts});
 const schema=structuredClone(find(DONE).parameters);
 g.nodes.push(mk(C,1,'n8n-nodes-base.code',2,cd(CLAIM)),mk(H,2,'n8n-nodes-base.httpRequest',4.2,head,creds),mk(R,3,'n8n-nodes-base.httpRequest',4.2,post(C,`={{ $('${C}').first().json }}`),creds),mk(G,4,'n8n-nodes-base.code',2,cd(RESTORE)),mk(D,5,'n8n-nodes-base.code',2,cd(RELEASE)),mk(DH,6,'n8n-nodes-base.httpRequest',4.2,head,creds),mk(DR,7,'n8n-nodes-base.httpRequest',4.2,post(D,`={{ (()=>{const p=$('${D}').first().json;return {action:p.action,eventId:p.eventId,revision:p.revision,reviewKey:p.reviewKey,cleanupDone:p.cleanupDone}})() }}`),creds),mk(DG,8,'n8n-nodes-base.code',2,cd(RELEASE_ACK)),mk(DS,9,'n8n-nodes-base.dataTable',find(DONE).typeVersion,schema));
 g.connections[PACK].main[0]=[edge(C)];
 for(const [a,b] of [[C,H],[H,R],[R,G],[G,NEXT],[D,DH],[DH,DR],[DR,DG],[DG,DS]])g.connections[a]={main:[[edge(b)]]};
 g.connections[SCAN].main[0].push(edge(D));g.connections[DONE]={main:[[edge(D)]]};
 const s=find(SAVE).parameters;if(!s.jsCode.includes('sourceInput:a.sourceInput,parentReviewKey:'))throw Error('review row shape drift');
 s.jsCode=s.jsCode.replace('sourceInput:a.sourceInput,parentReviewKey:','sourceInput:a.sourceInput,sharedGate:true,parentReviewKey:');
 const f=find(SLOT).parameters.filters.conditions;for(const keyValue of ['c18_awaiting','c18_revision','c18_approved','c18_attention','c18_published','c18_expired'])f.push({keyName:'status',condition:'eq',keyValue});
 const q=find(QUEUE).parameters;if(!q.jsCode.includes("const active=new Set(["))throw Error('queue guard drift');q.jsCode=q.jsCode.replace("const active=new Set([","const active=new Set(['c18_awaiting','c18_revision','c18_approved','c18_attention','c18_published','c18_expired',");
 return g;
}
module.exports={ID,VERSION,PACK,NEXT,SAVE,DONE,SCAN,SLOT,QUEUE,C,H,R,G,D,DH,DR,DG,DS,CLAIM,RESTORE,RELEASE,RELEASE_ACK,buildLegacyGatePatch};
