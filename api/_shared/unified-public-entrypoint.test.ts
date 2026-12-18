import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const cfg = JSON.parse(readFileSync(new URL("../../vercel.json",import.meta.url),"utf8")) as {rewrites:Array<{source:string,destination:string}>};
const getRewrite=(path:string)=>cfg.rewrites.find(r=>r.source===path)?.destination;
describe("INT002 public API entrypoint",()=>{
  it.each(["cities","movies","screenings","search","services","activities","offers"])("%s reaches the existing function",async path=>{
    const route=getRewrite("/api/v1/"+path);
    const fallback=cfg.rewrites.findIndex(x=>x.source==="/:path*"||x.destination==="/index.html");
    expect(route).toBe("/api/cinema?route=public-"+path);
    expect(fallback<0||cfg.rewrites.findIndex(x=>x.source==="/api/v1/"+path)<fallback).toBe(true);
    const {default:api}=await import("../cinema.js");
    expect((await api.fetch(new Request("https://qa.example"+route,{method:"OPTIONS"}))).status).toBe(204);
  });
  it("preserves existing events and supports city_id for new reads",async()=>{
    expect(getRewrite("/api/v1/events")).toBe("/api/cinema?route=v1-events");
    const {default:api}=await import("../cinema.js");
    const bad=await api.fetch(new Request("https://qa.example/api/cinema?route=public-cities&city_id=unlisted"));
    expect(bad.status).toBe(400);
    const valid=await api.fetch(new Request("https://qa.example/api/cinema?route=public-cities&city_id=olomouc&language=en"));
    expect(valid.headers.get("content-type")).toMatch(/application\/json/);
    expect((await valid.json()).data.length).toBeGreaterThan(0);
  });
  it("does not call upstream for writes or invalid input",async()=>{
    const spy=vi.spyOn(globalThis,"fetch");
    try{
      const {default:api}=await import("../cinema.js");
      const dest="https://qa.example/api/cinema?route=public-movies";
      expect((await api.fetch(new Request(dest,{method:"POST"}))).status).toBe(405);
      expect((await api.fetch(new Request(dest+"&city_id="))).status).toBe(400);
      expect(spy).not.toHaveBeenCalled();
    }finally{spy.mockRestore();}
  });
});
