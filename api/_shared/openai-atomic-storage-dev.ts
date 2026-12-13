import type {createOpenAICallback} from "./openai-callback-dev.js";
type Config=Parameters<typeof createOpenAICallback>[0];
type Query=(sql:string,params:readonly string[])=>Promise<Record<string,unknown>[]>;
const hex=/^[a-f0-9]{64}$/;
const opaque=/^[A-Za-z0-9_-]{43}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// DEV only. Inject a parameterized driver restricted to the isolated schema.
export function createOpenAIAtomicStorage(query:Query,client:string):Pick<Config,"store"|"linkExisting">{
 if(!/^oaiapp_[A-Za-z0-9_-]+$/.test(client))throw Error("invalid client");
 return {store:{
 async put(state,browser,t){
 if(!hex.test(state)||!hex.test(browser)||!uuid.test(t.user)||!hex.test(t.session)||!opaque.test(t.nonce)||!opaque.test(t.verifier)||!Number.isSafeInteger(t.expires))throw Error("invalid transaction");
 const rows=await query("insert into oauth_dev_openai_transactions(state_digest,browser_digest,client_id,user_id,session_digest,nonce,verifier,expires_at) select $1,$2,$3,a.id,$5,$6,$7,to_timestamp($8::double precision/1000) from oauth_dev_openai_accounts a where a.id=$4::uuid and a.active and to_timestamp($8::double precision/1000)>now() and to_timestamp($8::double precision/1000)<=now()+interval '10 minutes' returning state_digest",[state,browser,client,t.user,t.session,t.nonce,t.verifier,String(t.expires)]);
 if(rows.length!==1)throw Error("transaction denied");
 },
 async consume(state,browser){
 if(!hex.test(state)||!hex.test(browser))return null;
 const rows=await query("delete from oauth_dev_openai_transactions where state_digest=$1 and browser_digest=$2 and client_id=$3 and expires_at>now() returning user_id::text as user,session_digest as session,nonce,verifier,(extract(epoch from expires_at)*1000)::bigint::text as expires",[state,browser,client]);
 if(rows.length!==1)return null;
 const r=rows[0],expires=Number(r.expires);
 if(typeof r.user!=="string"||!uuid.test(r.user)||typeof r.session!=="string"||!hex.test(r.session)||typeof r.nonce!=="string"||!opaque.test(r.nonce)||typeof r.verifier!=="string"||!opaque.test(r.verifier)||!Number.isSafeInteger(expires))return null;
 return {user:r.user,session:r.session,nonce:r.nonce,verifier:r.verifier,expires};
 }
 },async linkExisting(user,issuer,audience,subject){
 if(!uuid.test(user)||issuer!=="https://auth.openai.com"||audience!==client||!subject||subject.length>255)return "denied";
 const rows=await query("with active as (select id from oauth_dev_openai_accounts where id=$1::uuid and active for share), linked as (insert into oauth_dev_openai_links(issuer,client_id,subject,user_id) select $2,$3,$4,id from active on conflict(issuer,client_id,subject) do update set user_id=oauth_dev_openai_links.user_id where oauth_dev_openai_links.user_id=excluded.user_id returning user_id) select case when exists(select 1 from linked) then 'linked' when exists(select 1 from active) then 'conflict' else 'denied' end as status",[user,issuer,client,subject]);
 return rows.length===1&&(rows[0].status==="linked"||rows[0].status==="conflict")?rows[0].status:"denied";
 }};
}
