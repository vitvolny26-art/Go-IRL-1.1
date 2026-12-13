// Metadata fixture only; do not advertise until endpoints are operational.
export function devOAuthMetadata(issuer:string){
 const u=new URL(issuer);
 if(u.protocol!=="https:"||u.origin!==issuer||u.username||u.password)throw Error("invalid_issuer");
 return {issuer,authorization_response_iss_parameter_supported:true,authorization_endpoint:issuer+"/oauth/authorize",token_endpoint:issuer+"/oauth/token",response_types_supported:["code"],grant_types_supported:["authorization_code"],code_challenge_methods_supported:["S256"],token_endpoint_auth_methods_supported:["none"]};
}
