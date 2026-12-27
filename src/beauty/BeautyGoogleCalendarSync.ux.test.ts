import {describe, expect,it} from "vitest";
import {readFileSync} from "node:fs";
import syncSource from "./BeautyGoogleCalendarSync.tsx?raw";
import masterSource from "./BeautyMasterWorkspacePage.tsx?raw";
import inboxSource from "../masters002/Masters002PrivateInbox.tsx?raw";
import panelSource from "../masters002/PrivateGoogleCalendarPanel.tsx?raw";
import apiSource from "../masters002/privateGoogleCalendar.ts?raw";
const edge=readFileSync(new URL("../../supabase/functions/beautyGoogleCalendar/index.ts",import.meta.url),"utf8");
describe("private Google Calendar UI and server boundary",()=>{
 it("moves real full sync to account-scoped appointments",()=>{
   expect(syncSource).toContain("«Записи»");
   expect(masterSource).toContain("<Masters002PrivateInbox scope={scope} services={workspace.services} language={language}");
   expect(inboxSource).toContain('hidden={view!=="appointments"}><PrivateGoogleCalendarPanel');
   expect(panelSource).toContain("assertBeautyWorkspaceScope(scope)");
   expect(panelSource).toContain("trustedAuthSessionChangedEvent");
 });
 it("GIS token is requested on explicit gesture and remains only in browser memory",()=>{
   expect(panelSource).toContain("https://accounts.google.com/gsi/client");
   expect(panelSource).toContain("include_granted_scopes:false");
   expect(panelSource).toContain('requestAccessToken({prompt:"select_account"})');
   expect(panelSource).not.toMatch(/localStorage\.setItem|sessionStorage/);
   expect(apiSource).toContain("https://www.googleapis.com/calendar/v3/calendars/primary/events");
   expect(apiSource).toContain("https://www.googleapis.com/auth/calendar.events.owned");
   expect(apiSource).toContain('visibility:"private"');
 });
 it("server config is test gated and old PII/export path removed",()=>{
   expect(edge).toContain("GO_IRL_GOOGLE_PRIVATE_SYNC_TEST_USERS");
   expect(edge).toContain("GO_IRL_GOOGLE_PRIVATE_SYNC_PUBLIC_APPROVED");
   expect(edge).toContain('clientId:requiredEnv("GOOGLE_CALENDAR_CLIENT_ID")');
   expect(edge).not.toContain("beauty_bookings");
   expect(edge).not.toContain("client_name_snapshot");
   expect(edge).not.toContain("calendar/v3");
   expect(edge).not.toContain("oauth2.googleapis.com/token");
   expect(edge).toContain("google_calendar_device_sync_only");
 });
});
