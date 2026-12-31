import { savePublicOfflineCards } from "../../offlinePublicSnapshot";
import { supabase } from "../../supabase";
import type { Language } from "../../types";
import type { CinemaScreeningPeriod, CityPosterCinemaRow } from "./cinemaModel";

const maxRows = 800;

export async function loadCityPostersCinema(cityId: string, language: Language): Promise<CityPosterCinemaRow[]> {
  const normalizedCityId = cityId.trim();
  if (!normalizedCityId) return [];

  const [catalog, periods] = await Promise.all([
    supabase.rpc("city_posters_cinema_catalog", {
      p_city_id: normalizedCityId,
      p_language: language,
      p_limit: maxRows,
    }),
    supabase.rpc("city_posters_cinema_screening_periods", { p_city_id: normalizedCityId }),
  ]);
  if (catalog.error) throw new Error(`city_posters_cinema_load_failed:${catalog.error.code || "unknown"}`);
  const rows = (Array.isArray(catalog.data) ? catalog.data : []) as CityPosterCinemaRow[];
  const now = Date.now();
  const movies = new Map<string, CityPosterCinemaRow>();
  for (const row of rows) {
    const start = Date.parse(row.starts_at);
    const previous = movies.get(row.movie_id);
    if (Number.isFinite(start) && start >= now && (!previous || start < Date.parse(previous.starts_at))) movies.set(row.movie_id, row);
  }
  savePublicOfflineCards("city-posters", normalizedCityId, language, "cinema", [...movies.values()].map(row => ({ title: row.movie_title, description: row.description || "", date: row.local_date + " " + row.local_time, location: row.cinema_name, until: row.starts_at })));
  // A rollout mismatch must not hide the schedule or fabricate a date range.
  if (periods.error || !Array.isArray(periods.data)) return rows;
  const byMovie = new Map((periods.data as (CinemaScreeningPeriod & { movie_id: string })[])
    .map(({ movie_id, first_screening_date, last_screening_date }) =>
      [movie_id, { first_screening_date, last_screening_date }] as const));
  return rows.map((row) => ({ ...row, screening_period: byMovie.get(row.movie_id) }));
}
