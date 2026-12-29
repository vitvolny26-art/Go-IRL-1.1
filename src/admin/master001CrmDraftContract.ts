import type { Master001CrmReview } from "./master001CrmReviewContract";

export type Master001CrmDraft = {
  requestId: string; zohoLeadId: string; profession: "hairdresser"|"barber"|"nails"|"massage";
  language: Master001CrmReview["language"]; cityId: "olomouc"; requestedBookingMode: Master001CrmReview["bookingMode"];
  displayName: string; publicLocation: string;
  profile: { about:string;spokenLanguages:string;experience:string;specialization:string;hygiene:string;materials:string;certificates:string;bookingNotes:string };
  services: Master001CrmReview["services"]; availability: Master001CrmReview["availability"];
};
export const master001CrmDraftHashPattern=/^[a-f0-9]{64}$/;
export function buildMaster001CrmDraft(review:Master001CrmReview):Master001CrmDraft {
  if(review.profession==="other")throw Error("unsupported_profession");
  if(!["olomouc","оломоуц","оломоуць"].includes(review.city.trim().toLowerCase()))throw Error("unsupported_city");
  const p=review.profile;
  const fields={about:p.about,spokenLanguages:p.spoken_languages,experience:p.experience,specialization:p.specialization_detail,hygiene:p.hygiene,materials:p.materials,certificates:p.certificates,bookingNotes:p.booking_notes};
  if(p.display_name.trim().length<2||p.display_name.length>80||p.public_location.trim().length<2||p.public_location.length>120||fields.about.length>1200||fields.about.trim().length<5)throw Error("profile_requires_review");
  // The checked applicant fields needed for preparation are explicitly allowlisted.
  // Never project precise address, email, phone, messaging contacts or external media URLs.
  return {requestId:review.requestId,zohoLeadId:review.zohoLeadId,profession:review.profession,language:review.language,cityId:"olomouc",requestedBookingMode:review.bookingMode,
    displayName:p.display_name.trim(),publicLocation:p.public_location.trim(),profile:fields,
    services:review.services.map(s=>({name:s.name,price_czk:s.price_czk,price_kind:s.price_kind,duration_minutes:s.duration_minutes,buffer_minutes:s.buffer_minutes})),
    availability:{weekdays:[...review.availability.weekdays],start_time:review.availability.start_time,end_time:review.availability.end_time,break_start:review.availability.break_start,break_end:review.availability.break_end}};
}
export function canonicalMaster001Draft(draft:Master001CrmDraft) {return JSON.stringify(draft);}
export async function master001CrmDraftHash(draft:Master001CrmDraft) {
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(canonicalMaster001Draft(draft)));
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}
export const master001CrmDraftActions=["master001_crm_draft_status","master001_crm_prepare_draft","master001_crm_provision_draft"] as const;
export type Master001CrmDraftStatus={status:"not_prepared"|"prepared"|"provisioned"|"already_provisioned";request_id:string;source_hash?:string|null;profile_id?:string|null;transfer_id?:string|null;expires_at?:string|null};
