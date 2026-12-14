"use strict";
const assert=require("node:assert/strict");
const {createServer}=require("node:http");
const {readFile,readdir,realpath}=require("node:fs/promises");
const {join,extname}=require("node:path");
const {hashArtifact,validateManifest}=require("./release-manifest.cjs");
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript",".css":"text/css",".json":"application/json",".webmanifest":"application/manifest+json",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".woff2":"font/woff2"};
async function inventory(root,rel="",map=new Map()){
 for(const e of await readdir(join(root,rel),{withFileTypes:true})){
  const p=rel?rel+"/"+e.name:e.name;
  if(e.isDirectory())await inventory(root,p,map);
  else if(e.isFile())map.set("/"+p,join(root,p));
  else throw Error("Nonregular artifact entry");
 }
 return map;
}
async function main(){
 if(process.env.GOIRL_RELEASE_DEV!=="true"||process.env.VERCEL_ENV==="production")throw Error("DEV only");
 const [path,expectedJson,driver]=process.argv.slice(2);
 const expected=JSON.parse(expectedJson);
 assert.ok(validateManifest(expected));
 const root=await realpath(path);
 assert.equal(await hashArtifact(root),expected.artifact_sha256);
 assert.deepEqual(JSON.parse(await readFile(join(root,"version.json"),"utf8")),expected);
 const {chromium}=require(driver);
 const files=await inventory(root);
 let offline=false,sequence=0;
 const server=createServer(async(req,res)=>{
  try{
   if(offline){req.socket.destroy();return;}
   const url=new URL(req.url,"http://127.0.0.1");
   const p=decodeURIComponent(url.pathname);
   if(req.method!=="GET"){res.writeHead(405);res.end();return;}
   if(p==="/api/fixture"){res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify({fixture:++sequence}));return;}
   const file=files.get(p)||(["/","/activities","/services","/offers"].includes(p)?files.get("/index.html"):null);
   if(!file){res.writeHead(404,{"cache-control":"no-store"});res.end();return;}
   res.writeHead(200,{"content-type":mime[extname(file)]||"application/octet-stream","cache-control":"no-store"});
   res.end(await readFile(file));
  }catch{res.destroy();}
 });
 await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
 const origin="http://127.0.0.1:"+server.address().port;
 let browser;
 try{
  // Chromium uses a dead proxy for every non-loopback destination, including worker traffic.
  browser=await chromium.launch({headless:true,args:["--proxy-server=http://127.0.0.1:1","--proxy-bypass-list=127.0.0.1","--disable-background-networking","--disable-quic"]});
  for(const [name,width,height,mobile,telegram] of [["desktop",1440,900,false,false],["mobile",390,844,true,false],["telegram-simulation",390,844,true,true]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:mobile,hasTouch:mobile,serviceWorkers:"allow",locale:"en-US",...(telegram?{userAgent:"Mozilla/5.0 Telegram WebView fixture"}:{})});
   try{
    await context.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    if(telegram)await context.addInitScript(()=>{window.Telegram={WebApp:{initData:"fixture-not-authenticated",initDataUnsafe:{start_param:"fixture"},platform:"android",version:"8.0",colorScheme:"dark",themeParams:{},ready(){},expand(){},onEvent(){},offEvent(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},BackButton:{show(){},hide(){},onClick(){},offClick(){}},MainButton:{show(){},hide(){},setText(){},onClick(){},offClick(){}}}};});
    const page=await context.newPage();
    await page.goto(origin+"/",{waitUntil:"load"});
    await page.waitForFunction(client=>document.documentElement.dataset.goIrlClient===client,telegram?"telegram":"web",{timeout:20000});
    await page.waitForFunction(()=>document.querySelector("#root")?.innerHTML?.length>20,{},{timeout:20000});
    const observed=await page.evaluate(()=>({release:document.querySelector('meta[name="go-irl-release-id"]')?.content,sha:document.querySelector('meta[name="go-irl-git-sha"]')?.content,client:document.documentElement.dataset.goIrlClient,width:innerWidth,scroll:document.documentElement.scrollWidth}));
    assert.equal(observed.release,expected.release_id);assert.equal(observed.sha,expected.git_sha);assert.ok(observed.scroll<=observed.width+2,"Horizontal overflow "+name);
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.active,{},{timeout:20000});
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller,{},{timeout:20000});
    const state=await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return {state:r.active.state,scope:r.scope,script:r.active.scriptURL};});
    assert.equal(state.state,"activated");assert.equal(state.scope,origin+"/");assert.equal(state.script,origin+"/service-worker.js");
    const cacheName="go-irl-offline-dev-"+expected.release_id;
    const cacheState=()=>page.evaluate(async()=>{const result={};for(const k of await caches.keys())result[k]=(await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname).sort();return result;});
    assert.deepEqual(await cacheState(),{[cacheName]:["/offline.html"]});
    const fetched=await page.evaluate(async()=>{const get=async p=>{const r=await fetch(p);if(!r.ok)throw Error("HTTP "+r.status);return r.json();};return {version:await get("/version.json"),first:await get("/api/fixture"),second:await get("/api/fixture")};});
    assert.deepEqual(fetched.version,expected);assert.notEqual(fetched.first.fixture,fetched.second.fixture);
    assert.deepEqual(await cacheState(),{[cacheName]:["/offline.html"]});
    offline=true;
    const denied=await page.evaluate(async()=>Promise.all(["/api/fixture","/version.json","/auth/callback"].map(async p=>{try{await fetch(p);return false;}catch{return true;}})));
    assert.deepEqual(denied,[true,true,true]);
    await page.goto(origin+"/activities",{waitUntil:"load"});
    assert.match(await page.locator("body").innerText(),/Нет соединения/);
    offline=false;
    console.log("BROWSER_E2E PASS "+name+" release identity, render, SW activated, cache isolation, offline denial/fallback");
   }finally{offline=false;await context.close();}
  }
  console.log("BROWSER_E2E PASS 3/3 contexts");
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
