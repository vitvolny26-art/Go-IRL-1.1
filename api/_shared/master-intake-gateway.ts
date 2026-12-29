import { readEnv } from "./env.js";
import { normalizeMasterProfile, type MasterIntakeProfile } from "./master-intake-canonical.cjs";

// MASTER001 M03: one existing function, dedicated probe, closed by default.
// No Webflow-native submissions. Full intake transits only to the authorized Zoho relay.
// Real activation is gated on independently verified Turnstile + edge rate limit + n8n readback.
const origin = "https://go-irl-beauty.webflow.io";
const MAX = 16_384;
const requestId = /^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/;
const professions = new Set(["hairdresser","barber","nails","massage","other"]);
const languages = new Set(["cs","en","uk","ru","pl","sk"]);
const keys = new Set(["request_id","profession","other_profession","name","email","phone","city","services","contact_channels","public_email","profile_details","availability","booking_mode","language","consent_recorded","policy_version","challenge"]);
type Intake = MasterIntakeProfile & {request_id:string;profession:string;other_profession:string;name:string;email:string;city:string;language:string;consent_recorded:true;policy_version:string};
type Config = { enabled:boolean; policyVersion:string; challengeSecret:string; relaySecret:string; relayUrl:string; edgeRateLimitVerified:boolean };
type Dependencies = { config:Config; fetcher:typeof fetch };
const json = (status:number,body:unknown, cors=false) => new Response(JSON.stringify(body),{status,headers:{
  "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store", ...(cors?{"Access-Control-Allow-Origin":origin,Vary:"Origin"}:{})
}});
const validRelayUrl = (v:string):boolean => {
  try {
    const u=new URL(v);
    return u.origin==="https://n8n.go-irl.fun"&&!u.username&&!u.password&&!u.search&&!u.hash&&
      /^\/webhook\/(?:59a51580-c993-4a39-af9c-4ca05f83ab1f\/)?lead-form-handler-2kfyi4bvcl$/.test(u.pathname);
  } catch {return false;}
};
function productionConfig():Config {
  return {enabled:readEnv("MASTER_INTAKE_V2_ENABLED")==="true"&&readEnv("VERCEL_ENV")!=="preview",policyVersion:readEnv("MASTER_INTAKE_POLICY_VERSION"),challengeSecret:readEnv("MASTER_INTAKE_TURNSTILE_SECRET"),relaySecret:readEnv("MASTER_INTAKE_RELAY_SECRET"),relayUrl:readEnv("MASTER_INTAKE_RELAY_URL"),edgeRateLimitVerified:readEnv("MASTER_INTAKE_EDGE_RATE_LIMIT_VERIFIED")==="true"};
}
function text(v:unknown, min:number, max:number):string|null {
  if(typeof v!=="string")return null;
  const t=v.trim();const hasControl=[...t].some(ch=>{const code=ch.charCodeAt(0);return code<32&&code!==9&&code!==10&&code!==13;});return t.length>=min&&t.length<=max&&!hasControl?t:null;
}
function normalize(raw:unknown,policyVersion:string):{intake:Intake;challenge:string}|null {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const x=raw as Record<string,unknown>;
  if(Object.keys(x).some(k=>!keys.has(k)))return null;
  if(typeof x.request_id!=="string"||!requestId.test(x.request_id)||typeof x.profession!=="string"||!professions.has(x.profession)||typeof x.language!=="string"||!languages.has(x.language)||x.consent_recorded!==true||x.policy_version!==policyVersion)return null;
  const name=text(x.name,2,150),email=text(x.email,3,254)?.toLowerCase(),city=text(x.city,2,100),challenge=text(x.challenge,1,2048),profile=normalizeMasterProfile(x);
  const other=x.profession==="other"?text(x.other_profession,2,100):x.other_profession==null||x.other_profession===""?"":null;
  if(!name||!email||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split("@").length!==2||!city||!profile||other===null||!challenge)return null;
  return {intake:{request_id:x.request_id,profession:x.profession,other_profession:other,name,email,city,...profile,language:x.language,consent_recorded:true,policy_version:policyVersion},challenge};
}
async function readBounded(request:Request):Promise<unknown>{
  const declared=request.headers.get("content-length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX))throw Error("TOO_LARGE");
  const reader=request.body?.getReader();if(!reader)throw Error("INVALID");
  const chunks:Uint8Array[]=[];let total=0;
  try {while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX){await reader.cancel();throw Error("TOO_LARGE");}chunks.push(value);}}
  finally {reader.releaseLock();}
  const buffer=new Uint8Array(total);let offset=0;for(const c of chunks){buffer.set(c,offset);offset+=c.byteLength;}
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buffer));}catch{throw Error("INVALID");}
}
export async function handleMasterIntakeGateway(request:Request, deps:Dependencies={config:productionConfig(),fetcher:fetch}):Promise<Response> {
  const {config:c,fetcher}=deps;
  const cors=request.headers.get("origin")===origin;
  if(!cors)return json(403,{error:"origin_not_allowed"});
  if(!c.enabled||!c.edgeRateLimitVerified||!c.policyVersion||!c.challengeSecret||c.relaySecret.length<32||!validRelayUrl(c.relayUrl))return json(503,{error:"intake_disabled"},true);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Cache-Control":"no-store",Vary:"Origin"}});
  if(request.method!=="POST")return json(405,{error:"method_not_allowed"},true);
  if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return json(415,{error:"unsupported_type"},true);
  let raw:unknown;try{raw=await readBounded(request);}catch(e){return json(e instanceof Error&&e.message==="TOO_LARGE"?413:400,{error:"invalid_body"},true);}
  const parsed=normalize(raw,c.policyVersion);if(!parsed)return json(400,{error:"invalid_fields_or_consent"},true);
  try{
    // Do not transmit submitted personal data to CAPTCHA provider; only proof token and server secret.
    const verify=await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",redirect:"error",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({secret:c.challengeSecret,response:parsed.challenge}),signal:AbortSignal.timeout(8_000)});
    if(!verify.ok)return json(503,{error:"challenge_unavailable"},true);
    const proof=await verify.json() as {success?:boolean;hostname?:string;action?:string};
    if(proof.success!==true||proof.hostname!=="go-irl-beauty.webflow.io"||proof.action!=="master-intake-v2")return json(403,{error:"challenge_rejected"},true);
    // Exact intended relay only; no client-supplied URL and no credential in Webflow.
    const result=await fetcher(c.relayUrl,{method:"POST",redirect:"error",headers:{"content-type":"application/json",authorization:`Bearer ${c.relaySecret}`},body:JSON.stringify(parsed.intake),signal:AbortSignal.timeout(20_000)});
    if(!result.ok)return json(result.status===409?409:503,{error:result.status===409?"request_id_conflict":"relay_unavailable"},true);
    const receipt=await result.json() as {request_id?:string;status?:string;receipt_verified?:boolean};
    if(receipt.request_id!==parsed.intake.request_id||receipt.status!=="accepted"||receipt.receipt_verified!==true)return json(503,{error:"relay_unverified"},true);
    return json(200,{request_id:parsed.intake.request_id,status:"accepted"},true);
  }catch{return json(503,{error:"intake_unavailable"},true);}
}
