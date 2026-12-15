import { act,createElement } from "react";
import { expect,test,vi } from "vitest";

const auth=vi.hoisted(()=>({bearer:"fixture-owner"}));
vi.mock("../authSession",()=>({
  getCurrentAuthSession:()=>({accessToken:auth.bearer}),
  getTrustedAccessToken:async()=>auth.bearer,
  trustedAuthSessionChangedEvent:"go-irl:trusted-auth-session-changed",
}));
const domPath=process.env.MASTER001_DOM_MODULE;
test.skipIf(!domPath)("existing price editor loads a Telegram draft and drops it on session change",async()=>{
  const {Window}=await import(/* @vite-ignore */ domPath!);
  const w=new Window({url:"https://go-irl.fun"});
  for(const key of ["window","document","navigator","HTMLElement","HTMLInputElement","Event","MouseEvent"] as const) {
    vi.stubGlobal(key,key==="window"?w:w[key]);
  }
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT",true);
  const {createRoot}=await import("react-dom/client");
  const {Master001CabinetPriceDraftPanel}=await import("./Master001CabinetPriceDraftPanel");
  const fetcher=vi.fn(async (url:string, init:RequestInit)=>{
    expect(url).toBe("/api/admin/session");
    if(new Headers(init.headers).get("authorization")!=="Bearer fixture-owner") return new Response(null,{status:404});
    const {action,sourceKey}=JSON.parse(String(init.body));
    if(action==="master001_review_status") return Response.json({enabled:true,expiresAtMs:Date.now()+60_000});
    expect(sourceKey).toBe("master:77");
    return Response.json({status:"needs_review",priceText:"Стрижка | 500 Kč | 45 мин",exactAddress:"Условный адрес",issues:[]});
  });
  vi.stubGlobal("fetch",fetcher);
  const host=document.createElement("main");document.body.appendChild(host);const root=createRoot(host);
  try{
    await act(async()=>root.render(createElement(Master001CabinetPriceDraftPanel)));
    const input=host.querySelector<HTMLInputElement>("input[placeholder='master:123']")!;
    expect(input).not.toBeNull();
    await act(async()=>{
      Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,"value")!.set!.call(input,"master:77");
      input.dispatchEvent(new w.Event("input",{bubbles:true}));
    });
    const button=[...host.querySelectorAll("button")].find((item)=>item.textContent==="Открыть на ручную проверку")!;
    expect(button.disabled).toBe(false);
    await act(async()=>button.click());
    expect(host.querySelector("textarea")?.value).toContain("Стрижка");
    expect([...host.querySelectorAll("input")].some((item)=>item.value==="Условный адрес")).toBe(true);
    expect([...host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")].every((item)=>!item.checked)).toBe(true);
    await act(async()=>{
      auth.bearer="another";
      window.dispatchEvent(new w.Event("go-irl:trusted-auth-session-changed"));
    });
    expect(host.querySelector("input[placeholder='master:123']")).toBeNull();
    expect(host.querySelector("textarea")?.value).not.toContain("Стрижка");
    expect([...host.querySelectorAll("input")].some((item)=>item.value==="Условный адрес")).toBe(false);
  } finally {await act(async()=>root.unmount()); await w.close();vi.unstubAllGlobals();}
});
