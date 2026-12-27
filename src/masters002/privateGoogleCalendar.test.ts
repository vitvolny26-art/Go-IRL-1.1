import {describe,it,expect,vi} from "vitest";
import {makePrivateGoogleEvent,googlePrivateEventId,getGoogleCalendarAccount,syncPrivateGoogleBooking,OWNED_CALENDAR_SCOPE,verifyCalendarScopes} from "./privateGoogleCalendar";
import type {Masters002TechnicalBooking} from "./technicalBookingContract";
const row:Masters002TechnicalBooking={bookingId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",masterId:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",clientId:"fixture",serviceId:"fixture",startsAtUtc:"2026-12-28T10:00:00Z",endsAtUtc:"2026-12-28T11:00:00Z",status:"confirmed",updatedAtUtc:"2026-12-27T10:00:00Z"};
const card={version:1 as const,bookingId:row.bookingId,masterId:row.masterId,fullName:"Example Client",contact:"fixture phone",contactBeforeConfirmation:false};
const serviceName="Haircut + colour";
const access={token:"synthetic-not-real",email:"test@example.invalid",expiresAt:Date.now()+300000};
const event=makePrivateGoogleEvent(row,card,serviceName);
const response=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status});
const existing={id:event.id,etag:'"v1"',status:"confirmed",extendedProperties:event.extendedProperties};
const input={row,card,serviceName};
describe("device-only full private Google Calendar sync",()=>{
 it("uses exact owned scope and rejects broader calendar scope",()=>{expect(verifyCalendarScopes(OWNED_CALENDAR_SCOPE+" openid email")).toBe(true);expect(verifyCalendarScopes(OWNED_CALENDAR_SCOPE+" openid email https://www.googleapis.com/auth/calendar")).toBe(false);expect(verifyCalendarScopes("openid email")).toBe(false);});
 it("verifies selected Google account using direct userinfo only",async()=>{
  const f=vi.fn<typeof fetch>().mockResolvedValue(response({email:"test@example.invalid",email_verified:true}));
  const x=await getGoogleCalendarAccount("synthetic",3600,OWNED_CALENDAR_SCOPE+" openid email",f as typeof fetch);
  expect(x.email).toBe("test@example.invalid");expect(f.mock.calls[0]?.[0]).toBe("https://openidconnect.googleapis.com/v1/userinfo");
 });
 it("builds complete private event; no attendee invitations or unrelated identifiers",()=>{expect(event.summary).toBe("Example Client — Haircut + colour");expect(event.description).toContain("fixture phone");expect(event.start.dateTime).toBe("2026-12-28T10:00:00.000Z");expect(event.visibility).toBe("private");expect(event).not.toHaveProperty("attendees");expect(event.id).toBe(googlePrivateEventId(row.bookingId));expect(()=>makePrivateGoogleEvent(row,{...card,masterId:"cccccccc-cccc-4ccc-8ccc-cccccccccccc"},serviceName)).toThrow();});
 it("creates only directly at Google and never includes private names in URL",async()=>{
   const f=vi.fn<typeof fetch>().mockResolvedValueOnce(response({},404)).mockResolvedValueOnce(response(existing));
   expect(await syncPrivateGoogleBooking(input,access,()=>{},f)).toBe("created");
   const [url,init]=f.mock.calls[1];expect(String(url)).toMatch(/^https:\/\/www.googleapis.com\/calendar\/v3\/calendars\/primary\/events\?/);expect(String(url)).not.toContain(card.fullName);expect(JSON.parse(String(init?.body))).toEqual(event);expect(url).toContain("sendUpdates=none");
 });
 it("updates same event with exact owner marker and ETag, idempotent on subsequent sync",async()=>{
   const f=vi.fn<typeof fetch>().mockResolvedValueOnce(response(existing)).mockResolvedValueOnce(response(existing));
   expect(await syncPrivateGoogleBooking(input,access,()=>{},f)).toBe("updated");expect(f.mock.calls[1][1]?.method).toBe("PATCH");expect(new Headers(f.mock.calls[1][1]?.headers).get("If-Match")).toBe('"v1"');
 });
 it("handles simultaneous insert 409 by verifying owner before update",async()=>{const f=vi.fn<typeof fetch>().mockResolvedValueOnce(response({},404)).mockResolvedValueOnce(response({},409)).mockResolvedValueOnce(response(existing)).mockResolvedValueOnce(response(existing));expect(await syncPrivateGoogleBooking(input,access,()=>{},f)).toBe("updated");expect(f.mock.calls[3][1]?.method).toBe("PATCH");});
 it("never overwrites an unrelated event or a cancelled tombstone",async()=>{for(const candidate of [{...existing,extendedProperties:{private:{goIrlMasterId:"other"}}},{...existing,status:"cancelled"}]){const f=vi.fn<typeof fetch>().mockResolvedValue(response(candidate));await expect(syncPrivateGoogleBooking(input,access,()=>{},f)).rejects.toThrow("google_calendar_event_conflict");expect(f).toHaveBeenCalledTimes(1);}});
 it("cancellation deletes only the matching marked event",async()=>{const f=vi.fn<typeof fetch>().mockResolvedValueOnce(response(existing)).mockResolvedValueOnce(new Response(null,{status:204}));expect(await syncPrivateGoogleBooking({row:{...row,status:"cancelled"}},access,()=>{},f)).toBe("removed");expect(f.mock.calls[1][1]?.method).toBe("DELETE");expect(f.mock.calls[1][1]?.body).toBeUndefined();});
 it("pending and missing cards never create events",async()=>{const f=vi.fn<typeof fetch>();expect(await syncPrivateGoogleBooking({row:{...row,status:"pending"},card,serviceName},access,()=>{},f)).toBe("skipped");expect(await syncPrivateGoogleBooking({row},access,()=>{},f)).toBe("skipped");expect(f).not.toHaveBeenCalled();});
 it("scope change or expired token prevents writes, and raw provider errors never escape",async()=>{const f=vi.fn<typeof fetch>().mockResolvedValue(response({secret:"not show"},401));await expect(syncPrivateGoogleBooking(input,access,()=>{},f)).rejects.toThrow("google_calendar_token_expired");const empty=vi.fn<typeof fetch>();await expect(syncPrivateGoogleBooking(input,access,()=>{throw Error("scope_changed")},empty)).rejects.toThrow("scope_changed");expect(empty).not.toHaveBeenCalled();});
});
