import postgres from "npm:postgres@3.4.7";
import { handleCpbotLive } from "./cpbotLivePublication.ts";
const PROD="https://tygfsvjkznypilfyyvdc.supabase.co";
const ROLE="cpbot_live_edge";
type Provider=<T>(method:string,body:FormData)=>Promise<T>;
export async function dispatchCpbotLiveEdge(request:Request,projectUrl:string,botToken:string,telegram:Provider) {
  const secret=Deno.env.get("CPBOT_LIVE_HMAC")??"", ca=Deno.env.get("CPBOT_LIVE_CA")??"",
        anonKey=Deno.env.get("SUPABASE_ANON_KEY")??"";
  let dsn:URL|null=null;
  try {const x=new URL(Deno.env.get("CPBOT_LIVE_DSN")??"");
    if(x.protocol==="postgresql:"&&x.hostname==="db.tygfsvjkznypilfyyvdc.supabase.co"&&x.port==="5432"&&
       x.username===ROLE&&x.pathname==="/postgres"&&x.password.length>=32&&!x.search&&!x.hash)dsn=x;
  }catch{/* closed */}
  if(Deno.env.get("CPBOT_LIVE_ENABLED")!=="true"||projectUrl!==PROD||!dsn||!ca.includes("BEGIN CERTIFICATE")||
    !/^[a-f0-9]{64}$/.test(secret)||!anonKey||!botToken)
    return Response.json({status:"hold",code:"LIVE_DISABLED",externalSends:0,retryAllowed:false},{status:503});
  const sql=postgres(dsn.href,{ssl:{ca,rejectUnauthorized:true},max:1,prepare:false,connect_timeout:10,idle_timeout:5,max_lifetime:60});
  try{return await handleCpbotLive(request,{enabled:true,projectUrl,secret,anonKey,telegram,
    port:async(op,w,d,p={})=>{
      const rows=await sql`select cpbot_live.port(${op},${JSON.stringify(w)}::text::jsonb,${d},${JSON.stringify(p)}::text::jsonb) as result`;
      return rows[0]?.result??{status:"HOLD"};
    }});
  }finally{await sql.end({timeout:1});}
}
