// Only these verified GO IRL projects. Never transmit worker credentials to a redirect.
const PROJECTS:Readonly<Record<string,string>>=Object.freeze({test:"fgajrdwtpvmhgnxhwjqs.supabase.co",production:"tygfsvjkznypilfyyvdc.supabase.co"});
const decodeJwt=(token:string):Record<string,unknown>=>{
 const p=token.split(".");if(p.length!==3||p.some(x=>!x))throw Error("invalid_token_shape");
 const b=p[1].replace(/-/g,"+").replace(/_/g,"/");const val=JSON.parse(atob(b.padEnd(Math.ceil(b.length/4)*4,"=")));
 if(!val||typeof val!=="object")throw Error("invalid_token_claims");
 return val;
};
export function validateConnection(project:string,url:string,apikey:string):{base:string;apikey:string}{
 const u=new URL(url);
 if(!Object.hasOwn(PROJECTS,project)||u.protocol!=="https:"||u.hostname!==PROJECTS[project]||u.port||u.username||u.password||u.pathname!=="/"||u.search||u.hash)
 throw Error("unapproved_supabase_origin");
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(apikey)&&decodeJwt(apikey).role!=="anon")throw Error("not_public_api_key");
 return {base:u.origin,apikey};
}
export function validateWorkerToken(token:string,workerUid:string):string{
 const c=decodeJwt(token);if(c.role!=="authenticated"||c.sub!==workerUid)throw Error("worker_token_identity_mismatch");
 return token;
}
