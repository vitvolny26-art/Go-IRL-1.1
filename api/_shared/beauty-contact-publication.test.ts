import { describe, expect, it, vi } from "vitest";
import { handleBeautyContactPublication, type ContactPublicationDependencies } from "./beauty-contact-publication";

const profileId = "d1510c43-9ca4-4c12-96bd-cfdf99f594d5";
const url = `https://go-irl.fun/api/masters/contacts?profileId=${profileId}`;
const payload = [{ channel: "telegram", href: "https://t.me/samplemaster" }];
function fixture() {
  const dependencies: ContactPublicationDependencies = {
    authenticate: vi.fn(async () => ({ userKey: "owner-a" })),
    isCurrentOwner: vi.fn(async (_id, owner) => owner.userKey === "owner-a"),
    replacePublished: vi.fn(async () => undefined),
    readPublished: vi.fn(async () => payload as never),
  };
  return dependencies;
}
const put = (body: unknown) => new Request(url, { method: "PUT", body: JSON.stringify(body) });
describe("contact publication owner boundary", () => {
  it("denies missing session before any storage write", async () => {
    const deps = fixture();
    deps.authenticate = vi.fn(async () => null);
    expect((await handleBeautyContactPublication(put(payload), deps)).status).toBe(401);
    expect(deps.replacePublished).not.toHaveBeenCalled();
  });
  it("fails closed when ownership lookup errors", async () => {
    const deps = fixture();
    deps.isCurrentOwner = vi.fn(async () => { throw new Error("owner_lookup_unavailable"); });
    expect((await handleBeautyContactPublication(put(payload), deps)).status).toBe(503);
    expect(deps.replacePublished).not.toHaveBeenCalled();
  });
  it("denies foreign owner before any storage write", async () => {
    const deps = fixture();
    deps.isCurrentOwner = vi.fn(async () => false);
    expect((await handleBeautyContactPublication(put(payload), deps)).status).toBe(403);
    expect(deps.replacePublished).not.toHaveBeenCalled();
  });
  it("rejects malformed links and never writes partial snapshots", async () => {
    const deps = fixture();
    expect((await handleBeautyContactPublication(put([{ channel: "telegram", href: "javascript:alert(1)" }]), deps)).status).toBe(400);
    expect(deps.replacePublished).not.toHaveBeenCalled();
  });
  it("rejects malformed JSON without writes", async () => {
    const deps = fixture();
    const response = await handleBeautyContactPublication(new Request(url, { method: "PUT", body: "{" }), deps);
    expect(response.status).toBe(400);
    expect(deps.replacePublished).not.toHaveBeenCalled();
  });
  it("rejects private or unexpected payload fields before storage", async () => {
    const deps = fixture();
    const response = await handleBeautyContactPublication(put([{ ...payload[0], privateNote: "must-not-store" }]), deps);
    expect(response.status).toBe(400);
    expect(deps.replacePublished).not.toHaveBeenCalled();
  });
  it("revokes all channels by replacing with empty snapshot", async () => {
    const deps = fixture();
    expect((await handleBeautyContactPublication(put([]), deps)).status).toBe(200);
    expect(deps.replacePublished).toHaveBeenCalledWith(profileId, []);
  });
  it("public GET only reads validated published links", async () => {
    const deps = fixture();
    const response = await handleBeautyContactPublication(new Request(url), deps);
    expect(response.status).toBe(200);
    expect((await response.json()).contacts).toEqual(payload);
  });
});
