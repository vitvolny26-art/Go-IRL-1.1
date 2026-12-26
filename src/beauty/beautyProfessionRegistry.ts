import type { Language } from "../types";
import { barberArtwork, manicureArtwork, massageArtwork, hairdresserArtwork, type ServiceArtwork } from "../services/serviceArtwork";
import {
  createBeautyService,
  createDefaultBeautyWorkspace,
  primaryBeautySpecialization,
  withBeautyServices,
  type BeautyContentLanguage,
  type BeautyLocalizedText,
  type BeautyServiceSpecialization,
  type BeautyWorkspace,
} from "./beautySetupModel";

type BeautyProfessionServicePreset = {
  names: BeautyLocalizedText;
  durationMinutes: number;
};

type BeautyProfessionDefinition = {
  id: BeautyServiceSpecialization;
  publicLabel: "Nails" | "Barbering" | "Massage" | "Hairdresser";
  workspaceTitle: Record<Language, string>;
  defaultArtwork: string;
  defaultIcon: string;
  artwork: ServiceArtwork;
  servicePresets: readonly BeautyProfessionServicePreset[];
};

const localized = (ru: string, uk: string, cs: string, en: string, pl = "", sk = ""): BeautyLocalizedText => ({ ru, uk, cs, en, pl, sk });

const defaultProfileDescriptions = {
  nails: localized(
    "Маникюр и уход за ногтями с аккуратной записью по времени.",
    "Манікюр і догляд за нігтями з точним записом за часом.",
    "Manikúra a péče o nehty s přesnými rezervačními časy.",
    "Manicure and nail care with reliable appointment times.",
  ),
  barber: localized(
    "Барберские стрижки и уход с удобной записью по времени.",
    "Барберські стрижки та догляд зі зручною записом за часом.",
    "Barber střihy a péče s pohodlnou rezervací termínu.",
    "Barber cuts and grooming with convenient appointment times.",
  ),
  massage: localized(
    "Виктор — массажист и мануальный терапевт с 20-летним опытом. Спортивный, восстановительный и расслабляющий массаж.",
    "Віктор — масажист і мануальний терапевт із 20-річним досвідом. Спортивний, відновлювальний і розслаблювальний масаж.",
    "Viktor — masér a manuální terapeut s 20 lety praxe. Sportovní, regenerační a relaxační masáže.",
    "Viktor is a massage therapist and manual therapist with 20 years of experience. Sports, restorative and relaxing massage.",
  ),
  hairdresser: localized(
    "Женские стрижки, окрашивание, укладка и уход за волосами.",
    "Жіночі стрижки, фарбування, укладання та догляд за волоссям.",
    "Dámské střihy, barvení, styling a péče o vlasy.",
    "Women's haircuts, hair colouring, styling and hair care.",
    "Strzyżenie damskie, koloryzacja, stylizacja i pielęgnacja włosów.",
    "Dámske strihy, farbenie, styling a starostlivosť o vlasy.",
  ),
} satisfies Record<BeautyServiceSpecialization, BeautyLocalizedText>;

const replaceUntouchedProfessionDescription = (
  workspace: BeautyWorkspace,
  profession: BeautyServiceSpecialization,
) => {
  const previousProfession = primaryBeautySpecialization(workspace);
  if (previousProfession === profession) return workspace.profile;

  const previousDefaults = defaultProfileDescriptions[previousProfession];
  const nextDefaults = defaultProfileDescriptions[profession];
  const descriptionByLanguage = { ...workspace.profile.descriptionByLanguage };

  (Object.keys(descriptionByLanguage) as BeautyContentLanguage[]).forEach((language) => {
    const currentValue = descriptionByLanguage[language] ?? "";
    const previousValue = previousDefaults[language] ?? "";
    if (currentValue.trim() === previousValue.trim()) {
      descriptionByLanguage[language] = nextDefaults[language] ?? "";
    }
  });

  const legacyDefaultLanguage = (["ru", "uk", "cs", "en", "pl", "sk"] as Language[])
    .find((language) => workspace.profile.description.trim() === previousDefaults[language].trim());

  return {
    ...workspace.profile,
    description: legacyDefaultLanguage ? nextDefaults[legacyDefaultLanguage] : workspace.profile.description,
    descriptionByLanguage,
  };
};

export const beautyProfessionRegistry = {
  nails: {
    id: "nails",
    publicLabel: "Nails",
    workspaceTitle: {
      ru: "Кабинет мастера",
      uk: "Кабінет майстра",
      cs: "Kabinet profesionála",
      en: "Professional workspace",
      pl: "Professional workspace",
      sk: "Kabinet profesionála",
    },
    defaultArtwork: manicureArtwork.share,
    defaultIcon: manicureArtwork.icon,
    artwork: manicureArtwork,
    servicePresets: [
      { names: localized("Маникюр", "Манікюр", "Manikúra", "Manicure"), durationMinutes: 60 },
      { names: localized("Маникюр с гель-лаком", "Манікюр з гель-лаком", "Manikúra s gel lakem", "Gel manicure"), durationMinutes: 75 },
      { names: localized("Укрепление натуральных ногтей", "Зміцнення натуральних нігтів", "Zpevnění přírodních nehtů", "Natural nail strengthening"), durationMinutes: 60 },
    ],
  },
  barber: {
    id: "barber",
    publicLabel: "Barbering",
    workspaceTitle: {
      ru: "Кабинет барбера",
      uk: "Кабінет барбера",
      cs: "Barber kabinet",
      en: "Barber workspace",
      pl: "Barber workspace",
      sk: "Barber kabinet",
    },
    defaultArtwork: barberArtwork.share,
    defaultIcon: barberArtwork.icon,
    artwork: barberArtwork,
    servicePresets: [
      { names: localized("Стрижка", "Чоловіча стрижка", "Pánský střih", "Haircut"), durationMinutes: 55 },
      { names: localized("Стрижка бороды", "Стрижка бороди", "Úprava vousů", "Beard trim"), durationMinutes: 30 },
      { names: localized("Стрижка + борода", "Стрижка + борода", "Střih + vousy", "Haircut + beard"), durationMinutes: 75 },
    ],
  },
  massage: {
    id: "massage",
    publicLabel: "Massage",
    workspaceTitle: { ru: "Кабинет массажиста", uk: "Кабінет масажиста", cs: "Masérský kabinet", en: "Massage workspace", pl: "Massage workspace", sk: "Masérsky kabinet" },
    defaultArtwork: massageArtwork.share,
    defaultIcon: massageArtwork.icon,
    artwork: massageArtwork,
    servicePresets: [
      { names: localized("Спортивный массаж", "Спортивний масаж", "Sportovní masáž", "Sports massage"), durationMinutes: 60 },
      { names: localized("Восстановительный массаж", "Відновлювальний масаж", "Regenerační masáž", "Restorative massage"), durationMinutes: 60 },
      { names: localized("Расслабляющий массаж", "Розслаблювальний масаж", "Relaxační masáž", "Relaxing massage"), durationMinutes: 60 },
      { names: localized("Мануальная терапия", "Мануальна терапія", "Manuální terapie", "Manual therapy"), durationMinutes: 60 },
    ],
  },
  hairdresser: {
    id: "hairdresser",
    publicLabel: "Hairdresser",
    workspaceTitle: { ru: "Кабинет парикмахера", uk: "Кабінет перукаря", cs: "Kadeřnictví", en: "Hairdresser workspace", pl: "Gabinet fryzjerski", sk: "Kaderníctvo" },
    defaultArtwork: hairdresserArtwork.share,
    defaultIcon: hairdresserArtwork.icon,
    artwork: hairdresserArtwork,
    servicePresets: [
      { names: localized("Женская стрижка", "Жіноча стрижка", "Dámský střih", "Women's haircut", "Strzyżenie damskie", "Dámsky strih"), durationMinutes: 60 },
      { names: localized("Окрашивание волос", "Фарбування волосся", "Barvení vlasů", "Hair colouring", "Koloryzacja włosów", "Farbenie vlasov"), durationMinutes: 120 },
      { names: localized("Укладка волос", "Укладання волосся", "Foukaná a styling vlasů", "Hair styling", "Stylizacja włosów", "Fúkaná a styling vlasov"), durationMinutes: 45 },
      { names: localized("Уход за волосами", "Догляд за волоссям", "Péče o vlasy", "Hair care", "Pielęgnacja włosów", "Starostlivosť o vlasy"), durationMinutes: 60 },
    ],
  },
} satisfies Record<BeautyServiceSpecialization, BeautyProfessionDefinition>;

export const beautyProfessionIds = Object.keys(beautyProfessionRegistry) as BeautyServiceSpecialization[];

export const resolveBeautyProfessionId = (workspace: Pick<BeautyWorkspace, "service" | "services">) =>
  primaryBeautySpecialization(workspace);

export const resolveBeautyProfessionDefinition = (workspace: Pick<BeautyWorkspace, "service" | "services">) =>
  beautyProfessionRegistry[resolveBeautyProfessionId(workspace)];

export const professionServiceSuggestions = (profession: BeautyServiceSpecialization, language: BeautyContentLanguage) =>
  beautyProfessionRegistry[profession].servicePresets.map((preset) => preset.names[language] || preset.names.en);

export const createBeautyProfessionService = (
  language: Language,
  profession: BeautyServiceSpecialization,
  sortOrder: number,
) => {
  const preset = beautyProfessionRegistry[profession].servicePresets[sortOrder % beautyProfessionRegistry[profession].servicePresets.length];
  const service = createBeautyService(language, sortOrder);
  return {
    ...service,
    specialization: profession,
    name: preset.names[language],
    nameByLanguage: { ...preset.names },
    durationMinutes: preset.durationMinutes,
    priceCzk: 0,
    bufferMinutes: 0,
  };
};

// Only a pristine, unpublished local template may be seeded. A real or edited
// workspace has its own profile/services and must never be replaced by a preset.
export const isPristineBeautyTemplate = (workspace: BeautyWorkspace, language: Language) => {
  const seed = createDefaultBeautyWorkspace(language);
  return !workspace.published && workspace.publicLink === seed.publicLink
    && JSON.stringify(workspace.profile) === JSON.stringify(seed.profile)
    && JSON.stringify(workspace.services) === JSON.stringify(seed.services)
    && JSON.stringify(workspace.portfolio) === JSON.stringify(seed.portfolio)
    && JSON.stringify(workspace.availability) === JSON.stringify(seed.availability)
    && JSON.stringify(workspace.calendarSync) === JSON.stringify(seed.calendarSync)
    && workspace.bookingMode === seed.bookingMode
    && workspace.shareCard.enabled === seed.shareCard.enabled
    && workspace.shareCard.backgroundImageDataUrl === seed.shareCard.backgroundImageDataUrl
    && workspace.shareCard.logoImageDataUrl === seed.shareCard.logoImageDataUrl
    && workspace.shareCard.backgroundPositionY === seed.shareCard.backgroundPositionY
    && JSON.stringify(workspace.shareCard.serviceIds) === JSON.stringify(seed.shareCard.serviceIds);
};

export const createHairdresserTemplate = (language: Language): BeautyWorkspace => {
  const seed = createDefaultBeautyWorkspace(language);
  const services = beautyProfessionRegistry.hairdresser.servicePresets.map((_, i) => ({
    ...createBeautyProfessionService(language, "hairdresser", i),
    id: `local-hairdresser-service-${i+1}`,
  }));
  return withBeautyServices({
    ...seed,
    publicLink: "",
    availability: {weekdays:[],startTime:"",endTime:"",breakEnabled:false,breakStart:"",breakEnd:""},
    profile: { ...seed.profile, displayName: "", city: "", publicLocation: "", contact: "", exactAddress: "", description: defaultProfileDescriptions.hairdresser[language], descriptionByLanguage: { ...defaultProfileDescriptions.hairdresser } },
    shareCard: { ...seed.shareCard, serviceIds: services.slice(0, 3).map(s => s.id), status: "updating" },
  }, services);
};

export const applyBeautyProfession = (
  workspace: BeautyWorkspace,
  profession: BeautyServiceSpecialization,
  language?: Language,
): BeautyWorkspace => {
  if (profession === "hairdresser" && language && isPristineBeautyTemplate(workspace, language)) return createHairdresserTemplate(language);
  if (profession === "hairdresser" && workspace.published && primaryBeautySpecialization(workspace) !== profession) return workspace;
  const source = workspace.services.length ? workspace.services : [workspace.service];
  const services = source.map((service) => ({ ...service, specialization: profession }));
  const profile = replaceUntouchedProfessionDescription(workspace, profession);
  return withBeautyServices({
    ...workspace,
    profile,
    shareCard: {
      ...workspace.shareCard,
      status: "updating",
      generatedImageDataUrl: "",
      generatedAt: "",
      sourceFingerprint: "",
      errorMessage: "",
    },
  }, services);
};
