export type CityPostersPrimaryView = "home" | "for-you" | "catalog" | "planned";
export type CityPostersCategoryView = Exclude<CityPostersPrimaryView, "home">;
export type CityPostersCategory = "cinema" | "concerts" | "festivals" | "sport" | "culture" | "events";

export type CityPostersViewState = {
  primaryView: CityPostersPrimaryView;
  selectedCategory: CityPostersCategory | null;
  categoryView: CityPostersCategoryView;
};

const categories = ["cinema", "concerts", "festivals", "sport", "culture", "events"];
const views = ["for-you", "catalog", "planned"];
const defaultView: CityPostersViewState = { primaryView: "home", selectedCategory: null, categoryView: "catalog" };

export function readCityPostersView(state: unknown): CityPostersViewState {
  const view = (state as { goIrlCityPosters?: Partial<CityPostersViewState> } | null)?.goIrlCityPosters;
  return {
    primaryView: view?.primaryView && ["home", ...views].includes(view.primaryView) ? view.primaryView : defaultView.primaryView,
    selectedCategory: view?.selectedCategory && categories.includes(view.selectedCategory) ? view.selectedCategory : null,
    categoryView: view?.categoryView && views.includes(view.categoryView) ? view.categoryView : defaultView.categoryView,
  };
}

export const hasCityPostersDetailParent = (state: unknown): boolean =>
  (state as { goIrlCityPostersDetailFromList?: unknown } | null)?.goIrlCityPostersDetailFromList === true;

export function openCityPostersDetail(history: Pick<History, "state" | "replaceState" | "pushState">, currentUrl: string, slug: string, view: CityPostersViewState) {
  const parentState = { ...history.state, goIrlCityPosters: view, goIrlCityPostersDetailFromList: false };
  history.replaceState(parentState, "", currentUrl);
  const target = new URL(currentUrl, "https://go-irl.invalid");
  target.searchParams.delete("event");
  target.searchParams.set("detail", slug);
  history.pushState({ ...parentState, goIrlCityPostersDetailFromList: true }, "", target.pathname + target.search + target.hash);
}

export function closeCityPostersDetail(history: Pick<History, "state" | "back" | "replaceState">, currentUrl: string, view: CityPostersViewState): "back" | "replaced" {
  if (hasCityPostersDetailParent(history.state)) {
    history.back();
    return "back";
  }
  const target = new URL(currentUrl, "https://go-irl.invalid");
  target.searchParams.delete("detail");
  history.replaceState({ ...history.state, goIrlCityPosters: view, goIrlCityPostersDetailFromList: false }, "", target.pathname + target.search + target.hash);
  return "replaced";
}
