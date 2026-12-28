import { normalizeBeautyShareTypography } from "../../api/_shared/beauty-share-typography.js";
import { buildTelegramBeautyShareCardSvg } from "../../api/_shared/beauty-share-card-svg.js";
import type { TelegramBeautyCardInput } from "../../api/_shared/telegram-event-card.js";
import {
  resolveBeautyLocalizedText,
  type BeautyContentLanguage,
  type BeautyWorkspace,
} from "./beautySetupModel";
import { resolveBeautyShareCardServices } from "./beautyShareCardModel";
import { resolveBeautySpecializationPresentation } from "./beautySpecializationPresentation";

export const buildBeautyShareCardPreviewInput = (
  workspace: BeautyWorkspace,
  language: BeautyContentLanguage,
): TelegramBeautyCardInput => {
  const presentation = resolveBeautySpecializationPresentation(workspace);
  const services = resolveBeautyShareCardServices(workspace, language);
  const primaryService = services[0] || {
    name: resolveBeautyLocalizedText(workspace.service.nameByLanguage, language, workspace.service.name),
    priceCzk: workspace.service.priceCzk,
  };
  const description = resolveBeautyLocalizedText(
    workspace.profile.specializationByLanguage,
    language,
    resolveBeautyLocalizedText(
      workspace.profile.descriptionByLanguage,
      language,
      workspace.profile.description,
    ),
  ).trim() || primaryService.name;
  const publicLocation = workspace.profile.publicLocation || workspace.profile.city;
  const displayName = workspace.profile.displayName.trim() || "GO IRL Beauty";

  return {
    eventId: "beauty-share-card-preview",
    title: primaryService.name,
    activity: displayName,
    description,
    date: "",
    eventDate: "",
    time: "",
    address: publicLocation,
    participants: 0,
    capacity: 0,
    icon: "✨",
    inviteUrl: workspace.publicLink || "https://t.me/GOirl_bot",
    publicProfileUrl: workspace.publicLink || undefined,
    beautyServices: services.map((service) => ({
      name: service.name,
      priceCzk: service.priceCzk,
      ...(service.priceKind === undefined ? {} : { priceKind: service.priceKind }),
    })),
    city: workspace.profile.city,
    organizer: displayName,
    durationMinutes: workspace.service.durationMinutes,
    price: primaryService.priceCzk,
    level: presentation.publicLabel,
    format: `${workspace.service.durationMinutes} min`,
    environment: publicLocation,
    isSport: false,
    language,
    ...normalizeBeautyShareTypography(workspace.shareCard),
    textColor: workspace.shareCard.textColor,
    titleOverlayOpacity: workspace.shareCard.titleOverlayOpacity,
  };
};

export const buildBeautyShareCardPreviewSvg = (
  workspace: BeautyWorkspace,
  language: BeautyContentLanguage,
) => {
  const svg = buildTelegramBeautyShareCardSvg(buildBeautyShareCardPreviewInput(workspace, language));
  // An unset Hairdresser draft price is not a free service offer.
  return resolveBeautySpecializationPresentation(workspace).specialization === "hairdresser" && !workspace.published
    ? svg.replace(/<tspan font-size="22" font-weight="700">[^<]*<\/tspan><tspan font-size="30" font-weight="800">0 Kč<\/tspan>/g, '<tspan font-size="30" font-weight="800">—</tspan>')
    : svg;
};
