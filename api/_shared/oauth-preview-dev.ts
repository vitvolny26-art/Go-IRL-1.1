import {ciCatalogMcp} from "./mcp-ci-oidc-dev.js";
import {createRequire} from "node:module";
import {createDevDispatcher} from "./oauth-dispatcher-dev.js";
import type {DevPgPool} from "./oauth-pg-driver-dev.js";
import {exactRedirect} from "./oauth-pkce.js";
import {createDevSessionAdapter} from "./oauth-session-adapter-dev.js";
import {createDevAccountLookup} from "./oauth-account-lookup-dev.js";
import {createDevPgQuery} from "./oauth-pg-driver-dev.js";

import {googleStartPath,googleCallbackPath,testSupabaseOrigin} from "./oauth-google-dev.js";

const project="fgajrdwtpvmhgnxhwjqs";
const poolerHost="aws-1-eu-west-3.pooler.supabase.com";
// Public trust anchor from Supabase TEST Database Settings > Download certificate.
// https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
const supabaseRootCA=`-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----
`;
const routes=new Map([
  ["int004-google-start",googleStartPath],["int004-google-callback",googleCallbackPath],
  ["int004-session","/oauth/session"],["int004-authorize","/oauth/authorize"],["int004-consent","/oauth/consent"],
  ["int004-token","/oauth/token"],["int004-server","/.well-known/oauth-authorization-server"],
  ["int004-resource","/.well-known/oauth-protected-resource/mcp"],["mcp","/mcp"]
]);
const disabled=()=>new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
let dispatch:ReturnType<typeof createDevDispatcher>|undefined;
let session:ReturnType<typeof createDevSessionAdapter>|undefined;

// TEST connection method and host verified in the Supabase Connect dialog.
export function testPoolOptions(password:string){
  return {host:poolerHost,port:6543,database:"postgres",
    user:"int004_oauth_login."+project,password,ssl:{ca:supabaseRootCA,servername:poolerHost,rejectUnauthorized:true},max:2,
    connectionTimeoutMillis:3000,idleTimeoutMillis:10000,query_timeout:4000};
}

export function previewConfig(env:NodeJS.ProcessEnv){
  if(env.VERCEL_ENV!=="preview" || env.VERCEL_GIT_COMMIT_REF!=="dev/int002-mcp-reconcile" ||
    env.INT004_TEST_PROJECT_REF!==project || !env.VERCEL_URL?.match(/^[a-z0-9-]+\.vercel\.app$/)) return null;
  const {INT004_CLIENT_ID:client,INT004_REDIRECT_URI:uri,INT004_SESSION_SECRET:sessionSecret,
    INT004_TOKEN_KEY:key,INT004_DB_PASSWORD:password}=env;
  if(!client || !/^[A-Za-z0-9_.:-]{1,128}$/.test(client) || !uri || !exactRedirect(uri,[uri]) ||
     !sessionSecret || sessionSecret.length<32 || !key || key.length<32 || key===sessionSecret || !password) return null;
  const googlePublicKey=env.INT004_GOOGLE_LOGIN==="true"&&env.VITE_SUPABASE_URL===testSupabaseOrigin&&
    /^sb_publishable_[A-Za-z0-9_-]+$/.test(env.VITE_SUPABASE_PUBLISHABLE_KEY??"")?env.VITE_SUPABASE_PUBLISHABLE_KEY:undefined;
  return {googlePublicKey,issuer:"https://"+env.VERCEL_URL,redirects:{[client]:[uri]},sessionSecret,tokenKey:Buffer.from(key),password};
}

// Keep the existing public catalog transport when the pilot is not configured.
export async function previewOAuth(request:Request,route:string):Promise<Response|null>{
  const path=routes.get(route);
  if(!path) return null;
  const config=previewConfig(process.env);
  const ci = path==="/mcp" && request.headers.get("x-go-irl-ci")==="1";
  if(!config) return route==="mcp" && !ci ? null : disabled();
  const url=new URL(request.url);
  if(url.origin!==config.issuer || url.searchParams.getAll("route").length!==1) return disabled();
  url.searchParams.delete("route");
  url.pathname=path;
  try {
    if(ci) {
      return await ciCatalogMcp(new Request(url,request),config.issuer,process.env);
    }
    if(!dispatch){
      const {password,...options}=config;
      // Keep the loader binding explicit so Vercel Node File Trace packages pg.
      const loadPackage=createRequire(import.meta.url);
      const Pool=loadPackage("pg").Pool;
      const pool=new Pool(testPoolOptions(password));
      // Idle clients can fail independently of an in-flight query.
      pool.on("error",()=>console.warn("[INT004] TEST database idle connection lost"));
      const devPool:DevPgPool=pool;
      dispatch=createDevDispatcher({...options,environment:"development",pool:devPool});
      session=createDevSessionAdapter(config.issuer,config.sessionSecret,createDevAccountLookup(createDevPgQuery(devPool)));
    }
    if(path==="/oauth/session") return await session!(new Request(url,request));
    return await dispatch(new Request(url,request));
  } catch {return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
}
