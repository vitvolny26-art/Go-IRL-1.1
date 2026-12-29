"use strict";

// Standalone, dependency-free function mirrored verbatim into the n8n code node.
// No network, persistence, logging or side effects.
function normalizeMasterProfile(raw) {
  const clean=(v,min,max)=>typeof v==="string"&&v.trim().length>=min&&v.trim().length<=max&&![...v].some(c=>{const n=c.charCodeAt(0);return n<32&&n!==9&&n!==10&&n!==13;})?v.trim():null;
  const object=(v)=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const only=(v,keys)=>object(v)&&Object.keys(v).every(k=>keys.includes(k));
  const opt=(v,max)=>v==null?"":clean(v,0,max);
  const phone=opt(raw.phone,50);
  if(phone===null||(phone&&(!/^[+\d ().-]+$/.test(phone)||phone.replace(/\D/g,"").length<7)))return null;
  const hosts={telegram:["t.me","telegram.me"],whatsapp:["wa.me","api.whatsapp.com","whatsapp.com"],messenger:["m.me","messenger.com","facebook.com"],instagram:["instagram.com"],facebook:["facebook.com","fb.com","fb.me"],viber:["viber.com"]};
  const https=(v,max,allowed)=>{
    const s=clean(v,1,max);if(!s)return null;
    // Avoid platform-specific URL globals: the same pure parser runs in n8n's sandbox.
    if(s.includes("\\"))return null;
    const match=/^https:\/\/([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?:[/?#][^\s]*)?$/.exec(s);
    if(!match)return null;const host=match[1].toLowerCase();
    if(!host.includes(".")||host.includes("..")||!/[A-Za-z][A-Za-z0-9-]*$/.test(host.split(".").at(-1)))return null;
    if(allowed&&!allowed.some(h=>host===h||host==="www."+h))return null;
    return s;
  };
  const contact_channels={};
  if(raw.contact_channels!=null&&!only(raw.contact_channels,Object.keys(hosts)))return null;
  for(const key of Object.keys(hosts)){
    const value=opt(raw.contact_channels?.[key],200);if(value===null)return null;if(!value)continue;
    const valid= value.startsWith("https://")?https(value,200,hosts[key])!==null:/^@?[A-Za-z0-9_.-]{2,100}$/.test(value)||(["telegram","whatsapp","viber"].includes(key)&&/^[+\d ().-]+$/.test(value)&&value.replace(/\D/g,"").length>=7);
    if(!valid)return null;contact_channels[key]=value;
  }
  if(raw.public_email!=null&&typeof raw.public_email!=="boolean")return null;
  const public_email=raw.public_email===true;
  if(!phone&&!Object.keys(contact_channels).length&&!public_email)return null;

  const p=raw.profile_details, required={display_name:150,public_location:100,exact_address:240,about:1500,spoken_languages:150};
  const optional={experience:600,specialization_detail:600,hygiene:600,materials:600,certificates:600,booking_notes:600};
  if(!only(p,[...Object.keys(required),...Object.keys(optional),"portrait_url","portfolio_urls"]))return null;
  const profile_details={};
  for(const [k,max] of Object.entries(required)){const v=clean(p[k],k==="about"?5:2,max);if(v===null)return null;profile_details[k]=v;}
  for(const [k,max] of Object.entries(optional)){const v=opt(p[k],max);if(v===null)return null;profile_details[k]=v;}
  const portrait=opt(p.portrait_url,500);if(portrait===null||(portrait&&!https(portrait,500)))return null;
  profile_details.portrait_url=portrait;
  const urls=p.portfolio_urls??[];if(!Array.isArray(urls)||urls.length>3)return null;
  profile_details.portfolio_urls=[];
  for(const value of urls){const v=https(value,500);if(!v)return null;profile_details.portfolio_urls.push(v);}
  if(new Set(profile_details.portfolio_urls).size!==profile_details.portfolio_urls.length)return null;

  if(!Array.isArray(raw.services)||raw.services.length<1||raw.services.length>12)return null;
  const services=[];
  for(const s of raw.services){
    if(!only(s,["name","price_czk","price_kind","duration_minutes","buffer_minutes"]))return null;
    const name=clean(s.name,2,100),buf=s.buffer_minutes??0;
    if(!name||!Number.isInteger(s.price_czk)||s.price_czk<0||s.price_czk>100000||!["fixed","from"].includes(s.price_kind)||!Number.isInteger(s.duration_minutes)||s.duration_minutes<5||s.duration_minutes>480||!Number.isInteger(buf)||buf<0||buf>240)return null;
    services.push({name,price_czk:s.price_czk,price_kind:s.price_kind,duration_minutes:s.duration_minutes,buffer_minutes:buf});
  }
  const booking_mode=raw.booking_mode;
  if(!["call_only","semi_automatic","automatic"].includes(booking_mode)||(services.some(s=>s.price_kind==="from")&&booking_mode!=="semi_automatic"))return null;
  const a=raw.availability,days=["mon","tue","wed","thu","fri","sat","sun"];
  if(!only(a,["weekdays","start_time","end_time","break_start","break_end"])||!Array.isArray(a.weekdays)||!a.weekdays.length||a.weekdays.length>7||a.weekdays.some(x=>!days.includes(x))||new Set(a.weekdays).size!==a.weekdays.length)return null;
  const time=(v)=>typeof v==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
  if(!time(a.start_time)||!time(a.end_time)||a.start_time>=a.end_time)return null;
  const break_start=a.break_start??"",break_end=a.break_end??"";
  if(typeof break_start!=="string"||typeof break_end!=="string"||Boolean(break_start)!==Boolean(break_end)||(break_start&&(!time(break_start)||!time(break_end)||break_start>=break_end||break_start<a.start_time||break_end>a.end_time)))return null;
  const availability={weekdays:days.filter(d=>a.weekdays.includes(d)),start_time:a.start_time,end_time:a.end_time,break_start,break_end};
  return {phone,public_email,contact_channels,profile_details,services,booking_mode,availability};
}
module.exports={normalizeMasterProfile};
