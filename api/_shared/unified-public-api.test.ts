import { describe, expect, it, vi } from "vitest";
import { publicApi } from "./unified-public-api.js";
const request=(path:string,method="GET")=>new Request("https://example.test/api/v1/"+path,{method});
const movie={movie_id:"m1",movie_title:"Test",screening_id:"s1",starts_at:"2027-01-01T10:00:00Z"};
describe("INT002 public API",()=>{
 it("uses canonical city registry without RPC",async()=>{const rpc=vi.fn(async()=>[]);const r=await publicApi(rpc)(request("cities?language=en"));expect(r.status).toBe(200);expect((await r.json()).data).toHaveLength(10);expect(rpc).not.toHaveBeenCalled();});
 it.each(["movies?city=unknown","events?limit=101","search?language=xx","events?vertical=bad","movies?time=bad"])("rejects invalid input %s",async(path)=>{const rpc=vi.fn(async()=>[]);expect((await publicApi(rpc)(request(path))).status).toBe(400);expect(rpc).not.toHaveBeenCalled();});
 it("rejects writes",async()=>{expect((await publicApi(async()=>[])(request("events","POST"))).status).toBe(405);});
 it("groups movies and reports truncated screenings",async()=>{const rpc=vi.fn(async(name:string)=>name==="city_posters_cinema_catalog"?[movie,{...movie,screening_id:"s2"}]:[]);const api=publicApi(rpc);expect((await (await api(request("movies"))).json()).data).toHaveLength(1);const result=await (await api(request("screenings?limit=1"))).json();expect(result.meta.truncated).toBe(true);expect(result.data).toHaveLength(1);});
 it("returns empty data, not fabricated events",async()=>{const r=await publicApi(async()=>[])(request("events?vertical=sport"));expect((await r.json()).data).toEqual([]);});
 it("does not leak upstream errors",async()=>{const r=await publicApi(async()=>{throw new Error("private upstream detail");})(request("events?vertical=sport"));expect(r.status).toBe(502);expect(await r.json()).toEqual({error:"catalog_unavailable"});});
 it("searches both sources",async()=>{const rpc=vi.fn(async(name:string)=>name==="city_posters_cinema_catalog"?[movie]:name==="city_posters_event_catalog"?[{occurrence_id:"e1",starts_at:movie.starts_at}]:[]);const r=await publicApi(rpc)(request("search?q=Test&vertical=cinema"));const data=await r.json();expect(data.movies.data).toHaveLength(1);expect(data.events.data).toHaveLength(1);});
});
