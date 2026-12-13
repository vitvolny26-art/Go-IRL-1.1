import {postgresOAuthStore,type Query} from "./oauth-postgres-dev.js";
import {createConsentFlow} from "./oauth-consent-dev.js";
import {createDevTokens,authenticatedDevMcp} from "./oauth-token-dev.js";
import {mcpHandler} from "./go-irl-mcp.js";
// Isolated composition only; no public routing or production credentials.
export function createDevOAuthStack(config:{sessionSecret:string;tokenKey:Buffer;issuer:string;origin:string;redirects:Readonly<Record<string,readonly string[]>>;query?:Query;lookup:Parameters<typeof createConsentFlow>[1]},handler=mcpHandler(undefined,undefined,{modernDevWire:true})){
 if(!config.sessionSecret||config.tokenKey.equals(Buffer.from(config.sessionSecret)))throw Error("invalid_configuration");
 const tokens=createDevTokens(config.tokenKey,config.issuer,config.issuer+"/mcp");
 return {...createConsentFlow(config.sessionSecret,config.lookup,config.redirects,config.origin,tokens.issue,config.query?postgresOAuthStore(config.query,config.redirects,config.issuer+"/mcp"):undefined),mcp:authenticatedDevMcp(tokens.verify,handler)};
}
