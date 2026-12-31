export type CityTelegramPublicationState = {
  activityId: string;
  active: boolean;
  chatId: number;
  messageId: number;
  messageThreadId?: number;
  pinnedAt: string;
  unpinAt: string;
  unpinnedAt?: string;
};

export type ActivityLifecycleInput = {
  id: string;
  event_date: string;
  event_time: string | null;
  activity_type: string | null;
  metadata: Record<string, unknown> | null;
};

export type CityTelegramTopicKey =
  | "chat"
  | "music"
  | "culture"
  | "sport"
  | "outdoor"
  | "education"
  | "games"
  | "kids";

export type CityTelegramPublicationKind = CityTelegramTopicKey | "festival";

export type CityTelegramTopicActivity = {
  category_id?: string | null;
  activity_type?: string | null;
  activity_ru?: string | null;
  activity_cs?: string | null;
  title_ru?: string | null;
  title_cs?: string | null;
  description_ru?: string | null;
  description_cs?: string | null;
};

type CityTelegramTopicMap = Record<CityTelegramTopicKey, number>;
type CityTelegramPublicGroup = {
  username: string;
  chatId?: number;
  topicIds: CityTelegramTopicMap;
  beautyHealthTopicId?: number;
  promotionsTopicId?: number;
};

const standardCityTelegramTopics: CityTelegramTopicMap = {
  chat: 2,
  music: 3,
  culture: 4,
  sport: 5,
  outdoor: 6,
  education: 7,
  games: 8,
  kids: 9,
};

// Public city groups verified by the owner. Numeric Bot API chat IDs stay optional:
// a public t.me username/thread URL is not evidence for a -100... chat ID.
const cityTelegramPublicGroups: Record<string, CityTelegramPublicGroup> = {
  olomouc: {
    username: "GoIRL_Olomouc",
    chatId: -1004451765209,
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 45,
    promotionsTopicId: 69,
  },
  kharkiv: {
    username: "GoIRL_Kharkiv",
    chatId: -1003919911341,
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 21,
  },
  dnipro: {
    username: "GoIRL_Dnipro",
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 13,
  },
  praha: {
    username: "GoIRL_Praha",
    chatId: -1003728598789,
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 12,
  },
  lviv: {
    username: "GoIRL_Lviv",
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 12,
  },
  warszawa: {
    username: "GoIRL_Warshava",
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 12,
  },
  ostrava: {
    username: "GoIRL_Ostrava",
    chatId: -1004340114393,
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 11,
  },
  brno: {
    username: "GoIRL_Brno",
    chatId: -1003918605981,
    topicIds: standardCityTelegramTopics,
    beautyHealthTopicId: 11,
  },
};

export const resolveCityTelegramChatId = (cityId: string | null | undefined) =>
  cityId ? cityTelegramPublicGroups[cityId]?.chatId ?? null : null;

export const resolveCityTelegramUsername = (cityId: string | null | undefined) =>
  cityId ? cityTelegramPublicGroups[cityId]?.username ?? null : null;

export const resolveCityTelegramBeautyHealthTopicId = (cityId: string | null | undefined) =>
  cityId ? cityTelegramPublicGroups[cityId]?.beautyHealthTopicId ?? null : null;

export const resolveCityTelegramPromotionsTopicId = (cityId: string | null | undefined) =>
  cityId ? cityTelegramPublicGroups[cityId]?.promotionsTopicId ?? null : null;

const canonicalCardKinds: ReadonlyArray<readonly [CityTelegramPublicationKind, readonly string[]]> = [
  ["sport", [
    "волейбол", "volejbal", "volleyball",
    "футбол", "fotbal", "football",
    "баскетбол", "basketbal", "basketball",
    "теннис", "теніс", "tenis", "tennis",
    "тренажёрный зал", "тренажерний зал", "posilovna", "gym",
    "бег", "біг", "běh", "running",
    "велосипед", "kolo", "cycling",
    "бадминтон", "бадмінтон", "badminton",
    "настольный теннис", "настільний теніс", "stolní tenis", "table tennis",
    "йога", "jóga", "yoga",
    "ролики", "inline bruslení", "inline skating",
    "плавание", "плавання", "plavání", "swimming",
  ]],
  ["games", [
    "боулинг", "bowling",
    "настольные игры", "настільні ігри", "deskové hry", "board games",
    "шахматы", "шахи", "šachy", "chess",
    "паб-квиз", "паб-квіз", "pub kvíz", "pub quiz",
  ]],
  ["music", [
    "караоке", "karaoke",
    "концерт", "koncert", "concert",
    "танцы", "танці", "tanec", "dancing",
    "музыкальный джем", "музичний джем", "hudební jam", "music jam",
  ]],
  ["culture", [
    "кино", "кіно", "kino", "cinema",
    "рисование", "малювання", "malování", "drawing",
    "фотопрогулка", "фотопрогулянка", "fotoprocházka", "photo walk",
    "керамика", "keramika", "ceramics",
    "мастерская", "майстерня", "dílna", "workshop",
  ]],
  ["outdoor", [
    "поход", "похід", "výlet", "hike",
    "прогулка в парке", "прогулянка в парку", "procházka v parku", "park walk",
    "пикник", "пікнік", "piknik", "picnic",
    "кемпинг", "kempování", "camping",
    "рыбалка", "риболовля", "rybaření", "fishing",
    "каяки", "kajaky", "kayaking",
  ]],
  ["education", [
    "языковой обмен", "мовний обмін", "jazyková výměna", "language exchange",
    "коворкинг", "коворкінг", "coworking",
  ]],
  ["chat", [
    "кофе", "кава", "káva", "coffee",
    "идём на пиво", "йдемо на пиво", "jdeme na pivo", "let's get a beer",
    "винный вечер", "винний вечір", "večer s vínem", "wine evening",
    "прогулка", "прогулянка", "procházka", "walk",
    "ужин", "вечеря", "večeře", "dinner",
    "новые знакомства", "нові знайомства", "nová seznámení", "meet new people",
  ]],
  ["festival", ["фестиваль", "festival"]],
];

const normalizeCanonicalCardLabel = (value: string | null | undefined) => (value || "")
  .trim()
  .toLocaleLowerCase()
  .replace(/^[^\p{L}\p{N}]+/u, "")
  .trim();

const canonicalCardKind = (activity: CityTelegramTopicActivity): CityTelegramPublicationKind | null => {
  const labels = [activity.activity_ru, activity.activity_cs]
    .map(normalizeCanonicalCardLabel)
    .filter(Boolean);
  for (const [kind, aliases] of canonicalCardKinds) {
    if (labels.some((label) => aliases.includes(label))) return kind;
  }
  return null;
};

const cityTelegramTopicSearchText = (activity: CityTelegramTopicActivity) => [
  activity.activity_ru,
  activity.activity_cs,
  activity.title_ru,
  activity.title_cs,
  activity.description_ru,
  activity.description_cs,
].filter(Boolean).join(" ").toLocaleLowerCase();

export const resolveCityTelegramPublicationKind = (
  activity: CityTelegramTopicActivity,
): CityTelegramPublicationKind => {
  const exactCardKind = canonicalCardKind(activity);
  if (exactCardKind) return exactCardKind;

  const text = cityTelegramTopicSearchText(activity);
  if (/фестивал|festival|октоберфест|oktoberfest/.test(text)) return "festival";
  if (activity.category_id === "sport" || activity.activity_type === "sport") return "sport";
  if (activity.category_id === "nature") return "outdoor";
  if (activity.category_id === "creativity" || activity.activity_type === "culture") return "culture";
  if (/дет|ребен|семь|семей|dět|rodin|kids|child/.test(text)) return "kids";
  if (/язык|мовн|jazyk|language|network|коворкинг|cowork/.test(text)) return "education";
  if (/игр|шахмат|bowling|deskov|šach|game|quiz|квиз/.test(text)) return "games";
  if (/музык|концерт|караок|танц|hudeb|koncert|karaoke|tanec|вечерин|večírek/.test(text)) return "music";
  if (/футбол|fotbal|football|волейбол|volejbal|volleyball|баскет|basket|теннис|tenis|tennis|бег|běh|running|йог|jóga|yoga|плав|plav|swim|ролик|brusl|skating/.test(text)) return "sport";
  if (/поход|пикник|kemp|výlet|outdoor|рыбал|rybař|fishing|каяк|kajak|kayak/.test(text)) return "outdoor";
  if (/кино|театр|выстав|kultur|kino|divad|výstav|рисован|malov|drawing|керами|keramik|ceramic|мастерск|dílna|workshop/.test(text)) return "culture";
  return "chat";
};

export const resolveCityTelegramTopicIdForKind = (
  cityId: string | null | undefined,
  kind: CityTelegramPublicationKind,
) => {
  const topics = cityId ? cityTelegramPublicGroups[cityId]?.topicIds : null;
  if (!topics) return null;
  // Festival is intentionally a separate publication kind and publishes to
  // the forum's General channel, never Music. Telegram treats General as the
  // default destination, so omit message_thread_id for Festival.
  if (kind === "festival") return null;
  return topics[kind];
};

export const resolveCityTelegramTopicId = (
  cityId: string | null | undefined,
  activity: CityTelegramTopicActivity,
) => resolveCityTelegramTopicIdForKind(cityId, resolveCityTelegramPublicationKind(activity));


export const cinemaTelegramRoutesEnvironment = "GO_IRL_CINEMA_TELEGRAM_ROUTES";
const cinemaTelegramOverrideCities = new Set(["kyiv", "lviv", "odesa"]);
export function resolveCinemaTelegramRoute(cityId: string | null | undefined, config?: string | null) {
  if (!cityId) return null;
  if (!cinemaTelegramOverrideCities.has(cityId)) {
    const chatId = resolveCityTelegramChatId(cityId);
    const topicId = resolveCityTelegramTopicIdForKind(cityId, "culture");
    return typeof chatId === "number" && Number.isSafeInteger(chatId) && chatId < 0 &&
      typeof topicId === "number" && Number.isSafeInteger(topicId) && topicId > 0 ? {chatId, topicId} : null;
  }
  if (!config || config.length > 2000) return null;
  try {
    const entries: unknown = JSON.parse(config);
    if (!Array.isArray(entries) || entries.length !== cinemaTelegramOverrideCities.size) return null;
    const map = new Map<string, {chatId:number;topicId:number}>();
    const chats = new Set(Object.values(cityTelegramPublicGroups).map(x => x.chatId).filter(x => x !== undefined));
    for (const row of entries) {
      if (!row || typeof row.city !== "string" || !cinemaTelegramOverrideCities.has(row.city) || map.has(row.city) ||
          typeof row.chatId !== "number" || !Number.isSafeInteger(row.chatId) || !/^-100[0-9]{10,12}$/.test(String(row.chatId)) ||
          chats.has(row.chatId) || row.topicId !== 4) return null;
      map.set(row.city, {chatId:row.chatId, topicId:row.topicId}); chats.add(row.chatId);
    }
    return map.get(cityId) ?? null;
  } catch { return null; }
}

const pragueFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const partsAt = (date: Date) => {
  const parts = pragueFormatter.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    hour: value("hour"),
    minute: value("minute"),
  };
};

export const pragueWallTimeToDate = (eventDate: string, eventTime: string | null | undefined) => {
  const dateMatch = eventDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = (eventTime || "00:00").match(/^(\d{2}):(\d{2})/);
  if (!dateMatch || !timeMatch) throw new Error("activity_time_invalid");

  const target = {
    year: Number(dateMatch[1]),
    month: Number(dateMatch[2]),
    day: Number(dateMatch[3]),
    hour: Number(timeMatch[1]),
    minute: Number(timeMatch[2]),
  };
  let instant = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, 0);
  for (let iteration = 0; iteration < 4; iteration += 1) {
    const actual = partsAt(new Date(instant));
    const targetWall = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, 0);
    const actualWall = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, 0);
    const adjustment = targetWall - actualWall;
    if (!adjustment) break;
    instant += adjustment;
  }

  const verified = partsAt(new Date(instant));
  if (Object.entries(target).some(([key, value]) => verified[key as keyof typeof verified] !== value)) {
    throw new Error("activity_time_invalid");
  }
  return new Date(instant);
};

const sportMetadata = (metadata: Record<string, unknown> | null) => {
  const sport = metadata?.sport;
  return sport && typeof sport === "object" ? sport as Record<string, unknown> : null;
};

export const activityDurationMinutes = (activity: ActivityLifecycleInput) => {
  const sport = sportMetadata(activity.metadata);
  const isSport = activity.activity_type === "sport" || Boolean(sport);
  if (!isSport) return 120;
  const duration = Number(sport?.durationMinutes);
  return Number.isFinite(duration) && duration > 0 ? duration : 90;
};

export const activityEndsAt = (activity: ActivityLifecycleInput) => {
  const start = pragueWallTimeToDate(activity.event_date, activity.event_time);
  return new Date(start.getTime() + activityDurationMinutes(activity) * 60_000);
};

export const activityDateLabel = (value: string) => {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : value;
};

export const readCityTelegramPublicationState = (metadata: Record<string, unknown> | null | undefined) => {
  const raw = metadata?.cityTelegramPublication;
  if (!raw || typeof raw !== "object") return null;
  const state = raw as Record<string, unknown>;
  if (typeof state.activityId !== "string"
    || typeof state.active !== "boolean"
    || !Number.isSafeInteger(state.chatId)
    || !Number.isSafeInteger(state.messageId)
    || typeof state.pinnedAt !== "string"
    || typeof state.unpinAt !== "string") return null;
  const parsed: CityTelegramPublicationState = {
    activityId: state.activityId,
    active: state.active,
    chatId: Number(state.chatId),
    messageId: Number(state.messageId),
    pinnedAt: state.pinnedAt,
    unpinAt: state.unpinAt,
  };
  if (Number.isSafeInteger(state.messageThreadId) && Number(state.messageThreadId) > 0) {
    parsed.messageThreadId = Number(state.messageThreadId);
  }
  if (typeof state.unpinnedAt === "string") parsed.unpinnedAt = state.unpinnedAt;
  return parsed;
};

export const withCityTelegramPublicationState = (
  metadata: Record<string, unknown> | null | undefined,
  state: CityTelegramPublicationState,
) => ({
  ...(metadata || {}),
  cityTelegramPublication: state,
});

export const buildCitySendPhotoPayload = (
  chatId: number,
  card: {
    photo_url: string;
    caption?: string;
    reply_markup?: unknown;
  },
  messageThreadId?: number | null,
) => ({
  chat_id: chatId,
  photo: card.photo_url,
  caption: card.caption || "",
  reply_markup: card.reply_markup,
  ...(Number.isSafeInteger(messageThreadId) && Number(messageThreadId) > 0
    ? { message_thread_id: Number(messageThreadId) }
    : {}),
});