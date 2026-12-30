import { readEnv } from "./env.js";

export type CinemaMovieEnrichmentRow = {
  id: string;
  title: string;
  original_title: string | null;
  release_year: number | null;
  duration_minutes: number | null;
  genres: unknown;
  countries: unknown;
  original_language: string | null;
  age_rating: string | null;
  imdb_id: string | null;
  rating_status: string | null;
  poster_url: string | null;
  poster_source: string | null;
  synopsis_source: string | null;
  synopsis_generated: string | null;
  director: string | null;
  lead_actors: unknown;
  external_ids: unknown;
};

export type TmdbSearchMovieCandidate = {
  id: number;
  title?: string | null;
  original_title?: string | null;
  release_date?: string | null;
};

type TmdbReleaseDates = {
  results?: Array<{
    iso_3166_1?: string | null;
    release_dates?: Array<{
      certification?: string | null;
      type?: number | null;
    }>;
  }>;
};

export type TmdbMovieDetails = TmdbSearchMovieCandidate & {
  runtime?: number | null;
  genres?: Array<{ id?: number; name?: string | null }>;
  production_countries?: Array<{ iso_3166_1?: string | null; name?: string | null }>;
  original_language?: string | null;
  imdb_id?: string | null;
  poster_path?: string | null;
  overview?: string | null;
  release_dates?: TmdbReleaseDates;
  credits?: {
    crew?: Array<{ id?: number | null; job?: string | null; name?: string | null }>;
    cast?: Array<{
      id?: number | null;
      name?: string | null;
      order?: number | null;
    }>;
  };
};

type TmdbSearchResponse = {
  results?: TmdbSearchMovieCandidate[];
};

export type CinemaMovieEnrichmentResult =
  | { status: "not_configured"; provider: "tmdb" }
  | { status: "unavailable"; provider: "tmdb" }
  | { status: "provider_error"; provider: "tmdb" }
  | { status: "mismatch"; provider: "tmdb"; candidateIds: number[] }
  | { status: "ambiguous"; provider: "tmdb"; candidateIds: number[] }
  | { status: "matched"; provider: "tmdb"; tmdbId: number; update: Record<string, unknown> };

const tmdbApiBase = "https://api.themoviedb.org/3";
const tmdbImageBase = "https://image.tmdb.org/t/p/original";
const requestTimeoutMs = 15_000;
const maxAmbiguousDetailLoads = 10;
const runtimeToleranceMinutes = 15;

const normalizedTitle = (value: string | null | undefined) => (value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ")
  .trim();

const releaseYear = (value: string | null | undefined) => {
  const match = /^(\d{4})-\d{2}-\d{2}$/.exec(value || "");
  return match ? Number(match[1]) : null;
};

const stringValue = (value: string | null | undefined) => {
  const output = String(value || "").trim();
  return output || null;
};

const jsonObject = (value: unknown) => (
  value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {}
);

// The ingestion worker records its cinema source id as poster_source. Those posters are
// website thumbnails, so a TMDB original replaces them; curated sources stay protected.
const cinemaSitePosterSource = /(?:^|_)(?:cinestar|premiere|cinemax|cinemacity|kinometropol|planetakino|multiplex|picturehouse)(?:_|$)/i;

const hasValues = (value: unknown) => Array.isArray(value) && value.length > 0;
const tmdbToken = () => stringValue(readEnv("TMDB_API_READ_ACCESS_TOKEN"));

export const cinemaMovieEnrichmentConfigured = () => Boolean(tmdbToken());

const titleIdentityMatches = (
  movie: Pick<CinemaMovieEnrichmentRow, "title" | "original_title">,
  candidate: Pick<TmdbSearchMovieCandidate, "title" | "original_title">,
) => {
  const expected = new Set([movie.title, movie.original_title].map(normalizedTitle).filter(Boolean));
  return [candidate.title, candidate.original_title]
    .map(normalizedTitle)
    .some((title) => title && expected.has(title));
};

export const selectTmdbMovieCandidate = (
  movie: Pick<CinemaMovieEnrichmentRow, "title" | "original_title" | "release_year">,
  candidates: TmdbSearchMovieCandidate[],
) => {
  const matches = candidates.filter((candidate) => {
    if (!titleIdentityMatches(movie, candidate)) return false;
    if (!movie.release_year) return true;
    return releaseYear(candidate.release_date) === movie.release_year;
  });

  if (!matches.length) return { status: "unavailable" as const };
  if (matches.length > 1) {
    return {
      status: "ambiguous" as const,
      candidateIds: matches.map((candidate) => candidate.id).sort((a, b) => a - b),
    };
  }
  return { status: "matched" as const, candidate: matches[0] };
};

export const selectTmdbMovieDetails = (
  movie: Pick<CinemaMovieEnrichmentRow, "title" | "original_title" | "release_year" | "duration_minutes">,
  details: TmdbMovieDetails[],
) => {
  const titleMatches = details.filter((candidate) => titleIdentityMatches(movie, candidate));
  const compatible = titleMatches.filter((candidate) => {
    const year = releaseYear(candidate.release_date);
    if (movie.release_year != null && year != null && year !== movie.release_year) return false;

    const runtime = Number(candidate.runtime || 0);
    if (
      movie.duration_minutes != null
      && Number.isFinite(runtime)
      && runtime > 0
      && Math.abs(movie.duration_minutes - runtime) > runtimeToleranceMinutes
    ) return false;

    return true;
  });

  if (compatible.length === 1) {
    return { status: "matched" as const, details: compatible[0] };
  }
  if (compatible.length > 1) {
    return {
      status: "ambiguous" as const,
      candidateIds: compatible.map((candidate) => candidate.id).sort((a, b) => a - b),
    };
  }
  if (titleMatches.length) {
    return {
      status: "mismatch" as const,
      candidateIds: titleMatches.map((candidate) => candidate.id).sort((a, b) => a - b),
    };
  }
  return { status: "unavailable" as const };
};

const fetchTmdbJson = async <T>(url: URL, token: string): Promise<T> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
  try {
    const response = await fetch(url, {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        accept: "application/json",
        authorization: `Bearer ${token}`,
      },
    });
    if (!response.ok) throw new Error(`tmdb_http_${response.status}`);
    return await response.json() as T;
  } finally {
    clearTimeout(timeout);
  }
};

const searchTmdbMovie = async (
  query: string,
  year: number | null,
  token: string,
) => {
  const url = new URL(`${tmdbApiBase}/search/movie`);
  url.searchParams.set("query", query);
  url.searchParams.set("include_adult", "false");
  if (year) url.searchParams.set("year", String(year));
  const payload = await fetchTmdbJson<TmdbSearchResponse>(url, token);
  return payload.results || [];
};

const loadTmdbMovie = async (id: number, token: string) => {
  const url = new URL(`${tmdbApiBase}/movie/${id}`);
  url.searchParams.set("language", "en-US");
  url.searchParams.set("append_to_response", "release_dates,credits");
  return fetchTmdbJson<TmdbMovieDetails>(url, token);
};

const certification = (details: TmdbMovieDetails) => {
  const results = details.release_dates?.results || [];
  for (const country of ["CZ", "US"]) {
    const releases = results.find((item) => String(item.iso_3166_1 || "").toUpperCase() === country)
      ?.release_dates || [];
    const ranked = [...releases].sort((left, right) => {
      const order = [3, 2, 1, 4, 5, 6];
      const leftRank = order.indexOf(Number(left.type || 0));
      const rightRank = order.indexOf(Number(right.type || 0));
      return (leftRank < 0 ? 99 : leftRank) - (rightRank < 0 ? 99 : rightRank);
    });
    const value = ranked.map((item) => stringValue(item.certification)).find(Boolean);
    if (value) return value;
  }
  return null;
};

export const buildCinemaMovieEnrichmentUpdate = (
  movie: CinemaMovieEnrichmentRow,
  details: TmdbMovieDetails,
) => {
  const update: Record<string, unknown> = {};
  const originalTitle = stringValue(details.original_title);
  const year = releaseYear(details.release_date);
  const runtime = Number(details.runtime || 0);
  const genres = (details.genres || []).map((item) => stringValue(item.name)).filter(Boolean);
  const countries = (details.production_countries || [])
    .map((item) => stringValue(item.iso_3166_1)?.toUpperCase())
    .filter(Boolean);
  const originalLanguage = stringValue(details.original_language)?.toLowerCase() || null;
  const imdbId = stringValue(details.imdb_id);
  const ageRating = certification(details);
  const overview = stringValue(details.overview);
  const director = (details.credits?.crew || [])
    .find((member) => String(member.job || "").trim().toLowerCase() === "director");
  const directorName = stringValue(director?.name);
  const leadActors = [...(details.credits?.cast || [])]
    .sort((left, right) => Number(left.order ?? Number.MAX_SAFE_INTEGER) - Number(right.order ?? Number.MAX_SAFE_INTEGER))
    .map((member) => stringValue(member.name))
    .filter((name): name is string => Boolean(name))
    .slice(0, 5);
  const posterUrl = details.poster_path
    ? `${tmdbImageBase}${details.poster_path.startsWith("/") ? details.poster_path : `/${details.poster_path}`}`
    : null;

  if (!movie.original_title && originalTitle) update.original_title = originalTitle;
  if (!movie.release_year && year) update.release_year = year;
  if (!movie.duration_minutes && Number.isFinite(runtime) && runtime > 0) update.duration_minutes = Math.round(runtime);
  if (!hasValues(movie.genres) && genres.length) update.genres = genres;
  if (!hasValues(movie.countries) && countries.length) update.countries = countries;
  if (!movie.original_language && originalLanguage) update.original_language = originalLanguage;
  if (!movie.age_rating && ageRating) update.age_rating = ageRating;
  if (!movie.director && directorName) update.director = directorName;
  if (!hasValues(movie.lead_actors) && leadActors.length) update.lead_actors = leadActors;

  if (!movie.imdb_id && imdbId) update.imdb_id = imdbId;
  if (imdbId && (movie.rating_status === null || movie.rating_status === "unknown")) {
    update.rating_status = "pending";
  }

  const mayOwnPoster = !movie.poster_url || !movie.poster_source || movie.poster_source === "tmdb"
    || cinemaSitePosterSource.test(movie.poster_source);
  if (posterUrl && mayOwnPoster && (movie.poster_url !== posterUrl || movie.poster_source !== "tmdb")) {
    update.poster_url = posterUrl;
    update.poster_source = "tmdb";
  }

  const mayOwnSynopsis = !movie.synopsis_generated || !movie.synopsis_source || movie.synopsis_source === "tmdb";
  if (overview && mayOwnSynopsis && (movie.synopsis_generated !== overview || movie.synopsis_source !== "tmdb")) {
    update.synopsis_generated = overview;
    update.synopsis_source = "tmdb";
  }

  const externalIds = jsonObject(movie.external_ids);
  if (externalIds.tmdb !== details.id) {
    update.external_ids = { ...externalIds, tmdb: details.id };
  }

  if (Object.keys(update).length) update.updated_at = new Date().toISOString();
  return update;
};

export async function enrichCinemaMovieFromTmdb(
  movie: CinemaMovieEnrichmentRow,
): Promise<CinemaMovieEnrichmentResult> {
  const token = tmdbToken();
  if (!token) return { status: "not_configured", provider: "tmdb" };

  try {
    const queries = [...new Set([movie.original_title, movie.title].map(stringValue).filter(Boolean))] as string[];
    const candidates = new Map<number, TmdbSearchMovieCandidate>();
    for (const query of queries) {
      for (const candidate of await searchTmdbMovie(query, movie.release_year, token)) {
        candidates.set(candidate.id, candidate);
      }
    }

    const selected = selectTmdbMovieCandidate(movie, [...candidates.values()]);
    if (selected.status === "unavailable") return { status: "unavailable", provider: "tmdb" };

    const candidateIds = selected.status === "matched"
      ? [selected.candidate.id]
      : selected.candidateIds;

    if (candidateIds.length > maxAmbiguousDetailLoads) {
      return { status: "ambiguous", provider: "tmdb", candidateIds };
    }

    const loaded = await Promise.all(candidateIds.map((id) => loadTmdbMovie(id, token)));
    const detailsDecision = selectTmdbMovieDetails(movie, loaded);

    if (detailsDecision.status === "unavailable") return { status: "unavailable", provider: "tmdb" };
    if (detailsDecision.status === "mismatch") {
      return { status: "mismatch", provider: "tmdb", candidateIds: detailsDecision.candidateIds };
    }
    if (detailsDecision.status === "ambiguous") {
      return { status: "ambiguous", provider: "tmdb", candidateIds: detailsDecision.candidateIds };
    }

    const details = detailsDecision.details;
    return {
      status: "matched",
      provider: "tmdb",
      tmdbId: details.id,
      update: buildCinemaMovieEnrichmentUpdate(movie, details),
    };
  } catch {
    return { status: "provider_error", provider: "tmdb" };
  }
}
