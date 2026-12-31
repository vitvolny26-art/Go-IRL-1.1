import { describe, expect, it, beforeEach, vi } from "vitest";
import { savePublicOfflineCards } from "./offlinePublicSnapshot";
describe("explicit public offline snapshot", () => {
  let data: Record<string,string>;
  beforeEach(() => {
    data = {};
    vi.stubGlobal("window", {});
    const storage = {getItem:(k:string)=>data[k]??null,setItem:(k:string,v:string)=>{data[k]=v},removeItem:(k:string)=>delete data[k]};
    vi.stubGlobal("localStorage",new Proxy(storage,{ownKeys:()=>Object.keys(data),getOwnPropertyDescriptor:()=>({enumerable:true,configurable:true})}));
  });
  it("persists a bounded projection, never extra private fields", () => {
    const row = {title:"Public exhibition",description:"Public description",date:"2027-01-01",location:"Museum",until:"2027-01-02",token:"secret",members:["private"]};
    savePublicOfflineCards("city-posters","olomouc","en","exhibitions",[row],1000);
    expect(JSON.parse(Object.values(data)[0])).toEqual({at:1000,cards:[{title:row.title,description:row.description,date:row.date,location:row.location,until:row.until}]});
    expect(Object.values(data)[0]).not.toMatch(/secret|private/);
  });
  it("rejects invalid scope and evicts expired snapshots", () => {
    savePublicOfflineCards("city-posters","olomouc","en","exhibitions",[{title:"old"}],0);
    savePublicOfflineCards("offers","olomouc","en","catalog",[{title:"new"}],86400001);
    expect(Object.keys(data)).toHaveLength(1);
    expect(Object.values(data)[0]).toContain("new");
    savePublicOfflineCards("services" as never,"olomouc","en","private",[{title:"hidden"}],86400001);
    expect(Object.keys(data)).toHaveLength(1);
  });
});
