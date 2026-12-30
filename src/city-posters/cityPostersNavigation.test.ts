import { describe, expect, it, vi } from "vitest";
import { closeCityPostersDetail, openCityPostersDetail, readCityPostersView, type CityPostersViewState } from "./cityPostersNavigation";

const view: CityPostersViewState = { primaryView: "catalog", selectedCategory: "culture", categoryView: "for-you" };

describe("City Posters nested details", () => {
  it("pushes a real history entry retaining the exact category and tab for Back/Forward", () => {
    const history = { state: { unrelated: 5 }, replaceState: vi.fn(), pushState: vi.fn() };
    openCityPostersDetail(history, "https://go-irl.fun/city-posters?source=facebook", "kvarky", view);
    const parent = history.replaceState.mock.calls[0][0];
    const detail = history.pushState.mock.calls[0][0];
    expect(readCityPostersView(parent)).toEqual(view);
    expect(readCityPostersView(detail)).toEqual(view);
    expect(history.pushState.mock.calls[0][2]).toBe("/city-posters?source=facebook&detail=kvarky");
    expect(parent.unrelated).toBe(5);
    expect(parent.goIrlCityPostersDetailFromList).toBe(false);
    expect(detail.goIrlCityPostersDetailFromList).toBe(true);
    const back = { state: detail, back: vi.fn(), replaceState: vi.fn() };
    expect(closeCityPostersDetail(back, "/city-posters?detail=kvarky", view)).toBe("back");
    expect(back.back).toHaveBeenCalledOnce();
    expect(back.replaceState).not.toHaveBeenCalled();
  });

  it("closes a direct link inside City Posters without navigating to an external previous page", () => {
    const history = { state: null, back: vi.fn(), replaceState: vi.fn() };
    expect(closeCityPostersDetail(history, "/city-posters?detail=kvarky&city=olomouc&source=telegram", view)).toBe("replaced");
    expect(history.back).not.toHaveBeenCalled();
    expect(history.replaceState.mock.calls[0][2]).toBe("/city-posters?city=olomouc&source=telegram");
    expect(readCityPostersView(history.replaceState.mock.calls[0][0])).toEqual(view);
  });

  it("rejects malformed or unrelated history state", () => {
    expect(readCityPostersView({ goIrlCityPosters: { primaryView: "admin", selectedCategory: "invalid", categoryView: "bad" } })).toEqual({ primaryView: "home", selectedCategory: null, categoryView: "catalog" });
  });
});
