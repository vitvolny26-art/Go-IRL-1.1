import { readEnv } from "./env.js";
import { assertPreviewExternalActionAllowed } from "./preview-external-action-guard.js";

type Provider = "instagram" | "messenger" | "whatsapp";
const config = {
  instagram: { action: "instagram_send", id: "INSTAGRAM_ACCOUNT_ID", token: "INSTAGRAM_ACCESS_TOKEN" },
  messenger: { action: "messenger_send", id: "MESSENGER_PAGE_ID", token: "MESSENGER_PAGE_ACCESS_TOKEN" },
  whatsapp: { action: "whatsapp_send", id: "WHATSAPP_PHONE_NUMBER_ID", token: "WHATSAPP_ACCESS_TOKEN" },
} as const;

export function assertPreviewMetaTransport(provider: Provider, url: string, token: string, recipient: string): void {
  if (readEnv("VERCEL_ENV") !== "preview") return;
  const entry = config[provider];
  assertPreviewExternalActionAllowed(entry.action);
  const configuredToken = readEnv(entry.token);
  if (!configuredToken || configuredToken !== token) throw new Error("preview_meta_token_mismatch");
  const recipients = readEnv("GO_IRL_PREVIEW_TEST_RECIPIENT_IDS").split(",").map(x => x.trim()).filter(Boolean);
  if (!recipient || !recipients.includes(recipient)) throw new Error("preview_meta_recipient_not_allowlisted");
  const parsed = new URL(url);
  const id = readEnv(entry.id);
  const expectedHost = provider === "instagram" && parsed.pathname.endsWith("/me/messages") ? "graph.instagram.com" : "graph.facebook.com";
  if (parsed.protocol !== "https:" || parsed.hostname !== expectedHost || parsed.port || !(parsed.pathname.endsWith(`/${id}/messages`) || (provider === "instagram" && parsed.pathname.endsWith("/me/messages")))) throw new Error("preview_meta_endpoint_mismatch");
}

export function assertPreviewSocialPublishingAllowed(): void {
  if (readEnv("VERCEL_ENV") === "preview") throw new Error("preview_social_publishing_disabled");
}
