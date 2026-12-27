import { afterEach, describe, expect, it, vi } from "vitest";
import { calendarHandoffMatches, isEmbeddedCalendarContext, openPrivateCalendarBrowser, privateCalendarBrowserUrl, readCalendarBrowserHandoff } from "./googleCalendarBrowserHandoff";
import { createGoogleWebAuthStartRequest, navigateAfterWebSignIn } from "../auth/webAuthFlow";
const profile="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const other="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const url=`https://go-irl.fun/beauty/workspace#calendar-connect=${profile}`;
afterEach(()=>vi.unstubAllGlobals());
describe("Telegram to private Google Calendar browser handoff",()=>{
  it("opens the fixed canonical workspace with no credentials, search params or private card",()=>{
    expect(privateCalendarBrowserUrl(profile)).toBe(url);
    expect(new URL(url).search).toBe("");
    expect(()=>privateCalendarBrowserUrl("https://evil.invalid")).toThrow();
    expect(()=>privateCalendarBrowserUrl(profile+"&token=fixture")).toThrow();
  });
  it("recognizes only a precise workspace fragment, not arbitrary targets",()=>{
    expect(readCalendarBrowserHandoff("/beauty/workspace",new URL(url).hash)).toBe(profile);
    expect(readCalendarBrowserHandoff("/services",new URL(url).hash)).toBeNull();
    expect(readCalendarBrowserHandoff("/beauty/workspace","#calendar-connect="+profile+"&token=fixture")).toBeNull();
  });
  it("requires the authenticated browser profile to match, including missing server ID",()=>{
    expect(calendarHandoffMatches(profile,profile)).toBe(true);
    expect(calendarHandoffMatches(profile,other)).toBe(false);
    expect(calendarHandoffMatches(profile,undefined)).toBe(false);
    expect(calendarHandoffMatches(null,undefined)).toBe(true);
  });
  it("detects genuine Telegram and never treats an empty Telegram SDK as embedded",()=>{
    vi.stubGlobal("window",{Telegram:{WebApp:{initDataUnsafe:{}}}});
    vi.stubGlobal("navigator",{userAgent:"Chrome"});
    expect(isEmbeddedCalendarContext()).toBe(false);
    vi.stubGlobal("window",{Telegram:{WebApp:{initData:"signed-init-data"}}});
    expect(isEmbeddedCalendarContext()).toBe(true);
    vi.stubGlobal("window",{});
    vi.stubGlobal("navigator",{userAgent:"Telegram WebView"});
    expect(isEmbeddedCalendarContext()).toBe(true);
  });
  it("uses Telegram external openLink with no Instant View rather than a Google OAuth URL",()=>{
    const openLink=vi.fn();
    vi.stubGlobal("window",{Telegram:{WebApp:{openLink}}});
    expect(openPrivateCalendarBrowser(profile)).toBe(true);
    expect(openLink).toHaveBeenCalledExactlyOnceWith(url,{try_instant_view:false});
    expect(openPrivateCalendarBrowser("bad")).toBe(false);
    vi.stubGlobal("window",{Telegram:{WebApp:{}}});
    expect(openPrivateCalendarBrowser(profile)).toBe(false);
  });
  it("preserves the handoff through ordinary GO IRL sign-in and uses a new document",()=>{
    const auth=createGoogleWebAuthStartRequest(url,"https://go-irl.fun");
    expect(auth.returnTo).toBe("/beauty/workspace#calendar-connect="+profile);
    expect(auth.queryParams).toEqual({prompt:"select_account"});
    const history={replaceState:vi.fn()}, location={replace:vi.fn()};
    navigateAfterWebSignIn({history,location},auth.returnTo);
    expect(location.replace).toHaveBeenCalledExactlyOnceWith(auth.returnTo);
    expect(history.replaceState).not.toHaveBeenCalled();
  });
});
