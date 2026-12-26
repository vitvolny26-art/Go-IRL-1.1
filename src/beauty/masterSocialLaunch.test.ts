import { readFileSync } from "node:fs";
import { describe,expect,it } from "vitest";
import { createDefaultBeautyWorkspace } from "./beautySetupModel";
import { masterLaunchChoice } from "./MasterSocialLaunchPanel";
import { withBeautyProfessionalPhoto } from "./beautyProfessionalPhoto";
const source=readFileSync(new URL("./MasterSocialLaunchPanel.tsx",import.meta.url),"utf8");
const page=readFileSync(new URL("./BeautyMasterWorkspacePage.tsx",import.meta.url),"utf8");
const migration=readFileSync(new URL("../../supabase/migrations/20261226142000_int009_social_016_master_launch.sql",import.meta.url),"utf8");
describe("SOCIAL016 existing owner publication flow",()=>{
 it("keeps one normal publish action; consent is durable setting, no direct n8n or second launch button",()=>{
  expect(page).toContain("await saveBeautyWorkspace(next, scope)");
  expect(page).toContain("<MasterSocialLaunchPanel");
  expect(source).toContain('rpc("go_irl_stage_master_social_launch"');
  expect(source).not.toContain("go_irl_request_master_social_launch");
  expect(source).not.toContain("n8n.go-irl.fun");
  expect(source).toContain('rpc("go_irl_revoke_master_social_launch"');
  expect(migration).toContain("p.publication_state='published'");
  expect(migration).toContain("for update of p,i skip locked limit 1");
 });
 it("allows only a real owner-uploaded photo or existing approved profession pair",()=>{
  const w=createDefaultBeautyWorkspace("cs");const s=w.services[0];
  const input={...w,services:[{...s,active:true,priceCzk:600,durationMinutes:60,specialization:"barber" as const}]};
  expect(masterLaunchChoice(input,s.id,"photo")).toBeNull();
  expect(masterLaunchChoice(input,s.id,"cover")).not.toBeNull();
  expect(masterLaunchChoice({...input,services:[{...input.services[0],specialization:"massage"}]},s.id,"cover")).toBeNull();
  expect(masterLaunchChoice(withBeautyProfessionalPhoto(input,"https://example.org/photo.jpg"),s.id,"photo")).toBeNull();
  const photo="https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/beauty-share-cards/google:owner/beauty-portfolio/11111111-1111-4111-8111-111111111111.jpg";
  expect(masterLaunchChoice(withBeautyProfessionalPhoto(input,photo),s.id,"photo")?.photoUrl).toBe(photo);
 });
});
