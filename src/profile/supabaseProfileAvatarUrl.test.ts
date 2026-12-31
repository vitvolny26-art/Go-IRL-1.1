import { describe, expect, it, vi } from "vitest";
import { SupabaseProfileRepository } from "./supabaseProfileRepository";

const setup = () => {
  let time = 0;
  let count = 0;
  const createSignedUrl = vi.fn<(path: string) => Promise<{ data: { signedUrl: string } | null; error: Error | null }>>(
    async (path) => ({ data: { signedUrl: `${path}?token=${count += 1}` }, error: null }));
  const client = { storage: { from: () => ({ createSignedUrl }) } };
  return {
    createSignedUrl,
    repository: new SupabaseProfileRepository(client as never, "telegram:1", () => time),
    wait: (ms: number) => { time += ms; },
  };
};

describe("avatar links", () => {
  it("reuses one link so the picture is downloaded once, and renews it before it expires", async () => {
    const { repository, createSignedUrl, wait } = setup();
    const [first, second] = await Promise.all([repository.resolveAvatarUrl("a.jpg"), repository.resolveAvatarUrl("a.jpg")]);
    expect(first).toBe(second);
    expect(await repository.resolveAvatarUrl("b.jpg")).not.toBe(first);
    expect(createSignedUrl).toHaveBeenCalledTimes(2);
    wait(55 * 60_000);
    expect(await repository.resolveAvatarUrl("a.jpg")).not.toBe(first);
  });

  it("does not remember a failure", async () => {
    const { repository, createSignedUrl } = setup();
    createSignedUrl.mockResolvedValueOnce({ data: null, error: new Error("offline") });
    await expect(repository.resolveAvatarUrl("a.jpg")).rejects.toThrow("offline");
    expect(await repository.resolveAvatarUrl("a.jpg")).toContain("a.jpg");
  });
});
