import { createClient } from "@supabase/supabase-js";
import type { TelegramEventCardInput } from "./telegram-event-card.js";
import { readEnv } from "./env.js";
import { localizeCanonicalActivityName } from "../../src/activityOptionLocalization.js";

export type ShareLanguage = "ru" | "uk" | "cs" | "en" | "pl" | "sk";
type ContentLanguage = "ru" | "uk" | "cs" | "en";

const OFFICIAL_BOT_USERNAME = "GOirl_bot";
const EVENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isShareEventId = (value: unknown): value is string =>
  typeof value === "string" && EVENT_ID_PATTERN.test(value.trim());

export const isShareLanguage = (value: unknown): value is ShareLanguage =>
  value === "ru" || value === "uk" || value === "cs" || value === "en" || value === "pl" || value === "sk";

const contentLanguageForShare = (language: ShareLanguage): ContentLanguage => {
  if (language === "pl") return "en";
  if (language === "sk") return "cs";
  return language;
};

export const buildOfficialInviteUrl = (eventId: string) =>
  `https://t.me/${OFFICIAL_BOT_USERNAME}?startapp=${encodeURIComponent(eventId)}`;

type ActivityRow = {
  id: string;
  category_id: string;
  activity_ru: string;
  activity_cs: string;
  title_ru: string;
  title_cs: string;
  description_ru: string;
  description_cs: string;
  event_date: string;
  event_time: string;
  city_id: string;
  address: string;
  location_url: string | null;
  activity_type: string;
  metadata: Record<string, unknown> | null;
  price: number;
  capacity: number;
  organizer: string;
  organizer_key: string;
  visibility: "public" | "invite" | "private";
  updated_at: string;
};

export const isShareableEventVisibility = (visibility: ActivityRow["visibility"]) =>
  visibility === "public" || visibility === "invite";

export const isIndexableEventVisibility = (visibility: ActivityRow["visibility"]) =>
  visibility === "public";

export type TrustedTelegramEventCard = TelegramEventCardInput & {
  visibility: ActivityRow["visibility"];
};

type LoadTrustedTelegramEventCardOptions = {
  includeParticipants?: boolean;
};

export const resolveShareEventDatabaseConfig = (env = readEnv) => {
  if (readEnv("VERCEL_ENV") === "preview") throw new Error("preview_share_event_database_disabled");
  const url = env("SUPABASE_URL") || env("VITE_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY") || env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url) throw new Error("missing_environment:SUPABASE_URL");
  if (!key) throw new Error("missing_environment:SUPABASE_SERVICE_ROLE_KEY");
  return { url, key };
};

const client = () => {
  const config = resolveShareEventDatabaseConfig();
  return createClient(
  config.url,
  config.key,
  { auth: { persistSession: false, autoRefreshToken: false } },
  );
};

const localizedActivity = (row: ActivityRow, language: ShareLanguage) => {
  const sourceNames = [row.activity_ru, row.activity_cs, row.title_ru, row.title_cs].filter(Boolean);
  return localizeCanonicalActivityName(row.category_id, sourceNames, language)
    || sourceNames.find((value) => value.trim())
    || "";
};

export const localizedShareDescription = (
  descriptionRu: string,
  descriptionCs: string,
  language: ShareLanguage,
) => contentLanguageForShare(language) === "cs" ? descriptionCs : descriptionRu;

const iconFor = (activity: string) => {
  const value = activity.toLocaleLowerCase();
  if (value.includes("волейбол") || value.includes("volejbal") || value.includes("volleyball") || value.includes("siatkówka")) return "🏐";
  if (value.includes("ролик") || value.includes("brusl") || value.includes("skating") || value.includes("rolki") || value.includes("korčule")) return "🛼";
  if (value.includes("футбол") || value.includes("fotbal") || value.includes("football") || value.includes("piłka nożna") || value.includes("futbal")) return "⚽";
  if (value.includes("баскет") || value.includes("basket") || value.includes("koszykówka")) return "🏀";
  if (value.includes("теннис") || value.includes("tenis") || value.includes("tennis")) return "🎾";
  return "✨";
};

const cityName = (cityId: string, language: ShareLanguage) => {
  if (cityId === "olomouc") return ({
    ru: "Оломоуц",
    uk: "Оломоуц",
    cs: "Olomouc",
    en: "Olomouc",
    pl: "Ołomuniec",
    sk: "Olomouc",
  } as const)[language];
  return cityId;
};

const compactDate = (value: string, language: ShareLanguage) => {
  const locale = ({
    ru: "ru-RU",
    uk: "uk-UA",
    cs: "cs-CZ",
    en: "en-GB",
    pl: "pl-PL",
    sk: "sk-SK",
  } as const)[language];
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" })
    .format(date)
    .replace(/\.$/, "");
};

const sportMetadata = (metadata: Record<string, unknown> | null) => {
  const sport = metadata?.sport;
  return sport && typeof sport === "object" ? sport as Record<string, unknown> : null;
};

const text = (value: unknown, fallback: string) => typeof value === "string" && value.trim() ? value.trim() : fallback;
const number = (value: unknown, fallback: number) => Number.isFinite(value) ? Number(value) : fallback;

const sportValueCopy = {
  ru: {
    beginner: "Начальный",
    intermediate: "Любитель",
    advanced: "Продвинутый",
    casual: "Любительский",
    competitive: "Соревновательный",
    indoor: "В помещении",
    outdoor: "На улице",
  },
  uk: {
    beginner: "Початковий",
    intermediate: "Аматор",
    advanced: "Просунутий",
    casual: "Аматорський",
    competitive: "Змагальний",
    indoor: "У приміщенні",
    outdoor: "Надворі",
  },
  cs: {
    beginner: "Začátečník",
    intermediate: "Pokročilý",
    advanced: "Expert",
    casual: "Rekreační",
    competitive: "Soutěžní",
    indoor: "Uvnitř",
    outdoor: "Venku",
  },
  en: {
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
    casual: "Casual",
    competitive: "Competitive",
    indoor: "Indoor",
    outdoor: "Outdoor",
  },
  pl: {
    beginner: "Beginner",
    intermediate: "Intermediate",
    advanced: "Advanced",
    casual: "Casual",
    competitive: "Competitive",
    indoor: "Indoor",
    outdoor: "Outdoor",
  },
  sk: {
    beginner: "Začátečník",
    intermediate: "Pokročilý",
    advanced: "Expert",
    casual: "Rekreační",
    competitive: "Soutěžní",
    indoor: "Uvnitř",
    outdoor: "Venku",
  },
} as const;

const localizedSportValue = (
  value: unknown,
  language: ShareLanguage,
  fallback: string,
) => {
  const raw = text(value, fallback);
  const key = raw.toLocaleLowerCase() as keyof typeof sportValueCopy.en;
  return sportValueCopy[contentLanguageForShare(language)][key] || raw;
};

export async function loadTrustedTelegramEventCard(
  eventId: string,
  language: ShareLanguage,
  options: LoadTrustedTelegramEventCardOptions = {},
): Promise<TrustedTelegramEventCard | null> {
  const db = client();
  const { data, error } = await db
    .from("activities")
    .select("id,category_id,activity_ru,activity_cs,title_ru,title_cs,description_ru,description_cs,event_date,event_time,city_id,address,location_url,activity_type,metadata,price,capacity,organizer,organizer_key,visibility,updated_at")
    .eq("id", eventId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const row = data as ActivityRow;
  if (!isShareableEventVisibility(row.visibility)) return null;
  const activity = localizedActivity(row, language);
  const sport = sportMetadata(row.metadata);
  const isSport = row.activity_type === "sport" || Boolean(sport);
  let participants = 0;

  if (options.includeParticipants !== false) {
    const { count, error: countError } = await db
      .from("activity_members")
      .select("activity_id", { count: "exact", head: true })
      .eq("activity_id", eventId)
      .eq("status", "joined");
    if (countError) throw countError;
    participants = count || 0;
  }

  const profileResult = await db
    .from("user_profiles")
    .select("avatar_path")
    .eq("user_key", row.organizer_key)
    .maybeSingle();
  if (profileResult.error) throw profileResult.error;

  let organizerAvatarUrl: string | undefined;
  const avatarPath = typeof profileResult.data?.avatar_path === "string" ? profileResult.data.avatar_path.trim() : "";
  if (avatarPath) {
    const signed = await db.storage.from("avatars").createSignedUrl(avatarPath, 300);
    if (signed.error) throw signed.error;
    organizerAvatarUrl = signed.data.signedUrl;
  }

  const contentLanguage = contentLanguageForShare(language);
  const generic = contentLanguage === "cs"
    ? { level: "Pro všechny", format: "Otevřené", environment: "Ve městě" }
    : contentLanguage === "en"
      ? { level: "All levels", format: "Open", environment: "In the city" }
      : { level: "Для всех", format: "Открыто", environment: "В городе" };

  return {
    eventId: row.id,
    visibility: row.visibility,
    title: activity,
    activity,
    description: isSport
      ? localizedShareDescription(row.description_ru, row.description_cs, language)
      : undefined,
    date: compactDate(row.event_date, language),
    eventDate: row.event_date,
    time: row.event_time.slice(0, 5),
    address: row.address,
    participants,
    capacity: row.capacity,
    icon: iconFor(activity),
    inviteUrl: buildOfficialInviteUrl(row.id),
    mapUrl: row.location_url || undefined,
    city: cityName(row.city_id, language),
    organizer: row.organizer,
    organizerKey: row.organizer_key,
    organizerAvatarUrl,
    sourceUpdatedAt: row.updated_at,
    durationMinutes: number(sport?.durationMinutes, 90),
    price: row.price,
    level: localizedSportValue(sport?.level, language, generic.level),
    format: localizedSportValue(sport?.format, language, generic.format),
    environment: localizedSportValue(sport?.environment, language, generic.environment),
    isSport,
    language,
  };
}
