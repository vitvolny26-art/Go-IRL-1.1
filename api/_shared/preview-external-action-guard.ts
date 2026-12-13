import { readEnv } from "./env.js";

const TEST_REF = "fgajrdwtpvmhgnxhwjqs";
const TEST_URL = `https://${TEST_REF}.supabase.co`;
const numericId = /^[0-9]{5,30}$/;
type MetaAction = "instagram_send" | "instagram_publish" | "messenger_send" | "whatsapp_send";
const assets: Record<MetaAction, { id: string; token: string; allowed: string; prodId: string; prodToken: string }> = {
  instagram_send: { id: "INSTAGRAM_ACCOUNT_ID", token: "INSTAGRAM_ACCESS_TOKEN", allowed: "GO_IRL_PREVIEW_TEST_INSTAGRAM_ACCOUNT_IDS", prodId: "GO_IRL_PROD_INSTAGRAM_ACCOUNT_ID", prodToken: "GO_IRL_PROD_INSTAGRAM_TOKEN" },
  instagram_publish: { id: "INSTAGRAM_ACCOUNT_ID", token: "INSTAGRAM_ACCESS_TOKEN", allowed: "GO_IRL_PREVIEW_TEST_INSTAGRAM_ACCOUNT_IDS", prodId: "GO_IRL_PROD_INSTAGRAM_ACCOUNT_ID", prodToken: "GO_IRL_PROD_INSTAGRAM_TOKEN" },
  messenger_send: { id: "MESSENGER_PAGE_ID", token: "MESSENGER_PAGE_ACCESS_TOKEN", allowed: "GO_IRL_PREVIEW_TEST_MESSENGER_PAGE_IDS", prodId: "GO_IRL_PROD_MESSENGER_PAGE_ID", prodToken: "GO_IRL_PROD_MESSENGER_PAGE_TOKEN" },
  whatsapp_send: { id: "WHATSAPP_PHONE_NUMBER_ID", token: "WHATSAPP_ACCESS_TOKEN", allowed: "GO_IRL_PREVIEW_TEST_WHATSAPP_PHONE_NUMBER_IDS", prodId: "GO_IRL_PROD_WHATSAPP_PHONE_NUMBER_ID", prodToken: "GO_IRL_PROD_WHATSAPP_TOKEN" },
};

export function assertPreviewExternalActionAllowed(action: string): void {
  const environment = readEnv("VERCEL_ENV");
  if (environment !== "preview") return;
  if (action === "reminder_worker" || action === "meta_webhook") throw new Error(`preview_side_effect_disabled:${action}`);
  if (readEnv("GO_IRL_PREVIEW_EXTERNAL_ACTIONS_ENABLED") !== "true") throw new Error(`preview_external_action_blocked:${action}`);
  if (readEnv("SUPABASE_URL") !== TEST_URL || readEnv("GO_IRL_TEST_SUPABASE_PROJECT_REF") !== TEST_REF) throw new Error("preview_test_supabase_binding_required");
  const asset = assets[action as MetaAction];
  if (!asset) throw new Error("preview_action_not_allowlisted");
  if (readEnv("GO_IRL_PREVIEW_TEST_ASSETS_VERIFIED") !== "true") throw new Error("preview_assets_unverified");
  const id = readEnv(asset.id);
  const allowlist = readEnv(asset.allowed).split(",").map(x => x.trim()).filter(Boolean);
  if (!numericId.test(id) || allowlist.length === 0 || !allowlist.every(x => numericId.test(x)) || !allowlist.includes(id)) throw new Error("preview_test_meta_asset_required");
  const prodId = readEnv(asset.prodId);
  const prodToken = readEnv(asset.prodToken);
  const token = readEnv(asset.token);
  if (!prodId || !prodToken || prodId === id || !token || token.length < 20 || token === prodToken) throw new Error("preview_test_meta_credential_isolation_required");
}

export function previewExternalActionsDisabled(): boolean {
  return readEnv("VERCEL_ENV") === "preview";
}
