import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({ authorize:vi.fn(), createDependencies:vi.fn(), run:vi.fn(), loadCard:vi.fn(), readRecord:vi.fn() }));
vi.mock("../../../api/_shared/admin-authorization.js",()=>({authorizeAdminRequest:mocks.authorize,productionAdminAuthorizationDependencies:()=>({})}));
vi.mock("../../../api/_shared/admin-role-actions.js",()=>({executeAdminRoleAction:vi.fn(),productionAdminRoleActionDependencies:vi.fn()}));
vi.mock("../../../api/_shared/beauty-master-requests.js",()=>({fetchBeautyMasterRequests:vi.fn()}));
vi.mock("../../../api/_shared/instagram-publisher-readiness.js",()=>({checkInstagramPublisherReadiness:vi.fn()}));
vi.mock("../../../api/_shared/social-publishing.js",()=>({publishSocialEvent:vi.fn()}));
vi.mock("../../../api/_shared/instagram-city-poster-pilot.js",()=>({productionPilotDependencies:mocks.createDependencies,runInstagramPilot:mocks.run,PILOT_EVENT_ID:"3bc82571-fad6-43eb-9420-c8ca4e76d903",PILOT_ACTIVITY_ID:"7fe44af4-a238-4e95-9abc-883d05cd5dff"}));
vi.mock("../../../api/_shared/vercel-handler.js",()=>({createVercelHandler:(handler:unknown)=>handler}));
import { handleAdminSession } from "../../../api/admin/session.js";
const req=(method:string,body?:unknown)=>new Request("https://go-irl.fun/api/admin/session?probe=instagram-city-poster-pilot",{method,headers:{"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
describe("Instagram catalogue pilot admin route",()=>{
 beforeEach(()=>{
   vi.resetAllMocks();
   mocks.authorize.mockResolvedValue({ok:true,role:"superadmin"});
   mocks.createDependencies.mockReturnValue({loadCard:mocks.loadCard,readRecord:mocks.readRecord});
   mocks.loadCard.mockResolvedValue({fingerprint:"a".repeat(64)});
   mocks.readRecord.mockResolvedValue(null);
   mocks.run.mockResolvedValue({status:200,body:{status:"published",mediaId:"test"}});
 });
 it("rejects unauthorized and non-superadmin before production dependencies",async()=>{
   mocks.authorize.mockResolvedValueOnce({ok:false,status:401,error:"access_denied"});
   expect((await handleAdminSession(req("GET"))).status).toBe(401);
   mocks.authorize.mockResolvedValueOnce({ok:true,role:"admin"});
   expect((await handleAdminSession(req("POST",{confirm:true,fingerprint:"a".repeat(64)}))).status).toBe(403);
   expect(mocks.createDependencies).not.toHaveBeenCalled();
 });
 it("preview is read-only and requires explicit confirmation to publish",async()=>{
   expect((await handleAdminSession(req("GET"))).status).toBe(200);
   expect(mocks.run).not.toHaveBeenCalled();
   expect((await handleAdminSession(req("POST",{fingerprint:"a".repeat(64)}))).status).toBe(400);
   expect(mocks.run).not.toHaveBeenCalled();
   expect((await handleAdminSession(req("POST",{confirm:true,fingerprint:"a".repeat(64)}))).status).toBe(200);
   expect(mocks.run).toHaveBeenCalledTimes(1);
 });
});