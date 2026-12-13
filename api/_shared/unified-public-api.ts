import { cities } from "../../src/config/cities.js";
import { groupCinemaPosterMovies, selectCinemaPosterRows, type CityPosterCinemaRow, type CinemaPosterTimeFilter } from "../../src/city-posters/cinema/cinemaModel.js";

const locales = ["cs","en","ru","uk","pl","sk"] as const;
const verticals = ["cinema","concerts","festivals","sport","theatre","comedy","exhibitions","family","education","nightlife","city_special","other"];
type Row = Record<string, unknown>;
type Rpc = (name: string, args: Record<string, string | number>) => Promise<Row[]>;
const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET, OPTIONS"};
const json = (data: unknown, status=200) => new Response(JSON.stringify(data), {status,headers});
const normalize = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const matches = (r: CityPosterCinemaRow,q:string) => !q || (!!normalize(q) && normalize([r.movie_title,r.original_title,r.cinema_name,r.cinema_address,...(Array.isArray(r.genres)?r.genres:[])].join(" ")).includes(normalize(q)));
const unique = (rows: Row[], key: string) => [...new Map(rows.map(r=>[r[key],r])).values()];
export function publicApi(rpc: Rpc) {
 return async (request: Request): Promise<Response> => {
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(request.method!=="GET") return json({error:"method_not_allowed"},405);
  const u=new URL(request.url), p=u.searchParams, route=u.pathname.split("/").filter(Boolean).pop();
  if(!["cities","movies","screenings","events","search","services","activities","offers"].includes(route||"")) return json({error:"not_found"},404);
  const lang=locales.find(l=>l===(p.get("language")||"cs"));
  const city=cities.find(c=>c.id===(p.get("city")||"olomouc"));
  const time=p.get("time")||"upcoming", q=(p.get("q")||"").trim(), vertical=p.get("vertical")||"all";
  const rawLimit=p.get("limit")||"50", limit=Number(rawLimit);
  if(!lang||!city||!["upcoming","now","today","tomorrow","weekend"].includes(time)||!(vertical==="all"||verticals.includes(vertical))||q.length>120||!/^\d+$/.test(rawLimit)||limit<1||limit>100) return json({error:"invalid_parameters"},400);
  if(route==="cities") return json({data:cities.map(c=>({id:c.id,name:c.name[lang],countryCode:c.countryCode,timezone:c.timezone,coordinates:c.coordinates}))});
  try {
   const cinema=async()=>{
    const [raw,periods]=await Promise.all([rpc("city_posters_cinema_catalog",{p_city_id:city.id,p_language:lang,p_limit:800}),rpc("city_posters_cinema_screening_periods",{p_city_id:city.id})]);
    const byMovie=new Map(periods.map(r=>[r.movie_id,{first_screening_date:r.first_screening_date,last_screening_date:r.last_screening_date}]));
    const rows=(raw as unknown as CityPosterCinemaRow[]).map(r=>({...r,screening_period:byMovie.get(r.movie_id) as CityPosterCinemaRow["screening_period"]}));
    const filtered=time==="upcoming"?rows.filter(r=>matches(r,q)):selectCinemaPosterRows(rows,{timeFilter:time as CinemaPosterTimeFilter,query:q});
    return {rows:filtered.sort((a,b)=>a.starts_at.localeCompare(b.starts_at)),sourceCapReached:raw.length>=800};
   };
   const events=async()=>{
    const sets=await Promise.all((vertical==="all"?verticals:[vertical]).map(v=>rpc("city_posters_event_catalog",{p_city_id:city.id,p_vertical:v,p_language:lang,p_time_filter:time,p_query:q,p_limit:500})));
    return {rows:unique(sets.flat().filter(r=>r.status==="published"),"occurrence_id").sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at))),sourceCapReached:sets.some(s=>s.length>=500)};
   };
   const envelope=(rows:unknown[],cap:boolean)=>({data:rows.slice(0,limit),meta:{city:city.id,language:lang,timezone:city.timezone,limit,returned:Math.min(rows.length,limit),truncated:cap||rows.length>limit,sourceCapReached:cap}});
   const movies=(rows:CityPosterCinemaRow[])=>groupCinemaPosterMovies(rows).map(g=>{const r=g.rows[0];return {movie_id:r.movie_id,movie_title:r.movie_title,original_title:r.original_title,release_year:r.release_year,duration_minutes:r.duration_minutes,genres:r.genres,age_rating:r.age_rating,imdb_rating:r.imdb_rating,poster_url:r.poster_url,description:r.description,director:r.director,lead_actors:r.lead_actors,screening_period:r.screening_period,first_start:g.firstStart,screening_count:g.rows.length};});
   if(route==="offers"){
    if(vertical!=="all"&&vertical!=="cinema"&&vertical!=="city_special") return json({error:"invalid_parameters"},400);
    const kinds=vertical==="all"?["city_special","cinema"]:[vertical];
    const sets=await Promise.all(kinds.map(v=>rpc("city_posters_event_catalog",{p_city_id:city.id,p_vertical:v,p_language:lang,p_time_filter:time,p_query:q,p_limit:500})));
    const rows=unique(sets.flatMap((set,i)=>set.filter(r=>(r.status==="published")&&r.vertical===kinds[i]&&r.subcategory===(kinds[i]==="cinema"?"promotion":"offer"))),"occurrence_id").map(r=>({event_id:r.event_id,occurrence_id:r.occurrence_id,vertical:r.vertical,subcategory:r.subcategory,title:r.title,description:r.description,starts_at:r.starts_at,ends_at:r.ends_at,timezone:r.timezone,organizer_name:r.organizer_name,venue_name:r.venue_name,canonical_slug:r.canonical_slug})).sort((a,b)=>String(a.starts_at).localeCompare(String(b.starts_at)));
    return json(envelope(rows,sets.some(s=>s.length>=500)));
   }
   if(route==="activities"){
    if(time!=="upcoming"||vertical!=="all") return json({error:"invalid_parameters"},400);
    const raw=await rpc("go_irl_list_public_activity_previews_v2",{p_requested_city_id:city.id,p_limit:100});
    const rows=raw.filter(r=>r.city_id===city.id&&(r.visibility==="public")).map(r=>({id:r.id,category_id:r.category_id,title:lang==="cs"?r.title_cs:r.title_ru,event_date:r.event_date,event_time:r.event_time,price:r.price,capacity:r.capacity,participant_count:r.participant_count,content_language:lang==="cs"?"cs":"ru"})).filter(r=>!q||normalize(String(r.title)).includes(normalize(q)));
    return json(envelope(rows,raw.length>=100));
   }
   if(route==="services"){
    const raw=await rpc("go_irl_list_public_beauty_professionals_v3",{p_requested_city_id:city.id,p_language:lang});
    const rows=raw.filter(r=>r.city_id===city.id).map(r=>({display_name:r.display_name,service_name:r.service_name,public_location:r.public_location,price_czk:r.price_czk,currency:r.currency,duration_minutes:r.duration_minutes,specialization:r.service_specialization,slug:r.slug})).filter(r=>!q||normalize([r.display_name,r.service_name,r.specialization].join(" ")).includes(normalize(q)));
    return json(envelope(rows,false));
   }
   if(route==="events"){const e=await events();return json(envelope(e.rows,e.sourceCapReached));}
   if(route==="search"){const [c,e]=await Promise.all([cinema(),events()]);return json({movies:envelope(movies(c.rows),c.sourceCapReached),events:envelope(e.rows,e.sourceCapReached)});}
   const c=await cinema();return json(envelope(route==="movies"?movies(c.rows):c.rows,c.sourceCapReached));
  } catch {return json({error:"catalog_unavailable"},502);}
 };
}
export const publicRpc: Rpc = async (name,args)=>{
 const base=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL;
 const key=process.env.SUPABASE_PUBLISHABLE_KEY||process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
 if(!base||!key) throw new Error("public_catalog_config_missing");
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) throw new Error("public_key_required");
 if(new URL(base).protocol!=="https:") throw new Error("https_required");
 const url=new URL("/rest/v1/rpc/"+name,base);
 for(const [k,v] of Object.entries(args)) url.searchParams.set(k,String(v));
 const response=await fetch(url,{headers:{apikey:key},signal:AbortSignal.timeout(10000)});
 if(!response.ok) throw new Error("rpc_failed");
 const data:unknown=await response.json();
 if(!Array.isArray(data)) throw new Error("invalid_rpc_response");
 // The two SECURITY DEFINER RPCs have SQL-enforced publication predicates but
 // intentionally omit status/visibility from their public projections. Attach
 // explicit provenance only for these verified, fixed RPC names; API filters
 // fail closed for missing markers in all other (including mocked) responses.
 if(name==="city_posters_event_catalog") return (data as Row[]).map(r=>({...r,status:"published"}));
 if(name==="go_irl_list_public_activity_previews_v2") return (data as Row[]).map(r=>({...r,visibility:"public"}));
 return data as Row[];
};
