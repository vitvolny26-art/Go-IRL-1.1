import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const entry = source("./city-posters/entry.tsx");
const page = source("./city-posters/CityPostersPage.tsx");
const catalog = source("./city-posters/cinema/CinemaPostersCatalog.tsx");
const beautyCss = source("./city-posters/cinema/cinema-beauty-parity.css");
const compactBeautyCss = beautyCss.replace(/\s+/g, "");
const planned = source("./city-posters/cinema/cinemaPlanned.ts");

describe("Kino001B City Posters cinema card UX", () => {
  it("routes For You and Catalog through matching card renderers while keeping Catalog square", () => {
    const forYouBranch = catalog.slice(
      catalog.indexOf('if (variant === "for-you")'),
      catalog.indexOf('if (variant === "catalog")'),
    );
    const catalogBranch = catalog.slice(
      catalog.indexOf('if (variant === "catalog")'),
      catalog.lastIndexOf('  return <><style data-go-irl-cinema-runtime-fallback>'),
    );
    expect(forYouBranch).toContain("<ForYouMovieCard");
    expect(forYouBranch).not.toContain("<CatalogMovieCard");
    expect(catalogBranch).toContain("<CatalogMovieCard");
    expect(catalogBranch).not.toContain("<ForYouMovieCard");
    expect(catalog).toContain('variant === "for-you"');
    expect(catalog).toContain('square ? "cinema-for-you-card cinema-catalog-square-card" : "cinema-for-you-card"');
    expect(catalog).toContain('"cinema-for-you-card cinema-catalog-beauty-card is-planned"');
    expect(catalog).toContain('"cinema-for-you-card cinema-catalog-beauty-card"');
    expect(catalog).toContain('className="cinema-for-you-artwork"');
    expect(catalog).toContain('className="cinema-for-you-bottom-panel"');
    expect(catalog).toContain('className="cinema-for-you-actions"');
    expect(catalog).toContain('cinema-catalog-grid cinema-beauty-card-grid');
    expect(catalog).toContain('square = false');
    expect(catalog).toContain('"cinema-for-you-card cinema-catalog-square-card"');
    expect(catalog).toContain(".cinema-catalog-square-card{min-height:0;aspect-ratio:1/1}");
    expect(compactBeautyCss).toContain(".cinema-catalog-square-card.cinema-for-you-title{bottom:136px!important;}");
    expect(compactBeautyCss).toContain(".cinema-catalog-square-card.cinema-for-you-titlestrong{font-size:clamp(22px,6vw,30px)!important;}");
    expect(compactBeautyCss).toContain(".cinema-catalog-square-card.cinema-for-you-bottom-panel{right:12px!important;bottom:10px!important;left:12px!important;}");
    expect(compactBeautyCss).toContain('@media(min-width:640px){.cinema-for-you-grid,.cinema-beauty-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;}}');
    expect(compactBeautyCss).toContain('.cinema-beauty-card-grid{grid-template-columns:repeat(3,minmax(0,1fr))!important;align-items:start;}');
    expect(compactBeautyCss).toContain('html[data-go-irl-client="web"].cinema-for-you-grid{grid-template-columns:repeat(2,minmax(0,480px))!important;justify-content:start;align-items:start;}');
    expect(page).toContain("CinemaPostersCatalog");
    expect(page).toContain('onClick={() => openCategory(item, item === "cinema" ? "for-you" : "catalog")}');
    expect(page).not.toContain("CinemaVisualFixture");
  });

  it("requests the higher-quality poster variant when the source exposes image parameters", () => {
    expect(catalog).toContain("const highQualityPosterUrl");
    expect(catalog).toContain('url.searchParams.set("width", "2160")');
    expect(catalog).toContain('url.searchParams.set("quality", "100")');
    expect(catalog).toContain('premierecinemas\\.cz');
    expect(catalog).toContain('url.hostname === "image.tmdb.org"');
    expect(catalog).toContain("const detailsPosterUrl = highQualityPosterUrl(row.poster_url)");
    expect(catalog).toContain('className="cinema-details-poster">{detailsPosterUrl ? <img src={detailsPosterUrl}');
  });

  it("opens movie details and reuses the master-style compact calendar", () => {
    expect(catalog).toContain("setDetailsOpen(true)");
    expect(catalog).toContain('className="cinema-details-page"');
    expect(catalog).toContain('className="cinema-calendar-popover"');
    expect(catalog).toContain("monthDays(calendarMonth)");
    expect(catalog).toContain("dateSet.has(date)");
    expect(catalog).toContain('<small>{rowsForDate(group, date).length || ""}</small>');
  });

  it("keeps the final For You information contract on the stable Beauty card classes", () => {
    const forYouCard = catalog.slice(
      catalog.indexOf("function ForYouMovieCard"),
      catalog.indexOf("const futureRows"),
    );
    expect(forYouCard).toContain("cinema-share-badge");
    expect(forYouCard).toContain("formatDurationLabel(row.duration_minutes, language)");
    expect(forYouCard).toContain("cinemaStringList(row.genres).slice(0, 2)");
    expect(forYouCard).toContain("rowsForSelectedWeek(group, selectedDate");
    expect(forYouCard).toContain("const nextScreening = weekRows[0] || row");
    expect(forYouCard).toContain("displayLanguageCode(nextScreening.audio_language)");
    expect(forYouCard).toContain("cinemaScreeningPeriodLabel(row.screening_period, localeByLanguage[language])");
    expect(forYouCard).toContain('<div className="cinema-card-badge cinema-card-badge-rating"><Star /><span>IMDb</span><strong>{ratingLabel(row)}</strong></div>');
    expect(forYouCard).toContain('<span>{genres[0] || "—"}</span>');
    expect(forYouCard).toContain('cinema-card-badge cinema-card-badge-language');
    expect(forYouCard).toContain('<strong>{nextScreeningLanguage || "—"}</strong>');
    expect(forYouCard).toContain('className="cinema-screening-time-language"');
    expect(forYouCard).toContain('<strong>{nextScreening.local_time}</strong>');
    expect(forYouCard).not.toContain("subtitleLanguages");
    expect(forYouCard).not.toContain("languageSummary");
    expect(forYouCard).toContain("weekVenueNames");
    expect(forYouCard).toContain("venueSummary");
    expect(forYouCard).toContain("cinemaCountLabel(weekVenueNames.length, language)");
    expect(forYouCard).toContain("cinema-for-you-venues-toggle");
    expect(forYouCard).toContain("cinema-for-you-venue-menu");
    expect(forYouCard).not.toContain('{genres.length ? <span>{genres.join(" · ")}</span> : null}');
    expect(catalog).toContain("cinema-share-badge");
    expect(catalog).toContain("formatDurationLabel(row.duration_minutes, language)");
    const catalogCard = catalog.slice(
      catalog.indexOf("function CatalogMovieCard"),
      catalog.indexOf("function ForYouMovieCard"),
    );
    expect(catalogCard).toContain("cinemaScreeningPeriodLabel(row.screening_period, localeByLanguage[language])");
    expect(catalog).toContain('className="card-share-forward-icon"');
    expect(catalog).toContain('M10 45C16 30 27 23 42 23V13L56 28 42 43V33C29 33 20 37 10 45Z');
    expect(forYouCard).not.toContain('<Clock3 /><span>{t.duration}</span><strong>{duration}</strong>');
    expect(forYouCard).not.toContain('<Languages /><span><small>{t.language}</small>');
    expect(catalog).toContain('className="cinema-for-you-metric-stack"');
    expect(catalog).toContain('<div className="cinema-for-you-title">');
    expect(forYouCard).toContain('className="cinema-for-you-meta cinema-for-you-date-meta"');
    expect(forYouCard).toContain("setCalendarOpen(true)");
    expect(forYouCard).toContain('aria-expanded={venuesOpen}');
    expect(forYouCard).toContain("<small>{whereShowing}</small>");
    expect(catalog).toContain('className="cinema-for-you-actions"');
    expect(catalog).not.toContain('className="cinema-for-you-content"');
  });

  it("pins Cinema styling to the City Posters entry and keeps a runtime presentation fallback", () => {
    expect(entry).toContain('import "./sport-visual-fixture.css";\nimport "./cinema/cinema-posters.css";');
    expect(catalog).not.toContain('import "./cinema-posters.css";');
    expect(catalog).toContain("const cinemaRuntimeFallbackCss");
    expect(catalog).toContain("data-go-irl-cinema-runtime-fallback");
    expect(catalog.match(/data-go-irl-cinema-runtime-fallback/g)?.length).toBe(3);
    expect(catalog).toContain(".cinema-for-you-grid,.cinema-beauty-card-grid{display:grid");
    expect(catalog).toContain("@media (min-width:640px){.cinema-for-you-grid,.cinema-beauty-card-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}");
    expect(catalog).toContain('html[data-go-irl-client="web"] .cinema-for-you-grid{grid-template-columns:repeat(2,minmax(0,480px));justify-content:start;align-items:start}');
    expect(catalog).toContain(".cinema-for-you-card{position:relative");
    expect(catalog).toContain(".cinema-for-you-top-badges{position:absolute");
    expect(catalog).toContain("grid-template-columns:max-content minmax(0,1fr)!important");
    expect(catalog).toContain(".cinema-for-you-venue-menu{position:absolute");
    expect(compactBeautyCss).toContain(".cinema-for-you-date-meta.cinema-screening-time-language{display:grid!important;gap:2px;justify-items:center;}");
    expect(compactBeautyCss).toContain(".cinema-for-you-date-meta.cinema-screening-time-languagesmall{display:block;color:#ead7ee!important;font-size:10px!important;font-weight:800;line-height:1;}");
    expect(catalog).toContain(".cinema-sheet-backdrop{position:fixed");
    expect(catalog).toContain(".cinema-calendar-grid button:disabled{opacity:.35}");
    expect(catalog).toContain(".cinema-calendar-popover .cinema-details-times a");
  });

  it("keeps informational fields inert while date and venue drill-down stay bounded", () => {
    const forYouCard = catalog.slice(
      catalog.indexOf("function ForYouMovieCard"),
      catalog.indexOf("const futureRows"),
    );
    const scheduleSheet = catalog.slice(
      catalog.indexOf("function CinemaForYouScheduleSheet"),
      catalog.indexOf("function CinemaMovieDetails"),
    );
    expect(forYouCard).toContain('const [scheduleOpen, setScheduleOpen] = useState(false)');
    expect(forYouCard).toContain('const [venuesOpen, setVenuesOpen] = useState(false)');
    expect(forYouCard).toContain('onSelect={(date) => { setSelectedDate(date); setScheduleOpen(true); }}');
    expect(forYouCard).toContain('scheduleOpen ? <CinemaForYouScheduleSheet');
    expect(forYouCard).toContain('<div className="cinema-card-badge cinema-card-badge-rating"><Star /><span>IMDb</span><strong>{ratingLabel(row)}</strong></div>');
    expect(forYouCard).toContain('{duration ? <div className="cinema-card-badge"><span>{t.duration}</span><strong>{duration}</strong></div> : null}');
    expect(forYouCard).toContain('<span>{genres[0] || "—"}</span>');
    expect(forYouCard).toContain('cinema-card-badge cinema-card-badge-language');
    expect(forYouCard).toContain('<strong>{nextScreeningLanguage || "—"}</strong>');
    expect(forYouCard).toContain('nextScreeningLanguage ? <small>{nextScreeningLanguage}</small> : null');
    expect(forYouCard).not.toContain('subtitleLanguageLabel(weekRows)');
    expect(forYouCard).toContain('className="cinema-for-you-meta cinema-for-you-date-meta"');
    expect(forYouCard).toContain('className="cinema-for-you-meta cinema-for-you-venues-toggle"');
    expect(forYouCard).toContain('weekVenueNames.map((venueName) => <div className="cinema-for-you-venue-option"');
    expect(forYouCard).toContain('aria-expanded={venuesOpen}');
    expect(scheduleSheet).toContain('screenings.map((screening) => <button className="cinema-catalog-date"');
    expect(scheduleSheet).toContain('className="cinema-screening-time-language"');
    expect(scheduleSheet).toContain('<strong>{screening.local_time}</strong>');
    expect(scheduleSheet).toContain("screeningLanguageTags(screening)");
    expect(scheduleSheet).toContain("screeningLanguageTags(selectedScreening)");
    expect(catalog).toContain("displayLanguageCode(row.audio_language)");
    expect(catalog).toContain("subtitleLanguageLabel([row])");
    expect(scheduleSheet).toContain("setSelectedScreeningId(screening.screening_id)");
    expect(scheduleSheet).toContain("selectedScreening.cinema_name");
    expect(scheduleSheet).toContain("cinemaScreeningActionUrl({ ...selectedScreening, source_url: null })");
    expect(scheduleSheet).toContain('target="_blank" rel="noopener noreferrer"><strong>{t.tickets}</strong></a>');
    expect(scheduleSheet).not.toContain("{selectedScreening.ticket_url}");
  });

  it("persists Want to go server-side for trusted users and projects it into Planned", () => {
    expect(planned).toContain('supabase');
    expect(planned).toContain('go_irl_list_my_cinema_plans');
    expect(planned).toContain('go_irl_set_my_cinema_plan');
    expect(planned).toContain('go_irl_remove_my_cinema_plan');
    expect(planned).toContain('local-fallback');
    expect(catalog).toContain('variant === "planned"');
    expect(catalog).toContain('if (plannedSurface && plannedDate)');
    expect(catalog).toContain('["city-posters", "cinema-planned", plannedUserKey]');
    expect(page).toContain("CinemaPostersCatalog");
  });

  it("keeps Catalog filters as the initial date while its date picker can see all future movie dates", () => {
    expect(catalog).toContain("const catalogSelection = useMemo");
    expect(catalog).toContain("initialDates.set(row.movie_id, row.local_date)");
    expect(catalog).toContain("futureRows(rows).filter((row) => movieIds.has(row.movie_id))");
    expect(catalog).toContain('initialDate={catalogSelection.initialDates.get(group.movieId)}');
  });
});
