import { describe, expect, it } from "vitest";
import { createDefaultBeautyWorkspace, upgradeBeautyWorkspace, validateBeautyStep } from "./beautySetupModel";
import { applyBeautyProfession, createHairdresserTemplate, isPristineBeautyTemplate, beautyProfessionIds, beautyProfessionRegistry, createBeautyProfessionService, professionServiceSuggestions, resolveBeautyProfessionId } from "./beautyProfessionRegistry";

describe("beauty profession registry", () => {
  it("keeps current professions in one extensible registry", () => {
    expect(beautyProfessionIds).toEqual(["nails", "barber", "massage", "hairdresser"]);
    expect(beautyProfessionRegistry.barber.defaultArtwork).toContain("s-02-barber.webp");
    expect(beautyProfessionRegistry.barber.defaultIcon).toContain("s-02-barber.webp");
    expect(beautyProfessionRegistry.nails.defaultArtwork).toContain("s-01-manicure.webp");
  });

  it("applies profession to every service and invalidates generated share output", () => {
    const workspace = createDefaultBeautyWorkspace("ru");
    const next = applyBeautyProfession(workspace, "barber");
    expect(resolveBeautyProfessionId(next)).toBe("barber");
    expect(next.services.every((service) => service.specialization === "barber")).toBe(true);
    expect(next.shareCard.status).toBe("updating");
    expect(next.shareCard.generatedImageDataUrl).toBe("");
  });

  it.each(["ru", "uk", "cs", "en", "pl", "sk"] as const)("creates a safe editable Hairdresser draft in %s", language => {
    const seed = createDefaultBeautyWorkspace(language);
    expect(isPristineBeautyTemplate(seed, language)).toBe(true);
    const next = applyBeautyProfession(seed, "hairdresser", language);
    expect(next.published).toBe(false);
    expect(next.profile.displayName).toBe(""); expect(next.profile.contact).toBe("");
    expect(next.profile.exactAddress).toBe(""); expect(next.publicLink).toBe("");
    expect(next.availability.weekdays).toEqual([]); expect(next.availability.startTime).toBe("");
    expect(next.portfolio).toEqual([]); expect(next.services).toHaveLength(4);
    expect(next.services.every(s => s.specialization === "hairdresser" && s.priceCzk === 0 && Object.values(s.nameByLanguage).every(Boolean))).toBe(true);
    expect(Object.values(next.profile.descriptionByLanguage).every(Boolean)).toBe(true);
    expect(upgradeBeautyWorkspace(next, language)?.services.map(s => s.specialization)).toEqual(Array(4).fill("hairdresser"));
    expect(validateBeautyStep(next, "pro_setup_profile")).toContain("profile_display_name_required");
    expect(validateBeautyStep(next, "pro_setup_service")).toContain("service_price_invalid");
  });
  it("does not replace edited identity/media, services, booking/calendar and published profiles", () => {
    const actual = createDefaultBeautyWorkspace("ru");
    actual.profile.displayName = "Owner supplied"; actual.profile.contact = "Owner contact";
    actual.shareCard.logoImageDataUrl = "owner-supplied-logo";
    actual.services[0].name = "Owner supplied service"; actual.services[0].priceCzk = 111;
    actual.bookingMode = "automatic"; actual.calendarSync.connected = true;
    expect(isPristineBeautyTemplate(actual, "ru")).toBe(false);
    const changed = applyBeautyProfession(actual, "hairdresser", "ru");
    expect(changed.profile.displayName).toBe(actual.profile.displayName);
    expect(changed.profile.contact).toBe(actual.profile.contact);
    expect(changed.shareCard.logoImageDataUrl).toBe(actual.shareCard.logoImageDataUrl);
    expect(changed.services[0].priceCzk).toBe(111); expect(changed.services[0].name).toBe(actual.services[0].name);
    expect(changed.bookingMode).toBe(actual.bookingMode); expect(changed.calendarSync).toEqual(actual.calendarSync);
    actual.published = true;
    expect(applyBeautyProfession(actual, "hairdresser", "ru")).toBe(actual);
    expect(createHairdresserTemplate("cs").services[0].name).toBe("Dámský střih");
  });
  it("never pre-fills a new massage master with Viktor identity", () => {
    const workspace = createDefaultBeautyWorkspace("ru");
    const next = applyBeautyProfession(workspace, "massage");
    expect(next.profile.displayName).toBe(workspace.profile.displayName);
    expect(Object.values(next.profile.descriptionByLanguage).join(" ")).not.toMatch(/Виктор|Віктор|Viktor/i);
    expect(next.profile.description).not.toMatch(/Виктор|Віктор|Viktor/i);
  });

  it("preserves partially entered profile, prices, media and calendar when selecting massage", () => {
    const workspace = createDefaultBeautyWorkspace("ru");
    workspace.profile.displayName = "Другой мастер";
    workspace.profile.description = "Моё собственное описание";
    workspace.profile.descriptionByLanguage.ru = "Моё собственное описание";
    workspace.profile.contact = "+420 000 000 000";
    workspace.services[0].priceCzk = 850;
    workspace.shareCard.logoImageDataUrl = "data:image/png;base64,custom";
    workspace.bookingMode = "semi_automatic";
    workspace.calendarSync.connected = true;
    const next = applyBeautyProfession(workspace, "massage");
    expect(next.profile.displayName).toBe(workspace.profile.displayName);
    expect(next.profile.contact).toBe(workspace.profile.contact);
    expect(next.profile.description).toBe(workspace.profile.description);
    expect(next.profile.descriptionByLanguage.ru).toBe(workspace.profile.descriptionByLanguage.ru);
    expect(next.services[0].priceCzk).toBe(850);
    expect(next.shareCard.logoImageDataUrl).toBe(workspace.shareCard.logoImageDataUrl);
    expect(next.bookingMode).toBe("semi_automatic");
    expect(next.calendarSync).toEqual(workspace.calendarSync);
  });

  it("creates profession-specific service defaults and suggestions", () => {
    const service = createBeautyProfessionService("ru", "barber", 0);
    expect(service.specialization).toBe("barber");
    expect(service.name).toBe("Стрижка");
    expect(professionServiceSuggestions("barber", "ru")).toContain("Стрижка бороды");
    expect(professionServiceSuggestions("barber", "pl")).toContain("Beard trim");
    expect(professionServiceSuggestions("barber", "sk")).toContain("Beard trim");
  });
});
