import { describe, expect, it } from "vitest";
import { cinemaScreeningPeriodLabel } from "./city-posters/cinema/cinemaModel";

const period = (first_screening_date: string, last_screening_date: string) =>
  ({ first_screening_date, last_screening_date });

describe("authoritative cinema screening periods", () => {
  it("renders date bounds outside the selected week in Russian", () => {
    expect(cinemaScreeningPeriodLabel(period("2026-12-15", "2026-12-23"), "ru-RU")).toMatch(/15\s*–\s*23 декабря/);
  });
  it("renders one screening date once", () => {
    expect(cinemaScreeningPeriodLabel(period("2026-12-09", "2026-12-09"), "ru-RU")).toBe("9 декабря");
  });
  it("shows each month across a month boundary", () => {
    expect(cinemaScreeningPeriodLabel(period("2026-11-29", "2026-12-04"), "ru-RU")).toMatch(/29 ноября.*4 декабря/);
  });
  it("includes both years across a year boundary", () => {
    expect(cinemaScreeningPeriodLabel(period("2026-12-29", "2027-01-05"), "ru-RU")).toMatch(/2026.*2027/);
  });
  it("does not invent missing, impossible or reversed dates", () => {
    expect(cinemaScreeningPeriodLabel(undefined, "ru-RU")).toBe("");
    expect(cinemaScreeningPeriodLabel(period("2026-02-30", "2026-03-01"), "ru-RU")).toBe("");
    expect(cinemaScreeningPeriodLabel(period("2026-12-23", "2026-12-15"), "ru-RU")).toBe("");
  });
});
