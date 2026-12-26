import { describe,expect,it,vi } from "vitest";
import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { makeMasterSourceCrop,parseMasterLaunch,prepareMasterLaunch,type LaunchDeps } from "./meta-master-launch.js";
const now=Date.parse("2026-12-26T14:00:00Z"),id="11111111-1111-4111-8111-111111111111";
const base={id,mediaKind:"photo",sourceKey:"google:owner/beauty-portfolio/22222222-2222-4222-8222-222222222222.jpg",photoObjectId:"22222222-2222-4222-8222-222222222222",photoObjectUpdatedAt:new Date(now).toISOString(),evidenceId:"33333333-3333-4333-8333-333333333333",fingerprint:"a".repeat(64),expiresAt:new Date(now+13*86400000).toISOString()};
const jpeg=()=>sharp({create:{width:1024,height:1024,channels:3,background:"#cab497"}}).jpeg().toBuffer();
function deps(candidate:unknown):LaunchDeps{
 return {list:vi.fn(async()=>candidate===null?[]:[{candidate}]),downloadPhoto:vi.fn(async()=>jpeg()),downloadCover:vi.fn(async()=>{throw Error("unexpected cover")}),putExact:vi.fn(async()=>{}),complete:vi.fn(async()=>true)};
}
describe("SOCIAL016 durable master launch worker",()=>{
 it("no candidate is a read-only no-op",async()=>{const d=deps(null);expect(await prepareMasterLaunch(d,now)).toEqual({status:"empty"});expect(d.putExact).not.toHaveBeenCalled();expect(d.complete).not.toHaveBeenCalled()});
 it("rejects arbitrary photo, absent proof and expired campaign",()=>{expect(parseMasterLaunch({...base,sourceKey:"https://evil.test/photo.jpg"},now)).toBeNull();expect(parseMasterLaunch({...base,evidenceId:"fake"},now)).toBeNull();expect(parseMasterLaunch({...base,expiresAt:new Date(now+1000).toISOString()},now)).toBeNull()});
 it("prepares two immutable naturally cropped JPEGs then exact consent CAS, no provider action",async()=>{
  const d=deps(base);expect(await prepareMasterLaunch(d,now)).toEqual({status:"ready_for_telegram_review"});
  expect(d.downloadPhoto).toHaveBeenCalledOnce();expect(d.putExact).toHaveBeenCalledTimes(2);
  const calls=vi.mocked(d.putExact).mock.calls;
  expect(calls.map(x=>x[0])).toEqual(["masters/olomouc/"+id+"-4x3.jpg","masters/olomouc/"+id+"-9x16.jpg"]);
  expect(await sharp(calls[0][1]).metadata()).toMatchObject({format:"jpeg",width:1200,height:900});
  expect(await sharp(calls[1][1]).metadata()).toMatchObject({format:"jpeg",width:1080,height:1920});
  expect(d.complete).toHaveBeenCalledWith(id,base.fingerprint);
 });
 it("CAS failure doesn't report approval",async()=>{const d=deps(base);d.complete=vi.fn(async()=>false);expect(await prepareMasterLaunch(d,now)).toEqual({status:"source_changed_or_already_ready"})});
 it("never finalizes on any immutable source write failure",async()=>{const d=deps(base);d.putExact=vi.fn(async()=>{throw Error("collision")});await expect(prepareMasterLaunch(d,now)).rejects.toThrow("collision");expect(d.complete).not.toHaveBeenCalled()});
 it("rejects invalid or too-small photo",async()=>{await expect(makeMasterSourceCrop(Buffer.from("fake"),"jpeg",1200,900)).rejects.toThrow();const small=await sharp({create:{width:100,height:100,channels:3,background:"white"}}).jpeg().toBuffer();await expect(makeMasterSourceCrop(small,"jpeg",1200,900)).rejects.toThrow("master_launch_source_invalid")});
 it("checks actual GO IRL barber cover pair without portrait",async()=>{
  const d=deps({...base,mediaKind:"cover",sourceKey:"barber"});
  d.downloadCover=vi.fn(async(path)=>readFile(new URL("../../images"+path,import.meta.url)));
  expect(await prepareMasterLaunch(d,now)).toEqual({status:"ready_for_telegram_review"});expect(d.downloadPhoto).not.toHaveBeenCalled();expect(d.downloadCover).toHaveBeenCalledTimes(2);
  const calls=vi.mocked(d.putExact).mock.calls;expect(await sharp(calls[0][1]).metadata()).toMatchObject({width:1200,height:900});expect(await sharp(calls[1][1]).metadata()).toMatchObject({width:1080,height:1920});
 });
 it("changed reference cover or missing massage pair fail closed",async()=>{
  const d=deps({...base,mediaKind:"cover",sourceKey:"barber"});d.downloadCover=vi.fn(async()=>Buffer.from("bad bytes"));await expect(prepareMasterLaunch(d,now)).rejects.toThrow("master_launch_cover_changed");expect(d.putExact).not.toHaveBeenCalled();expect(parseMasterLaunch({...base,mediaKind:"cover",sourceKey:"massage"},now)).toBeNull();
 });
});
