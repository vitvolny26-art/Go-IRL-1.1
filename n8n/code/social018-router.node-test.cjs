const {test}=require('node:test'),assert=require('node:assert/strict');
const {selectSocialRoute:route,LEGACY,COMPACT}=require('./social018-router.cjs');
const legacy={enabled:false},ready={enabled:true,backendVersion:2,legacyPreparedDrained:true,sharedGateVersion:1,legacyGatePatched:true,compactWorkflowReady:true};
const req={mode:'prepared-master-feed-v1'},other={mode:'activity'},cb=(prefix,uid=509799028)=>({callback_query:{data:prefix+':p:s0review-1',from:{id:uid,is_bot:false},message:{message_id:123,chat:{id:509799028,type:'private'},from:{username:'go_irl_master_bot',is_bot:true}}}});
test('legacy prepared and other categories preserved before gate',()=>{assert.equal(route(req,legacy),LEGACY);assert.equal(route(other,legacy),LEGACY);assert.equal(route(cb('s0'),legacy),LEGACY);assert.equal(route(cb('s18'),legacy),null)});
test('compiled cutover: exact master feed and old categories coexist',()=>{assert.equal(route(req,ready),COMPACT);assert.equal(route(cb('s18'),ready),COMPACT);assert.equal(route(cb('s0'),ready),LEGACY);assert.equal(route(other,ready),LEGACY)});
for(const k of ['backendVersion','legacyPreparedDrained','sharedGateVersion','legacyGatePatched','compactWorkflowReady'])test('fail closed: '+k,()=>{assert.equal(route(req,{...ready,[k]:false}),null);assert.equal(route(cb('s18'),{...ready,[k]:false}),null)});
test('foreign or forged callback never routed',()=>{assert.equal(route(cb('s18',999),ready),null);assert.equal(route(cb('s0',999),legacy),null);assert.equal(route(cb('s18wrong'),ready),null)});
test('rollback preserves old route without sending stale compact callback',()=>{assert.equal(route(req,legacy),LEGACY);assert.equal(route(cb('s18'),legacy),null)});
