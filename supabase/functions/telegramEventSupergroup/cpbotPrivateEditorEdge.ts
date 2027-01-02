// Private editor only. No provider, publish or generic SQL route.
type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>!!x&&typeof x==="object"&&!Array.isArray(x);
const keyPattern=/^[a-f0-9]{64}$/;
const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const allowed=new Set(["EDITOR_RESERVE_PRIVATE_REQUEST","EDITOR_RESOLVE_REQUEST","EDITOR_STAGE_REQUEST","EDITOR_APPLY_REQUEST","EDITOR_PRIVATE_DELIVERY_CLAIM_REQUEST","EDITOR_PRIVATE_DELIVERY_RECEIPT_REQUEST"]);
const reply=(status:number,code:string)=>Response.json({status:"HOLD",code,publication_authorized:false,retryAllowed:false},{status,headers:{"Cache-Control":"no-store"}});
const exact=(x:Obj,keys:string[])=>Object.keys(x).sort().join("|")===keys.sort().join("|");
function canonical(value:unknown):unknown {
 if(Array.isArray(value))return value.map(canonical);
 if(obj(value))return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
function equalToken(expected:string,actual:string) {
 if(!keyPattern.test(expected)||!keyPattern.test(actual))return false;
 let diff=0;for(let i=0;i<64;i++)diff|=expected.charCodeAt(i)^actual.charCodeAt(i);return diff===0;
}
export async function handleCpbotPrivateEditor(request:Request,cfg:{enabled:boolean;token:string;rpc:(q:Obj,nonce:string,issuedMs:number)=>Promise<unknown>;now?:()=>number}) {
 if(!cfg.enabled||!keyPattern.test(cfg.token))return reply(503,"EDITOR_DISABLED");
 if(request.method!=="POST")return reply(405,"METHOD");
 if(!equalToken(cfg.token,request.headers.get("x-cpbot-editor-token")??""))return reply(403,"AUTH");
 if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return reply(415,"CONTENT_TYPE");
 const reader=request.body?.getReader();if(!reader)return reply(400,"BODY");
 const chunks:Uint8Array[]=[];let len=0;
 try {
   while(true){const x=await reader.read();if(x.done)break;len+=x.value.length;if(len>200000){await reader.cancel();return reply(413,"BODY_LIMIT");}chunks.push(x.value);}
 }catch{return reply(400,"BODY");}finally{reader.releaseLock();}
 try {
   const bytes=new Uint8Array(len);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}
   const b:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
   if(!obj(b)||!exact(b,["action","nonce","issued_ms","request"])||b.action!=="cpbot_private_editor_v1"||
      typeof b.nonce!=="string"||!uuidPattern.test(b.nonce)||typeof b.issued_ms!=="number"||!Number.isSafeInteger(b.issued_ms)||
      Math.abs((cfg.now??Date.now)()-b.issued_ms)>30000||!obj(b.request)||b.request.publication_authorized!==false||
      typeof b.request.status!=="string"||!allowed.has(b.request.status))return reply(400,"BOUNDARY");
   const result=await cfg.rpc(b.request,b.nonce,b.issued_ms);
   if(!obj(result)||typeof result.status!=="string")return reply(502,"SQL_RESULT_UNKNOWN");
   if(result.status.startsWith("HOLD"))return reply(409,result.status);
   if(!["EDITOR_PRIVATE_SQL_TRUSTED_RESULT","EDITOR_SQL_TRUSTED_RESULT"].includes(result.status)||result.publication_authorized!==false||!obj(result.request)||!obj(result.response)||JSON.stringify(canonical(result.request))!==JSON.stringify(canonical(b.request)))return reply(502,"SQL_RESULT_UNKNOWN");
   return Response.json(result,{status:200,headers:{"Cache-Control":"no-store"}});
 }catch{return reply(502,"UNKNOWN_NO_RETRY");}
}
