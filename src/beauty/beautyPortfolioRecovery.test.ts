import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultBeautyWorkspace } from "./beautySetupModel";
import { decodeLocalBeautyPortfolioPhoto, recoverLocalBeautyPortfolio, uploadBeautyPortfolioPhoto } from "./beautyPortfolioUpload";
import { saveBeautyWorkspace } from "./beautyWorkspaceRepository";
const f = vi.hoisted(() => ({ scope: { key: "trusted:telegram%3Afixture", generation: 1 }, upload: vi.fn(), url: vi.fn(), rpc: vi.fn(), local: vi.fn(), invalid: false, mock: false }));
vi.mock("../authSession", () => ({ getCurrentAuthIdentity: () => ({ source: "trusted-provider" }), getCurrentUserRole: () => "professional", isBrowserMockMode: () => f.mock, isLegacyDemoAuthEnabled: () => true }));
vi.mock("./beautyWorkspaceAccountSession", () => ({ captureBeautyWorkspaceScope: () => f.scope, assertBeautyWorkspaceScope: () => { if (f.invalid) throw Error("beauty_scope_changed"); } }));
vi.mock("../profileAvatar", () => ({ readProfileAvatarAsDataUrl: async () => "data:image/jpeg;base64,/9j/2Q==" }));
vi.mock("./beautyWorkspaceSupabase", () => ({ beautyWorkspaceSupabase: () => ({ rpc: f.rpc, storage: { from: () => ({ upload: f.upload, getPublicUrl: f.url }) } }) }));
vi.mock("./beautyWorkspaceLocalStorage", () => ({ saveLocalBeautyWorkspace: f.local, rebaseLocalBeautyWorkspaceDraft: vi.fn(), loadLocalBeautyWorkspaceDraftState: vi.fn(), loadLocalBeautyWorkspace: vi.fn(), resetLocalBeautyWorkspace: vi.fn() }));
const dataImg = "data:image/jpeg;base64,/9j/2Q==";
const photo = (id: string, imageUrl = dataImg) => ({ id, imageUrl, altByLanguage: createDefaultBeautyWorkspace("en").profile.descriptionByLanguage, sortOrder: 0 });
beforeEach(() => {
  f.invalid = false; f.mock = false; f.scope = { key: "trusted:telegram%3Afixture", generation: 1 };
  f.upload.mockReset().mockResolvedValue({ error: null });
  f.url.mockReset().mockImplementation((path: string) => ({ data: { publicUrl: "https://fixture.invalid/" + path } }));
  f.rpc.mockReset().mockResolvedValue({ data: [{ status: "saved", profile_id: "fixture", updated_at: "2026-01-01T00:00:00Z" }], error: null });
  f.local.mockReset().mockResolvedValue(undefined);
});
describe("Trusted portfolio recovery", () => {
  it("trusted upload beats configured demo flag and uses scoped JPEG content address", async () => {
    const file = decodeLocalBeautyPortfolioPhoto(dataImg);
    const first = await uploadBeautyPortfolioPhoto(file, f.scope);
    expect(first).toMatch(/^https:\/\/fixture.invalid\/telegram:fixture\/beauty-portfolio\/[0-9a-f]{64}[.]jpg$/);
    expect(await uploadBeautyPortfolioPhoto(file, f.scope)).toBe(first);
    expect(f.upload.mock.calls[0][2]).toMatchObject({ contentType: "image/jpeg", upsert: true });
    expect(f.upload.mock.calls[1][0]).toBe(f.upload.mock.calls[0][0]);
  });
  it("mock remains local; no storage call", async () => {
    f.scope = { key: "mock:fixture", generation: 1 };
    expect(await uploadBeautyPortfolioPhoto(decodeLocalBeautyPortfolioPhoto(dataImg), f.scope)).toBe(dataImg);
    expect(f.upload).not.toHaveBeenCalled();
  });
  it("recovers photo/three gallery URLs preserving IDs/order/alt; leaves existing HTTPS", async () => {
    const items = [photo("beauty-professional-photo"), photo("one"), photo("two"), photo("three"), photo("existing", "https://fixture.invalid/existing.jpg")];
    const result = await recoverLocalBeautyPortfolio(items, f.scope);
    expect(result.map(item => item.id)).toEqual(items.map(item => item.id));
    expect(result.every(item => item.imageUrl.startsWith("https://"))).toBe(true);
    expect(result[4]).toEqual(items[4]); expect(items[0].imageUrl).toBe(dataImg);
    expect(f.upload).toHaveBeenCalledTimes(4);
  });
  it("invalid base64 type rejects before first upload", async () => {
    await expect(recoverLocalBeautyPortfolio([photo("valid"), photo("bad", "data:image/svg+xml;base64,AAAA")], f.scope)).rejects.toThrow("beauty_portfolio_invalid_local_image");
    expect(f.upload).not.toHaveBeenCalled();
  });
  it("scope changes during upload fail closed before storage URL", async () => {
    f.upload.mockImplementation(async () => { f.invalid = true; return { error: null }; });
    await expect(recoverLocalBeautyPortfolio([photo("one"), photo("two")], f.scope)).rejects.toThrow("beauty_scope_changed");
    expect(f.upload).toHaveBeenCalledOnce(); expect(f.url).not.toHaveBeenCalled();
  });
  it("real draft Save writes HTTPS only; keeps local original in case of failure", async () => {
    const draft = { ...createDefaultBeautyWorkspace("en"), portfolio: [photo("beauty-professional-photo"), photo("work")] };
    await saveBeautyWorkspace(draft, f.scope);
    const payload = f.rpc.mock.calls.find(([name]) => name === "save_my_beauty_profile_v4")?.[1];
    expect(payload.p_publication_state).toBe("draft");
    expect(payload.p_portfolio.every((item: { image_url: string }) => item.image_url.startsWith("https://"))).toBe(true);
    expect(payload.p_portfolio.map((item: { id: string }) => item.id)).toEqual(["beauty-professional-photo", "work"]);
    expect(f.local.mock.calls[0][0].portfolio).toEqual(draft.portfolio);
    f.upload.mockResolvedValue({error: Error("storage denied")}); f.rpc.mockClear();
    await expect(saveBeautyWorkspace(draft, f.scope)).rejects.toThrow("storage denied");
    expect(f.rpc).not.toHaveBeenCalled(); expect(draft.portfolio[0].imageUrl).toBe(dataImg);
  });
});
