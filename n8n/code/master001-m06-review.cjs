'use strict';
// Read-only review of verified Webflow receipts; never create a cabinet or copy CRM records.
const {normalizeMasterProfile}=require('../../api/_shared/master-intake-canonical.cjs');
const REQUEST=/^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/;
const SELECTOR_VERSION='12585b78-9919-43f0-b483-8470c52c2259';
function verifiedGroups(rows) {
  const pattern=/^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/;
  const groups=new Map();
  for(const row of rows) {
    if(!row||!pattern.test(row.request_id||''))continue;
    const group=groups.get(row.request_id)||[];
    group.push(row);groups.set(row.request_id,group);
  }
  const result=[];
  for(const [requestId,group] of groups) {
    if(group.some(row=>typeof row.zoho_lead_id!=='string'))continue;
    const ids=new Set(group.map(row=>row.zoho_lead_id));
    if(ids.size!==1||!/^\d{10,24}$/.test([...ids][0])||group.length>=20||
      group.some(row=>!/^NOTIFY_(PENDING|SENDING|SENT:[0-9]+|UNCERTAIN|SUPPRESSED)$/.test(row.technical_status||'')))continue;
    if(!group.some(row=>row.technical_status!=='NOTIFY_SUPPRESSED'))continue;
    const checkedAt=group.map(row=>row.checked_at).filter(value=>typeof value==='string'&&Number.isFinite(Date.parse(value))).sort().at(-1)||'';
    result.push({requestId,zohoLeadId:[...ids][0],checkedAt,status:'verified'});
  }
  return result;
}
function mapVerifiedLead(response,receipt,normalize,expectedEmail) {
  const invalid=()=>({httpStatus:502,body:{error:'crm_review_unverified'}});
  if(!receipt||response?.statusCode!==200||!Array.isArray(response.body?.data)||response.body.data.length!==1)return invalid();
  const lead=response.body.data[0];
  if(lead?.id!==receipt.zohoLeadId||lead.External_Request_ID!==receipt.requestId||lead.Company!=='GO IRL Beauty'||
      !['hairdresser','barber','nails','massage','other'].includes(lead.Designation)||
      typeof lead.City!=='string'||lead.City.trim().length<2||lead.City.length>100||
      typeof lead.Description!=='string'||lead.Description.length>16000)return invalid();
  let details;try{details=JSON.parse(lead.Description);}catch{return invalid();}
  if(!details||typeof details!=='object'||Array.isArray(details)||details.consent_recorded!==true||
     !['ru','uk','cs','en','pl','sk'].includes(details.language)||
     typeof details.policy_version!=='string'||!/^\d+\.\d+$/.test(details.policy_version)||
     (lead.Designation==='other'&&(typeof details.other_profession!=='string'||details.other_profession.trim().length<2||details.other_profession.length>100)))return invalid();
  const normalized=normalize({...details,phone:lead.Phone||''});
  if(!normalized)return invalid();
  // Only transient profile review fields. Applicant identity, email, phone and messenger contacts stay in Zoho.
  const {profile_details,services,availability,booking_mode}=normalized;
  const candidateMatch=expectedEmail===undefined?{}:{candidateMatch:typeof expectedEmail==='string'&&typeof lead.Email==='string'&&expectedEmail.trim().toLowerCase()===lead.Email.trim().toLowerCase()&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(expectedEmail.trim())};
  return {httpStatus:200,body:{contract:'master001-crm-review-v1',...candidateMatch,review:{requestId:receipt.requestId,zohoLeadId:receipt.zohoLeadId,checkedAt:receipt.checkedAt,status:receipt.status,profession:lead.Designation,otherProfession:lead.Designation==='other'?details.other_profession.trim():'',city:lead.City.trim(),language:details.language,policyVersion:details.policy_version,profile:profile_details,services,availability,bookingMode:booking_mode}}};
}
const link=(source,target,sourceIndex=0)=>({type:'addConnection',source,target,sourceIndex});
const remove=(source,target)=>({type:'removeConnection',source,target});
const add=(name,type,typeVersion,parameters,position)=>({type:'addNode',node:{name,type,typeVersion,parameters,position}});
const code=(name,jsCode,position)=>add(name,'n8n-nodes-base.code',2,{mode:'runOnceForAllItems',language:'javaScript',jsCode},position);
const condition=(name,left,right,position)=>add(name,'n8n-nodes-base.if',2.3,{conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict',version:2},conditions:[{leftValue:left,rightValue:right,operator:{type:'string',operation:'equals'}}],combinator:'and'},options:{}},position);
const table={resource:'row',operation:'get',dataTableId:{__rl:true,mode:'id',value:'QviOQZ4QVzUKd9iE'},matchType:'allConditions'};
const bodyMode="={{ $('Master Requests Webhook').first().json.body?.mode || '' }}";
const listCode="const groups="+verifiedGroups.toString()+";\nconst requests=groups($input.all().map(i=>i.json)).sort((a,b)=>b.checkedAt.localeCompare(a.checkedAt)).slice(0,100).map(({requestId,checkedAt,status})=>({requestId,checkedAt,status}));\nreturn [{json:{httpStatus:200,body:{contract:'master001-crm-review-v1',requests}}}];";
const exactCode="const groups="+verifiedGroups.toString()+";\nconst id=$('M06 Validate request ID').first().json.requestId;\nconst matches=groups($input.all().map(i=>i.json)).filter(r=>r.requestId===id);\nreturn [{json:matches.length===1?{...matches[0],found:'yes'}:{found:'no',httpStatus:404,body:{error:'crm_review_not_found'}}}];";
const validateCode="const requestId=$('Master Requests Webhook').first().json.body?.requestId;\nif(typeof requestId!=='string'||!"+REQUEST.toString()+".test(requestId))throw Error('INVALID_REQUEST_ID');\nreturn [{json:{requestId}}];";
const reviewCode="const normalize="+normalizeMasterProfile.toString()+";\nconst map="+mapVerifiedLead.toString()+";\nreturn [{json:map($input.first().json,$('M06 Resolve unique receipt').first().json,normalize,$('Master Requests Webhook').first().json?.body?.candidateEmail)}];";
function buildSelectorOperations(workflow) {
  if(workflow?.id!=='9HaP8c7n6hcKJUIP'||workflow.versionId!==SELECTOR_VERSION||workflow.activeVersionId!==SELECTOR_VERSION||!workflow.active||
     workflow.nodes?.length!==8||workflow.connections?.['Require Superadmin']?.main?.[0]?.[0]?.node!=='Read Beauty Master Requests')throw Error('SELECTOR_VERSION_DRIFT');
  return [
    remove('Require Superadmin','Read Beauty Master Requests'),
    condition('M06 List requested?',bodyMode,'owner_crm_list',[30,-280]),
    condition('M06 Detail requested?',bodyMode,'owner_crm_read',[280,-110]),
    add('M06 Recent technical receipts','n8n-nodes-base.dataTable',1.1,{...table,returnAll:false,limit:100,orderBy:true,orderByColumn:'id',orderByDirection:'DESC'},[280,-380]),
    code('M06 List verified IDs',listCode,[530,-380]),
    code('M06 Validate request ID',validateCode,[520,-120]),
    add('M06 Find exact receipt','n8n-nodes-base.dataTable',1.1,{...table,filters:{conditions:[{keyName:'request_id',condition:'eq',keyValue:'={{ $json.requestId }}'}]},returnAll:false,limit:20},[760,-120]),
    code('M06 Resolve unique receipt',exactCode,[1000,-120]),
    condition('M06 Receipt matched?','={{ $json.found }}','yes',[1240,-120]),
    add('M06 Read Zoho Lead only','n8n-nodes-base.httpRequest',4.2,{method:'GET',url:"={{ 'https://www.zohoapis.eu/crm/v2/Leads/'+$json.zohoLeadId }}",authentication:'predefinedCredentialType',nodeCredentialType:'zohoOAuth2Api',sendQuery:true,specifyQuery:'keypair',queryParameters:{parameters:[{name:'fields',value:"={{ 'id,External_Request_ID,Company,Designation,City,Phone,Description'+(typeof $('Master Requests Webhook').first().json.body?.candidateEmail==='string'?',Email':'') }}"}]},options:{response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}},timeout:12000}},[1480,-220]),
    code('M06 Map review without contact data',reviewCode,[1720,-220]),
    add('M06 Respond private review','n8n-nodes-base.respondToWebhook',1.5,{respondWith:'json',responseBody:'={{ $json.body }}',options:{responseCode:'={{ $json.httpStatus }}',responseHeaders:{entries:[{name:'Cache-Control',value:'private, no-store'},{name:'X-Content-Type-Options',value:'nosniff'}]}}},[1970,-100]),
    {type:'setNodeSettings',nodeName:'M06 Recent technical receipts',settings:{alwaysOutputData:true,onError:'continueErrorOutput'}},
    {type:'setNodeSettings',nodeName:'M06 Find exact receipt',settings:{alwaysOutputData:true,onError:'continueErrorOutput'}},
    {type:'setNodeSettings',nodeName:'M06 Read Zoho Lead only',settings:{onError:'continueErrorOutput'}},
    link('Require Superadmin','M06 List requested?'),link('M06 List requested?','M06 Recent technical receipts'),link('M06 List requested?','M06 Detail requested?',1),link('M06 Detail requested?','M06 Validate request ID'),link('M06 Detail requested?','Read Beauty Master Requests',1),
    link('M06 Recent technical receipts','M06 List verified IDs'),link('M06 List verified IDs','M06 Respond private review'),link('M06 Validate request ID','M06 Find exact receipt'),link('M06 Find exact receipt','M06 Resolve unique receipt'),link('M06 Resolve unique receipt','M06 Receipt matched?'),link('M06 Receipt matched?','M06 Read Zoho Lead only'),link('M06 Receipt matched?','M06 Respond private review',1),link('M06 Read Zoho Lead only','M06 Map review without contact data'),link('M06 Map review without contact data','M06 Respond private review'),
    ...['M06 Recent technical receipts','M06 Find exact receipt','M06 Read Zoho Lead only'].map(n=>link(n,'Respond Upstream Failure',1)),
    {type:'setWorkflowSettings',settings:{saveManualExecutions:false,saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveExecutionProgress:false}},
  ];
}
function buildM07SelectorOperations(workflow){
  if(workflow?.id!=='9HaP8c7n6hcKJUIP'||!workflow.active||workflow.versionId!=='d4412270-6c6b-4c4a-b63c-8a853848a082'||workflow.activeVersionId!==workflow.versionId||workflow.nodes?.length!==19)throw Error('M07_SELECTOR_VERSION_DRIFT');
  const read=workflow.nodes.find(n=>n.name==='M06 Read Zoho Lead only'),map=workflow.nodes.find(n=>n.name==='M06 Map review without contact data');
  if(!read||!map||read.parameters.method!=='GET'||!map.parameters.jsCode.includes('review:{requestId:receipt.requestId'))throw Error('M07_SELECTOR_CONTRACT_DRIFT');
  return [{type:'updateNodeParameters',nodeName:read.name,parameters:{queryParameters:{parameters:[{name:'fields',value:"={{ 'id,External_Request_ID,Company,Designation,City,Phone,Description'+(typeof $('Master Requests Webhook').first().json.body?.candidateEmail==='string'?',Email':'') }}"}]}}},
    {type:'updateNodeParameters',nodeName:map.name,parameters:{jsCode:reviewCode}}];
}
function lifecycleLinkOperation(workflow,verifiedRestoredVersion){
  if(workflow?.id!=='0YxPaDfo1xhWP7vd'||!workflow.active||
     (workflow.versionId!==workflow.activeVersionId&&workflow.versionId!==verifiedRestoredVersion))throw Error('LIFECYCLE_DRAFT_REQUIRES_RECONCILIATION');
  if(verifiedRestoredVersion&&workflow.versionId===verifiedRestoredVersion){
    const schedule=workflow.nodes?.find(n=>n.name==='M04 — notification dispatch every 5 min');
    if(schedule?.disabled||schedule?.parameters?.rule?.interval?.[0]?.minutesInterval!==5)throw Error('LIFECYCLE_SCHEDULE_DRIFT');
    const claim=workflow.nodes?.find(n=>n.name==='Claim canonical pending notification');
    if(!claim?.parameters?.filters?.conditions?.some(c=>c.keyName==='id'&&c.condition==='eq'))throw Error('LIFECYCLE_CLAIM_DRIFT');
  }
  const node=workflow.nodes?.find(n=>n.name==='Telegram — new verified master application');
  if(node?.parameters?.inlineKeyboard?.rows?.[0]?.row?.buttons?.[0]?.additionalFields?.url!=='https://t.me/GOirl_bot?startapp=m1-admin')throw Error('LIFECYCLE_LINK_DRIFT');
  const inlineKeyboard=JSON.parse(JSON.stringify(node.parameters.inlineKeyboard));
  inlineKeyboard.rows[0].row.buttons[0].additionalFields.url="={{ 'https://t.me/GOirl_bot?startapp=m1-review-'+$json.request_id }}";
  return {type:'updateNodeParameters',nodeName:node.name,parameters:{inlineKeyboard}};
}
module.exports={verifiedGroups,mapVerifiedLead,buildSelectorOperations,buildM07SelectorOperations,lifecycleLinkOperation,listCode,exactCode,validateCode,reviewCode};
