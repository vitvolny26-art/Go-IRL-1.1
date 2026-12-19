import { describe, expect, it, vi } from "vitest";
import { publicApi } from "./unified-public-api.js";
const request=(path:string,method="GET")=>new Request("https://example.test/api/v1/"+path,{method});
const movie={movie_id:"m1",movie_title:"Test",screening_id:"s1",starts_at:"2027-01-01T10:00:00Z"};
describe("INT002 public API",()=>{
 it("uses canonical city registry without RPC",async()=>{const rpc=vi.fn(async()=>[]);const r=await publicApi(rpc)(request("cities?language=en"));expect(r.status).toBe(200);expect((await r.json()).data).toHaveLength(10);expect(rpc).not.toHaveBeenCalled();});
 it.each(["movies?city=unknown","events?limit=101","search?language=xx","events?vertical=bad","movies?time=bad"])("rejects invalid input %s",async(path)=>{const rpc=vi.fn(async()=>[]);expect((await publicApi(rpc)(request(path))).status).toBe(400);expect(rpc).not.toHaveBeenCalled();});
 it("projects only public service fields and filters city",async()=>{const rpc=vi.fn(async()=>[{city_id:"olomouc",display_name:"Studio",service_name:"Haircut",price_czk:750,private_phone:"secret"},{city_id:"brno",service_name:"Haircut"}]);const r=await publicApi(rpc)(request("services?q=haircut"));const body=await r.json();expect(body.data).toHaveLength(1);expect(body.data[0].price_czk).toBe(750);expect(body.data[0]).not.toHaveProperty("private_phone");expect(rpc).toHaveBeenCalledWith("go_irl_list_public_beauty_professionals_v3",{p_requested_city_id:"olomouc",p_language:"cs"});});
 it("projects public activity preview without identity or address",async()=>{const rpc=vi.fn(async()=>[{city_id:"olomouc",id:"a",title_cs:"Walk",address:"private",organizer_id:"secret"},{city_id:"brno",id:"b"}]);const r=await publicApi(rpc)(request("activities"));const body=await r.json();expect(body.data).toHaveLength(1);expect(body.data[0]).not.toHaveProperty("organizer_id");expect(body.data[0]).not.toHaveProperty("address");expect(rpc).toHaveBeenCalledWith("go_irl_list_public_activity_previews_v2",{p_requested_city_id:"olomouc",p_limit:100});});
 it("offers only returns matching public promotion categories",async()=>{const rpc=vi.fn(async(_name:string,args:Record<string,string|number>)=>args.p_vertical==="cinema"?[{occurrence_id:"a",vertical:"cinema",subcategory:"promotion",title:"Discount",private_metadata:"secret"},{occurrence_id:"b",vertical:"cinema",subcategory:"screening"}]:[{occurrence_id:"c",vertical:"city_special",subcategory:"offer"},{occurrence_id:"d",vertical:"city_special",subcategory:"other"}]);const r=await publicApi(rpc)(request("offers"));const body=await r.json();expect(body.data.map((x:{occurrence_id:string})=>x.occurrence_id).sort()).toEqual(["a","c"]);expect(body.data[0]).not.toHaveProperty("private_metadata");});
 it("does not return store offers or cinema discounts as events or event search hits",async()=>{
  const rows=[
   {occurrence_id:"ccc",vertical:"city_special",subcategory:"offer"},
   {occurrence_id:"night",vertical:"nightlife",subcategory:"nightlife"},
   {occurrence_id:"market",vertical:"city_special",subcategory:"other"},
   {occurrence_id:"cheap-ticket",vertical:"cinema",subcategory:"promotion"},
  ];
  const api=publicApi(async(name,args)=>name==="city_posters_event_catalog"?rows.filter(r=>r.vertical===args.p_vertical):[]);
  const ids=(r:{data:Array<{occurrence_id:string}>})=>r.data.map(x=>x.occurrence_id).sort();
  expect(ids(await (await api(request("events"))).json())).toEqual(["market","night"]);
  expect(ids((await (await api(request("search"))).json()).events)).toEqual(["market","night"]);
  expect(ids(await (await api(request("offers"))).json())).toEqual(["ccc","cheap-ticket"]);
 });
 it("rejects writes",async()=>{expect((await publicApi(async()=>[])(request("events","POST"))).status).toBe(405);});
 it("groups movies and reports truncated screenings",async()=>{const rpc=vi.fn(async(name:string)=>name==="city_posters_cinema_catalog"?[movie,{...movie,screening_id:"s2"}]:[]);const api=publicApi(rpc);expect((await (await api(request("movies"))).json()).data).toHaveLength(1);const result=await (await api(request("screenings?limit=1"))).json();expect(result.meta.truncated).toBe(true);expect(result.data).toHaveLength(1);});
 it("returns empty data, not fabricated events",async()=>{const r=await publicApi(async()=>[])(request("events?vertical=sport"));expect((await r.json()).data).toEqual([]);});
 it("does not leak upstream errors",async()=>{const r=await publicApi(async()=>{throw new Error("private upstream detail");})(request("events?vertical=sport"));expect(r.status).toBe(502);expect(await r.json()).toEqual({error:"catalog_unavailable"});});
 it("searches both sources",async()=>{const rpc=vi.fn(async(name:string)=>name==="city_posters_cinema_catalog"?[movie]:name==="city_posters_event_catalog"?[{occurrence_id:"e1",starts_at:movie.starts_at}]:[]);const r=await publicApi(rpc)(request("search?q=Test&vertical=cinema"));const data=await r.json();expect(data.movies.data).toHaveLength(1);expect(data.events.data).toHaveLength(1);});
});
