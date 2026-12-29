'use strict';
// Patch operations for existing lead-form-handler NHGQChuqhjGZD0ND only.
// Deliberately never applies/publishes itself. Credentials must be bound in n8n, not source.
const {normalizeMasterProfile}=require('../../api/_shared/master-intake-canonical.cjs');
const VERSION='4175a2af-d840-405f-ac5b-95f5c3614606';
const NORMALIZE=`const normalizeMasterProfile=${normalizeMasterProfile.toString()};
const x=$input.first().json.body;
const keys=new Set(['request_id','profession','other_profession','name','email','phone','city','services','contact_channels','public_email','profile_details','availability','booking_mode','language','consent_recorded','policy_version']);
const clean=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max?v.trim():null;
if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!keys.has(k))||!/^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/.test(x.request_id||'')||!['hairdresser','barber','nails','massage','other'].includes(x.profession)||!['cs','en','uk','ru','pl','sk'].includes(x.language)||x.consent_recorded!==true||!clean(x.policy_version,1,100))throw Error('INVALID_INTAKE');
const name=clean(x.name,2,150),email=clean(x.email,3,254)?.toLowerCase(),city=clean(x.city,2,100),other=x.profession==='other'?clean(x.other_profession,2,100):x.other_profession===''?'':null,profile=normalizeMasterProfile(x);
if(!name||!email||!email.includes('@')||!city||!profile||other===null)throw Error('INVALID_INTAKE');
const lead={External_Request_ID:x.request_id,Last_Name:name,Company:'GO IRL Beauty',Designation:x.profession,Email:email,Phone:profile.phone,City:city,Description:JSON.stringify({language:x.language,other_profession:other,profile_details:profile.profile_details,services:profile.services,contact_channels:profile.contact_channels,public_email:profile.public_email,availability:profile.availability,booking_mode:profile.booking_mode,consent_recorded:true,policy_version:x.policy_version})};
return [{json:{request_id:x.request_id,lead}}];`;
const CLASSIFY=`const expected=$('Normalize lead').first().json.request_id;
const result=$input.first().json.body;
const row=result?.data?.[0];
if(!row||result.data.length!==1)throw Error('CRM_UNAVAILABLE');
let id,duplicate;
if(row.code==='SUCCESS'&&row.status==='success'){id=row.details?.id;duplicate=false;}
else if(row.code==='DUPLICATE_DATA'&&row.details?.api_name==='External_Request_ID'){const nested=row.details?.duplicate_record?.id,flat=row.details?.id;if(nested&&flat&&nested!==flat)throw Error('CRM_UNAVAILABLE');id=nested??flat;duplicate=true;}
else throw Error('CRM_UNAVAILABLE');
if(typeof id!=='string'||!/^[0-9]{10,24}$/.test(id))throw Error('CRM_UNAVAILABLE');
return [{json:{request_id:expected,zoho_lead_id:id,duplicate}}];`;
const VERIFY=`const expected=$('Normalize lead').first().json.lead;
const identity=$('Verify Zoho create or duplicate').first().json;
const result=$input.first().json.body;
const found=result?.data?.[0];
if(!found||result.data.length!==1||found.id!==identity.zoho_lead_id||found.External_Request_ID!==expected.External_Request_ID)return [{json:{http_status:503,receipt:{error:'CRM_READBACK_UNVERIFIED'}}}];
for(const k of Object.keys(expected))if(String(found[k]??'')!==String(expected[k]??''))return [{json:{http_status:409,receipt:{error:'REQUEST_ID_CONFLICT'}}}];
return [{json:{http_status:200,receipt:{request_id:identity.request_id,status:'accepted',receipt_verified:true},technical:{request_id:identity.request_id,source:'webflow',specialty_code:expected.Designation,zoho_lead_id:identity.zoho_lead_id,technical_status:'ZOHO_VERIFIED'}}}];`;
const responseOptions={response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}};
const code=(name,jsCode,position)=>({type:'addNode',node:{name,type:'n8n-nodes-base.code',typeVersion:2,position,parameters:{mode:'runOnceForAllItems',language:'javaScript',jsCode}}});
const http=(name,parameters,position)=>({type:'addNode',node:{name,type:'n8n-nodes-base.httpRequest',typeVersion:4.4,position,parameters:{authentication:'predefinedCredentialType',nodeCredentialType:'zohoOAuth2Api',options:responseOptions,...parameters}}});
const link=(source,target)=>({type:'addConnection',source,target});
function buildDraftOperations(workflow){
 if(workflow?.id!=='NHGQChuqhjGZD0ND'||workflow.versionId!==VERSION||workflow.activeVersionId!==VERSION||workflow.active!==true)throw Error('WORKFLOW_VERSION_DRIFT');
 const w=workflow.nodes?.map(n=>n.name).sort().join('|');if(w!==['Normalize lead','Telegram — notify owner','Webhook','Zoho CRM — create lead'].sort().join('|'))throw Error('WORKFLOW_GRAPH_DRIFT');
 return [
  {type:'setNodeDisabled',nodeName:'Webhook',disabled:true},
  {type:'updateNodeParameters',nodeName:'Webhook',parameters:{authentication:'headerAuth',responseMode:'responseNode',options:{noResponseBody:false}}},
  {type:'updateNodeParameters',nodeName:'Normalize lead',parameters:{jsCode:NORMALIZE}},
  {type:'setNodeDisabled',nodeName:'Zoho CRM — create lead',disabled:true},
  {type:'setNodeDisabled',nodeName:'Telegram — notify owner',disabled:true},
  {type:'removeConnection',source:'Normalize lead',target:'Zoho CRM — create lead'},
  {type:'removeConnection',source:'Zoho CRM — create lead',target:'Telegram — notify owner'},
  http('Zoho create unique request',{method:'POST',url:'https://www.zohoapis.eu/crm/v2/Leads',sendBody:true,contentType:'json',specifyBody:'json',jsonBody:"={{ JSON.stringify({data:[$json.lead],trigger:[],skip_feature_execution:[{name:'cadences'},{name:'connected_workflows'}]}) }}"},[640,-240]),
  code('Verify Zoho create or duplicate',CLASSIFY,[880,-240]),
  http('Read back exact Zoho Lead',{method:'GET',url:"={{ 'https://www.zohoapis.eu/crm/v2/Leads/' + $json.zoho_lead_id }}",sendQuery:true,specifyQuery:'keypair',queryParameters:{parameters:[{name:'fields',value:'id,External_Request_ID,Last_Name,Company,Designation,Email,Phone,City,Description'}]}},[1100,-240]),
  code('Verify receipt without PII',VERIFY,[1320,-240]),
  {type:'addNode',node:{name:'Return verified intake receipt',type:'n8n-nodes-base.respondToWebhook',typeVersion:1.5,position:[1540,-240],parameters:{respondWith:'json',responseBody:'={{ JSON.stringify($json.receipt) }}',options:{responseCode:'={{ $json.http_status }}'}}}},
  link('Normalize lead','Zoho create unique request'),link('Zoho create unique request','Verify Zoho create or duplicate'),link('Verify Zoho create or duplicate','Read back exact Zoho Lead'),link('Read back exact Zoho Lead','Verify receipt without PII'),link('Verify receipt without PII','Return verified intake receipt'),
  {type:'setWorkflowSettings',settings:{saveManualExecutions:false,saveDataErrorExecution:'none',saveDataSuccessExecution:'none',saveExecutionProgress:false}},
 ];
}
module.exports={buildDraftOperations,NORMALIZE,CLASSIFY,VERIFY};
