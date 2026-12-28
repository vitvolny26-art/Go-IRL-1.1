/* A pure graph patch for the observed Telegram parent, not an installer.
 * Apply only after legacy drain, explicit production approval and verification
 * that the exact original workflow version is still active. No second webhook.
 */
const PARENT='nPRD3Nqun76z1uMN',VERSION='bde02b50-18fd-412e-b0c9-44991be571d6',CHILD='QB8oxmHXPFrBcGLi';
const OLD_GATE='SOCIAL000 • владелец и только наши кнопки или ответы', OLD_CALL='Выполнить SOCIAL000 без второго webhook';
const PREFIX='SOCIAL018 — отдельный callback?',CHECK='SOCIAL018 — строгий владелец',HEAD='SOCIAL018 — capability HEAD',GUARD='SOCIAL018 — точный вход после HEAD',CALL='SOCIAL018 — вызов компактного workflow';
const VALIDATOR=`const a=$input.all();if(a.length!==1)return [];const q=a[0].json.callback_query,m=q?.message;if(!q||typeof q.id!=='string'||!/^s18:[pe]:s0review-\\d{1,20}$/.test(q.data??'')||String(q.from?.id)!=='509799028'||q.from?.is_bot!==false||m?.chat?.type!=='private'||String(m.chat.id)!=='509799028'||m.from?.username!=='go_irl_master_bot'||m.from?.is_bot!==true||!Number.isSafeInteger(m.message_id))return [];return a;`;
const CAPABILITY=`const a=$input.all(),s=$('${CHECK}').all();if(a.length!==1||s.length!==1||a[0].json.statusCode!==204||String(a[0].json.headers?.['x-go-irl-compact-feed-version'])!=='2')return [];return s;`;
const edge=node=>({node,type:'main',index:0});
function buildParentPatch(workflow,workerCredential){
 if(workflow?.id!==PARENT||workflow.activeVersionId!==VERSION||workflow.active!==true)throw Error('parent active version drift');
 if(!workerCredential?.id||!workerCredential?.name)throw Error('exact worker credential reference required');
 const g=structuredClone(workflow.activeVersion);
 if(g.nodes.length!==16||g.nodes.some(n=>[PREFIX,CHECK,HEAD,GUARD,CALL].includes(n.name)))throw Error('unexpected parent shape');
 const t=g.nodes.find(n=>n.name==='Telegram Trigger'),old=g.nodes.find(n=>n.name===OLD_GATE),call=g.nodes.find(n=>n.name===OLD_CALL);
 if(t?.id!=='e86cef88-78db-4587-90c3-996309478a6d'||old?.id!=='f586d66e-1c48-418d-9f2b-dd692d8d1bb2'||call?.id!=='c092becd-bc24-42c4-9601-bd6aecda1fa0'||call.parameters?.workflowId?.value!=='ZPqiy2KJh1xRlkd7'||g.connections[t.name]?.main?.[0]?.[0]?.node!==OLD_GATE||g.connections[OLD_GATE]?.main?.[0]?.[0]?.node!==OLD_CALL)throw Error('parent route drift');
 const mk=(name,id,type,typeVersion,parameters,position,credentials)=>({name,id,type,typeVersion,parameters,position,...(credentials?{credentials}:{})});
 const ifParams=structuredClone(old.parameters);ifParams.conditions.conditions[0].leftValue="={{ typeof $json.callback_query?.data === 'string' && $json.callback_query.data.startsWith('s18:') }}";
 const code=s=>({mode:'runOnceForAllItems',language:'javaScript',jsCode:s});
 const cp=structuredClone(call.parameters);cp.workflowId.value=CHILD;
 g.nodes.push(
  mk(PREFIX,'01800000-0000-4000-8000-000000000001',old.type,old.typeVersion,ifParams,[0,-300]),
  mk(CHECK,'01800000-0000-4000-8000-000000000002','n8n-nodes-base.code',2,code(VALIDATOR),[220,-300]),
  mk(HEAD,'01800000-0000-4000-8000-000000000003','n8n-nodes-base.httpRequest',4.2,{method:'HEAD',url:'https://go-irl.fun/api/reminders/run?mode=meta-master-prepared-advance',authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',options:{redirect:{redirect:{followRedirects:false}},response:{response:{fullResponse:true,neverError:true,responseFormat:'text'}},timeout:8000}},[440,-300],{httpHeaderAuth:{id:workerCredential.id,name:workerCredential.name}}),
  mk(GUARD,'01800000-0000-4000-8000-000000000004','n8n-nodes-base.code',2,code(CAPABILITY),[660,-300]),
  mk(CALL,'01800000-0000-4000-8000-000000000005',call.type,call.typeVersion,cp,[880,-300])
 );
 g.connections[t.name]={main:[[edge(PREFIX)]]};g.connections[PREFIX]={main:[[edge(CHECK)],[edge(OLD_GATE)]]};
 for(const [a,b] of [[CHECK,HEAD],[HEAD,GUARD],[GUARD,CALL]])g.connections[a]={main:[[edge(b)]]};
 // During the compact-only pilot, stale s0 actions must stop. The existing
 // ordinary-message output remains unchanged, and the original call node is
 // retained in the backup for rollback but is disconnected for the pilot.
 g.connections[OLD_GATE].main[0]=[];
 return g;
}
module.exports={buildParentPatch,VALIDATOR,CAPABILITY,PARENT,VERSION,CHILD,OLD_GATE,OLD_CALL,PREFIX,CHECK,HEAD,GUARD,CALL};
