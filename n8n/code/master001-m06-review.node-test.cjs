'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeMasterProfile}=require('../../api/_shared/master-intake-canonical.cjs');
const {verifiedGroups,mapVerifiedLead,buildSelectorOperations,lifecycleLinkOperation,listCode,exactCode,validateCode,reviewCode}=require('./master001-m06-review.cjs');
const ID='GOIRL-838D2819-27BF-4AFA-A8C6-83DC8B0F7F4A',ZOHO='1064249000000731002';
const row={request_id:ID,zoho_lead_id:ZOHO,technical_status:'NOTIFY_SENT:123',checked_at:'2026-12-29T14:15:00Z'};
const receipt={requestId:ID,zohoLeadId:ZOHO,checkedAt:row.checked_at,status:'verified'};
const details={language:'ru',other_profession:'',profile_details:{display_name:'QA M05 TEST only',public_location:'QA test area',exact_address:'Тестовый адрес, не реальный',about:'Контрольная тестовая заявка GO IRL. Кабинет не публиковать.',spoken_languages:'cs, ru'},services:[{name:'QA тестовая стрижка',price_kind:'fixed',price_czk:500,duration_minutes:45,buffer_minutes:0}],booking_mode:'semi_automatic',availability:{weekdays:['mon','tue','wed','thu','fri'],start_time:'09:00',end_time:'17:00'},contact_channels:{telegram:'qa_test_account'},public_email:true,consent_recorded:true,policy_version:'1.4'};
const lead={id:ZOHO,External_Request_ID:ID,Company:'GO IRL Beauty',Designation:'hairdresser',City:'Olomouc',Email:'qa-not-returned@example.com',Phone:'+420123456789',Last_Name:'qa-private-lastname',Description:JSON.stringify(details)};
const response={statusCode:200,body:{data:[lead]}};
const run=(code,items,refs={})=>new Function('$input','$',code)({all:()=>items.map(json=>({json})),first:()=>({json:items[0]})},name=>({first:()=>({json:refs[name]})}));
test('verified ID-only list: duplicate same identity is idempotent',()=>{assert.equal(verifiedGroups([row,{...row,technical_status:'NOTIFY_SUPPRESSED'}]).length,1);const output=run(listCode,[row])[0].json;assert.deepEqual(output.body.requests,[{requestId:ID,checkedAt:row.checked_at,status:'verified'}]);assert.equal(output.body.contract,'master001-crm-review-v1');});
test('conflicting duplicate or unverified status cannot expose CRM record',()=>{assert.deepEqual(verifiedGroups([row,{...row,zoho_lead_id:'1064249000000739999'}]),[]);assert.deepEqual(verifiedGroups([{...row,technical_status:'FAILED'}]),[]);assert.deepEqual(verifiedGroups([{...row,technical_status:'NOTIFY_SUPPRESSED'}]),[]);});
test('no rows produce valid empty list',()=>assert.deepEqual(run(listCode,[{}])[0].json.body.requests,[]));
test('exact receipt resolves only trusted Request ID and never client-provided Zoho ID',()=>{assert.equal(run(exactCode,[row],{'M06 Validate request ID':{requestId:ID}})[0].json.zohoLeadId,ZOHO);assert.equal(run(exactCode,[{}],{'M06 Validate request ID':{requestId:ID}})[0].json.httpStatus,404);});
test('validate invalid ID before table lookup',()=>{assert.throws(()=>run(validateCode,[],{'Master Requests Webhook':{body:{requestId:'abc'}}}),/INVALID_REQUEST_ID/);assert.equal(run(validateCode,[],{'Master Requests Webhook':{body:{requestId:ID,zohoLeadId:'attacker'}}})[0].json.requestId,ID);});
test('QA exact review: profession, 500 Kč, 45 min, weekdays, time and consent',()=>{const result=mapVerifiedLead(response,receipt,normalizeMasterProfile);assert.equal(result.httpStatus,200);const r=result.body.review;assert.equal(r.profession,'hairdresser');assert.equal(r.city,'Olomouc');assert.equal(r.services[0].price_czk,500);assert.equal(r.services[0].duration_minutes,45);assert.deepEqual(r.availability.weekdays,['mon','tue','wed','thu','fri']);assert.equal(r.availability.start_time,'09:00');assert.equal(r.availability.end_time,'17:00');assert.equal(r.policyVersion,'1.4');assert.equal(r.bookingMode,'semi_automatic');assert.equal(result.body.contract,'master001-crm-review-v1');assert.equal(run(reviewCode,[response],{'M06 Resolve unique receipt':receipt})[0].json.httpStatus,200);});
test('no applicant name/email/phone/contact channels in response',()=>{const raw=JSON.stringify(mapVerifiedLead(response,receipt,normalizeMasterProfile));for(const value of ['qa-not-returned','+420123456789','qa-private-lastname','qa_test_account','contact_channels','public_email'])assert.ok(!raw.includes(value),value);});
test('wrong provider identity, no consent or malformed content fail closed',()=>{for(const changed of [{...lead,id:'1064249000000731111'},{...lead,External_Request_ID:'wrong'},{...lead,Description:JSON.stringify({...details,consent_recorded:false})},{...lead,Description:'{}'}])assert.equal(mapVerifiedLead({statusCode:200,body:{data:[changed]}},receipt,normalizeMasterProfile).httpStatus,502);assert.equal(mapVerifiedLead({statusCode:429},receipt,normalizeMasterProfile).httpStatus,502);});
test('no secret, POST, CRM write, storage or publish in review operations',()=>{const version='12585b78-9919-43f0-b483-8470c52c2259';const fixture={id:'9HaP8c7n6hcKJUIP',versionId:version,activeVersionId:version,active:true,nodes:Array(8).fill({}),connections:{'Require Superadmin':{main:[[{node:'Read Beauty Master Requests'}]]}}};const ops=buildSelectorOperations(fixture);const newNodes=ops.filter(op=>op.type==='addNode');assert.equal(newNodes.filter(op=>op.node.type==='n8n-nodes-base.httpRequest').length,1);assert.equal(newNodes.find(op=>op.node.type==='n8n-nodes-base.httpRequest').node.parameters.method,'GET');assert.ok(newNodes.filter(op=>op.node.type==='n8n-nodes-base.dataTable').every(op=>op.node.parameters.operation==='get'));assert.ok(ops.find(op=>op.type==='setWorkflowSettings').settings.saveDataSuccessExecution==='none');assert.ok(ops.some(op=>op.type==='addConnection'&&op.source==='Require Superadmin'&&op.target==='M06 List requested?'));assert.throws(()=>buildSelectorOperations({...fixture,versionId:'changed'}),/VERSION_DRIFT/);});
test('notification patch refuses unrelated lifecycle draft; preserves direct Zoho fallback',()=>{const node={name:'Telegram — new verified master application',parameters:{inlineKeyboard:{rows:[{row:{buttons:[{additionalFields:{url:'https://t.me/GOirl_bot?startapp=m1-admin'}}]}},{row:{buttons:[{additionalFields:{url:'https://crm.zoho.eu/original'}}]}}]}}};const w={id:'0YxPaDfo1xhWP7vd',active:true,versionId:'a',activeVersionId:'a',nodes:[node]};const op=lifecycleLinkOperation(w);assert.match(op.parameters.inlineKeyboard.rows[0].row.buttons[0].additionalFields.url,/m1-review-/);assert.equal(op.parameters.inlineKeyboard.rows[1].row.buttons[0].additionalFields.url,'https://crm.zoho.eu/original');assert.throws(()=>lifecycleLinkOperation({...w,versionId:'draft'}),/RECONCILIATION/);});

test('chain actual receipt node into Zoho mapping: never emit found or extra technical fields',()=>{
  const marked=run(exactCode,[row],{'M06 Validate request ID':{requestId:ID}})[0].json;
  assert.equal(marked.found,'yes');
  const output=run(reviewCode,[response],{'M06 Resolve unique receipt':{...marked,internal_only:'not-public'}})[0].json;
  assert.equal(output.httpStatus,200);
  assert.equal(output.body.review.requestId,ID);
  assert.ok(!Object.hasOwn(output.body.review,'found'));
  assert.ok(!Object.hasOwn(output.body.review,'internal_only'));
});
test('M07 matches exact private email only when requested, never returning an email',()=>{
  const candidate=lead.Email;
  const exact=run(reviewCode,[response],{'M06 Resolve unique receipt':{...receipt,found:'yes'},'Master Requests Webhook':{body:{candidateEmail:candidate.toUpperCase()}}})[0].json;
  assert.equal(exact.body.candidateMatch,true);
  assert.ok(!JSON.stringify(exact).includes(candidate));
  assert.equal(mapVerifiedLead(response,receipt,normalizeMasterProfile,'wrong@example.com').body.candidateMatch,false);
  assert.ok(!Object.hasOwn(mapVerifiedLead(response,receipt,normalizeMasterProfile).body,'candidateMatch'));
});
test('M07 updates only exact Zoho read and map nodes after live M06 revision',()=>{
  const {buildM07SelectorOperations}=require('./master001-m06-review.cjs');
  const version='d4412270-6c6b-4c4a-b63c-8a853848a082';
  const w={id:'9HaP8c7n6hcKJUIP',active:true,versionId:version,activeVersionId:version,nodes:[
    {name:'M06 Read Zoho Lead only',parameters:{method:'GET'}},
    {name:'M06 Map review without contact data',parameters:{jsCode:'review:{requestId:receipt.requestId'}},...Array(17).fill({})
  ]};
  const ops=buildM07SelectorOperations(w);assert.equal(ops.length,2);
  assert.ok(ops.every(o=>o.type==='updateNodeParameters'));
  assert.throws(()=>buildM07SelectorOperations({...w,versionId:'changed'}),/VERSION_DRIFT/);
});
