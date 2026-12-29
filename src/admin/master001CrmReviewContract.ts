export const master001CrmRequestIdPattern = /^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/;
export const isMaster001CrmRequestId = (value: unknown): value is string =>
  typeof value === "string" && master001CrmRequestIdPattern.test(value);

export type Master001CrmReceipt = { requestId: string; checkedAt: string; status: "verified" };
export type Master001CrmReview = Master001CrmReceipt & {
  zohoLeadId: string;
  profession: "hairdresser" | "barber" | "nails" | "massage" | "other";
  otherProfession: string;
  city: string;
  language: "ru" | "uk" | "cs" | "en" | "pl" | "sk";
  policyVersion: string;
  profile: {
    display_name: string; public_location: string; exact_address: string;
    about: string; spoken_languages: string; experience: string;
    specialization_detail: string; hygiene: string; materials: string;
    certificates: string; booking_notes: string; portrait_url: string; portfolio_urls: string[];
  };
  services: {name: string; price_czk: number; price_kind: "fixed" | "from"; duration_minutes: number; buffer_minutes: number}[];
  availability: {weekdays: string[]; start_time: string; end_time: string; break_start: string; break_end: string};
  bookingMode: "call_only" | "semi_automatic" | "automatic";
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const keys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).length === allowed.length && allowed.every(key => Object.hasOwn(value, key));
const strings = (value: Record<string, unknown>, names: string[]) => names.every(name => typeof value[name] === "string");
const profileKeys = ["display_name","public_location","exact_address","about","spoken_languages","experience","specialization_detail","hygiene","materials","certificates","booking_notes","portrait_url"];
const receiptFields = ["requestId","checkedAt","status"];
const receipt = (value: Record<string, unknown>) => isMaster001CrmRequestId(value.requestId)
  && typeof value.checkedAt === "string" && value.status === "verified";
export const isMaster001CrmReceipt = (value: unknown): value is Master001CrmReceipt =>
  record(value) && keys(value, receiptFields) && receipt(value);

export function isMaster001CrmReview(value: unknown): value is Master001CrmReview {
  if (!record(value) || !receipt(value) || !keys(value,[...receiptFields,"zohoLeadId","profession","otherProfession","city","language","policyVersion","profile","services","availability","bookingMode"])
    || typeof value.zohoLeadId !== "string" || !/^\d{10,24}$/.test(value.zohoLeadId)
    || !["hairdresser","barber","nails","massage","other"].includes(String(value.profession))
    || !["ru","uk","cs","en","pl","sk"].includes(String(value.language))
    || !strings(value,["city","otherProfession","policyVersion"])
    || !["call_only","semi_automatic","automatic"].includes(String(value.bookingMode))) return false;
  const p=value.profile,a=value.availability;
  if (!record(p)||!keys(p,[...profileKeys,"portfolio_urls"])||!strings(p,profileKeys)
    ||!Array.isArray(p.portfolio_urls)||p.portfolio_urls.length>3||!p.portfolio_urls.every(v=>typeof v==="string"))return false;
  if (!record(a)||!keys(a,["weekdays","start_time","end_time","break_start","break_end"])||!strings(a,["start_time","end_time","break_start","break_end"])
    ||!Array.isArray(a.weekdays)||!a.weekdays.length||!a.weekdays.every(v=>typeof v==="string"))return false;
  return Array.isArray(value.services)&&value.services.length>0&&value.services.length<=12&&value.services.every(s=>record(s)
    &&keys(s,["name","price_czk","price_kind","duration_minutes","buffer_minutes"])
    &&typeof s.name==="string"&&["fixed","from"].includes(String(s.price_kind))
    &&[s.price_czk,s.duration_minutes,s.buffer_minutes].every(v=>typeof v==="number"&&Number.isInteger(v)&&v>=0));
}
export function requestedMaster001CrmReviewId(url: string) {
  const requestId=new URL(url).searchParams.get("master_intake");
  return isMaster001CrmRequestId(requestId)?requestId:"";
}
