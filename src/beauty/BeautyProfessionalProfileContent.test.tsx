import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BeautyProfessionalProfileContent } from "./BeautyProfessionalProfilePortal";
import { buildBeautyProfessionalProfileSummary } from "./beautyProfessionalProfileModel";
import type { Language } from "../types";
import type { ServicesProfessional } from "../services/servicesProfessionalDirectory";
import publicPageSource from "../services/PublicMasterPage.tsx?raw";
import portalSource from "./BeautyProfessionalProfilePortal.tsx?raw";
const css = readFileSync(new URL("./beauty-professional-profile-overrides.css", import.meta.url), "utf8");

const fixture = (profession: ServicesProfessional["profession"], name: string, slug: string): ServicesProfessional => ({
  profileId: "fixture-profile", serviceId: "fixture-service", profession, slug,
  displayName: name, cityId: "olomouc", publicLocation: "Olomouc",
  description: "Public profile description", instagramUrl: "", experience: "", specialization: "",
  hygiene: "", materials: "", spokenLanguages: "", certificates: "", bookingNotes: "", portfolio: [],
  serviceName: "Service A", durationMinutes: 50, priceCzk: 500, bufferMinutes: 0, currency: "CZK",
  publicLink: "/master/" + profession + "/" + slug, updatedAt: "2026-12-26",
});

const render = (row: ServicesProfessional, standalone: boolean) => {
  const summary = buildBeautyProfessionalProfileSummary([row, { ...row, serviceId: "fixture-second", serviceName: "Service B" }], row.slug)!;
  return renderToStaticMarkup(<BeautyProfessionalProfileContent summary={summary} language="en"
    standalone={standalone} onClose={() => {}} triggerCardAction={() => {}}
    selectedImage={null} setSelectedImage={() => {}} />);
};

describe("one master profile template", () => {
  it("renders the exact same hero/details/price/review/contact layout for the direct route as for the catalog modal", () => {
    const massage = fixture("massage", "Example Massage", "sample-massage");
    const standalone = render(massage, true);
    const modal = render(massage, false);
    for (const className of ["beauty-pro-profile-hero", "beauty-pro-profile-about", "beauty-pro-profile-price-list",
      "beauty-pro-profile-rating", "beauty-pro-profile-reviews", "beauty-pro-profile-contact-grid", "beauty-pro-profile-sticky-actions"]) {
      expect(standalone).toContain(className);
      expect(modal).toContain(className);
    }
    expect(standalone).toContain("beauty-pro-profile-backdrop--page");
    expect(standalone).not.toContain('role="dialog"');
    expect(modal).toContain('role="dialog"');
    expect(standalone).toContain("Service A");
    expect(standalone).toContain("Service B");
    expect(standalone).toContain("500 CZK");
    expect(standalone).not.toContain("beauty-pro-profile-portfolio-rail");
    expect(standalone).not.toContain("beauty-pro-profile-professional-photo");
    expect(standalone).toContain("beauty-pro-profile-portrait-fallback");
    expect(standalone).toContain("/services/icons/s-03-massage.webp");
    expect(modal).toContain("beauty-pro-profile-portrait-fallback");
    expect(standalone).toContain("beauty-pro-profile-category-cover");
    expect(standalone).not.toContain("beauty-pro-profile-shell--nails");
    expect(standalone).not.toContain("beauty-pro-profile-shell--barber");
    expect(standalone).toContain("beauty-pro-profile-shell--massage");
    expect(standalone).toContain("/services/sheets-9x16/s-03-massage.webp");
  });

  it("preserves the shared manicure and barber profession classes", () => {
    expect(render(fixture("nails", "Nail Artist", "sample-nails"), false)).toContain("beauty-pro-profile-shell--nails");
    expect(render(fixture("barber", "Barber Artist", "sample-barber"), false)).toContain("beauty-pro-profile-shell--barber");
    expect(css).toContain("beauty-pro-profile-shell--massage");
    expect(css).toContain("url('/services/icons/s-03-massage.webp')");
    expect(css).toContain("url('/services/sheets-9x16/s-03-massage.webp')");
    expect(css).toContain(":is(.beauty-pro-profile-shell--barber,.beauty-pro-profile-shell--massage)");
    expect(css).not.toContain("#163530");
    for (const file of ["cards-4x3", "sheets-9x16", "share-6x5", "icons"]) {
      const bytes = readFileSync(new URL("../../images/services/" + file + "/s-03-massage.webp", import.meta.url));
      expect(bytes.subarray(0, 4).toString()).toBe("RIFF");
      expect(bytes.subarray(8, 12).toString()).toBe("WEBP");
    }
  });

  it("uses a single portrait or profession fallback, and supplies the hairdresser backdrop", () => {
    const row = fixture("hairdresser", "Fixture Salon", "fixture-salon");
    const photo = { id: "beauty-professional-photo", imageUrl: "/fixture-master.webp", alt: "Fixture Salon" };
    for (const standalone of [false, true]) {
      const html = render({ ...row, portfolio: [photo] }, standalone);
      expect(html).toContain("beauty-pro-profile-professional-photo");
      expect(html).toContain("/fixture-master.webp");
      expect(html).not.toContain("beauty-pro-profile-portrait-fallback");
      expect(render(row, standalone)).toContain("/services/icons/s-04-hairdresser.webp");
      expect(render({ ...row, portfolio: [{ ...photo, imageUrl: " " }] }, standalone)).toContain("beauty-pro-profile-portrait-fallback");
    }
    expect(css).toContain("url('/services/sheets-9x16/s-04-hairdresser.webp')");
    expect(css).toContain("content: none !important;");
    const sheet = readFileSync(new URL("../../images/services/sheets-9x16/s-04-hairdresser.webp", import.meta.url));
    expect(sheet.subarray(8, 12).toString()).toBe("WEBP");
  });

  it("renders starting and fixed services distinctly in all six public profile languages", () => {
    const row = fixture("hairdresser", "Fixture Salon", "fixture-salon");
    const summary = buildBeautyProfessionalProfileSummary([{...row,priceKind:"fixed",priceCzk:650},{...row,serviceId:"color",serviceName:"Color",priceKind:"from",priceCzk:1200}],row.slug)!;
    for (const [language,prefix] of Object.entries({ru:"от",uk:"від",cs:"od",en:"from",pl:"od",sk:"od"})) {
      const html = renderToStaticMarkup(<BeautyProfessionalProfileContent summary={summary} language={language as Language} standalone onClose={()=>{}} triggerCardAction={()=>{}} selectedImage={null} setSelectedImage={()=>{}}/>);
      expect(html.replace(/\s/g," ")).toMatch(new RegExp("<b>"+prefix+" (?:1[ ,.]?200|1 200)"));
      expect(html).toContain("650");
    }
  });

  it("direct route reads the exact server profile and routes booking to existing server-only controller", () => {
    expect(publicPageSource).toContain("loadPublicMaster(route.slug, route.profession, currentLanguage)");
    expect(publicPageSource).toContain("<BeautyProfessionalProfileContent");
    expect(publicPageSource).toContain("serverOnly");
    expect(publicPageSource).toContain("bookingControls.current?.querySelector");
    expect(portalSource).toContain("<BeautyProfessionalProfileContent");
  });
});
