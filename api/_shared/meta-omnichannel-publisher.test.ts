import {describe,it,expect,vi} from "vitest";
import {PAGE_ID,IG_ID,dueAt,publishMetaPlacement,instagramContainerStatus,publishFinishedInstagramContainer,verifyMetaBindings,removeMetaFeed,verifyMetaPlacementPresent} from "./meta-omnichannel-publisher.js";
const c={pageToken:"page-test-secret",userToken:"user-test-secret",version:"v27.0"};
const card={caption:"Volleyball",imageUrl:"https://go-irl.fun/cover.jpg",storyUrl:"https://go-irl.fun/story.jpg",expiresAt:"2026-12-27T17:00:00Z"};
const now=Date.parse("2026-12-25T21:00:00Z");
const ok=(x:unknown)=>new Response(JSON.stringify(x),{status:200});
const binding={id:PAGE_ID,instagram_business_account:{id:IG_ID,username:"go_irl_olomouc"}};
const perms={data:["pages_manage_posts","pages_read_engagement","pages_show_list","instagram_basic","instagram_content_publish","instagram_manage_contents"].map(permission=>({permission,status:"granted"}))};
describe("Facebook Login omnichannel transport",()=>{
 it("verifies matching linked account and required scopes",async()=>{const f=vi.fn().mockResolvedValueOnce(ok(binding)).mockResolvedValueOnce(ok(perms));expect(await verifyMetaBindings(c,f)).toMatchObject({pageId:PAGE_ID,instagramId:IG_ID});expect(f.mock.calls[0][1].headers.authorization).toBe("Bearer page-test-secret");expect(f.mock.calls[1][1].headers.authorization).toBe("Bearer user-test-secret");});
 it("fails closed if the linked Instagram account differs",async()=>{const f=vi.fn().mockResolvedValue(ok({...binding,instagram_business_account:{id:"12345",username:"other"}}));await expect(verifyMetaBindings(c,f)).rejects.toThrow("meta_binding_mismatch");expect(f).toHaveBeenCalledTimes(1);});
 it("requires all six scopes",async()=>{const f=vi.fn().mockResolvedValueOnce(ok(binding)).mockResolvedValueOnce(ok({data:perms.data.slice(0,5)}));await expect(verifyMetaBindings(c,f)).rejects.toThrow("meta_required_permission_missing");});
 it("publishes FB feed and journals exact photo and post",async()=>{const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:PAGE_ID+"_123456"}));const journal=vi.fn();expect(await publishMetaPlacement(c,card,"facebook_feed",journal,f,now)).toEqual({providerId:PAGE_ID+"_123456",uploadId:"123456"});expect(f.mock.calls[0][0]).toContain(`/${PAGE_ID}/photos`);expect(journal).toHaveBeenCalledWith("123456");});
 it("publishes exact approved photo and canonical link in the caption with a single POST",async()=>{const link="https://go-irl.fun/e/7fe44af4-a238-4e95-9abc-883d05cd5dff/cs?source=facebook&medium=post",caption="Volleyball\nhttps://go-irl.fun/e/7fe44af4-a238-4e95-9abc-883d05cd5dff";const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:PAGE_ID+"_123457"}));const journal=vi.fn();expect(await publishMetaPlacement(c,{...card,caption,facebookFeedLink:link},"facebook_feed",journal,f,now)).toEqual({providerId:PAGE_ID+"_123457",uploadId:"123456"});expect(f).toHaveBeenCalledTimes(1);expect(f.mock.calls[0][0]).toContain(`/${PAGE_ID}/photos`);const body=new URLSearchParams(f.mock.calls[0][1].body);expect(body.get("message")).toBe(caption);expect(body.get("url")).toBe(card.imageUrl);expect(body.get("link")).toBeNull();expect(journal).toHaveBeenCalledWith("123456");});
 it("rejects a valid link absent from an approved caption before POST",async()=>{const f=vi.fn();await expect(publishMetaPlacement(c,{...card,facebookFeedLink:"https://go-irl.fun/e/7fe44af4-a238-4e95-9abc-883d05cd5dff/cs?source=facebook&medium=post"},"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_approved_caption_link_missing");expect(f).not.toHaveBeenCalled();});
 it.each(["https://evil.example/e/7fe44af4-a238-4e95-9abc-883d05cd5dff/cs?source=facebook&medium=post","https://go-irl.fun/e/7fe44af4-a238-4e95-9abc-883d05cd5dff/cs?source=facebook&medium=post&redirect=https://evil.example","https://go-irl.fun/join/7fe44af4-a238-4e95-9abc-883d05cd5dff/cs?source=facebook&medium=post"])("rejects invalid link before provider writes: %s",async facebookFeedLink=>{const f=vi.fn();await expect(publishMetaPlacement(c,{...card,facebookFeedLink},"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_untrusted_event_link");expect(f).not.toHaveBeenCalled();});
 it("publishes an Afisha photo once with exact approved caption",async()=>{const canonical="https://go-irl.fun/city-posters?detail=kvarky-a-skvarky-olomouc-756aebe78e",link=canonical+"&source=facebook&medium=post",caption="Exhibition\n"+canonical;const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:PAGE_ID+"_123457"}));const journal=vi.fn();expect(await publishMetaPlacement(c,{...card,caption,facebookFeedLink:link},"facebook_feed",journal,f,now)).toEqual({providerId:PAGE_ID+"_123457",uploadId:"123456"});expect(f).toHaveBeenCalledTimes(1);expect(new URLSearchParams(f.mock.calls[0][1].body).get("message")).toBe(caption);});
 it.each(["https://go-irl.fun/city-posters?detail=bad%2Fslug&source=facebook&medium=post","https://go-irl.fun/city-posters?detail=a-good-slug&detail=second&source=facebook&medium=post","https://go-irl.fun/city-posters?detail=a-good-slug&source=facebook&medium=story","https://go-irl.fun/city-posters?detail=a-good-slug&source=facebook&medium=post&redirect=https://evil.example"])("rejects invalid exhibition link before POST: %s",async facebookFeedLink=>{const f=vi.fn();await expect(publishMetaPlacement(c,{...card,facebookFeedLink},"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_untrusted_event_link");expect(f).not.toHaveBeenCalled();});
 it("rejects a photo-post receipt from another page without retry",async()=>{const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:"999999_123457"}));const journal=vi.fn();await expect(publishMetaPlacement(c,card,"facebook_feed",journal,f,now)).rejects.toThrow("meta_photo_post_owner_mismatch");expect(journal).toHaveBeenCalledWith("123456");expect(f).toHaveBeenCalledTimes(1);});
 it("returns only sanitized provider diagnostics, without retry or provider body",async()=>{const f=vi.fn().mockResolvedValue(new Response(JSON.stringify({error:{code:100,error_subcode:123,message:"secret provider details"}}),{status:400}));await expect(publishMetaPlacement(c,card,"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_provider:fb_feed:400:100:123");expect(f).toHaveBeenCalledTimes(1);});
 it("publishes a city offer with canonical caption link and approved image once",async()=>{const canonical="https://go-irl.fun/offers?event=ccc-bags-olomouc&city=olomouc",link=canonical+"&source=facebook&medium=post",caption="CCC\n"+canonical;const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:PAGE_ID+"_123457"}));expect(await publishMetaPlacement(c,{...card,facebookFeedLink:link,caption},"facebook_feed",vi.fn(),f,now)).toEqual({providerId:PAGE_ID+"_123457",uploadId:"123456"});expect(f).toHaveBeenCalledTimes(1);expect(new URLSearchParams(f.mock.calls[0][1].body).get("message")).toBe(caption);});
 it.each(["https://go-irl.fun/offers?event=ccc-bags-olomouc&city=brno&source=facebook&medium=post","https://go-irl.fun/offers?event=ccc-bags-olomouc&event=other&city=olomouc&source=facebook&medium=post","https://go-irl.fun/offers?event=ccc-bags-olomouc&city=olomouc&source=facebook&medium=post&redirect=https://evil.example"])("rejects untrusted offer links before POST: %s",async facebookFeedLink=>{const f=vi.fn();await expect(publishMetaPlacement(c,{...card,facebookFeedLink},"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_untrusted_event_link");expect(f).not.toHaveBeenCalled();});
 it.each(["https://go-irl.fun/beauty/beauty-example","https://go-irl.fun/city-posters?movie=4b4e2d10-5dc9-4f97-809b-4af51a4114f2&city=olomouc"])("publishes one exact photo with source route %s",async canonical=>{const caption="Offer\n"+canonical,facebookFeedLink=canonical+(canonical.includes("?")?"&":"?")+"source=facebook&medium=post";const f=vi.fn().mockResolvedValue(ok({id:"123456",post_id:PAGE_ID+"_123457"}));expect(await publishMetaPlacement(c,{...card,caption,facebookFeedLink},"facebook_feed",vi.fn(),f,now)).toEqual({providerId:PAGE_ID+"_123457",uploadId:"123456"});expect(f).toHaveBeenCalledTimes(1);expect(new URLSearchParams(f.mock.calls[0][1].body).get("message")).toBe(caption);});
 it.each(["https://go-irl.fun/beauty/../other?source=facebook&medium=post","https://go-irl.fun/beauty/beauty-example?source=facebook&medium=post&redirect=evil","https://go-irl.fun/city-posters?movie=not-movie&city=olomouc&source=facebook&medium=post","https://go-irl.fun/city-posters?movie=4b4e2d10-5dc9-4f97-809b-4af51a4114f2&city=brno&source=facebook&medium=post"])("rejects invalid master/movie routes: %s",async facebookFeedLink=>{const f=vi.fn();await expect(publishMetaPlacement(c,{...card,facebookFeedLink},"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_untrusted_event_link");expect(f).not.toHaveBeenCalled();});
 it("requires FB story upload not reused from feed",async()=>{const f=vi.fn().mockResolvedValueOnce(ok({id:"123457"})).mockResolvedValueOnce(ok({success:true,post_id:"123458"}));const journal=vi.fn();expect(await publishMetaPlacement(c,card,"facebook_story",journal,f,now)).toEqual({providerId:"123458",uploadId:"123457"});expect(new URLSearchParams(f.mock.calls[0][1].body).get("published")).toBe("false");expect(f.mock.calls[1][0]).toContain("/photo_stories");});
 it.each(["instagram_feed","instagram_story"] as const)("journals %s without publishing until worker resumes",async placement=>{const f=vi.fn().mockResolvedValueOnce(ok({id:"123459"}));const journal=vi.fn();expect(await publishMetaPlacement(c,card,placement,journal,f,now)).toEqual({pending:true,uploadId:"123459"});expect(f).toHaveBeenCalledTimes(1);expect(journal).toHaveBeenCalledWith("123459");expect(new URLSearchParams(f.mock.calls[0][1].body).get("media_type")).toBe(placement.endsWith("story")?"STORIES":null);});
 it("polls exact container and uses user token for final POST",async()=>{const f=vi.fn().mockResolvedValueOnce(ok({status_code:"FINISHED"})).mockResolvedValueOnce(ok({id:"123460"}));expect(await instagramContainerStatus(c,"123459",f)).toBe("FINISHED");expect(await publishFinishedInstagramContainer(c,"123459",f)).toEqual({providerId:"123460",uploadId:"123459"});expect(f.mock.calls[1][1].headers.authorization).toBe("Bearer user-test-secret");expect(new URLSearchParams(f.mock.calls[1][1].body).get("creation_id")).toBe("123459");});
 it("does not publish expired offers or stories that would outlive events",async()=>{const f=vi.fn();await expect(publishMetaPlacement(c,card,"facebook_feed",vi.fn(),f,Date.parse(card.expiresAt))).rejects.toThrow("meta_event_expired");await expect(publishMetaPlacement(c,card,"facebook_story",vi.fn(),f,Date.parse("2026-12-27T12:00Z"))).rejects.toThrow("meta_story_would_outlive_event");expect(f).not.toHaveBeenCalled();});
 it("keeps independent exact expiry",()=>{expect(dueAt("instagram_feed","2026-12-25T21:00Z",card.expiresAt)).toBe("2026-12-27T17:00:00.000Z");expect(dueAt("instagram_story","2026-12-25T21:00Z",card.expiresAt)).toBe("2026-12-26T21:00:00.000Z");});
 it("only deletes expired Instagram media with matching owner",async()=>{const f=vi.fn().mockResolvedValueOnce(ok(binding)).mockResolvedValueOnce(ok(perms)).mockResolvedValueOnce(ok({id:"123456",owner:{id:IG_ID}})).mockResolvedValueOnce(ok({success:true,deleted_id:"123456"}));expect(await removeMetaFeed(c,"instagram_feed",{providerId:"123456"},card.expiresAt,f,Date.parse(card.expiresAt))).toEqual({providerId:"123456",deletionAcknowledged:true});expect(f.mock.calls[3][1].method).toBe("DELETE");expect(f.mock.calls[3][1].headers.authorization).toBe("Bearer user-test-secret");});
 it("never deletes a foreign or unexpired record",async()=>{const f=vi.fn().mockResolvedValueOnce(ok(binding)).mockResolvedValueOnce(ok(perms)).mockResolvedValueOnce(ok({id:"123456",owner:{id:"999999"}}));await expect(removeMetaFeed(c,"instagram_feed",{providerId:"123456"},card.expiresAt,f,now)).rejects.toThrow("meta_not_expired");expect(f).not.toHaveBeenCalled();await expect(removeMetaFeed(c,"instagram_feed",{providerId:"123456"},card.expiresAt,f,Date.parse(card.expiresAt))).rejects.toThrow("meta_delete_owner_mismatch");expect(f).toHaveBeenCalledTimes(3);});
});

describe("exact photo caption link readback",()=>{
 const link="https://go-irl.fun/e/7fe44af4-a238-4e95-9abc-883d05cd5dff/cs?source=facebook&medium=post",providerId=PAGE_ID+"_123456";
 it("requires the canonical link and page in the provider caption",async()=>{const f=vi.fn().mockResolvedValue(ok({id:providerId,from:{id:PAGE_ID},message:"Volleyball\nhttps://go-irl.fun/e/7fe44af4-a238-4e95-9abc-883d05cd5dff"}));expect(await verifyMetaPlacementPresent(c,"facebook_feed",providerId,f,link)).toBe(true);});
 it("does not acknowledge missing or unrelated links",async()=>{const f=vi.fn().mockResolvedValue(ok({id:providerId,from:{id:PAGE_ID},message:"https://evil.example"}));expect(await verifyMetaPlacementPresent(c,"facebook_feed",providerId,f,link)).toBe(false);});
});

describe("safe private Instagram container retry",()=>{
 it.each(["instagram_feed","instagram_story"] as const)("retries only private create after an aborted transport: %s",async placement=>{
  const f=vi.fn().mockRejectedValueOnce(new DOMException("timed out","TimeoutError")).mockResolvedValueOnce(ok({id:"123459"}));
  const journal=vi.fn();
  expect(await publishMetaPlacement(c,card,placement,journal,f,now)).toEqual({pending:true,uploadId:"123459"});
  expect(f).toHaveBeenCalledTimes(2);
  expect(f.mock.calls.every(call=>call[0].endsWith(`/${IG_ID}/media`)&&call[1].method==="POST")).toBe(true);
  expect(f.mock.calls[0][1].body.toString()).toBe(f.mock.calls[1][1].body.toString());
  expect(journal).toHaveBeenCalledTimes(1);
  expect(journal).toHaveBeenCalledWith("123459");
 });
 it("stops after two lost private create responses without journaling",async()=>{
  const f=vi.fn().mockRejectedValue(new DOMException("aborted","AbortError"));const journal=vi.fn();
  await expect(publishMetaPlacement(c,card,"instagram_feed",journal,f,now)).rejects.toThrow("meta_transport:ig_create");
  expect(f).toHaveBeenCalledTimes(2);expect(journal).not.toHaveBeenCalled();
 });
 it("does not retry provider rejection or invalid container receipt",async()=>{
  const f=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({error:{code:100}}),{status:400}));const journal=vi.fn();
  await expect(publishMetaPlacement(c,card,"instagram_feed",journal,f,now)).rejects.toThrow("meta_provider:ig_create:400:100:0");
  expect(f).toHaveBeenCalledTimes(1);expect(journal).not.toHaveBeenCalled();
  f.mockReset().mockResolvedValueOnce(ok({id:"bad"}));
  await expect(publishMetaPlacement(c,card,"instagram_feed",journal,f,now)).rejects.toThrow("meta_invalid_id");
  expect(f).toHaveBeenCalledTimes(1);expect(journal).not.toHaveBeenCalled();
 });
 it("never recreates a container after journal failure",async()=>{
  const f=vi.fn().mockResolvedValueOnce(ok({id:"123459"}));const journal=vi.fn().mockRejectedValueOnce(new Error("journal_failed"));
  await expect(publishMetaPlacement(c,card,"instagram_feed",journal,f,now)).rejects.toThrow("journal_failed");
  expect(f).toHaveBeenCalledTimes(1);expect(journal).toHaveBeenCalledTimes(1);
 });
 it("never retries ambiguous public Instagram publish or Facebook POST",async()=>{
  const f=vi.fn().mockRejectedValue(new DOMException("timed out","TimeoutError"));
  await expect(publishFinishedInstagramContainer(c,"123459",f)).rejects.toThrow("meta_transport:ig_publish");
  expect(f).toHaveBeenCalledTimes(1);expect(f.mock.calls[0][0]).toContain("/media_publish");
  f.mockClear();
  await expect(publishMetaPlacement(c,card,"facebook_feed",vi.fn(),f,now)).rejects.toThrow("meta_transport:fb_feed");
  expect(f).toHaveBeenCalledTimes(1);
  f.mockClear();
  await expect(publishMetaPlacement(c,card,"facebook_story",vi.fn(),f,now)).rejects.toThrow("meta_transport:fb_story_upload");
  expect(f).toHaveBeenCalledTimes(1);
 });
 it("does not retry a story whose safe 24-hour window closed",async()=>{
  const clock=vi.spyOn(Date,"now");clock.mockReturnValueOnce(1000).mockReturnValueOnce(9000);
  const f=vi.fn().mockRejectedValue(new DOMException("timed out","TimeoutError"));
  try{
   await expect(publishMetaPlacement(c,{...card,expiresAt:new Date(now+86400000+4000).toISOString()},"instagram_story",vi.fn(),f,now)).rejects.toThrow("meta_transport:ig_create");
   expect(f).toHaveBeenCalledTimes(1);
  }finally{clock.mockRestore();}
 });
});
