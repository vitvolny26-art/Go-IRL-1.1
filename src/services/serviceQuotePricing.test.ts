import { describe, expect, it, vi } from "vitest";
import { formatServicePrice, validFinalQuote } from "./serviceQuotePricing";
import { submitServiceBooking } from "./servicesBookingMutationRepository";
import { transitionProfessionalServiceBooking } from "./servicesBookingProfessionalRepository";
import { createDefaultBeautyWorkspace, canEnableAutomaticBooking, withBeautyServices } from "../beauty/beautySetupModel";
import type { Language } from "../types";
const input = {
  profileId:"00000000-0000-4000-8000-000000000001",serviceId:"00000000-0000-4000-8000-000000000002",professionalName:"Fixture",serviceName:"Color",clientName:"Fixture",clientContact:"Fixture",contactBeforeConfirmation:false,date:"2027-01-04",time:"09:00",durationMinutes:120,priceCzk:1200,priceKind:"from" as const,currency:"CZK" as const,publicLocation:"Fixture",idempotencyKey:"fixture-0123456789",
};
const auth=async()=>({source:"trusted-provider"});
describe("Starting price quote contract",()=>{
  it("labels from price in all six languages and leaves fixed numeric price unchanged",()=>{
    const expected={ru:"от",uk:"від",cs:"od",en:"from",pl:"od",sk:"od"};
    for(const [lang,prefix] of Object.entries(expected)){
      expect(formatServicePrice(1200,"CZK","from",lang as Language)).toBe(prefix+" 1200 CZK");
      expect(formatServicePrice(1600,"CZK","fixed",lang as Language)).toBe("1600 CZK");
    }
  });
  it.each(["","0","1199","1200.1","1e4","100001","NaN"," "])("rejects invalid final amount %s",value=>expect(validFinalQuote(value,1200)).toBe(false));
  it("accepts explicit valid integer final and refuses missing starting quote",()=>{
    expect(validFinalQuote("1200",1200)).toBe(true);expect(validFinalQuote("1600",1200)).toBe(true);expect(validFinalQuote("1600",0)).toBe(false);
  });
  it("requests actual matching starting-price RPC, never v2 or local fallback",async()=>{
    const rpc=vi.fn<(name:string,args?:Record<string,unknown>)=>Promise<{data:unknown;error:null}>>(async()=>({data:[{result:"created",booking_id:"fixture",booking_status:"pending"}],error:null}));
    const local=vi.fn();
    const result=await submitServiceBooking(input,{browserMock:false,initializeAuth:auth,client:{rpc},createLocal:local});
    expect(result.bookingStatus).toBe("pending");expect(rpc).toHaveBeenCalledOnce();expect(rpc.mock.calls[0]?.[0]).toBe("go_irl_create_beauty_booking_v3");expect(rpc.mock.calls[0]?.[1]).toMatchObject({p_expected_price_kind:"from",p_expected_price_czk:1200});expect(local).not.toHaveBeenCalled();
  });
  it("rejects unavailable quote RPC or unauthenticated mock without local mutation",async()=>{
    const rpc=vi.fn(async()=>({data:null,error:{code:"PGRST202"}}));const local=vi.fn();
    await expect(submitServiceBooking(input,{browserMock:false,initializeAuth:auth,client:{rpc},createLocal:local})).rejects.toThrow("beauty_quote_contract_unavailable");
    expect(rpc).toHaveBeenCalledOnce();expect(local).not.toHaveBeenCalled();
    await expect(submitServiceBooking(input,{browserMock:true,createLocal:local})).rejects.toThrow("beauty_quote_requires_server");
    await expect(submitServiceBooking(input,{browserMock:false,initializeAuth:async()=>null,createLocal:local})).rejects.toThrow("beauty_quote_requires_server");
  });
  it("confirms quoted request only via owner final-price CAS RPC",async()=>{
    const rpc=vi.fn(async()=>({data:[{result:"changed",booking_id:"fixture",booking_status:"confirmed",updated_at:"2027-01-01"}],error:null}));
    const updateLocal=vi.fn();
    const base={bookingId:"fixture",expectedStatus:"pending" as const,targetStatus:"confirmed" as const,expectedUpdatedAt:"2026-12-26",finalPriceCzk:1600};
    const result=await transitionProfessionalServiceBooking({...base,source:"server"},{browserMock:false,initializeAuth:auth,client:{rpc},updateLocal});
    expect(result.result).toBe("changed");expect(rpc).toHaveBeenCalledWith("go_irl_confirm_beauty_booking_quote",{p_booking_id:"fixture",p_expected_updated_at:"2026-12-26",p_final_price_czk:1600});expect(updateLocal).not.toHaveBeenCalled();
    await expect(transitionProfessionalServiceBooking({...base,source:"browser-local"},{browserMock:true,updateLocal})).rejects.toThrow("beauty_quote_requires_server");
  });
  it("active starting-price service disables automatic booking despite verified calendar",()=>{
    const b=createDefaultBeautyWorkspace("en");
    const w=withBeautyServices({...b,calendarSync:{...b.calendarSync,provider:"google",connected:true,verified:true},profile:{...b.profile,contact:"fixture"}},[{...b.services[0],active:true,durationMinutes:60,priceCzk:1200,priceKind:"from"}]);
    expect(canEnableAutomaticBooking(withBeautyServices(w,w.services.map(item=>({...item,priceKind:"fixed" as const}))))).toBe(true);
    expect(canEnableAutomaticBooking(w)).toBe(false);
  });
});
