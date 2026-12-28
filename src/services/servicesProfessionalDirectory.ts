import type { SupabaseClient } from "@supabase/supabase-js";
import { isBrowserMockMode } from "../authSession";
import { isGuestServicesPreview } from "./servicesGuestPreview";
import { supabase } from "../supabase";
import { buildMasterPublicLink, isValidMasterPublicSlug } from "../beauty/beautyPublicSlug";
import type { Language } from "../types";
import { normalizeServicePriceKind, type ServicePriceKind } from "./serviceQuotePricing";
import { resolveBeautyLocalizedText, type BeautyLocalizedText } from "../beauty/beautySetupModel";

export type ServicesProfessionalPortfolioItem = {
  id: string;
  imageUrl: string;
  alt: string;
};

export type ServicesProfessional = {
  profileId: string;
  serviceId: string;
  slug: string;
  displayName: string;
  cityId: string;
  publicLocation: string;
  description: string;
  instagramUrl: string;
  experience: string;
  specialization: string;
  profession?: "nails" | "barber" | "massage" | "hairdresser" | "";
  hygiene: string;
  materials: string;
  spokenLanguages: string;
  certificates: string;
  bookingNotes: string;
  portfolio: ServicesProfessionalPortfolioItem[];
  serviceName: string;
  durationMinutes: number;
  priceCzk: number;
  priceKind?: ServicePriceKind;
  bufferMinutes: number;
  currency: "CZK";
  publicLink: string;
  updatedAt: string;
};

type ServicesProfessionalRow = {
  profile_id: string;
  service_id?: string | null;
  slug: string;
  display_name: string;
  city_id: string;
  public_location: string;
  description?: string | null;
  instagram_url?: string | null;
  experience?: string | null;
  specialization?: string | null;
  service_specialization?: string | null;
  hygiene?: string | null;
  materials?: string | null;
  spoken_languages?: string | null;
  certificates?: string | null;
  booking_notes?: string | null;
  portfolio?: unknown;
  service_name: string;
  duration_minutes: number;
  price_czk: number;
  price_kind?: string | null;
  buffer_minutes?: number | null;
  currency: "CZK";
  public_link: string;
  requested_slug?: string;
  updated_at: string;
};

type PortfolioRow = {
  id?: unknown;
  image_url?: unknown;
  alt_i18n?: unknown;
  sort_order?: unknown;
};

type RpcError = { code?: string; message?: string } | null;

export const sharedMockProfessionals: ServicesProfessional[] = [
  {
    profileId: "browser-demo-studio-vita",
    serviceId: "browser-demo-service-gel",
    slug: "studio-vita",
    displayName: "Studio Vita",
    cityId: "olomouc",
    publicLocation: "City centre, Olomouc",
    description: "Manicure and nail care with reliable appointment times.",
    instagramUrl: "",
    experience: "",
    specialization: "",
    profession: "nails",
    hygiene: "",
    materials: "",
    spokenLanguages: "",
    certificates: "",
    bookingNotes: "",
    portfolio: [],
    serviceName: "Gel manicure",
    durationMinutes: 75,
    priceCzk: 890,
    bufferMinutes: 15,
    currency: "CZK",
    publicLink: "/beauty/studio-vita",
    updatedAt: "1970-01-01T00:00:00.000Z",
  },
];

const directoryCache = new Map<string, ServicesProfessional[]>();
const latestDirectoryByCity = new Map<string, ServicesProfessional[]>();

// Legacy demo auth can be enabled in deployed builds, but that must never
// substitute a synthetic master for the real public catalog. Keep fixtures
// available to local development and explicitly injected test dependencies.
const isDirectoryFixtureMode = () => import.meta.env.DEV
  && isBrowserMockMode()
  && !isGuestServicesPreview();


const parsePortfolio = (value: unknown, language: Language): ServicesProfessionalPortfolioItem[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      const row = item as PortfolioRow;
      return {
        id: typeof row.id === "string" && row.id.trim() ? row.id.trim() : `portfolio-${index + 1}`,
        imageUrl: typeof row.image_url === "string" ? row.image_url.trim() : "",
        alt: resolveBeautyLocalizedText(row.alt_i18n as Partial<BeautyLocalizedText> | undefined, language),
        sortOrder: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : index,
      };
    })
    .filter((item) => item.imageUrl)
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(({ id, imageUrl, alt }) => ({ id, imageUrl, alt }));
};

const normalizeProfession = (value: unknown): "nails" | "barber" | "massage" | "hairdresser" | "" => value === "nails" || value === "barber" || value === "massage" || value === "hairdresser" ? value : "";

const mapProfessional = (row: ServicesProfessionalRow, language: Language): ServicesProfessional => ({
  profileId: row.profile_id,
  serviceId: row.service_id?.trim() || `${row.profile_id}:${row.service_name}:${row.duration_minutes}:${row.price_czk}`,
  slug: row.slug,
  displayName: row.display_name,
  cityId: row.city_id,
  publicLocation: row.public_location,
  description: row.description?.trim() || "",
  instagramUrl: row.instagram_url?.trim() || "",
  experience: row.experience?.trim() || "",
  specialization: row.specialization?.trim() || "",
  profession: normalizeProfession(row.service_specialization),
  hygiene: row.hygiene?.trim() || "",
  materials: row.materials?.trim() || "",
  spokenLanguages: row.spoken_languages?.trim() || "",
  certificates: row.certificates?.trim() || "",
  bookingNotes: row.booking_notes?.trim() || "",
  portfolio: parsePortfolio(row.portfolio, language),
  serviceName: row.service_name,
  durationMinutes: row.duration_minutes,
  priceCzk: row.price_czk,
  priceKind: normalizeServicePriceKind(row.price_kind),
  bufferMinutes: Number.isFinite(Number(row.buffer_minutes)) ? Number(row.buffer_minutes) : 0,
  currency: row.currency,
  publicLink: normalizeProfession(row.service_specialization) && isValidMasterPublicSlug(row.slug) ? buildMasterPublicLink(row.service_specialization as "nails" | "barber" | "massage" | "hairdresser", row.slug) : row.public_link,
  updatedAt: row.updated_at,
});

const isMissingRpc = (error: RpcError) => error?.code === "PGRST202"
  || Boolean(error?.message?.includes("Could not find the function"));

const uniqueProfessionalProfiles = (professionals: readonly ServicesProfessional[]) => {
  const seen = new Set<string>();
  return professionals.filter((professional) => {
    if (seen.has(professional.profileId)) return false;
    seen.add(professional.profileId);
    return true;
  });
};

export const professionalsForCity = (
  cityId: string,
  professionals?: readonly ServicesProfessional[],
) => {
  if (isGuestServicesPreview()) return [];
  const source = professionals
    ?? (isDirectoryFixtureMode() ? sharedMockProfessionals : latestDirectoryByCity.get(cityId) || []);
  return uniqueProfessionalProfiles(source.filter((professional) => professional.cityId === cityId));
};

export const professionalProfileCount = (professionals: readonly ServicesProfessional[]) =>
  uniqueProfessionalProfiles(professionals).length;

export const loadProfessionalDirectory = async (
  cityId: string,
  language: Language = "en",
  dependencies: {
    client?: SupabaseClient;
    browserMock?: boolean;
  } = {},
): Promise<ServicesProfessional[]> => {
  if (isGuestServicesPreview()) return [];
  const browserMock = dependencies.browserMock ?? isDirectoryFixtureMode();
  if (browserMock) return professionalsForCity(cityId, sharedMockProfessionals);

  const client = dependencies.client || supabase;
  let expanded = await client.rpc("go_irl_list_public_beauty_professionals_v4", {
    p_requested_city_id: cityId,
    p_language: language,
  });
  if (expanded.error && isMissingRpc(expanded.error)) expanded = await client.rpc("go_irl_list_public_beauty_professionals_v3", { p_requested_city_id: cityId, p_language: language });
  let result = expanded;
  if (expanded.error && isMissingRpc(expanded.error)) {
    const localized = await client.rpc("go_irl_list_public_beauty_professionals_v2", {
      p_requested_city_id: cityId,
      p_language: language,
    });
    result = localized.error && isMissingRpc(localized.error)
      ? await client.rpc("go_irl_list_public_beauty_professionals", {
        p_requested_city_id: cityId,
      })
      : localized;
  }
  if (result.error) throw result.error;

  const professionals = ((result.data || []) as ServicesProfessionalRow[])
    .map((row) => mapProfessional(row, language));
  directoryCache.set(`${cityId}:${language}`, professionals);
  latestDirectoryByCity.set(cityId, professionals);
  return professionals;
};

export const loadAvailableServicesCityIds = async (
  cityIds: readonly string[],
  language: Language = "en",
  dependencies: {
    client?: SupabaseClient;
    browserMock?: boolean;
  } = {},
): Promise<string[]> => {
  const results = await Promise.allSettled(
    cityIds.map(async (cityId) => ({
      cityId,
      professionals: await loadProfessionalDirectory(cityId, language, dependencies),
    })),
  );

  return results.flatMap((result) =>
    result.status === "fulfilled" && result.value.professionals.length
      ? [result.value.cityId]
      : []);
};

export const clearProfessionalDirectoryCache = () => {
  directoryCache.clear();
  latestDirectoryByCity.clear();
};

export const professionalCountLabel = (language: Language, count: number) => {
  if (language === "ru") {
    const mod100 = count % 100;
    const mod10 = count % 10;
    const label = mod100 >= 11 && mod100 <= 14
      ? "мастеров"
      : mod10 === 1
        ? "мастер"
        : mod10 >= 2 && mod10 <= 4
          ? "мастера"
          : "мастеров";
    return `${label} · Волосы, кожа, ногти и другие услуги по уходу за собой`;
  }
  if (language === "uk") {
    const mod100 = count % 100;
    const mod10 = count % 10;
    const label = mod100 >= 11 && mod100 <= 14
      ? "майстрів"
      : mod10 === 1
        ? "майстер"
        : mod10 >= 2 && mod10 <= 4
          ? "майстри"
          : "майстрів";
    return `${label} · Волосся, шкіра, нігті та інші послуги догляду за собою`;
  }
  if (language === "cs") return `${count === 1 ? "profesionál" : "profesionálů"} · Vlasy, pleť, nehty a další služby osobní péče`;
  return `${count === 1 ? "professional" : "professionals"} · Hair, skin, nails and other personal care services`;
};


/** Dedicated link: never use demo data, city selection, or substitute another profile. */
export const loadPublicMaster = async (
  slug: string,
  profession: string | null,
  language: Language,
  client: SupabaseClient = supabase,
): Promise<ServicesProfessional[]> => {
  if (!slug || profession === "") return [];
  let result = await client.rpc("go_irl_get_public_master_v2", {
    p_slug: slug, p_profession: profession, p_language: language,
  });
  if (result.error && isMissingRpc(result.error)) result = await client.rpc("go_irl_get_public_master", { p_slug: slug, p_profession: profession, p_language: language });
  if (result.error) throw result.error;
  const rows = ((result.data || []) as ServicesProfessionalRow[])
    .filter((row) => (row.slug === slug || row.requested_slug === slug) && (!profession || row.service_specialization === profession));
  if (new Set(rows.map((row) => row.profile_id)).size > 1) return [];
  return rows.map((row) => mapProfessional(row, language));
};
