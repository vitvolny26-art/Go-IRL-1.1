import { beforeEach, expect, it, vi } from "vitest";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";

const mocks = vi.hoisted(() => ({
  getToken: vi.fn<() => Promise<string | null>>(),
  assertScope: vi.fn<(scope: BeautyWorkspaceScope) => void>(),
}));

vi.mock("../authSession", () => ({ getTrustedAccessToken: mocks.getToken }));
vi.mock("./beautyWorkspaceAccountSession", () => ({ assertBeautyWorkspaceScope: mocks.assertScope }));
vi.mock("../supabase", () => ({
  createSupabaseClientForAccessToken: (accessToken: () => Promise<string | null>) => ({
    rpc: vi.fn(accessToken),
  }),
}));

beforeEach(() => { vi.resetAllMocks(); });

it("rejects a credential resolved after the workspace session has changed", async () => {
  const first = { key: "trusted:A", generation: 1 };
  let active: BeautyWorkspaceScope = first;
  mocks.assertScope.mockImplementation((scope) => {
    if (scope !== active) throw new Error("beauty_scope_changed");
  });
  let resolveToken!: (token: string) => void;
  mocks.getToken.mockReturnValue(new Promise((resolve) => { resolveToken = resolve; }));

  const pending = beautyWorkspaceSupabase(first).rpc("get_my_beauty_profile_v3");
  active = { key: "trusted:B", generation: 2 };
  resolveToken("account-B-token");

  await expect(pending).rejects.toThrow("beauty_scope_changed");
});
