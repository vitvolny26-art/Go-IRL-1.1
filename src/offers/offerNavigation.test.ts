import { describe, expect, it, vi } from "vitest";
import { closeOfferDetail, openOfferDetail } from "./offerNavigation";

describe("Offers nested details", () => {
  it("opens a history entry and goes back to the original list", () => {
    const history = { state: null, pushState: vi.fn() };
    openOfferDetail(history, "/offers?event=ccc&city=olomouc");
    expect(history.pushState.mock.calls[0][2]).toBe("/offers?event=ccc&city=olomouc");
    const back = { state: history.pushState.mock.calls[0][0], back: vi.fn(), replaceState: vi.fn() };
    expect(closeOfferDetail(back, "/offers?event=ccc&city=olomouc")).toBe("back");
    expect(back.back).toHaveBeenCalledOnce();
    expect(back.replaceState).not.toHaveBeenCalled();
  });
  it("closes a direct link while preserving city and attribution", () => {
    const history = { state: null, back: vi.fn(), replaceState: vi.fn() };
    expect(closeOfferDetail(history, "/offers?event=ccc&city=olomouc&source=telegram")).toBe("replaced");
    expect(history.replaceState.mock.calls[0][2]).toBe("/offers?city=olomouc&source=telegram");
    expect(history.back).not.toHaveBeenCalled();
  });
  it("does not intercept unrelated routes or the offers list", () => {
    const history = { state: null, back: vi.fn(), replaceState: vi.fn() };
    expect(closeOfferDetail(history, "/activities?event=ccc")).toBeNull();
    expect(closeOfferDetail(history, "/offers?city=olomouc")).toBeNull();
  });
});
