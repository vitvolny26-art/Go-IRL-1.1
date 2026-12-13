import { cities } from "../../config/cities";

const movieIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const knownCities = new Set(cities.map((city) => city.id));

export const parseCinemaMovieShareLink = (search: string) => {
  const params = new URLSearchParams(search);
  const cityId = params.get("city")?.trim() || "";
  const movieId = params.get("movie")?.trim() || "";
  return knownCities.has(cityId) && movieIdPattern.test(movieId) ? { cityId, movieId } : null;
};

export const buildCinemaMovieShareUrl = (origin: string, cityId: string, movieId: string) => {
  if (!knownCities.has(cityId) || !movieIdPattern.test(movieId)) return null;
  const url = new URL("/city-posters", origin);
  url.searchParams.set("city", cityId);
  url.searchParams.set("movie", movieId);
  return url.toString();
};
