import type {Query} from "./oauth-postgres-dev.js";
export function createDevAccountLookup(query:Query){
 return async(key:string)=>{
 if(!key||key.length>255)return null;
 const rows=await query("select id,user_key from oauth_dev_accounts where user_key=$1",[key]);
 return rows.length===1?{id:String(rows[0].id),user_key:String(rows[0].user_key)}:null;
 };
}
