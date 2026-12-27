/** Direct device-to-Google only: no GO IRL API, no browser token persistence. */
import { parsePrivateHandoff, type PrivateHandoff } from "./privateHandoff";
import type { Masters002TechnicalBooking } from "./technicalBookingContract";

export const OWNED_CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events.owned";
export const GOOGLE_CALENDAR_SCOPES = [OWNED_CALENDAR_SCOPE, "openid", "email"].join(" ");
const emailScopes = new Set(["openid","email","https://www.googleapis.com/auth/userinfo.email",OWNED_CALENDAR_SCOPE]);
const eventsUrl="https://www.googleapis.com/calendar/v3/calendars/primary/events";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type GoogleCalendarAccess=Readonly<{token:string;expiresAt:number;email:string}>;
type Fetcher=typeof fetch;
type Guard=()=>void;
type RemoteEvent={id?:string;etag?:string;status?:string;extendedProperties?:{private?:Record<string,string>}};

const fail=(code:string)=>new Error(code);
const clean=(v:string)=>Array.from(v).filter(c=>c.charCodeAt(0)>=32||c==="\n").join("").trim();
export function verifyCalendarScopes(value:unknown) {
  if(typeof value!=="string")return false;
  const values=value.split(/\s+/).filter(Boolean);
  return values.includes(OWNED_CALENDAR_SCOPE)&&values.every(x=>emailScopes.has(x))&&(values.includes("email")||values.includes("https://www.googleapis.com/auth/userinfo.email"));
}
export async function getGoogleCalendarAccount(token:string,expiresIn:number,scope:unknown,fetcher:Fetcher=fetch,now=Date.now()):Promise<GoogleCalendarAccess>{
  if(!token||!Number.isFinite(expiresIn)||expiresIn<=60||!verifyCalendarScopes(scope))throw fail("google_calendar_scope_mismatch");
  const r=await fetcher("https://openidconnect.googleapis.com/v1/userinfo",{headers:{Authorization:`Bearer ${token}`},cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw fail("google_calendar_account_unverified");
  const data=await r.json() as {email?:unknown;email_verified?:unknown};
  if(typeof data.email!=="string"||!data.email.includes("@")||data.email_verified!==true)throw fail("google_calendar_account_unverified");
  return Object.freeze({token,email:data.email,expiresAt:now+Math.min(expiresIn,3600)*1000});
}
export const googlePrivateEventId=(bookingId:string)=>{
  if(!uuid.test(bookingId))throw fail("invalid_booking_id");
  return "goirl"+bookingId.replaceAll("-","").toLowerCase();
};
export const makePrivateGoogleEvent=(row:Masters002TechnicalBooking,card:PrivateHandoff,serviceName:string)=>{
  const validated=parsePrivateHandoff(JSON.stringify(card));
  if(row.status!=="confirmed"||validated.bookingId!==row.bookingId||validated.masterId!==row.masterId||!uuid.test(row.masterId)||!clean(serviceName)||!Number.isFinite(Date.parse(row.startsAtUtc))||!Number.isFinite(Date.parse(row.endsAtUtc))||Date.parse(row.endsAtUtc)<=Date.parse(row.startsAtUtc))throw fail("private_calendar_invalid_booking");
  return {
    id:googlePrivateEventId(row.bookingId),
    summary:clean(`${validated.fullName} — ${serviceName}`).slice(0,350),
    description:clean(`Контакт / Contact: ${validated.contact}`),
    start:{dateTime:new Date(row.startsAtUtc).toISOString()},
    end:{dateTime:new Date(row.endsAtUtc).toISOString()},
    visibility:"private",transparency:"opaque",
    extendedProperties:{private:{goIrlBookingId:row.bookingId,goIrlMasterId:row.masterId,goIrlSyncVersion:"device-v1"}},
  };
};
const owned=(event:RemoteEvent,row:Masters002TechnicalBooking)=>event.id===googlePrivateEventId(row.bookingId)&&event.extendedProperties?.private?.goIrlBookingId===row.bookingId&&event.extendedProperties?.private?.goIrlMasterId===row.masterId&&event.extendedProperties?.private?.goIrlSyncVersion==="device-v1";

export async function syncPrivateGoogleBooking(input:{row:Masters002TechnicalBooking;card?:PrivateHandoff;serviceName?:string},access:GoogleCalendarAccess,guard:Guard,fetcher:Fetcher=fetch):Promise<"created"|"updated"|"removed"|"absent"|"skipped"> {
  const {row,card,serviceName}=input;
  if(row.status==="pending")return "skipped";
  if(!uuid.test(row.masterId)||!uuid.test(row.bookingId))throw fail("private_calendar_invalid_booking");
  const eventId=googlePrivateEventId(row.bookingId);
  const url=`${eventsUrl}/${eventId}`;
  const request=async(path:string,method:string,body?:unknown,etag?:string)=>{
    guard();
    if(Date.now()>=access.expiresAt-30000)throw fail("google_calendar_token_expired");
    const r=await fetcher(path,{method,headers:{Authorization:`Bearer ${access.token}`,...(body?{"Content-Type":"application/json"}:{}),...(etag?{"If-Match":etag}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(12000)});
    guard();
    if(r.status===401)throw fail("google_calendar_token_expired");
    return r;
  };
  const get=async()=> {
    const r=await request(url+"?fields=id,etag,status,extendedProperties/private","GET");
    if(r.status===404||r.status===410)return null;
    if(!r.ok)throw fail("google_calendar_read_failed");
    const event=await r.json() as RemoteEvent;
    guard();
    if(!owned(event,row)||!event.etag||event.status==="cancelled")throw fail("google_calendar_event_conflict");
    return event;
  };
  if(["declined","cancelled","expired"].includes(row.status)){
    const old=await get();if(!old)return "absent";
    const response=await request(url+"?sendUpdates=none","DELETE",undefined,old.etag);
    if(!response.ok&&response.status!==404&&response.status!==410)throw fail("google_calendar_remove_failed");
    return "removed";
  }
  if(row.status!=="confirmed"||!card||!serviceName)return "skipped";
  const event=makePrivateGoogleEvent(row,card,serviceName);
  const old=await get();
  const fields="?sendUpdates=none&fields=id,status,extendedProperties/private";
  if(!old){
    const created=await request(eventsUrl+fields,"POST",event);
    if(created.status!==409){
      if(!created.ok)throw fail("google_calendar_create_failed");
      const result=await created.json() as RemoteEvent;guard();
      if(!owned(result,row)||result.status==="cancelled")throw fail("google_calendar_write_unverified");
      return "created";
    }
  }
  const current=old||await get();if(!current)throw fail("google_calendar_event_conflict");
  // Never overwrite unrelated Google events; optimistic ETag prevents lost updates.
  const {id: _id,...patch}=event;void _id;
  const updated=await request(url+fields,"PATCH",patch,current.etag);
  if(!updated.ok)throw fail("google_calendar_update_failed");
  const result=await updated.json() as RemoteEvent;guard();
  if(!owned(result,row)||result.status==="cancelled")throw fail("google_calendar_write_unverified");
  return "updated";
}
