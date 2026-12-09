import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildTelegramShareUrl } from "./invitationLink";
import { buildCinemaMovieShareUrl, parseCinemaMovieShareLink } from "./city-posters/cinema/cinemaShare";

const movieId = "a49ecbd4-fade-4e29-925d-9dcf66ac09df";
const url = "https://go-irl.fun/city-posters?city=olomouc&movie=" + movieId;
const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("Cinema exact-movie Telegram share", () => {
  it("builds a canonical city-scoped movie deep link and round-trips its identity", () => {
    expect(buildCinemaMovieShareUrl("https://go-irl.fun", "olomouc", movieId)).toBe(url);
    expect(parseCinemaMovieShareLink(new URL(url).search)).toEqual({ cityId: "olomouc", movieId });
    expect(parseCinemaMovieShareLink("?city=brno&movie=" + movieId)).toEqual({ cityId: "brno", movieId });
  });

  it("rejects unknown cities, malformed movie IDs and non-movie links", () => {
    expect(buildCinemaMovieShareUrl("https://go-irl.fun", "unknown", movieId)).toBeNull();
    expect(buildCinemaMovieShareUrl("https://go-irl.fun", "olomouc", "film-title")).toBeNull();
    expect(parseCinemaMovieShareLink("?city=unknown&movie=" + movieId)).toBeNull();
    expect(parseCinemaMovieShareLink("?city=olomouc&movie=invalid")).toBeNull();
    expect(parseCinemaMovieShareLink("?city=olomouc")).toBeNull();
  });

  it("uses Telegram's recipient chooser with the exact movie URL", () => {
    const target = new URL(buildTelegramShareUrl(url, "Movie title · 10 December"));
    expect(target.origin + target.pathname).toBe("https://t.me/share/url");
    expect(target.searchParams.get("url")).toBe(url);
    expect(target.searchParams.get("text")).toBe("Movie title · 10 December");
  });

  it("routes a received link to the correct city, catalog and auto-opened movie details", () => {
    const page = source("./city-posters/CityPostersPage.tsx");
    const catalog = source("./city-posters/cinema/CinemaPostersCatalog.tsx");
    expect(page).toContain("parseCinemaMovieShareLink(window.location.search)");
    expect(page).toContain('setSelectedCategory("cinema")');
    expect(page).toContain('setSelectedCity(focusedMovieLink.cityId)');
    expect(page).toContain("focusedMovieId={focusedMovieLink?.cityId === selectedCityId ? focusedMovieLink.movieId : undefined}");
    expect(catalog).toContain("rows.filter((row) => row.movie_id === focusedMovieId)");
    expect(catalog).toContain("const [detailsOpen, setDetailsOpen] = useState(autoOpenDetails)");
    expect(catalog).toContain("openTelegramShareTarget(buildTelegramShareUrl(url, text))");
    expect(catalog).not.toContain("await navigator.clipboard.writeText([text, url]");
  });
});
