"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {runInNewContext}=require("node:vm");
const source=readFileSync(require.resolve("./service-worker.dev.js"),"utf8").replace("__RELEASE_ID__","dev-test");
function fixture(){
 const handlers={},store=new Map(),deleted=[],requests=[];
 let fail=false;
 const cache={put:async(k,v)=>store.set(k,v),match:async k=>store.get(k)};
 const caches={open:async()=>cache,keys:async()=>["go-irl-offline-v6","go-irl-offline-dev-dev-test","unrelated"],delete:async k=>deleted.push(k)};
 const self={location:{origin:"https://dev.example"},clients:{claim:async()=>{}},addEventListener:(k,v)=>handlers[k]=v};
 runInNewContext(source,{self,caches,URL,Response,fetch:async(r,o)=>{requests.push(o);if(fail)throw Error("offline");return new Response("network");}});
 return {store,deleted,requests,offline:()=>fail=true,lifecycle:async k=>{let p;handlers[k]({waitUntil:v=>p=v});await p;},request:async(path,mode="cors",method="GET",headers=new Headers())=>{let p;handlers.fetch({request:{url:new URL(path,self.location.origin).href,mode,method,headers},respondWith:v=>p=v});return p?await p:null;}};
}
test("install only synthetic offline content, no network",async()=>{const f=fixture();await f.lifecycle("install");assert.equal(f.store.size,1);assert.match(await f.store.get("/offline.html").text(),/Нет соединения/);assert.equal(f.requests.length,0);});
test("activate removes old GO IRL cache only",async()=>{const f=fixture();await f.lifecycle("activate");assert.deepEqual(f.deleted,["go-irl-offline-v6"]);});
for(const path of ["/version.json","/api/user","/auth/callback","/services/private.png","/assets/app.js","/profile","/manifest.webmanifest"])test("network only "+path,async()=>{const f=fixture();await f.lifecycle("install");assert.equal(await (await f.request(path)).text(),"network");assert.equal(f.requests[0].cache,"no-store");f.offline();assert.equal((await f.request(path)).type,"error");assert.equal(f.store.size,1);});
test("public navigation offline fallback",async()=>{const f=fixture();await f.lifecycle("install");f.offline();assert.match(await (await f.request("/activities","navigate")).text(),/Нет соединения/);});
test("private navigation, query and auth never fallback",async()=>{const f=fixture();await f.lifecycle("install");f.offline();for(const path of ["/profile","/api/user","/auth/callback","/services?token=fixture"])assert.equal((await f.request(path,"navigate")).type,"error");assert.equal((await f.request("/","navigate","GET",new Headers({authorization:"fixture"}))).type,"error");});
test("POST and cross-origin untouched",async()=>{const f=fixture();assert.equal(await f.request("/api/user","cors","POST"),null);assert.equal(await f.request("https://other.example/"),null);});
