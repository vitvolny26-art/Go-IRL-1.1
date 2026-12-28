import type { Language } from "../types";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { captureBeautyWorkspaceScope, assertBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { getCurrentAuthIdentity, getCurrentUserRole, isBrowserMockMode } from "../authSession";
import { getCity } from "../config/cities";
import { beautyWorkspaceSupabase } from "./beautyWorkspaceSupabase";
import {
  emptyBeautyLocalizedText,
  createDefaultBeautyWorkspace,
  primaryBeautySpecialization,
  type BeautyServiceSpecialization,
  normalizeBeautyServiceSpecialization,
  resolveBeautyLocalizedText,
  withBeautyServices,
  type BeautyLocalizedText,
  type BeautyPortfolioItem,
  type BeautyService,
  type BeautyWeekday,
  type BeautyWorkspace,
} from "./beautySetupModel";
import { beautySlugFromPublicLink, buildMasterPublicLink, isValidMasterPublicSlug, normalizeMasterSlug } from "./beautyPublicSlug";
import {
  loadLocalBeautyWorkspaceDraftState,
  archiveLocalBeautyWorkspaceConflict,
  clearLocalBeautyWorkspaceDraft,
  loadLocalBeautyWorkspace,
  rebaseLocalBeautyWorkspaceDraft,
  resetLocalBeautyWorkspace,
  saveLocalBeautyWorkspace,
} from "./beautyWorkspaceLocalStorage";

type BeautyProfileRow = {
  profile_id: string;
  slug: string;
  city_id: string;
  display_name: string;
  public_location: string;
  contact: string;
  exact_address: string;
  publication_state: "draft" | "published" | "hidden";
  service_name?: string;
  duration_minutes?: number;
  price_czk?: number;
  currency?: "CZK";
  updated_at: string;
  description_i18n?: Partial<BeautyLocalizedText> | null;
  service_name_i18n?: Partial<BeautyLocalizedText> | null;
  instagram_url?: string | null;
  experience_i18n?: Partial<BeautyLocalizedText> | null;
  specialization_i18n?: Partial<BeautyLocalizedText> | null;
  hygiene_i18n?: Partial<BeautyLocalizedText> | null;
  materials_i18n?: Partial<BeautyLocalizedText> | null;
  spoken_languages_i18n?: Partial<BeautyLocalizedText> | null;
  certificates_i18n?: Partial<BeautyLocalizedText> | null;
  booking_notes_i18n?: Partial<BeautyLocalizedText> | null;
  portfolio?: unknown;
  services?: unknown;
};

type BeautyProfileSaveRow = {
  status: "saved" | "conflict";
  profile_id: string;
  slug: string;
  publication_state: "draft" | "published" | "hidden";
  updated_at: string;
};

type BeautySlugUpdateRow = {
  status: "saved" | "slug_taken" | "profile_missing" | "invalid_slug";
  public_slug: string;
  updated_at: string | null;
};

type RpcError = { code?: string; message?: string } | null;

type ServerService = {
  id?: unknown;
  specialization?: unknown;
  name?: unknown;
  name_i18n?: unknown;
  duration_minutes?: unknown;
  price_czk?: unknown;
  price_kind?: unknown;
  buffer_minutes?: unknown;
  active?: unknown;
  sort_order?: unknown;
};

type ServerPortfolioItem = {
  id?: unknown;
  image_url?: unknown;
  alt_i18n?: unknown;
  sort_order?: unknown;
};

type BeautyAvailabilityRuleInput = {
  weekday: number;
  start_time: string;
  end_time: string;
  slot_interval_minutes: number;
};

const serverRevisions = new Map<string, string | null>();
const serverProfessions = new WeakMap<BeautyWorkspaceScope, BeautyServiceSpecialization>();
export const getBeautyWorkspaceServerProfession = (scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  return serverProfessions.get(scope);
};
const revisionFor = (scope: BeautyWorkspaceScope) => {
  assertBeautyWorkspaceScope(scope);
  return serverRevisions.get(scope.key) ?? null;
};
const setRevision = (scope: BeautyWorkspaceScope, revision: string | null) => {
  assertBeautyWorkspaceScope(scope);
  serverRevisions.set(scope.key, revision);
};
export const getBeautyWorkspaceServerRevision = (scope = captureBeautyWorkspaceScope()) => revisionFor(scope);

const weekdayNumber: Record<BeautyWeekday, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
};

const usesTrustedBeautyStorage = () => {
  const identity = getCurrentAuthIdentity();
  return !isBrowserMockMode()
    && (identity?.source === "trusted-telegram" || identity?.source === "trusted-provider")
    && getCurrentUserRole() === "professional";
};

const isMissingRpc = (error: RpcError) => error?.code === "PGRST202"
  || Boolean(error?.message?.includes("Could not find the function"));

const buildBeautyAvailabilityRules = (workspace: BeautyWorkspace): BeautyAvailabilityRuleInput[] | null => {
  const { weekdays, startTime, endTime, breakEnabled, breakStart, breakEnd } = workspace.availability;
  if (!startTime || !endTime || startTime >= endTime) return null;

  const segments: Array<[string, string]> = breakEnabled
    ? (breakStart > startTime && breakStart < breakEnd && breakEnd < endTime
      ? [[startTime, breakStart], [breakEnd, endTime]]
      : [])
    : [[startTime, endTime]];
  if (breakEnabled && !segments.length) return null;

  return weekdays.flatMap((day) => segments.map(([start_time, end_time]) => ({
    weekday: weekdayNumber[day],
    start_time,
    end_time,
    slot_interval_minutes: 30,
  })));
};

const normalizeTranslations = (
  value: Partial<BeautyLocalizedText> | null | undefined,
  fallback: BeautyLocalizedText = emptyBeautyLocalizedText(),
): BeautyLocalizedText => ({
  ru: typeof value?.ru === "string" ? value.ru : fallback.ru,
  uk: typeof value?.uk === "string" ? value.uk : fallback.uk,
  cs: typeof value?.cs === "string" ? value.cs : fallback.cs,
  en: typeof value?.en === "string" ? value.en : fallback.en,
  pl: typeof value?.pl === "string" ? value.pl : (fallback.pl ?? ""),
  sk: typeof value?.sk === "string" ? value.sk : (fallback.sk ?? ""),
});

const parseServices = (value: unknown, base: BeautyWorkspace, language: Language): BeautyService[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const service = item as ServerService;
    const serviceId = typeof service.id === "string" && service.id.trim() ? service.id.trim() : `server-service-${index + 1}`;
    const localFallback = base.services.find((candidate) => candidate.id === serviceId) || (index === 0 ? base.service : undefined);
    const nameByLanguage = normalizeTranslations(
      service.name_i18n as Partial<BeautyLocalizedText> | undefined,
      index === 0 ? base.service.nameByLanguage : emptyBeautyLocalizedText(),
    );
    const fallbackName = typeof service.name === "string" ? service.name : "";
    return {
      id: serviceId,
      specialization: normalizeBeautyServiceSpecialization(service.specialization ?? localFallback?.specialization),
      name: resolveBeautyLocalizedText(nameByLanguage, language, fallbackName),
      nameByLanguage,
      durationMinutes: Number(service.duration_minutes) || base.service.durationMinutes,
      priceCzk: Number.isFinite(Number(service.price_czk)) ? Number(service.price_czk) : base.service.priceCzk,
      priceKind: service.price_kind === "fixed" || service.price_kind === "from" ? service.price_kind : undefined,
      bufferMinutes: Number.isFinite(Number(service.buffer_minutes)) ? Number(service.buffer_minutes) : 0,
      active: service.active !== false,
      sortOrder: Number.isFinite(Number(service.sort_order)) ? Number(service.sort_order) : index,
    };
  });
};

const parsePortfolio = (value: unknown): BeautyPortfolioItem[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const portfolioItem = item as ServerPortfolioItem;
    return {
      id: typeof portfolioItem.id === "string" && portfolioItem.id.trim() ? portfolioItem.id.trim() : `server-work-${index + 1}`,
      imageUrl: typeof portfolioItem.image_url === "string" ? portfolioItem.image_url.trim() : "",
      altByLanguage: normalizeTranslations(portfolioItem.alt_i18n as Partial<BeautyLocalizedText> | undefined),
      sortOrder: Number.isFinite(Number(portfolioItem.sort_order)) ? Number(portfolioItem.sort_order) : index,
    };
  }).filter((item) => item.imageUrl);
};

const mapServerProfile = (base: BeautyWorkspace, row: BeautyProfileRow, language: Language): BeautyWorkspace => {
  const descriptionByLanguage = normalizeTranslations(row.description_i18n, base.profile.descriptionByLanguage);
  const legacyServiceNameByLanguage = normalizeTranslations(row.service_name_i18n, {
    ...base.service.nameByLanguage,
    [language]: row.service_name || base.service.name,
  });
  const serverServices = parseServices(row.services, base, language);
  const services = serverServices.length ? serverServices : [{
    ...base.service,
    name: resolveBeautyLocalizedText(legacyServiceNameByLanguage, language, row.service_name || base.service.name),
    nameByLanguage: legacyServiceNameByLanguage,
    durationMinutes: row.duration_minutes || base.service.durationMinutes,
    priceCzk: Number.isFinite(row.price_czk) ? Number(row.price_czk) : base.service.priceCzk,
  }];
  const workspace: BeautyWorkspace = {
    ...base,
    published: row.publication_state === "published",
    ...(row.publication_state === "published" && services.some(service=>service.active && service.priceKind==="from") ? {bookingMode:"semi_automatic" as const} : {}),
    currentStep: row.publication_state === "published" ? "pro_setup_published" : base.currentStep,
    updatedAt: row.updated_at,
    publicLink: buildMasterPublicLink(services[0].specialization, row.slug),
    profile: {
      ...base.profile,
      displayName: row.display_name,
      city: getCity(row.city_id).name[language],
      publicLocation: row.public_location,
      contact: row.contact,
      exactAddress: row.exact_address,
      description: resolveBeautyLocalizedText(descriptionByLanguage, language, ""),
      descriptionByLanguage,
      instagramUrl: row.instagram_url?.trim() || "",
      experienceByLanguage: normalizeTranslations(row.experience_i18n),
      specializationByLanguage: normalizeTranslations(row.specialization_i18n),
      hygieneByLanguage: normalizeTranslations(row.hygiene_i18n),
      materialsByLanguage: normalizeTranslations(row.materials_i18n),
      spokenLanguagesByLanguage: normalizeTranslations(row.spoken_languages_i18n),
      certificatesByLanguage: normalizeTranslations(row.certificates_i18n),
      bookingNotesByLanguage: normalizeTranslations(row.booking_notes_i18n),
    },
    service: services[0],
    services,
    portfolio: parsePortfolio(row.portfolio),
  };
  return withBeautyServices(workspace, services);
};

type CanonicalRule = { weekday: number; start_time: string; end_time: string; timezone: string; slot_interval_minutes: number };
/** Only round-trip schedules the existing editor can represent without losing rules. */
export const mapCanonicalBeautyAvailability = (rules: CanonicalRule[], defaults: BeautyWorkspace["availability"]): BeautyWorkspace["availability"] => {
  if (!rules.length) return { ...defaults, weekdays: [], breakEnabled: false };
  const grouped = new Map<number, Array<[string, string]>>();
  for (const rule of rules) {
    if (!Number.isInteger(rule.weekday) || rule.weekday < 1 || rule.weekday > 7 || rule.timezone !== "Europe/Prague" || rule.slot_interval_minutes !== 30
      || !/^\d{2}:\d{2}(:00)?$/.test(rule.start_time) || !/^\d{2}:\d{2}(:00)?$/.test(rule.end_time)) throw new Error("beauty_canonical_schedule_not_representable");
    const start = rule.start_time.slice(0, 5), end = rule.end_time.slice(0, 5);
    if (start >= end) throw new Error("beauty_canonical_schedule_not_representable");
    const segments = grouped.get(rule.weekday) ?? [];
    segments.push([start, end]);
    grouped.set(rule.weekday, segments);
  }
  const days = [...grouped.keys()].sort((a,b)=>a-b);
  const first = grouped.get(days[0])!.sort((a,b)=>a[0].localeCompare(b[0]));
  if (first.length > 2 || (first.length === 2 && first[0][1] >= first[1][0]) ||
      days.some(day=>JSON.stringify(grouped.get(day)!.sort((a,b)=>a[0].localeCompare(b[0]))) !== JSON.stringify(first))) throw new Error("beauty_canonical_schedule_not_representable");
  const weekdays = days.map(day=> (Object.keys(weekdayNumber) as BeautyWeekday[]).find(key=>weekdayNumber[key]===day)!);
  return { ...defaults, weekdays, startTime:first[0][0], endTime:first[first.length-1][1], breakEnabled:first.length===2,
    ...(first.length===2 ? {breakStart:first[0][1],breakEnd:first[1][0]} : {}) };
};

const loadCanonicalBeautyWorkspace = async (row: BeautyProfileRow, language: Language, scope: BeautyWorkspaceScope) => {
  const result = await beautyWorkspaceSupabase(scope).rpc("go_irl_get_my_beauty_workspace_schedule", {
    p_profile_id: row.profile_id, p_expected_updated_at: row.updated_at,
  });
  assertBeautyWorkspaceScope(scope);
  if (result.error) throw result.error;
  const modeRow = (Array.isArray(result.data) ? result.data[0] : result.data) as { confirmation_mode?: string; rules?: CanonicalRule[] } | undefined;
  if ((modeRow?.confirmation_mode !== "manual" && modeRow?.confirmation_mode !== "automatic") || !Array.isArray(modeRow.rules)) throw new Error("beauty_canonical_confirmation_mode_unavailable");
  const defaults = createDefaultBeautyWorkspace(language);
  const base = {
    ...defaults,
    currentStep: "pro_workspace" as const,
    bookingMode: modeRow.confirmation_mode === "manual" ? "semi_automatic" as const : "automatic" as const,
    availability: mapCanonicalBeautyAvailability(modeRow.rules, defaults.availability),
  };
  return mapServerProfile(base, row, language);
};

const getMyBeautyProfile = async (scope: BeautyWorkspaceScope) => {
  assertBeautyWorkspaceScope(scope);
  const expanded = await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_profile_v3");
  if (!expanded.error) return expanded;
  if (!isMissingRpc(expanded.error)) return expanded;
  assertBeautyWorkspaceScope(scope);
  const localized = await beautyWorkspaceSupabase(scope).rpc("get_my_beauty_profile_v2");
  if (!localized.error) return localized;
  if (!isMissingRpc(localized.error)) return localized;
  assertBeautyWorkspaceScope(scope);
  return beautyWorkspaceSupabase(scope).rpc("get_my_beauty_profile");
};

export const loadBeautyWorkspace = async (language: Language = "en", scope = captureBeautyWorkspaceScope()): Promise<BeautyWorkspace> => {
  assertBeautyWorkspaceScope(scope);
  const local = await loadLocalBeautyWorkspace(language, scope);
  const localDraft = await loadLocalBeautyWorkspaceDraftState(scope);
  assertBeautyWorkspaceScope(scope);
  if (!usesTrustedBeautyStorage()) return local;

  const result = await getMyBeautyProfile(scope);
  assertBeautyWorkspaceScope(scope);
  if (result.error) throw result.error;
  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as BeautyProfileRow | undefined;
  if (!row) {
    // Successful canonical read: this account has no server cabinet. A recovered
    // local draft can keep its content, but cannot keep a stale published state
    // or base revision from a profile that no longer exists.
    const staleRegistration = local.published || localDraft?.baseUpdatedAt != null;
    const recovered: BeautyWorkspace = {
      ...local,
      published: false,
      ...(staleRegistration ? {
        currentStep: "pro_setup_profile" as const,
        publicLink: "",
        shareCard: { ...local.shareCard, generatedImageDataUrl: "", generatedAt: "", sourceFingerprint: "", errorMessage: "", status: "updating" as const },
      } : {}),
    };
    setRevision(scope, null);
    serverProfessions.delete(scope);
    if (localDraft?.dirty) await rebaseLocalBeautyWorkspaceDraft(null, scope);
    assertBeautyWorkspaceScope(scope);
    if (staleRegistration) await saveLocalBeautyWorkspace(recovered, scope);
    assertBeautyWorkspaceScope(scope);
    return recovered;
  }

  // Canonical profile identity/status cannot be overridden by another device’s dirty template.
  // Only use explicit server specialization; legacy rows without it retain historical behavior.
  const serverServices = Array.isArray(row.services) ? row.services as ServerService[] : [];
  const primary = serverServices.find(service => service.active !== false) ?? serverServices[0];
  const explicitProfession = primary && ["nails", "barber", "massage", "hairdresser"].includes(String(primary.specialization))
    ? primary.specialization as BeautyServiceSpecialization : undefined;
  if (explicitProfession) serverProfessions.set(scope, explicitProfession);
  else serverProfessions.delete(scope);
  const professionMismatch = explicitProfession !== undefined && primaryBeautySpecialization(local) !== explicitProfession;
  const statusMismatch = local.published !== (row.publication_state === "published");
  // A stale draft can already have been relabelled Massage/Hairdresser while
  // retaining Nails/Barber profile content, so profession alone is insufficient.
  let linkMismatch = true;
  try { linkMismatch = beautySlugFromPublicLink(local.publicLink) !== row.slug; } catch { /* invalid local link is not authoritative */ }
  const staleDraft = Boolean(localDraft?.dirty && localDraft.baseUpdatedAt !== row.updated_at);
  if (professionMismatch || statusMismatch || linkMismatch || staleDraft) {
    const canonical = await loadCanonicalBeautyWorkspace(row, language, scope);
    assertBeautyWorkspaceScope(scope);
    if (localDraft?.dirty || local.published || (linkMismatch && local.currentStep !== "pro_setup_profile")) {
      await archiveLocalBeautyWorkspaceConflict(local, localDraft, scope);
      assertBeautyWorkspaceScope(scope);
    }
    if (localDraft?.dirty) await clearLocalBeautyWorkspaceDraft(scope);
    assertBeautyWorkspaceScope(scope);
    await saveLocalBeautyWorkspace(canonical, scope);
    assertBeautyWorkspaceScope(scope);
    setRevision(scope, row.updated_at);
    return canonical;
  }
  if (localDraft?.dirty) {
    setRevision(scope, localDraft.baseUpdatedAt);
    return local;
  }

  setRevision(scope, row.updated_at);
  const workspace = mapServerProfile(local, row, language);
  await saveLocalBeautyWorkspace(workspace, scope);
  return workspace;
};

const saveLegacyBeautyWorkspace = (workspace: BeautyWorkspace, scope: BeautyWorkspaceScope) => beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile", {
  p_display_name: workspace.profile.displayName,
  p_public_location: workspace.profile.publicLocation,
  p_contact: workspace.profile.contact,
  p_exact_address: workspace.profile.exactAddress,
  p_service_name: workspace.service.name,
  p_duration_minutes: workspace.service.durationMinutes,
  p_price_czk: workspace.service.priceCzk,
  p_publication_state: workspace.published ? "published" : "draft",
  p_expected_updated_at: revisionFor(scope),
});

const saveLocalizedBeautyWorkspace = (workspace: BeautyWorkspace, scope: BeautyWorkspaceScope) => beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile_v2", {
  p_display_name: workspace.profile.displayName,
  p_public_location: workspace.profile.publicLocation,
  p_contact: workspace.profile.contact,
  p_exact_address: workspace.profile.exactAddress,
  p_description_i18n: workspace.profile.descriptionByLanguage,
  p_service_name_i18n: workspace.service.nameByLanguage,
  p_duration_minutes: workspace.service.durationMinutes,
  p_price_czk: workspace.service.priceCzk,
  p_publication_state: workspace.published ? "published" : "draft",
  p_expected_updated_at: revisionFor(scope),
});

export const saveBeautyWorkspace = async (workspace: BeautyWorkspace, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const assigned = getBeautyWorkspaceServerProfession(scope);
  if (assigned && primaryBeautySpecialization(workspace) !== assigned) throw new Error("beauty_profession_already_assigned");
  const hasStartingPrice = workspace.services.some(item => item.active && item.priceKind === "from");
  if (workspace.published && hasStartingPrice) {
    if (workspace.bookingMode !== "semi_automatic" || !usesTrustedBeautyStorage()) throw new Error("beauty_starting_price_manual_confirmation_required");
    const quote = await beautyWorkspaceSupabase(scope).rpc("go_irl_beauty_quote_contract");
    assertBeautyWorkspaceScope(scope);
    if (quote.error || quote.data !== 1) throw new Error("beauty_starting_price_publication_not_ready");
    const mode = await beautyWorkspaceSupabase(scope).rpc("go_irl_get_my_beauty_confirmation_mode");
    assertBeautyWorkspaceScope(scope);
    const row = (Array.isArray(mode.data) ? mode.data[0] : mode.data) as { confirmation_mode?: string } | undefined;
    if (mode.error || row?.confirmation_mode !== "manual") throw new Error("beauty_starting_price_manual_confirmation_required");
  }
  await saveLocalBeautyWorkspace(workspace, scope);
  assertBeautyWorkspaceScope(scope);
  if (!usesTrustedBeautyStorage()) return;

  const hasQualifiedPrice = workspace.services.some(item => item.priceKind !== undefined);
  if (hasQualifiedPrice) {
    const capability = await beautyWorkspaceSupabase(scope).rpc("go_irl_beauty_draft_price_contract");
    assertBeautyWorkspaceScope(scope);
    if (capability.error || capability.data !== 1) throw new Error("beauty_price_kind_contract_unavailable");
  }
  const recoveredPortfolio = workspace.portfolio.some(item => item.imageUrl.startsWith("data:"))
    ? await (await import("./beautyPortfolioUpload")).recoverLocalBeautyPortfolio(workspace.portfolio, scope)
    : workspace.portfolio;
  assertBeautyWorkspaceScope(scope);
  const expandedParams = {
    p_display_name: workspace.profile.displayName,
    p_public_location: workspace.profile.publicLocation,
    p_contact: workspace.profile.contact,
    p_exact_address: workspace.profile.exactAddress,
    p_description_i18n: workspace.profile.descriptionByLanguage,
    p_instagram_url: workspace.profile.instagramUrl,
    p_experience_i18n: workspace.profile.experienceByLanguage,
    p_specialization_i18n: workspace.profile.specializationByLanguage,
    p_hygiene_i18n: workspace.profile.hygieneByLanguage,
    p_materials_i18n: workspace.profile.materialsByLanguage,
    p_spoken_languages_i18n: workspace.profile.spokenLanguagesByLanguage,
    p_certificates_i18n: workspace.profile.certificatesByLanguage,
    p_booking_notes_i18n: workspace.profile.bookingNotesByLanguage,
    p_portfolio: recoveredPortfolio.map((item, index) => ({
      id: item.id,
      image_url: item.imageUrl,
      alt_i18n: item.altByLanguage,
      sort_order: index,
    })),
    p_services: workspace.services.map((item, index) => ({
      id: item.id,
      specialization: item.specialization,
      name_i18n: item.nameByLanguage,
      duration_minutes: item.durationMinutes,
      price_czk: item.priceCzk,
      ...(item.priceKind !== undefined ? { price_kind: item.priceKind } : {}),
      buffer_minutes: item.bufferMinutes,
      active: item.active,
      sort_order: index,
    })),
    p_publication_state: workspace.published ? "published" : "draft",
    p_expected_updated_at: revisionFor(scope),
  };

  let expandedResult = await beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile_v4", expandedParams);
  assertBeautyWorkspaceScope(scope);
  if (expandedResult.error && isMissingRpc(expandedResult.error)) {
    expandedResult = await beautyWorkspaceSupabase(scope).rpc("save_my_beauty_profile_v3", expandedParams);
  }
  assertBeautyWorkspaceScope(scope);

  let result = expandedResult;
  if (expandedResult.error && isMissingRpc(expandedResult.error)) {
    if (hasQualifiedPrice) throw new Error("beauty_price_kind_contract_unavailable");
    if (recoveredPortfolio !== workspace.portfolio) throw new Error("beauty_portfolio_contract_unavailable");
    const localizedResult = await saveLocalizedBeautyWorkspace(workspace, scope);
    assertBeautyWorkspaceScope(scope);
    result = localizedResult.error && isMissingRpc(localizedResult.error)
      ? await saveLegacyBeautyWorkspace(workspace, scope)
      : localizedResult;
  }
  assertBeautyWorkspaceScope(scope);
  if (result.error) throw result.error;

  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as BeautyProfileSaveRow | undefined;
  if (!row) throw new Error("beauty_profile_save_empty_response");
  if (row.status === "conflict") throw new Error("beauty_profile_conflict");
  setRevision(scope, row.updated_at);
  serverProfessions.set(scope, primaryBeautySpecialization(workspace));
  await rebaseLocalBeautyWorkspaceDraft(row.updated_at, scope);
  assertBeautyWorkspaceScope(scope);

  const availabilityRules = buildBeautyAvailabilityRules(workspace);
  if (availabilityRules) {
    const availabilityResult = await beautyWorkspaceSupabase(scope).rpc("go_irl_replace_my_beauty_availability", {
      p_profile_id: row.profile_id,
      p_rules: availabilityRules,
    });
    assertBeautyWorkspaceScope(scope);
    if (availabilityResult.error && !isMissingRpc(availabilityResult.error)) throw availabilityResult.error;
  }
};

export const updateBeautyPublicSlug = async (workspace: BeautyWorkspace, requestedSlug: string, scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  const slug = normalizeMasterSlug(requestedSlug);
  if (!isValidMasterPublicSlug(slug) || ["workspace", "claim"].includes(slug)) throw new Error("beauty_slug_invalid");

  if (!usesTrustedBeautyStorage()) {
    const localWorkspace = { ...workspace, publicLink: buildMasterPublicLink(primaryBeautySpecialization(workspace), slug) };
    await saveLocalBeautyWorkspace(localWorkspace, scope);
    return localWorkspace;
  }

  assertBeautyWorkspaceScope(scope);
  const result = await beautyWorkspaceSupabase(scope).rpc("update_my_beauty_slug", { p_slug: slug });
  assertBeautyWorkspaceScope(scope);
  if (result.error) throw result.error;
  const row = (Array.isArray(result.data) ? result.data[0] : result.data) as BeautySlugUpdateRow | undefined;
  if (!row) throw new Error("beauty_slug_update_empty_response");
  if (row.status === "slug_taken") throw new Error("beauty_slug_taken");
  if (row.status === "invalid_slug") throw new Error("beauty_slug_invalid");
  if (row.status === "profile_missing") throw new Error("beauty_profile_missing");

  setRevision(scope, row.updated_at);
  const updatedWorkspace = {
    ...workspace,
    publicLink: buildMasterPublicLink(primaryBeautySpecialization(workspace), row.public_slug),
    updatedAt: row.updated_at || workspace.updatedAt,
  };
  await saveLocalBeautyWorkspace(updatedWorkspace, scope);
  return updatedWorkspace;
};

export const resetBeautyWorkspace = async (scope = captureBeautyWorkspaceScope()) => {
  assertBeautyWorkspaceScope(scope);
  await resetLocalBeautyWorkspace(scope);
  assertBeautyWorkspaceScope(scope);
  serverRevisions.delete(scope.key);
  serverProfessions.delete(scope);
};
