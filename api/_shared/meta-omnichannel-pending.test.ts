import {describe,it,expect,vi} from "vitest";
import {resumeInstagram,type PendingRow,type PendingDeps} from "./meta-omnichannel-pending.js";
const now=Date.parse("2026-12-25T22:00:00Z");
const row:PendingRow={event_id:"7fe44af4-a238-4e95-9abc-883d05cd5dff",placement:"instagram_feed",status:"uploaded",fingerprint:"a".repeat(64),upload_id:"123456",provider_id:null,expires_at:"2026-12-27T17:00:00Z",created_at:"2026-12-25T21:59:00Z"};
const card={eventId:row.event_id,fingerprint:row.fingerprint,expiresAt:row.expires_at,caption:"Volleyball",imageUrl:"https://go-irl.fun/cover.jpg"};
function deps():PendingDeps{return {card:vi.fn().mockResolvedValue(card),preflight:vi.fn(),status:vi.fn().mockResolvedValue("FINISHED"),claim:vi.fn().mockResolvedValue(true),reviewUploaded:vi.fn(),reviewClaimed:vi.fn(),publish:vi.fn().mockResolvedValue({providerId:"789012",uploadId:row.upload_id}),finish:vi.fn()};}
describe("Instagram durable container continuation",()=>{
 it("waits without publish during IN_PROGRESS",async()=>{const d=deps();vi.mocked(d.status).mockResolvedValue("IN_PROGRESS");expect(await resumeInstagram(row,d,now)).toBe("pending");expect(d.publish).not.toHaveBeenCalled();expect(d.claim).not.toHaveBeenCalled();});
 it("publishes exact container only after CAS",async()=>{const d=deps();expect(await resumeInstagram(row,d,now)).toBe("published");expect(d.publish).toHaveBeenCalledWith(row.upload_id);expect(d.finish).toHaveBeenCalledOnce();});
 it("losing simultaneous claim does not repeat POST",async()=>{const d=deps();vi.mocked(d.claim).mockResolvedValue(false);expect(await resumeInstagram(row,d,now)).toBe("skipped");expect(d.publish).not.toHaveBeenCalled();});
 it.each(["ERROR","EXPIRED","PUBLISHED",null])("stops on %s",async status=>{const d=deps();vi.mocked(d.status).mockResolvedValue(status);expect(await resumeInstagram(row,d,now)).toBe("review");expect(d.reviewUploaded).toHaveBeenCalledOnce();expect(d.publish).not.toHaveBeenCalled();});
 it("rejects changed fingerprint",async()=>{const d=deps();vi.mocked(d.card).mockResolvedValue({...card,fingerprint:"b".repeat(64)});expect(await resumeInstagram(row,d,now)).toBe("review");expect(d.status).not.toHaveBeenCalled();});
 it("rejects timeout before Graph",async()=>{const d=deps();expect(await resumeInstagram(row,d,now+3600001)).toBe("review");expect(d.status).not.toHaveBeenCalled();});
 it("preserves pending on transport failure",async()=>{const d=deps();vi.mocked(d.status).mockRejectedValue(new Error("timeout"));expect(await resumeInstagram(row,d,now)).toBe("pending");expect(d.publish).not.toHaveBeenCalled();});
 it("ambiguous POST cannot be retried",async()=>{const d=deps();vi.mocked(d.publish).mockRejectedValue(new Error("timeout"));expect(await resumeInstagram(row,d,now)).toBe("review");expect(d.reviewClaimed).toHaveBeenCalledOnce();expect(d.finish).not.toHaveBeenCalled();expect(await resumeInstagram({...row,status:"claimed"},d,now)).toBe("skipped");expect(d.publish).toHaveBeenCalledOnce();});
 it("requires 24h story window",async()=>{const d=deps();expect(await resumeInstagram({...row,placement:"instagram_story",expires_at:"2026-12-26T02:00:00Z"},d,now)).toBe("review");expect(d.publish).not.toHaveBeenCalled();});
});
