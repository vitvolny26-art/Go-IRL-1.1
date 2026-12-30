import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve(process.cwd(), "src/city-posters/CityPostersPage.tsx"), "utf8");
const catalog = readFileSync(resolve(process.cwd(), "src/city-posters/events/CityPostersEventCatalog.tsx"), "utf8");
const styles = readFileSync(resolve(process.cwd(), "src/city-posters/city-posters.css"), "utf8");
const lateStyles = readFileSync(resolve(process.cwd(), "src/afishi015-festival-meta-overrides.css"), "utf8");
const mainEntry = readFileSync(resolve(process.cwd(), "src/main.tsx"), "utf8");

describe("AFISHI015 Festivals UX parity", () => {
  it("uses the event artwork with the shipped Festival background as fallback", () => {
    expect(existsSync(resolve(process.cwd(), "images/city-posters/category-backgrounds/festivals.webp"))).toBe(true);
    expect(catalog).toContain('const eventArtwork = row.hero_media_url || `/city-posters/category-backgrounds/${fallbackArtwork}.webp`;');
    expect(catalog).not.toContain('"/city-posters/category-backgrounds/festivals-for-you.webp"');
  });
  it("keeps category grids free of the generic event feed", () => {
    const primaryViews = page.slice(page.indexOf("const renderPrimaryView"), page.indexOf("const navItems"));
    expect(primaryViews).toContain("{renderCategoryCards()}");
    expect(primaryViews).not.toContain('category="all"');
  });

  it("reuses Activity For You and Catalog container patterns for Festivals", () => {
    expect(catalog).toContain('"horizontal-events city-posters-event-list city-posters-event-list--for-you"');
    expect(catalog).toContain(': "activity-stack"');
    expect(catalog).not.toContain('"activity-stack city-posters-event-list city-posters-event-list--catalog"');
    expect(styles).toContain("flex:0 0 min(92vw,420px)");
    expect(lateStyles).toContain("aspect-ratio:1 / 1!important");
    expect(lateStyles).not.toContain("aspect-ratio:4 / 5!important");
    expect(styles).toContain("-webkit-line-clamp:3!important");
    expect(styles).toContain("grid-template-columns:minmax(0,1.05fr) minmax(0,.9fr) minmax(0,1.35fr)!important");
    expect(styles).toContain(".compact-sport-card.unified-event-card.city-posters-festival-activity-card .city-posters-festival-meta{");
    expect(styles).toContain("position:absolute!important");
    expect(styles).toContain("top:auto!important");
    expect(styles).toContain("bottom:18px!important");
    expect(styles).toContain(".horizontal-events .compact-sport-card.unified-event-card.city-posters-festival-activity-card .city-posters-festival-meta{");
    expect(styles).toContain("bottom:112px!important");
    expect(styles).toContain("min-height:36px!important");
    expect(styles).toContain("flex-direction:row!important");
    expect(styles).toContain("order:initial!important");
    expect(styles).toContain("grid-row:1!important");
    expect(styles).not.toContain("grid-row:2!important");
    expect(styles).not.toContain("grid-row:3!important");
    expect(styles).toContain("white-space:nowrap!important");
    expect(styles).toContain("white-space:normal!important");
    expect(styles).toContain("left:20px!important");
    expect(styles).toContain("right:20px!important");
    expect(styles).toContain("border-left:1px solid rgba(255,255,255,.18)!important");
    expect(styles).not.toContain("bottom:20px!important");
    expect(styles).not.toContain("min-height:54px!important");
    expect(styles).not.toContain("flex-direction:column!important");
    expect(styles).not.toContain(".activity-stack .city-posters-festival-activity-card .activity-card-details.city-posters-festival-meta");
    expect(styles).not.toContain(".activity-card-details.sport-details-grid.city-posters-festival-meta");
    expect(catalog).toContain("const cityLabel = getCity(rowCityId).name.cs");
    expect(catalog).toContain("const descriptionLocationMatch = row.description.match(/📍");
    expect(catalog).toContain("function inferFestivalVenueLabel(row: CityPostersEventRow)");
    expect(catalog).toContain('if (row.city_id === "olomouc" && haystack.includes("vinn")) return "Dolní náměstí";');
    expect(catalog).toContain("const venueLocationLabel = row.venue_address || row.venue_name || descriptionVenueLabel || inferredVenueLabel");
    expect(catalog).toContain("const cityDisplayLabel = getCity(rowCityId).name[language]");
    expect(catalog).toContain('const cardLocationLabel = [cityDisplayLabel, venueLocationLabel].filter(Boolean).join(" · ");');
    expect(catalog).toContain("value={cardLocationLabel}");
    expect(catalog).not.toContain("value={cityDisplayLabel}");
    expect(catalog).not.toContain("{venueLocationLabel ? <EventCardMetaItem icon={null} caption=\"\" value={venueLocationLabel} /> : null}");
    expect(catalog).toContain("onClick={() => openCityPostersCalendar(row, detailsHref, locationLabel)}");
    expect(catalog).toContain("onClick={() => openCityPostersMap(locationLabel, cityLabel)}");
    expect(styles).toContain("text-align:center!important");
  });

  it("loads the Festival metadata override after the global card CSS stack", () => {
    expect(mainEntry.indexOf('import "./responsive-shell.css";')).toBeGreaterThan(-1);
    expect(mainEntry.indexOf('import "./afishi015-festival-meta-overrides.css";'))
      .toBeGreaterThan(mainEntry.indexOf('import "./responsive-shell.css";'));
    expect(lateStyles).toContain(".compact-sport-card.unified-event-card.glass-event-card.city-posters-festival-activity-card>.city-posters-festival-meta{");
    expect(lateStyles).toContain("top:auto!important");
    expect(lateStyles).toContain("bottom:18px!important");
    expect(lateStyles).toContain(".horizontal-events .compact-sport-card.unified-event-card.glass-event-card.city-posters-festival-activity-card>.city-posters-festival-meta{");
    expect(lateStyles).toContain("bottom:112px!important");
    expect(lateStyles).toContain("min-height:36px!important");
    expect(lateStyles).toContain("flex-direction:row!important");
    expect(lateStyles).toContain("order:initial!important");
    expect(lateStyles).toContain("grid-row:1!important");
    expect(lateStyles).not.toContain("grid-row:2!important");
    expect(lateStyles).not.toContain("grid-row:3!important");
    expect(lateStyles).toContain("border-left:1px solid rgba(255,255,255,.18)!important");
    expect(lateStyles).toContain("border-left:0!important");
    expect(lateStyles).toContain(".compact-sport-card.unified-event-card.glass-event-card.city-posters-festival-activity-card--for-you::before{");
    expect(lateStyles).toContain("rgba(4,7,9,.08) 42%");
    expect(lateStyles).toContain(".city-posters-festival-activity-card--for-you>.activity-card-footer.compact-sport-actions{");
    expect(lateStyles).toContain(".horizontal-events .compact-sport-card.unified-event-card.glass-event-card.city-posters-festival-activity-card--for-you>.city-posters-festival-meta{");
    expect(lateStyles).toContain("bottom:84px!important");
    expect(lateStyles).not.toContain(".city-posters-festival-activity-card--catalog>.city-posters-festival-meta{");
  });

  it("renders Festivals with the Activity card shell in both tabs", () => {
    expect(catalog).toContain('city-posters-festival-activity-card--${cardVariant === "for-you" ? "for-you" : "catalog"}');
    expect(catalog).toContain('className="glass-event-card-artwork"');
    expect(catalog).toContain('className="city-posters-festival-meta"');
    expect(catalog).toContain("<CardShareAction");
    expect(catalog).not.toContain("organizer-avatar-thumb");
    expect(catalog).toContain('className="activity-card-footer compact-sport-actions"');
    expect(catalog).toContain('row.vertical === "concerts" ? "concerts"');
  });

  it("renders details as a fullscreen stationary artwork surface with only copy scrolling", () => {
    expect(catalog).toContain('className="city-posters-event-detail"');
    expect(catalog).toContain('className="city-posters-event-detail-close"');
    expect(catalog).toContain('<X />');
    expect(catalog).toContain("if (onCloseDetail) onCloseDetail();");
    expect(page).toContain("onCloseDetail={handleBack}");
    expect(catalog).toContain('className="city-posters-event-detail-scroll"');
    expect(catalog).toContain('className="city-posters-event-detail-actions"');
    expect(styles).toContain(".city-posters-event-list--detail{position:fixed;inset:0;z-index:50;width:100dvw;height:100dvh;margin:0;overflow:hidden;}");
    expect(styles).toContain(".city-posters-event-detail{position:relative;width:100%;height:100%;min-height:0;margin:0;overflow:hidden;border-radius:0");
    expect(styles).toContain(".city-posters-event-detail-artwork{position:absolute;inset:0;width:100%;height:100%;object-fit:cover");
    expect(styles).toContain(".city-posters-event-detail-close{position:absolute");
    expect(styles).toContain(".city-posters-event-detail-scroll{position:absolute");
    expect(styles).toContain("overflow-y:auto");
    expect(styles).toContain(".city-posters-event-detail-actions{position:absolute");
    expect(styles).not.toContain("width:min(100%,calc((100dvh - 120px) * 9 / 16))");
    expect(styles).not.toContain("height:min(calc(100dvh - 120px),calc(100vw * 16 / 9))");
  });

  it("keeps details and planning on the City Posters event flow", () => {
    expect(catalog).toContain('const detailsHref = `/city-posters?detail=${encodeURIComponent(row.canonical_slug)}`');
    expect(catalog).toContain("planCityPostersEventBySlug");
    expect(catalog).toContain('eventSlug ? "detail" : variant');
  });
});
