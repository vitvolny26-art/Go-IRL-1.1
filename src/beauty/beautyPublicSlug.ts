const beautySlugPattern = /^beauty-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const masterSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const telegramBeautyMessageStartParamSuffix = "__tgmsg";
export type MasterProfessionRoute = "massage" | "barber" | "hairdresser" | "nails";

export type BeautyStartAttribution = {
  source?: "telegram";
  medium?: "message";
};

export const normalizeBeautyPublicSlug = (value: string) => {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^beauty-+/, "")
    .slice(0, 41);
  return normalized ? `beauty-${normalized}` : "";
};

export const isValidBeautyPublicSlug = (value: string) =>
  value.length >= 10 && value.length <= 48 && beautySlugPattern.test(value);

export const isValidMasterPublicSlug = (value: string) =>
  value.length >= 3 && value.length <= 48 && masterSlugPattern.test(value);

export const beautySlugFromPublicLink = (value: string) => {
  try {
    const pathname = new URL(value, "https://goirl.local").pathname;
    const match = pathname.match(/^\/(?:beauty|master(?:\/(?:massage|barber|hairdresser|nails))?)\/([^/?#]+)(?:\/(?:ru|uk|cs|en|pl|sk))?\/?$/);
    const slug = String(match?.[1] ? decodeURIComponent(match[1]) : "").trim().toLowerCase();
    return isValidMasterPublicSlug(slug) && !["workspace", "claim"].includes(slug) && !/^\/master\/(massage|barber|nails|hairdresser)\/?$/.test(pathname) ? slug : "";
  } catch {
    return "";
  }
};

const normalizedBeautyStartParam = (value: string | null | undefined) =>
  String(value || "").trim().toLowerCase();

export const parseBeautyStartParam = (value: string | null | undefined) => {
  const startParam = normalizedBeautyStartParam(value);
  const slug = startParam.endsWith(telegramBeautyMessageStartParamSuffix)
    ? startParam.slice(0, -telegramBeautyMessageStartParamSuffix.length)
    : startParam;
  return isValidBeautyPublicSlug(slug) ? slug : "";
};

export const parseBeautyStartAttribution = (
  value: string | null | undefined,
): BeautyStartAttribution => {
  const startParam = normalizedBeautyStartParam(value);
  if (!startParam.endsWith(telegramBeautyMessageStartParamSuffix)) return {};
  const slug = startParam.slice(0, -telegramBeautyMessageStartParamSuffix.length);
  return isValidBeautyPublicSlug(slug)
    ? { source: "telegram", medium: "message" }
    : {};
};

export const buildBeautyPublicLink = (slug: string) => {
  const normalized = normalizeBeautyPublicSlug(slug);
  return isValidBeautyPublicSlug(normalized) ? `/beauty/${encodeURIComponent(normalized)}` : "/beauty";
};

export const normalizeMasterSlug = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);

export const buildMasterPublicLink = (profession: MasterProfessionRoute, slug: string) => {
  const normalized = normalizeMasterSlug(slug);
  return isValidMasterPublicSlug(normalized) ? `/master/${profession}/${encodeURIComponent(normalized)}` : "/master";
};

export const buildTelegramMasterInviteStartParam = (profession: MasterProfessionRoute, slug: string) => {
  const normalized = normalizeMasterSlug(slug);
  return isValidMasterPublicSlug(normalized) ? `${profession}-${normalized}` : "";
};

const buildTelegramBeautyUrl = (
  startParam: string,
  botUsername: string,
  appName = "",
) => {
  const bot = botUsername.trim().replace(/^@/, "");
  if (!startParam || !bot) return null;
  const appPath = appName.trim().replace(/^\/+|\/+$/g, "");
  return `https://t.me/${bot}${appPath ? `/${appPath}` : ""}?startapp=${encodeURIComponent(startParam)}`;
};

export const buildTelegramBeautyShareStartParam = (slug: string) => {
  const normalized = normalizeBeautyPublicSlug(slug);
  return isValidBeautyPublicSlug(normalized)
    ? `${normalized}${telegramBeautyMessageStartParamSuffix}`
    : "";
};

export const buildTelegramBeautyInviteUrl = (
  slug: string,
  botUsername: string,
  appName = "",
) => {
  const normalized = normalizeBeautyPublicSlug(slug);
  return isValidBeautyPublicSlug(normalized)
    ? buildTelegramBeautyUrl(normalized, botUsername, appName)
    : null;
};

export const buildTelegramBeautyShareInviteUrl = (
  slug: string,
  botUsername: string,
  appName = "",
) => buildTelegramBeautyUrl(
  buildTelegramBeautyShareStartParam(slug),
  botUsername,
  appName,
);

// The category disambiguates all master links from events and other launch payloads.
export const parseMasterStartParam = (value: string | null | undefined) => {
  const match = normalizedBeautyStartParam(value).match(/^(massage|barber|hairdresser|nails|master)-([a-z0-9]+(?:-[a-z0-9]+)*)(__tgmsg)?$/);
  if (!match || !isValidMasterPublicSlug(match[2]) || ["workspace", "claim"].includes(match[2])) return null;
  return { profession: match[1] === "master" ? null : match[1] as MasterProfessionRoute, slug: match[2], attributed: Boolean(match[3]) };
};

export const buildTelegramMasterShareInviteUrl = (profession: MasterProfessionRoute | null, slug: string, bot: string, app = "") => {
  const start = profession ? buildTelegramMasterInviteStartParam(profession, slug) : (isValidMasterPublicSlug(slug) ? `master-${slug}` : "");
  return start ? buildTelegramBeautyUrl(start + telegramBeautyMessageStartParamSuffix, bot, app) : null;
};

/** Telegram public master launch stays inside the full Services shell; web routes are separate. */
export const masterMiniAppCatalogPath = (startParam: string | null | undefined) => {
  const master = parseMasterStartParam(startParam);
  return master ? `/services?master=${encodeURIComponent(master.slug)}` : null;
};
