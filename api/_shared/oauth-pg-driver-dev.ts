import type {Query} from "./oauth-postgres-dev.js";
// Inject a dedicated DEV pg Pool. Never construct from production environment.
export interface DevPgPool {query(text:string,values:string[]):Promise<{rows:Record<string,unknown>[]}>}
export function createDevPgQuery(pool:DevPgPool):Query{
 return async(sql,params)=> (await pool.query(sql,[...params])).rows;
}
