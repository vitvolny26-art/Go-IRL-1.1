"use strict";
const assert=require("node:assert/strict");
const {createServer}=require("node:http");
const {readFile}=require("node:fs/promises");
const {join}=require("node:path");
const {probeLoopback}=require("./release-manifest.cjs");
async function main(){
 const [root,expectedJson]=process.argv.slice(2);
 if(process.env.GOIRL_RELEASE_DEV!=="true"||process.env.VERCEL_ENV==="production")throw Error("DEV only");
 const expected=JSON.parse(expectedJson);
 const server=createServer(async(req,res)=>{try{
 const path=new URL(req.url,"http://127.0.0.1").pathname;
 const file=({"/":"index.html","/version.json":"version.json","/service-worker.js":"service-worker.js","/manifest.webmanifest":"manifest.webmanifest"})[path];
 if(!file){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"cache-control":"no-store","content-type":file==="version.json"?"application/json":"text/plain"});res.end(await readFile(join(root,file)));
 }catch{res.end();}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+server.address().port;
 try{
 const get=async(path,ua)=>{const r=await fetch(origin+path,{headers:{"user-agent":ua},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"no-store");return r.text();};
 const web=await get("/","Mozilla/5.0 Chrome/150");
 const tg=await get("/?startapp=fixture","Mozilla/5.0 Telegram WebView");
 assert.equal(web,tg);
 assert.ok(web.includes('name="go-irl-release-id" content="'+expected.release_id+'"'));
 assert.ok(web.includes('name="go-irl-git-sha" content="'+expected.git_sha+'"'));
 assert.equal((await probeLoopback(origin,expected)).status,"MATCH");
 const worker=await get("/service-worker.js","Telegram WebView");
 assert.ok(worker.includes("go-irl-offline-dev-"+expected.release_id));
 const pwa=JSON.parse(await get("/manifest.webmanifest","Chrome"));
 assert.equal(pwa.scope,"/");assert.equal(pwa.start_url,"/");assert.equal(pwa.display,"standalone");
 console.log("SHARED_BUILD_HTTP PASS same HTML, release ID, SHA, worker namespace, PWA scope");
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
