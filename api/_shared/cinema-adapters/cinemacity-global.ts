import { createHash } from "node:crypto";
import type { CinemaAdapter, CinemaFetchedPage, CinemaNormalizedScreening, CinemaParseResult, CinemaRawSnapshotPayload, CinemaSourceConfig } from "../cinema-ingestion-types.js";
import { mapConcurrentOrThrow, withCinemaFetchRetry } from "./fetch-support.js";

const ua = "GO-IRL-Cinema-Ingestion/2.0 (+official Cinema City)";
const timeoutMs = 20_000;
const dateConcurrency = 4;
const decode = (s: string) => s.replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'");
const text = (html: string) => decode(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<img\b[^>]*(?:alt|title)=["']([^"']*)["'][^>]*>/gi," $1 ").replace(/<(?:br|\/p|\/div|\/li|\/h\d|\/button|\/a|\/section|\/article)>/gi,"\n").replace(/<[^>]+>/g," ")).replace(/[ \t]+/g," ").replace(/\n+/g,"\n").trim();
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const abs = (href: string, base: string) => { try { return new URL(decode(href), base).toString(); } catch { return null; } };

const requestPage = async (url: string): Promise<CinemaFetchedPage> => {
  const c = new AbortController(); const timer = setTimeout(() => c.abort(), timeoutMs);
  try {
    const r = await fetch(url,{redirect:"follow",signal:c.signal,headers:{"user-agent":ua,accept:"text/html,application/xhtml+xml"}});
    const body = await r.text(); if(!r.ok) throw new Error(`http_${r.status}`); if(!body.trim()) throw new Error("empty_body");
    return {url:r.url||url,status:r.status,body};
  } finally { clearTimeout(timer); }
};
const fetchPage = (url: string) => withCinemaFetchRetry(() => requestPage(url));

const localDate = (iso: string, tz: string) => {
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(iso)).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
const addDays = (d: string,n: number) => { const x=new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10); };
const offsetMs = (x: Date,tz:string) => {
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(x).map(v=>[v.type,v.value]));
  return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)-x.getTime();
};
const toIso = (s:string,tz:string) => {
  const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):00$/.exec(s); if(!m) throw new Error("invalid_local_datetime");
  const g=Date.UTC(+m[1],+m[2]-1,+m[3],+m[4],+m[5]); let u=g-offsetMs(new Date(g),tz); const c=offsetMs(new Date(u),tz); if(c!==offsetMs(new Date(g),tz))u=g-c; return new Date(u).toISOString();
};

const movieId = (url:string) => /\/(?:films|filmy)\/[^/?#]+\/([A-Za-z0-9]+)\/?$/i.exec(new URL(url).pathname)?.[1]||null;
const movieLinks = (html:string,base:string) => {
  const origin=new URL(base).origin, out=new Map<string,{id:string,url:string,title:string,index:number}>();
  for(const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
    const u=abs(m[1],base); if(!u||new URL(u).origin!==origin) continue; const id=movieId(u); if(!id)continue;
    const title=text(m[2]).replace(/\s+/g," ").trim(), old=out.get(id);
    // Movie pages are linked more than once in live Cinema City markup. Prefer the concise
    // label: wrapper/promo anchors can contain the rest of the page and polluted titles.
    if(title && (!old || title.length < old.title.length)) out.set(id,{id,url:u.replace(/\/$/,""),title,index:m.index??0});
  }
  return [...out.values()].sort((a,b)=>a.index-b.index);
};
const scheduleDate = (html:string, fetchedAt:string, tz:string) => {
  const t=text(html), base=localDate(fetchedAt,tz);
  const numeric=/\b(\d{1,2})[./]\s*(\d{1,2})(?:[./]\s*(20\d{2}))?\b/.exec(t);
  if(numeric){const year=numeric[3]||base.slice(0,4);return `${year}-${numeric[2].padStart(2,"0")}-${numeric[1].padStart(2,"0")}`;}
  // Live PL/CZ schedule roots can omit the numeric date while still rendering current-day movie cards.
  // Only fall back to fetched local day when the page itself contains Cinema City movie links.
  return /\/(?:films|filmy)\/[^/?#]+\/[A-Za-z0-9]+/i.test(html) ? base : null;
};
const meta = (html:string,name:string) => new RegExp(`<meta\\b[^>]*(?:name|property)=["']${name}["'][^>]*content=["']([^"']+)["'][^>]*>`,"i").exec(html)?.[1]||null;
const value = (t:string, labels:string[], stops:string[]) => new RegExp(`(?:${labels.join("|")})\\s*:?\\s*(.+?)(?=\\s+(?:${stops.join("|")})\\s*:?|$)`,"i").exec(t)?.[1]?.trim()||null;
const langCode=(v:string|null) => {
  if(!v)return null; const n=v.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").trim();
  return ({anglictina:"en",angielski:"en",english:"en",cestina:"cs",cesky:"cs",polski:"pl",slovencina:"sk",slovensky:"sk"} as Record<string,string>)[n]||null;
};

const details = (p:CinemaFetchedPage) => {
  const t=text(p.body).replace(/\s+/g," "), stops=["ORIGINÁLNÍ NÁZEV","TYTUŁ ORYGINALNY","ORIGINÁLNY NÁZOV","ŽÁNR","GATUNEK FILMU","ŽÁNER","HRAJÍ","OBSADA","HERCI","REŽIE","REŻYSER","REŽISÉR","PRODUKCE","PRODUKCJA","PRODUKCIA","PŮVODNÍ ZNĚNÍ","JĘZYK ORYGINALNY","PŘÍSTUPNOST","VĚKOVÁ HRANICE","OGRANICZENIA WIEKOWE","PRÍSTUPNÉ OD","Délka filmu","CZAS TRWANIA FILMU","DĹŽKA"];
  const prod=value(t,["PRODUKCE","PRODUKCJA","PRODUKCIA"],stops), yr=prod?/\b(19\d{2}|20\d{2})\b/.exec(prod):null;
  const list=(v:string|null)=>[...new Set((v||"").split(/\s*[,/|]\s*/).map(x=>x.trim()).filter(Boolean))].slice(0,8);
  return {
    original:value(t,["ORIGINÁLNÍ NÁZEV","TYTUŁ ORYGINALNY","ORIGINÁLNY NÁZOV"],stops),
    genres:list(value(t,["ŽÁNR","GATUNEK FILMU","ŽÁNER"],stops)),
    actors:list(value(t,["HRAJÍ","OBSADA","HERCI"],stops)),
    director:value(t,["REŽIE","REŻYSER","REŽISÉR"],stops),
    year:yr?+yr[1]:null,
    countries:prod?list(prod.replace(/\b(?:19\d{2}|20\d{2})\b/g,"")):[],
    language:langCode(value(t,["PŮVODNÍ ZNĚNÍ","JĘZYK ORYGINALNY"],stops))||value(t,["PŮVODNÍ ZNĚNÍ","JĘZYK ORYGINALNY"],stops),
    age:value(t,["PŘÍSTUPNOST","VĚKOVÁ HRANICE","OGRANICZENIA WIEKOWE","PRÍSTUPNÉ OD"],stops),
    duration:+(/(?:Délka filmu|CZAS TRWANIA FILMU|DĹŽKA)\s*:?\s*(\d{2,3})\s*(?:minut|min)/i.exec(t)?.[1]||0)||null,
    description:meta(p.body,"description")||meta(p.body,"og:description"),
    poster:meta(p.body,"og:image") ? abs(meta(p.body,"og:image")!,p.url) : null,
  };
};

const language = (line:string) => {
  const s=line.replace(/\s+/g," ").trim(), dub=/\((?:Dabing|Dubbing)\s*:\s*([^)]+)\)/i.exec(s), sub=/\((?:Titulky|Napisy)\s*:\s*([^)]+)\)/i.exec(s);
  if(dub)return {audio:langCode(dub[1]),subs:[] as string[],version:"dubbed",raw:s};
  if(sub)return {audio:langCode(s.slice(0,sub.index).trim()),subs:[langCode(sub[1])].filter((x):x is string=>Boolean(x)),version:"subtitled",raw:s};
  return {audio:langCode(s),subs:[] as string[],version:null,raw:s};
};

const parseBlock=(source:CinemaSourceConfig,date:string,b:{id:string,url:string,title:string,block:string},d:ReturnType<typeof details>|null)=>{
  const rows:CinemaNormalizedScreening[]=[], errors:string[]=[]; let rejected=0; const t=text(b.block);
  const dm=/\b(\d{2,3})\s*(?:minut|min)\b/i.exec(t), duration=d?.duration||(dm?+dm[1]:null);
  const lines=t.split("\n").map(x=>x.trim()).filter(Boolean), l=language(lines.find(x=>/(Titulky|Napisy|Dabing|Dubbing|angličtina|angielski|slovenčina|čeština|polski)/i.test(x))||"");
  const tags=[...new Set(lines.flatMap(x=>[...x.matchAll(/\b(2D|3D|4DX|IMAX|SCREENX|SUPERSCREEN)\b/gi)].map(m=>m[1].toUpperCase())))], format=tags.includes("3D")?"3D":tags.includes("4DX")?"4DX":"2D";
  const acts=[...b.block.matchAll(/<(?:a|button)\b([^>]*)>([\s\S]*?)<\/(?:a|button)>/gi)].flatMap(m=>[...text(m[2]).matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)].map(tm=>({time:`${tm[1].padStart(2,"0")}:${tm[2]}`,href:/\bhref=["']([^"']+)["']/i.exec(m[1])?.[1]||null})));
  for(const a of acts){try{const local=`${date}T${a.time}:00`,stable=[source.source_id,source.venue_id,b.id,local,format,l.raw].join("|");rows.push({
    external_screening_id:null,screening_fingerprint:`sha256:${hash(stable)}`,external_movie_id:b.id,movie_fingerprint:`${source.source_id}:${b.id}:${d?.year??"unknown"}`,
    title:b.title,original_title:d?.original||null,release_year:d?.year||null,duration_minutes:duration,poster_url:d?.poster||null,genres:d?.genres||[],countries:d?.countries||[],original_language:d?.language||null,age_rating:d?.age||null,description:d?.description||null,director:d?.director||null,lead_actors:d?.actors||[],
    starts_at_local:local,starts_at:toIso(local,source.timezone),timezone:source.timezone,audio_language:l.audio,subtitle_languages:l.subs,audio_type:null,version_type:l.version,format,auditorium:null,screening_tags:tags,ticket_url:a.href?abs(a.href,source.source_url):null,source_url:b.url,raw_language:l.raw||null,raw_version:tags.join(" ")||null
  });}catch(e){rejected++;errors.push(`screening_parse_failed:${b.id}:${e instanceof Error?e.message:"unknown"}`);}}
  if(!acts.length)errors.push(`screening_times_missing:${b.id}`); return {rows,errors,rejected};
};


const parseCinemaCityRuntime = (html:string, sourceUrl:string) => {
  const url=new URL(sourceUrl), host=url.hostname.toLowerCase();
  const defaults = host.endsWith("cinema-city.pl")
    ? {tenant:"10103",locale:"pl-PL",dasPath:"/pl/data-api-service"}
    : host.endsWith("cinemacity.sk")
      ? {tenant:"10105",locale:"sk-SK",dasPath:"/sk/data-api-service"}
      : host.endsWith("cinemacity.cz")
        ? {tenant:"10101",locale:"cs-CZ",dasPath:"/cz/data-api-service"}
        : {tenant:null,locale:null,dasPath:null};
  const dasRaw = /\bdasApiUrl\s*=\s*JSON\.parse\(['"]([^'"]+)['"]\)/.exec(html)?.[1] || null;
  let dasPath:string|null=defaults.dasPath;
  if(dasRaw){ try { dasPath=JSON.parse(dasRaw); } catch { dasPath=dasRaw.replace(/\\\//g,"/").replace(/^"|"$/g,""); } }
  const cinema = /data-default-cinema=["'](\d+)["']/i.exec(html)?.[1] || /\/(\d+)\/?$/.exec(url.pathname)?.[1] || null;
  return {tenant:defaults.tenant,locale:defaults.locale,dasPath,cinema};
};
const isCinemaCityApiSource = (url:string) => /(?:cinema-city\.pl|cinemacity\.(?:sk|cz))$/i.test(new URL(url).hostname);
const requestJsonPage = async (url:string):Promise<CinemaFetchedPage> => {
  const c=new AbortController(); const timer=setTimeout(()=>c.abort(),timeoutMs);
  try{
    const r=await fetch(url,{redirect:"follow",signal:c.signal,headers:{"user-agent":ua,accept:"application/json;charset=utf-8"}});
    const body=await r.text(); if(!r.ok) throw new Error(`http_${r.status}`); if(!body.trim()) throw new Error("empty_body");
    return {url:r.url||url,status:r.status,body};
  } finally { clearTimeout(timer); }
};
const fetchJsonPage = (url: string) => withCinemaFetchRetry(() => requestJsonPage(url));
type QuickbookFilm = {
  id: string | number;
  name?: string;
  length?: number | string | null;
  posterLink?: string | null;
  link?: string | null;
  releaseYear?: string | number | null;
};
type QuickbookEvent = {
  id?: string | number | null;
  presentationCode?: string | number | null;
  filmId: string | number;
  businessDay?: string | null;
  eventDateTime?: string | null;
  attributeIds?: unknown[];
  languages?: { original?: unknown[]; dubbed?: unknown[]; subtitles?: unknown[] };
  auditorium?: string | null;
  bookingRouterLaunchLink?: string | null;
  bookingLink?: string | null;
  compositeBookingLink?: { bookingUrl?: { url?: string | null } };
};
type QuickbookPayload = { body?: { films?: QuickbookFilm[]; events?: QuickbookEvent[]; dates?: string[] } };

const parseApiPage = (source:CinemaSourceConfig,page:CinemaFetchedPage,detailById:Map<string,ReturnType<typeof details>>) => {
  const rows:CinemaNormalizedScreening[]=[]; const errors:string[]=[];
  let data:QuickbookPayload;
  try { data=JSON.parse(page.body) as QuickbookPayload; } catch { return {rows,errors:["api_json_invalid"],date:null}; }
  const films=Array.isArray(data.body?.films)?data.body.films:[], events=Array.isArray(data.body?.events)?data.body.events:[];
  const byId=new Map<string,QuickbookFilm>(films.map((film)=>[String(film.id),film]));
  for(const event of events){
    const film=byId.get(String(event.filmId)); if(!film){errors.push(`film_missing:${event.filmId}`);continue;}
    const detail=detailById.get(String(film.id))||null;
    const local=String(event.eventDateTime||""); if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local)){errors.push(`event_datetime_invalid:${event.id}`);continue;}
    const attrs:string[]=Array.isArray(event.attributeIds)?event.attributeIds.map((x:unknown)=>String(x).toLowerCase()):[];
    const langs=event.languages||{};
    const dubbed:string[]=Array.isArray(langs.dubbed)?langs.dubbed.map((x:unknown)=>String(x)):[];
    const original:string[]=Array.isArray(langs.original)?langs.original.map((x:unknown)=>String(x)):[];
    const subtitles:string[]=Array.isArray(langs.subtitles)?langs.subtitles.map((x:unknown)=>String(x)):[];
    const format=attrs.includes("4dx")?"4DX":attrs.includes("3d")?"3D":attrs.includes("2d")?"2D":null;
    const version=attrs.includes("dubbed")?"dubbed":attrs.includes("subbed")?"subtitled":null;
    const audio=dubbed[0]||original[0]||null;
    const releaseYear=film.releaseYear?Number(film.releaseYear):null;
    const id=String(event.id||event.presentationCode||"").trim()||null;
    const stable=id?`${source.source_id}:${id}`:[source.source_id,source.venue_id,film.id,local,format||"",version||""].join("|");
    rows.push({
      external_screening_id:id,screening_fingerprint:`sha256:${hash(stable)}`,external_movie_id:String(film.id),movie_fingerprint:`${source.source_id}:${film.id}:${releaseYear??"unknown"}`,
      title:String(film.name||"").trim(),original_title:detail?.original||null,release_year:detail?.year||(Number.isFinite(releaseYear)?releaseYear:null),duration_minutes:detail?.duration||(film.length?Number(film.length):null),
      poster_url:detail?.poster||film.posterLink||null,genres:detail?.genres||[],countries:detail?.countries||[],original_language:detail?.language||original[0]||null,age_rating:detail?.age||null,description:detail?.description||null,director:detail?.director||null,lead_actors:detail?.actors||[],
      starts_at_local:local,starts_at:toIso(local,source.timezone),timezone:source.timezone,audio_language:audio,subtitle_languages:subtitles,audio_type:null,version_type:version,
      format,auditorium:event.auditorium||null,screening_tags:Array.from(new Set<string>(attrs.filter((x:string)=>["2d","3d","4dx","imax","superscreen","screenx","dolby-atmos"].includes(x)).map((x:string)=>x.toUpperCase()))),
      ticket_url:event.bookingRouterLaunchLink||event.bookingLink||event.compositeBookingLink?.bookingUrl?.url||null,source_url:film.link?abs(film.link,source.source_url)||source.source_url:source.source_url,raw_language:audio,raw_version:version
    });
  }
  return {rows,errors,date:events[0]?.businessDay||null};
};

export const cinemacityGlobalAdapter:CinemaAdapter={
  key:"cinemacity_global",
  async fetchSnapshot(source):Promise<CinemaRawSnapshotPayload>{
    const fetched_at=new Date().toISOString(),pages:CinemaFetchedPage[]=[],failures:CinemaRawSnapshotPayload["failures"]=[];
    try{
      const root=await fetchPage(source.source_url); pages.push(root);
      if(isCinemaCityApiSource(root.url)){
        const runtime=parseCinemaCityRuntime(root.body,root.url);
        if(!runtime.tenant||!runtime.locale||!runtime.dasPath||!runtime.cinema) throw new Error("cinemacity_runtime_config_missing");
        const base=new URL(runtime.dasPath,root.url).toString().replace(/\/$/,"")+`/v1/quickbook/${runtime.tenant}`;
        const until=addDays(localDate(fetched_at,source.timezone),Math.max(0,source.expected_horizon_days-1));
        const datesUrl=`${base}/dates/in-cinema/${runtime.cinema}/until/${until}?attr=&lang=${encodeURIComponent(runtime.locale)}`;
        const datesPage=await fetchJsonPage(datesUrl); pages.push(datesPage);
        let dates:string[]=[];
        try {
          const parsed=JSON.parse(datesPage.body) as QuickbookPayload;
          dates=Array.isArray(parsed.body?.dates)?parsed.body.dates:[];
        } catch {
          dates=[];
        }
        const locale=encodeURIComponent(runtime.locale);
        pages.push(...await mapConcurrentOrThrow(dates,dateConcurrency,(date)=>
          fetchJsonPage(`${base}/film-events/in-cinema/${runtime.cinema}/at-date/${date}?attr=&lang=${locale}`)));
        const detailUrls=new Map<string,string>();
        for(const page of pages.filter(p=>/\/film-events\/in-cinema\//.test(p.url))){
          try{
            const parsed=JSON.parse(page.body) as QuickbookPayload;
            for(const film of parsed.body?.films||[]){
              const url=film.link?abs(film.link,root.url):null;
              if(url)detailUrls.set(String(film.id),url);
            }
          }catch { /* parseSnapshot reports malformed API payloads */ }
        }
        const urls=[...detailUrls.values()].slice(0,Math.min(60,Number(source.config?.detail_fetch_limit)||40));
        for(let j=0;j<urls.length;j+=6){
          const batch=await Promise.allSettled(urls.slice(j,j+6).map(fetchPage));
          for(let k=0;k<batch.length;k++){
            const result=batch[k];
            if(result.status==="fulfilled")pages.push(result.value);
            else failures.push({url:urls[j+k],error:result.reason instanceof Error?result.reason.message:"detail_fetch_failed"});
          }
        }
        return {adapter_key:this.key,fetched_at,root_url:root.url,pages,failures};
      }
      const links=movieLinks(root.body,root.url).slice(0,Math.min(60,Number(source.config?.detail_fetch_limit)||40));
      for(let j=0;j<links.length;j+=6){const batch=await Promise.allSettled(links.slice(j,j+6).map(x=>fetchPage(x.url)));for(const r of batch)if(r.status==="fulfilled")pages.push(r.value);}
      return {adapter_key:this.key,fetched_at,root_url:root.url,pages,failures:[]};
    }catch(e){return {adapter_key:this.key,fetched_at,root_url:source.source_url,pages,failures:[{url:source.source_url,error:e instanceof Error?e.message:"fetch_failed"}]};}
  },
  parseSnapshot(source,payload):CinemaParseResult{
    const expected=addDays(localDate(payload.fetched_at,source.timezone),Math.max(0,source.expected_horizon_days-1));
    const errs=payload.failures.map(x=>`fetch_failed:${x.url}:${x.error}`);
    const apiPages=payload.pages.filter(p=>/\/film-events\/in-cinema\//.test(p.url));
    if(apiPages.length){
      let rows:CinemaNormalizedScreening[]=[]; const dates:string[]=[]; const rejected=0;
      const detailById=new Map<string,ReturnType<typeof details>>();
      for(const page of payload.pages){const id=movieId(page.url);if(id)detailById.set(id,details(page));}
      for(const page of apiPages){const parsed=parseApiPage(source,page,detailById);rows.push(...parsed.rows);errs.push(...parsed.errors);if(parsed.date)dates.push(parsed.date);}
      const uniq=new Map(rows.map(r=>[r.screening_fingerprint,r])); rows=[...uniq.values()].sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
      const rowDates=rows.map(r=>r.starts_at_local.slice(0,10)).sort(); const max=rowDates.at(-1)||null;
      const discovered=[...new Set(dates)].sort();
      const fetch_complete=payload.failures.length===0&&payload.pages.length>=3;
      const parser_complete=!errs.some(x=>/^(api_json_invalid|film_missing|event_datetime_invalid|fetch_failed)/.test(x));
      const zero_result=rows.length===0;
      const scope_complete=fetch_complete&&parser_complete&&!zero_result&&rows.length>=source.min_records&&discovered.length>0&&discovered.at(-1)!>=expected&&max!==null&&max>=expected;
      return {rows,records_parsed:rows.length+rejected,records_valid:rows.length,records_rejected:rejected,min_schedule_date:rowDates[0]||null,max_schedule_date:max,expected_until:expected,fetch_complete,parser_complete,scope_complete,fatal_error:false,zero_result,errors:errs,metrics:{fetched_pages:payload.pages.length,api_pages:apiPages.length,detail_pages:detailById.size,discovered_schedule_dates:discovered,unique_screenings:rows.length,rejected_screenings:rejected}};
    }
    const root=payload.pages[0],date=root?scheduleDate(root.body,payload.fetched_at,source.timezone):null;
    const dm=new Map<string,ReturnType<typeof details>>();for(const p of payload.pages.slice(1)){const id=movieId(p.url);if(id)dm.set(id,details(p));}
    let rows:CinemaNormalizedScreening[]=[],rejected=0;if(!root)errs.push("schedule_page_missing");else if(!date)errs.push("schedule_date_missing");else{const links=movieLinks(root.body,root.url);if(!links.length)errs.push("movie_cards_missing");for(let j=0;j<links.length;j++){const p=parseBlock(source,date,{...links[j],block:root.body.slice(links[j].index,links[j+1]?.index??root.body.length)},dm.get(links[j].id)||null);rows.push(...p.rows);errs.push(...p.errors);rejected+=p.rejected;}}
    const uniq=new Map(rows.map(r=>[r.screening_fingerprint,r]));rows=[...uniq.values()].sort((a,b)=>a.starts_at.localeCompare(b.starts_at));const dates=rows.map(r=>r.starts_at_local.slice(0,10)).sort(),max=dates.at(-1)||null;
    const parser_complete=!errs.some(x=>/^(schedule_page_missing|schedule_date_missing|movie_cards_missing|screening_parse_failed)/.test(x)),fetch_complete=payload.pages.length>0&&payload.failures.length===0,zero_result=rows.length===0,scope_complete=fetch_complete&&parser_complete&&!zero_result&&rows.length>=source.min_records&&max!==null&&max>=expected;
    return {rows,records_parsed:rows.length+rejected,records_valid:rows.length,records_rejected:rejected,min_schedule_date:dates[0]||null,max_schedule_date:max,expected_until:expected,fetch_complete,parser_complete,scope_complete,fatal_error:false,zero_result,errors:errs,metrics:{fetched_pages:payload.pages.length,detail_pages:Math.max(0,payload.pages.length-1),unique_screenings:rows.length,rejected_screenings:rejected}};
  }
};
