import { getTrustedAccessToken } from "../authSession";
import { createSupabaseClientForAccessToken } from "../supabase";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";

const clients = new WeakMap<BeautyWorkspaceScope, ReturnType<typeof createSupabaseClientForAccessToken>>();

export function beautyWorkspaceSupabase(scope: BeautyWorkspaceScope) {
  assertBeautyWorkspaceScope(scope);
  let client = clients.get(scope);
  if (!client) {
    client = createSupabaseClientForAccessToken(async () => {
      assertBeautyWorkspaceScope(scope);
      const token = await getTrustedAccessToken();
      assertBeautyWorkspaceScope(scope);
      if (!token) throw new Error("beauty_trusted_auth_required");
      return token;
    });
    clients.set(scope, client);
  }
  return client;
}
