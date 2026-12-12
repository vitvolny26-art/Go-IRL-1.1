import {createDevDispatcher} from "./oauth-dispatcher-dev.js";
import {createHmac} from "node:crypto";
import {expect,it} from "vitest";
import {createRequire} from "node:module";
import type {DevPgPool} from "./oauth-pg-driver-dev.js";
const origin="https://example.invalid",uri="https://client.invalid/callback",v="dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",c="E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const sessionSecret="s".repeat(32);
const config={environment:"development" as const,issuer:origin,sessionSecret,tokenKey:Buffer.alloc(32,7),redirects:{client:[uri]}};
const params=new URLSearchParams({client_id:"client",redirect_uri:uri,state:"test",response_type:"code",code_challenge_method:"S256",code_challenge:c});
const start=origin+"/oauth/authorize?"+params;
it("blocks unauthenticated requests, invalid scopes, duplicate keys and direct begin before SQL",async()=>{
 const app=createDevDispatcher({...config,pool:{query:async()=>{throw Error("unexpected SQL");}}});
 expect((await app(new Request(start))).status).toBe(401);
 for(const extra of ["&scope=write","&state=duplicate","&resource=https://other.invalid"]){
   expect((await app(new Request(start+extra,{headers:{cookie:"__Host-goirl-dev=x"}}))).status).toBe(400);
 }
 expect((await app(new Request(origin+"/oauth/consent/begin"))).status).toBe(404);
 expect((await app(new Request(origin+"/mcp"))).status).toBe(401);
});
it.runIf(process.env.INT004_POSTGRES_FIXTURE==="1")("handles browser consent, denial, CSRF, replay and exchange with PostgreSQL",async()=>{
 const Pool=createRequire(import.meta.url)("pg").Pool;
 const pool=new Pool({host:"127.0.0.1",user:"postgres",database:"postgres",password:process.env.PGPASSWORD}) as DevPgPool & {end():Promise<void>};
 try {
 const app=createDevDispatcher({...config,pool});
 const h=Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url"),p=Buffer.from(JSON.stringify({iss:"go-irl-supabase-edge",aud:"authenticated",role:"authenticated",sub:"00000000-0000-0000-0000-000000000001",go_irl_user_key:"00000000-0000-0000-0000-000000000001",exp:Math.floor(Date.now()/1000)+300})).toString("base64url");

 const cookie="__Host-goirl-dev="+h+"."+p+"."+createHmac("sha256",sessionSecret).update(h+"."+p).digest("base64url");
 const form=async()=>{
   const page=await app(new Request(start,{headers:{cookie}}));
   expect(page.status).toBe(200);
   expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
   const html=await page.text();
   expect(html).not.toContain(cookie.split("=")[1]);
   return html.match(/name="csrf" value="([\w-]{43})"/)![1];
 };
 const post=(csrf:string,decision="approve",site=origin)=>app(new Request(origin+"/oauth/consent",{method:"POST",headers:{origin:site,cookie},body:new URLSearchParams({csrf,decision})}));
 expect((await app(new Request(start,{headers:{cookie}}))).status).toBe(401);
 await pool.query("insert into oauth_dev_accounts(id,user_key) values ($1,$2)",Array(2).fill("00000000-0000-0000-0000-000000000001"));
 const denied=await form();
 expect((await post(denied,"deny")).status).toBe(403);
 expect((await post(denied)).status).toBe(403);
 const csrf=await form();
 expect((await post(csrf,"approve","https://other.invalid")).status).toBe(403);
 const result=await post(csrf);
 expect(result.status).toBe(303);
 expect((await post(csrf)).status).toBe(403);
 const target=new URL(result.headers.get("location")!);
 expect(target.origin+target.pathname).toBe(uri);
 expect(target.searchParams.get("state")).toBe("test");
 const exchange=()=>app(new Request(origin+"/oauth/token",{method:"POST",body:new URLSearchParams({grant_type:"authorization_code",code:target.searchParams.get("code")!,client_id:"client",redirect_uri:uri,code_verifier:v})}));
 expect((await exchange()).status).toBe(200);
 expect((await exchange()).status).toBe(400);
 if(process.env.INT004_BROWSER_MODULE){
   const {chromium}=createRequire(import.meta.url)(process.env.INT004_BROWSER_MODULE);
   const browser=await chromium.launch({channel:"chrome"});
   try {
     const page=await browser.newPage();
     page.setDefaultTimeout(5000);
     await page.context().addCookies([{url:origin,name:"__Host-goirl-dev",value:cookie.split("=")[1],secure:true,httpOnly:true,sameSite:"Lax"}]);
     type Route={
       request():{url():string;method():string;allHeaders():Promise<Record<string,string>>;postData():string|null};
       fulfill(opts:{body:string;status:number;headers?:Record<string,string>}):Promise<void>;
     };
     // No external traffic or real accounts. Chromium drives the Fetch dispatcher.
     await page.route("**/*",async (route:Route)=>{
       const r=route.request();
       if(new URL(r.url()).origin!==origin) return route.fulfill({status:200,body:"callback"});
       const response=await app(new Request(r.url(),{method:r.method(),headers:await r.allHeaders(),body:r.postData()||undefined}));
       await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
     });
     for(const decision of ["deny","approve"]){
       await page.goto(start);
       const response=page.waitForResponse(origin+"/oauth/consent");
       await page.locator("button[value="+decision+"]").click();
       expect((await response).status()).toBe(decision==="deny"?403:303);
       if(decision==="deny") await page.getByText("Доступ не предоставлен.",{exact:false}).waitFor();
     }
     await page.waitForURL((u:URL)=>u.origin+u.pathname===uri && u.searchParams.has("code") && u.searchParams.get("state")==="test");
   } finally {await browser.close();}
 }
 } finally {await pool.end();}
},30000);
