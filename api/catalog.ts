import {mcpHandler} from "./_shared/go-irl-mcp.js";
import {publicApi, publicRpc} from "./_shared/unified-public-api.js";

// Dedicated public read-only transport. Legacy /api/v1/events and Meta routes remain unchanged.
const catalog = publicApi(publicRpc);
const mcp = mcpHandler(catalog);
const allowed = new Set(["cities","movies","screenings","events","search","services","activities","offers"]);
export default {
  async fetch(request:Request):Promise<Response> {
    const url = new URL(request.url);
    const route = url.searchParams.get("route");
    if (route === "mcp") return mcp(request);
    if (!route || !allowed.has(route)) return new Response(null,{status:404,headers:{"Cache-Control":"no-store"}});
    const target = new URL(url);
    target.pathname = `/api/v1/${route}`;
    target.searchParams.delete("route");
    return catalog(new Request(target, request));
  },
};
