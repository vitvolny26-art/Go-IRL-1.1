// Append a sibling branch to the existing 5-minute M04 trigger, without
// replacing its notification branch. Execute/publish only after approved release.
const {crmContactFields,crmApplicationFields,parseClaim,plan,verify}=require('./master001-m10-crm-sync.cjs');
const name='M10 — ';
const endpoint='https://go-irl.fun/api/reminders/run?mode=master001-crm-handoff';
const fields='id,External_Request_ID,GO_IRL_Profile_ID,GO_IRL_Cabinet_Status,Website,Notification_Channel,Viber,Modified_Time';
const jsonResponse={timeout:8000,response:{response:{fullResponse:true,neverError:true,responseFormat:'json'}}};
const zohoParams={authentication:'predefinedCredentialType',nodeCredentialType:'zohoOAuth2Api',options:jsonResponse};
const workerParams={authentication:'genericCredentialType',genericAuthType:'httpHeaderAuth',method:'POST',url:endpoint,sendBody:true,specifyBody:'json',options:jsonResponse};
const code=(suffix,jsCode,pos)=>({name:name+suffix,type:'n8n-nodes-base.code',typeVersion:2,position:pos,parameters:{jsCode}});
function http(suffix,parameters,pos,credential){return {name:name+suffix,type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position:pos,parameters,credentials:credential};}
function buildNodes(worker,zoho){
 const wk={httpHeaderAuth:worker},zc={zohoOAuth2Api:zoho};
 return [
  http('Claim one CRM handoff',{...workerParams,jsonBody:'={{ JSON.stringify({action:"claim"}) }}'},[280,1150],wk),
  code('Validate claim',`const parseClaim=${parseClaim.toString()};const j=parseClaim($input.first().json);return j?[{json:j}]:[];`,[500,1150]),
  {name:name+'Read published contacts',type:'n8n-nodes-base.httpRequest',typeVersion:4.2,position:[610,1360],parameters:{method:'GET',url:'https://go-irl.fun/api/masters-contacts',sendQuery:true,queryParameters:{parameters:[{name:'profileId',value:'={{ $json.profile_id }}'}]},options:{...jsonResponse,timeout:6000}}},
  http('Read exact CRM lead',{...zohoParams,method:'GET',url:'={{ "https://www.zohoapis.eu/crm/v8/Leads/"+$("M10 — Validate claim").first().json.zoho_lead_id }}',sendQuery:true,queryParameters:{parameters:[{name:'fields',value:fields}]}},[720,1150],zc),
  code('Build guarded CRM update',`const plan=${plan.toString()};const j=$('${name}Validate claim').first().json;return [{json:plan(j,$input.first().json,$('${name}Read published contacts').first().json)}];`,[940,1150]),
  {name:name+'Write required?',type:'n8n-nodes-base.if',typeVersion:2.2,position:[1160,1150],parameters:{conditions:{options:{caseSensitive:true,typeValidation:'strict',version:2},conditions:[{leftValue:'={{ $json.write }}',operator:{type:'boolean',operation:'true',singleValue:true}}],combinator:'and'}}},
  http('Update exact CRM fields',{...zohoParams,method:'PUT',url:'={{ "https://www.zohoapis.eu/crm/v8/Leads/"+$("M10 — Validate claim").first().json.zoho_lead_id }}',sendHeaders:true,headerParameters:{parameters:[{name:'If-Unmodified-Since',value:'={{ $json.modifiedTime }}'}]},sendBody:true,specifyBody:'json',jsonBody:'={{ JSON.stringify($json.body) }}'},[1380,1010],zc),
  http('Independent CRM readback',{...zohoParams,method:'GET',url:'={{ "https://www.zohoapis.eu/crm/v8/Leads/"+$("M10 — Validate claim").first().json.zoho_lead_id }}',sendQuery:true,queryParameters:{parameters:[{name:'fields',value:fields}]}},[1600,1010],zc),
  code('Verify exact CRM receipt',`const verify=${verify.toString()};return [{json:{finish:verify($('${name}Validate claim').first().json,$('${name}Build guarded CRM update').first().json,$input.first().json)}}];`,[1820,1010]),
  http('Settle exact leased handoff',{...workerParams,jsonBody:'={{ JSON.stringify($json.finish) }}'},[2050,1150],wk),
  code('Verify settlement receipt',`const r=$input.first().json;if(r.statusCode!==200||r.body?.contract!=='master001-crm-sync-v1'||r.body?.settled!==true)throw Error('M10_SETTLEMENT_UNVERIFIED');return [{json:{settled:true}}];`,[2260,1150])
 ];
}
const trigger='M04 — notification dispatch every 5 min';
const edges=[
 [trigger,name+'Claim one CRM handoff',0],
 [name+'Claim one CRM handoff',name+'Validate claim',0],
 [name+'Validate claim',name+'Read published contacts',0],
 [name+'Read published contacts',name+'Read exact CRM lead',0],
 [name+'Read exact CRM lead',name+'Build guarded CRM update',0],
 [name+'Build guarded CRM update',name+'Write required?',0],
 [name+'Write required?',name+'Update exact CRM fields',0],
 [name+'Write required?',name+'Settle exact leased handoff',1],
 [name+'Update exact CRM fields',name+'Independent CRM readback',0],
 [name+'Independent CRM readback',name+'Verify exact CRM receipt',0],
 [name+'Verify exact CRM receipt',name+'Settle exact leased handoff',0],
 [name+'Settle exact leased handoff',name+'Verify settlement receipt',0]
];
function buildOperations(worker,zoho){
 return [...buildNodes(worker,zoho).map(node=>({type:'addNode',node})),{type:'setNodeSettings',nodeName:name+'Read published contacts',settings:{onError:'continueRegularOutput'}},...edges.map(([source,target,sourceIndex])=>({type:'addConnection',source,target,sourceIndex,targetIndex:0}))];
}
function patchIntakeCode(old){
 const marker='return [{json:{request_id:x.request_id,lead}}];';
 if(typeof old!=='string'||old.split(marker).length!==2||!old.includes('contact_channels:profile.contact_channels'))throw Error('M10_INTAKE_CONTRACT_DRIFT');
 return old.replace(marker,()=>`const crmContactFields=${crmContactFields.toString()};const crmApplicationFields=${crmApplicationFields.toString()};Object.assign(lead,crmApplicationFields(profile));return [{json:{request_id:x.request_id,lead}}];`);
}
module.exports={buildNodes,buildOperations,edges,patchIntakeCode};
