import {describe,it,expect,vi} from "vitest";
import {parseLegacySharedSlot,productionLegacySharedSlot,assertSharedGateInstalled} from "./meta-social-shared-slot.js";
const a={action:"claim",eventId:"11111111-1111-4111-8111-111111111111",revision:"social-003-abcdefgh",reviewKey:"s0review-123",parentReviewKey:null,kind:"offer"};
const b={action:"release",eventId:a.eventId,revision:a.revision,reviewKey:a.reviewKey,cleanupDone:true};
describe("shared legacy slot",()=>{
 it.each(["activity","offer","event","afisha","movie"])("admits legacy %s only",kind=>expect(parseLegacySharedSlot({...a,kind})).not.toBeNull());
 it.each([{kind:"master"},{revision:"social-003-prepared-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"},{parentReviewKey:a.reviewKey},{reviewKey:"s18:x"},{extra:"no"}])("rejects foreign scope %j",patch=>expect(parseLegacySharedSlot({...a,...patch})).toBeNull());
 it("partial cleanup cannot reach RPC",async()=>{const rpc=vi.fn(async()=>({data:true,error:null}));const db={rpc} as unknown as Parameters<typeof productionLegacySharedSlot>[0];expect(await productionLegacySharedSlot(db,{...b,cleanupDone:false})).toMatchObject({released:false});expect(rpc).not.toHaveBeenCalled();expect(await productionLegacySharedSlot(db,b)).toMatchObject({released:true});expect(rpc).toHaveBeenCalledWith("int009_social018_release_legacy",{p_event:a.eventId,p_revision:a.revision,p_key:a.reviewKey});});
 it("claim returns false safely under contention and never calls provider",async()=>{const rpc=vi.fn(async()=>({data:false,error:null}));const db={rpc} as unknown as Parameters<typeof productionLegacySharedSlot>[0];expect(await productionLegacySharedSlot(db,a)).toMatchObject({claimed:false});expect(rpc).toHaveBeenCalledWith("int009_social018_claim_legacy",{p_event:a.eventId,p_revision:a.revision,p_key:a.reviewKey,p_parent:null});});
 it("missing gate fails closed",async()=>{const db={from:()=>({select:()=>({eq:()=>({single:async()=>({data:null,error:{message:"missing"}})})})})} as unknown as Parameters<typeof assertSharedGateInstalled>[0];await expect(assertSharedGateInstalled(db)).rejects.toThrow("shared_gate_unavailable");});
});
