import { describe, expect, it } from "vitest";
import { barberArtwork, getServiceArtwork, manicureArtwork, massageArtwork, hairdresserArtwork, resolveServiceArtwork } from "./serviceArtwork";


describe("service artwork", () => {
  it.each([
    "Gel manicure",
    "Маникюр",
    "Манікюр",
    "Manikúra",
    "Укрепление натуральных ногтей",
    "Минималистичный дизайн",
    "Strengthening natural nails",
    "Minimalistický design",
  ])("maps %s to manicure assets", (name) => {
    expect(getServiceArtwork(name)).toEqual(manicureArtwork);
  });

  it.each([
    "Barber",
    "Barbershop",
    "Men's haircut",
    "Haircut",
    "Стрижка",
    "Střih",
    "Skin fade",
    "Beard trim",
    "Мужская стрижка",
    "Барбер",
    "Стрижка бороды",
    "Чоловіча стрижка",
    "Pánský střih",
  ])("maps %s to barber assets", (name) => {
    expect(getServiceArtwork(name)).toEqual(barberArtwork);
  });

  it("keeps all professional artwork under the configured Vite services URL namespace", () => {
    const assets = new Set([...Object.values(manicureArtwork), ...Object.values(barberArtwork), ...Object.values(massageArtwork), ...Object.values(hairdresserArtwork)]);
    for (const asset of assets) expect(asset.startsWith("/services/")).toBe(true);
  });


  it("uses explicit profession before any legacy service-name inference", () => {
    expect(resolveServiceArtwork("barber", "Gel manicure")).toEqual(barberArtwork);
    expect(resolveServiceArtwork("nails", "Стрижка")).toEqual(manicureArtwork);
  });

  it("keeps a legacy fallback for directory rows that do not yet expose service_specialization", () => {
    expect(resolveServiceArtwork("", "Стрижка")).toEqual(barberArtwork);
  });

  it.each(["Massage", "Sportovní masáž", "Regenerační masáž", "Relaxační masáž", "Manuální terapie", "Masaż", "Массаж", "Масаж", "Manuálna terapia"])("resolves %s to approved massage assets on legacy directory rows", (name) => {
    expect(getServiceArtwork(name)).toEqual(massageArtwork);
  });
  it("uses approved massage assets under the actual Vite static directory", () => {
    expect(resolveServiceArtwork("massage", "Unrelated localized service name")).toEqual(massageArtwork);
  });
  it.each(["Женская стрижка", "Жіноча стрижка", "Dámský střih", "Women's haircut", "Strzyżenie damskie", "Dámsky strih", "Hair colouring", "Koloryzacja włosów"])("maps %s to hairdresser assets", name => {
    expect(getServiceArtwork(name)).toEqual(hairdresserArtwork);
  });
  it("keeps explicit hairdresser separate from Barber and has all category assets", () => {
    expect(resolveServiceArtwork("hairdresser", "Haircut")).toEqual(hairdresserArtwork);
    for (const asset of new Set(Object.values(hairdresserArtwork))) expect(existsSync(sourceAssetPath(asset))).toBe(true);

  });
  it("does not apply service artwork to another service", () => {
    expect(getServiceArtwork("Face care")).toBeNull();
  });
});
