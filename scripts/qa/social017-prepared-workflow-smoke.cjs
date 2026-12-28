/* Local integration of the exact active n8n graph's Code nodes, no n8n or
 * provider API calls. Usage: node this-file <sanitized-active-export> <feed.jpg>
 * Real JPEGs can be used as approved-public-art fixtures; synthetic campaign.
 */
const fs=require("node:fs"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const {patchWorkflow,names}=require("../../n8n/code/social017-prepared-pair-patch.cjs");
const base=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
const g=patchWorkflow(base);
const allNames=new Set(g.nodes.map(n=>n.name));assert.equal(allNames.size,g.nodes.length);
for(const [from,channels] of Object.entries(g.connections)){assert(allNames.has(from));for(const edges of Object.values(channels))for(const set of edges)for(const e of set)assert(allNames.has(e.node));}
assert.equal(g.connections[names.ready].main[0][0].node,names.split);
assert.equal(g.connections[names.ready].main[1][0].node,"Renderer — две фирменные картинки");
assert.equal(g.connections[names.approveMode].main[0][0].node,names.approvalInput);
assert(g.nodes.find(n=>n.name==="Поставить точную версию в существующий Meta Relay").parameters.url.includes("int009_enqueue_social_017_prepared_master"));
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const state=new Map;
const run=async(name,input)=>{
 const n=g.nodes.find(n=>n.name===name);assert(n?.parameters.jsCode,name);
 const ref=k=>({isExecuted:state.has(k),first:()=>state.get(k)?.[0],all:()=>state.get(k)??[]});
 const helpers={getBinaryDataBuffer:async(i,p)=>input[i].binary[p].data};
 const result=await new AsyncFunction("$input","$","$execution",n.parameters.jsCode).call({helpers},{all:()=>input,first:()=>input[0]},ref,{id:"123"});
 state.set(name,result);
 return result;
};
const item=json=>({json}),sha=b=>crypto.createHash("sha256").update(b).digest("hex");
const feed=fs.readFileSync(process.argv[3]);
const id="3b172dd9-d5e2-4328-86a4-d4107a6359fc",profileId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",occurrenceId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const sourceFingerprint="a".repeat(64),catalogFingerprint="b".repeat(64),sourceUrl="https://go-irl.fun/master/massage/viktor/cs",caption="Masáže od 500 Kč\n"+sourceUrl;
const root="https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/social-prepared/";
const rev="social-003-prepared-"+"c".repeat(32);
const x={id,profileId,occurrenceId,sourceFingerprint,catalogFingerprint,sourceUrl,caption,revision:rev,kind:"master",status:"published",cityId:"olomouc",city:"Olomouc",sourceSlug:"viktor",legacyRetired:true,sourceUpdatedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+7*86400000).toISOString(),locale:"cs",translations:{ru:{title:"Viktor",description:"Массаж"}},preparedFeed:true,masterProfession:"massage",templateVersion:"goirl-prepared-feed-v1",feedImage:root+id+"/"+sha(feed)+".jpg",feedSha256:sha(feed),publicationAllowed:false};
const request={campaignId:id,profileId,sourceFingerprint,caption,feedSha256:x.feedSha256};
(async()=>{
 await assert.rejects(run("Защита входа — без публичных действий",[item(x)]),/UNVERIFIED_INGRESS/);
 await run(names.request,[item({mode:"prepared-master-feed-v1",request})]);
 await assert.rejects(run(names.headCheck,[item({statusCode:204,headers:{}})]),/ENDPOINT_NOT_READY/);
 await run(names.headCheck,[item({statusCode:204,headers:{"x-go-irl-prepared-master-version":"1"}})]);
 await assert.rejects(run(names.response,[item({statusCode:409})]),/PREFLIGHT_BLOCKED/);
 const initial=await run(names.response,[item({statusCode:200,body:x})]);
 await run("Защита входа — без публичных действий",initial);
 assert.deepEqual(await run("Пропустить только текущую карточку",[item({review_key:"s0review-9",revision:"social-003-example-1234",status:"awaiting_decision",expires_at:x.expiresAt})]),[]);
 await run("Пропустить только текущую карточку",[item({})]);
 await run(names.split,[item(x)]);
 const binaries=[{json:{},binary:{data:{data:feed}}}];
 const restored=await run(names.restore,binaries);
 const changed=structuredClone(restored);changed[0].binary.data.data=Buffer.from(feed);changed[0].binary.data.data[50]^=1;
 await assert.rejects(run("Проверить пару и сформировать пакет",changed),/EXACT_APPROVED_ACTIVITY_REQUIRED/);
 const packet=await run("Проверить пару и сформировать пакет",restored);
 assert.equal(packet[0].json.hashes.feed,sha(feed));assert.equal(packet[0].json.hashes.story,"");
 assert(packet.every(i=>i.json.publicationAllowed===false&&!i.binary.background));
 const again=await run("Проверить пару и сформировать пакет",restored);
 assert.equal(again[0].json.reviewKey,packet[0].json.reviewKey);
 const staged=await run("Сформировать неизменяемые пути приватного preview",packet);
 assert.equal(staged.length,1);assert(staged.every(i=>i.json.role==="final"&&i.json.stagePath.includes("/activity-share-cards/social-approval/")));
 await assert.rejects(run("Приватная загрузка должна быть полной",[item({statusCode:409})]),/PRIVATE_STAGE_UPLOAD_FAILED/);
 await run("Приватная загрузка должна быть полной",[item({statusCode:201})]);
 const previews=await run("Проверить хеши перед показом",binaries);assert.equal(previews.length,1);
 const row={event_id:id,revision:rev,review_key:packet[0].json.reviewKey,city_id:"olomouc",locale:"cs",expires_at:x.expiresAt,caption,feed_sha256:sha(feed),story_sha256:"",source_json:JSON.stringify({id,revision:rev,caption,sourceUpdatedAt:x.sourceUpdatedAt,sourceInput:packet[0].json.sourceInput})};
 state.set("Найти единственную версию для решения",[item(row)]);
 state.set("Решение только для ожидающей точной версии",[item({action:"p",next_status:"approved_pending_dispatch",updated_at:new Date().toISOString()})]);
 const approved=await run("Сформировать одобренный неизменяемый пакет",[]);
 assert(approved.every(i=>i.json.manifest.preparedFeed===true&&i.json.manifest.catalogFingerprint===catalogFingerprint));
 await run(names.approvalInput,approved);
 await assert.rejects(run(names.approveResponse,[item({statusCode:200,body:{...x,catalogFingerprint:"d".repeat(64)}})]),/APPROVAL_CHANGED/);
 const ready=await run(names.approveResponse,[item({statusCode:200,body:x})]);assert.deepEqual(ready,approved);
 const beforeUpload=await run("Хеши повторно до публичной загрузки",binaries);
 assert.equal(sha(beforeUpload[0].binary.data.data),x.feedSha256);
 assert.equal(beforeUpload.length,1);
 const published=await run("Проверить обе публикационные копии",binaries);
 assert.equal(published[0].json.manifest.caption,caption);
 assert.equal(published[0].json.manifest.masterProfession,"massage");assert.equal(published[0].json.manifest.storySha256,"");assert.equal(published.length,1);
 console.log("PASS: prepared feed-only workflow graph, no Story file, untrusted ingress, HEAD version, preflight, single-slot lock, exact hashes, deterministic private path, duplicate collision, private readback, approval recheck, public copy readback. No external actions.");
})().catch(err=>{console.error(err);process.exit(1)});
