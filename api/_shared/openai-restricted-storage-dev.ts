import type {createOpenAICallback} from "./openai-callback-dev.js";
type Config=Parameters<typeof createOpenAICallback>[0];
type Query=(sql:string,params:readonly string[])=>Promise<Record<string,unknown>[]>;
const hex=/^[a-f0-9]{64}$/;
const opaque=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// DEV only: no direct table grants. Use a parameterized driver and dedicated role.
export function createOpenAIRestrictedStorage(query:Query,client:string):Pick<Config,"store"|"linkExisting"|"rateLimit">{
 if(!/^oaiapp_[A-Za-z0-9_-]+$/.test(client))throw Error("invalid client");
 const yes=(r:Record<string,unknown>[])=>r.length===1&&r[0].allowed===true;
 return {
 async rateLimit(user,phase){return uuid.test(user)&&yes(await query("select public.int004a_rate($1::uuid,$2,$3) as allowed",[user,client,phase]));},
 store:{
 async put(state,browser,t){
 if(!hex.test(state)||!hex.test(browser)||!uuid.test(t.user)||!hex.test(t.session)||!opaque.test(t.nonce)||!opaque.test(t.verifier)||!Number.isSafeInteger(t.expires))throw Error("invalid transaction");
 if(!yes(await query("select public.int004a_put($1,$2,$3,$4::uuid,$5,$6,$7,$8::bigint) as allowed",[state,browser,client,t.user,t.session,t.nonce,t.verifier,String(t.expires)])))throw Error("transaction denied");
 },
 async consume(state,browser){
 if(!hex.test(state)||!hex.test(browser))return null;
 const rows=await query("select * from public.int004a_consume($1,$2,$3)",[state,browser,client]);
 if(rows.length!==1)return null;
 const r=rows[0],expires=Number(r.expires);
 if(typeof r.user!=="string"||!uuid.test(r.user)||typeof r.session!=="string"||!hex.test(r.session)||typeof r.nonce!=="string"||!opaque.test(r.nonce)||typeof r.verifier!=="string"||!opaque.test(r.verifier)||!Number.isSafeInteger(expires))return null;
 return {user:r.user,session:r.session,nonce:r.nonce,verifier:r.verifier,expires};
 }},
 async linkExisting(user,issuer,audience,subject){
 if(!uuid.test(user)||issuer!=="https://auth.openai.com"||audience!==client||!subject||subject.length>255)return "denied";
 const rows=await query("select public.int004a_link($1::uuid,$2,$3,$4) as status",[user,issuer,client,subject]);
 return rows.length===1&&(rows[0].status==="linked"||rows[0].status==="conflict")?rows[0].status:"denied";
 }};
}
