const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const city = /^[a-z0-9_-]{1,80}$/;
export function cinemaSocialMovieLink(movieId: string, cityId: string): string | null {
  if (!uuid.test(movieId) || !city.test(cityId)) return null;
  return "https://go-irl.fun/city-posters?movie=" + movieId + "&city=" + cityId;
}
export function cinemaSocialMovieTarget(search: string, knownCityIds: readonly string[]) {
  const params = new URLSearchParams(search);
  const movieId = params.get("movie") || "";
  const cityId = params.get("city") || "";
  if (params.getAll("movie").length !== 1 || params.getAll("city").length !== 1 ||
      !cinemaSocialMovieLink(movieId, cityId) || !knownCityIds.includes(cityId)) return null;
  return { movieId, cityId };
}
