import { buildTelegramBeautyShareInviteUrl, buildTelegramMasterShareInviteUrl, beautySlugFromPublicLink, type MasterProfessionRoute } from "./beauty/beautyPublicSlug";
import { buildSocialAttributionUrl, type SocialAttribution } from "./socialAttribution";
import type { Language } from "./types";

export type CardShareChannel = "telegram" | "whatsapp" | "messenger" | "facebook" | "instagram";
export type CardShareAttributionChannel = CardShareChannel | "native" | "copy";

export type CardShareContent = {
  title: string;
  date: string;
  address: string;
  url: string;
  language?: Language;
  shareAlias?: string;
};

export type CardShareAttributionContext = Pick<SocialAttribution, "campaign" | "ref">;

const eventIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const beautySlugPattern = /^beauty-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const shareApiOrigin = "https://go-irl-1-1.vercel.app";
const publicAppOrigin = "https://go-irl.fun";
const shareTextMarker = "GO IRL:";
export const metaAppId = "1332867179009910";

const activitySharePublicAliasPattern = /^[A-Z][a-z]{2}[0-9]{6}_[a-z]{1,2}$/;

export const isActivitySharePublicAlias = (value: unknown): value is string =>
  typeof value === "string" && activitySharePublicAliasPattern.test(value.trim());

export const normalizeCardShareUrl = (value: string) => {
  const trimmed = value.trim();
  const markerIndex = trimmed.indexOf(shareTextMarker);
  const candidate = (markerIndex > 0 ? trimmed.slice(0, markerIndex) : trimmed).trim();

  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : candidate;
  } catch {
    return candidate;
  }
};

export const buildCardShareText = ({ title, date, address, url }: CardShareContent) =>
  [[`GO IRL: ${title}`, date, address].filter(Boolean).join("\n"), url].filter(Boolean).join("\n\n");

const beautyShareSlugFromUrl = (value: string) => {
  try {
    const url = new URL(value);
    return beautySlugFromPublicLink(url.toString());
  } catch {
    return "";
  }
};

const buildTelegramBeautyShareUrl = (content: CardShareContent) => {
  const slug = beautyShareSlugFromUrl(content.url);
  if (!slug) return "";
  const profession = new URL(content.url).pathname.match(/^\/master\/(massage|barber|hairdresser|nails)\//)?.[1] as MasterProfessionRoute | undefined;
  if (profession || !beautySlugPattern.test(slug)) return buildTelegramMasterShareInviteUrl(profession || null, slug, String(import.meta.env.VITE_GO_IRL_BOT_USERNAME || "GOirl_bot"), String(import.meta.env.VITE_GO_IRL_APP_NAME || "")) || "";
  return buildTelegramBeautyShareInviteUrl(
    slug,
    String(import.meta.env.VITE_GO_IRL_BOT_USERNAME || "GOirl_bot"),
    String(import.meta.env.VITE_GO_IRL_APP_NAME || ""),
  ) || "";
};

export const isBeautyCardShareContent = (content: CardShareContent) =>
  Boolean(beautyShareSlugFromUrl(content.url));

export const buildMetaEventPreviewUrl = (content: CardShareContent) => {
  try {
    const inviteUrl = new URL(content.url);
    const beautySlug = beautyShareSlugFromUrl(inviteUrl.toString());
    if (beautySlug) {
      const previewUrl = new URL("/api/meta/event-preview", shareApiOrigin);
      previewUrl.searchParams.set("slug", beautySlug);
      previewUrl.searchParams.set("language", content.language || "ru");
      if (content.date.trim()) previewUrl.searchParams.set("date", content.date.trim());
      previewUrl.searchParams.set("v", "14");
      return previewUrl.toString();
    }

    const eventId = inviteUrl.searchParams.get("startapp")?.trim() || "";
    if (!eventIdPattern.test(eventId)) return content.url;

    const previewUrl = new URL("/api/meta/event-preview", shareApiOrigin);
    previewUrl.searchParams.set("event", eventId);
    previewUrl.searchParams.set("language", content.language || "ru");
    return previewUrl.toString();
  } catch {
    return content.url;
  }
};

export const buildCardShareLandingUrl = (content: CardShareContent) => {
  try {
    const previewUrl = new URL(buildMetaEventPreviewUrl(content));
    const language = content.language || "ru";
    const eventId = previewUrl.searchParams.get("event") || "";
    if (eventIdPattern.test(eventId)) {
      const landingUrl = new URL(
        isActivitySharePublicAlias(content.shareAlias)
          ? `/${content.shareAlias}/${language}`
          : `/e/${encodeURIComponent(eventId)}/${language}`,
        publicAppOrigin,
      );
      return landingUrl.toString();
    }

    const beautySlug = previewUrl.searchParams.get("slug") || "";
    if (beautySlugPattern.test(beautySlug) && !new URL(content.url).pathname.startsWith("/master/")) {
      return new URL(`/s/${encodeURIComponent(beautySlug)}/${language}`, publicAppOrigin).toString();
    }
  } catch {
    // Fall through to the original public URL.
  }
  return normalizeCardShareUrl(content.url);
};

const cardShareAttribution = {
  telegram: { source: "telegram", medium: "message" },
  whatsapp: { source: "whatsapp", medium: "message" },
  messenger: { source: "messenger", medium: "message" },
  facebook: { source: "facebook", medium: "share" },
  instagram: { source: "instagram", medium: "share" },
  native: { source: "native", medium: "share" },
  copy: { source: "copy", medium: "copy" },
} as const satisfies Record<CardShareAttributionChannel, Pick<SocialAttribution, "source" | "medium">>;

export const buildCardShareSmartUrl = (
  content: CardShareContent,
  channel: CardShareAttributionChannel,
  context: CardShareAttributionContext = {},
) => {
  const landingUrl = buildCardShareLandingUrl(content);
  return buildSocialAttributionUrl(landingUrl, {
    ...context,
    ...cardShareAttribution[channel],
  });
};

export const buildMessengerPreviewUrl = buildMetaEventPreviewUrl;

export const buildCardShareImageUrl = (content: CardShareContent) => {
  const url = new URL(buildMetaEventPreviewUrl(content));
  if (url.pathname !== "/api/meta/event-preview") return "";
  url.searchParams.set("format", "image");
  url.searchParams.set("v", "14");
  return url.toString();
};

export const buildCardShareDownloadUrl = (content: CardShareContent) => {
  const imageUrl = buildCardShareImageUrl(content);
  if (!imageUrl) return "";
  const downloadUrl = new URL("/api/meta/event-preview", publicAppOrigin);
  const image = new URL(imageUrl);
  image.searchParams.forEach((value, key) => downloadUrl.searchParams.set(key, value));
  downloadUrl.searchParams.set("format", "download");
  return downloadUrl.toString();
};

export const buildOrganicCardShareContent = (content: CardShareContent) => ({
  title: `GO IRL: ${content.title}`,
  text: [content.date, content.address].filter(Boolean).join("\n"),
  url: buildMetaEventPreviewUrl(content),
});

export const buildAttributedOrganicCardShareContent = (
  content: CardShareContent,
  channel: Extract<CardShareAttributionChannel, "messenger" | "instagram" | "native" | "copy">,
  context: CardShareAttributionContext = {},
) => ({
  ...buildOrganicCardShareContent(content),
  url: buildCardShareSmartUrl(content, channel, context),
});

export const buildFacebookShareTarget = (content: CardShareContent) => {
  const target = new URL("https://www.facebook.com/sharer/sharer.php");
  const smartUrl = buildCardShareSmartUrl(content, "facebook");
  target.searchParams.set("u", smartUrl);
  target.searchParams.set("quote", buildCardShareText({ ...content, url: smartUrl }));
  return target.toString();
};

export const buildMessengerSendTarget = (content: CardShareContent) => {
  const dialogUrl = new URL("https://www.facebook.com/dialog/send");
  dialogUrl.searchParams.set("app_id", metaAppId);
  dialogUrl.searchParams.set("link", buildCardShareSmartUrl(content, "messenger"));
  dialogUrl.searchParams.set("redirect_uri", publicAppOrigin);
  return dialogUrl.toString();
};

export const buildMessengerAppTarget = (content: CardShareContent) => {
  const link = encodeURIComponent(buildCardShareSmartUrl(content, "messenger"));
  return `fb-messenger://share/?link=${link}&app_id=${encodeURIComponent(metaAppId)}`;
};

export const buildMessengerAndroidIntentTarget = (content: CardShareContent) => {
  const link = encodeURIComponent(buildCardShareSmartUrl(content, "messenger"));
  // Do not send users to the GO IRL landing page when Messenger cannot open.
  return `intent://share/?link=${link}&app_id=${encodeURIComponent(metaAppId)}#Intent;scheme=fb-messenger;package=com.facebook.orca;end`;
};

export const buildMessengerShareBridgeTarget = (content: CardShareContent, origin = publicAppOrigin) => {
  const target = new URL("/messenger-share.html", origin);
  target.searchParams.set("title", content.title);
  target.searchParams.set("date", content.date);
  target.searchParams.set("address", content.address);
  target.searchParams.set("url", buildCardShareSmartUrl(content, "messenger"));
  const imageUrl = buildCardShareDownloadUrl(content);
  if (imageUrl) target.searchParams.set("image", imageUrl);
  return target.toString();
};

export const buildCardShareTarget = (channel: Exclude<CardShareChannel, "instagram">, content: CardShareContent) => {
  const normalizedContent = { ...content, url: normalizeCardShareUrl(content.url) };
  if (channel === "telegram") {
    const target = new URL("https://t.me/share/url");
    const beautyMiniAppUrl = buildTelegramBeautyShareUrl(normalizedContent);
    target.searchParams.set("url", beautyMiniAppUrl || buildCardShareSmartUrl(normalizedContent, "telegram"));
    target.searchParams.set("text", buildCardShareText({ ...normalizedContent, url: "" }));
    return target.toString();
  }
  if (channel === "whatsapp") {
    return `https://wa.me/?text=${encodeURIComponent(buildCardShareSmartUrl(normalizedContent, "whatsapp"))}`;
  }
  if (channel === "facebook") return buildFacebookShareTarget(normalizedContent);
  return buildMessengerSendTarget(normalizedContent);
};
