import { describe, expect, it } from "vitest";
import { filterProfessionalsForYou } from "./servicesForYouFilter";
import type { ServicesProfessional } from "./servicesProfessionalDirectory";

const master = (profileId: string, profession: ServicesProfessional["profession"], serviceName: string) =>
  ({ profileId, profession, serviceName } as ServicesProfessional);

const viktor = master("viktor", "massage", "Sportovní masáž");
const ludmila = master("ludmila", "hairdresser", "Dámský střih");
const masters = [viktor, ludmila];

describe("Pro vás professional filter", () => {
  it("shows all published catalog entries when preferences are empty", () => {
    expect(filterProfessionalsForYou(masters, [])).toEqual(masters);
  });
  it("matches massage independently of Czech service labels", () => {
    expect(filterProfessionalsForYou(masters, ["Массаж"])).toEqual([viktor]);
  });
  it("matches hair independently of Czech service labels", () => {
    expect(filterProfessionalsForYou(masters, ["Волосы"])).toEqual([ludmila]);
  });
  it("supports stable preference ids", () => {
    expect(filterProfessionalsForYou(masters, ["hair"])).toEqual([ludmila]);
  });
  it("does not render an empty recommendations section for stale preferences", () => {
    expect(filterProfessionalsForYou(masters, ["Уход за лицом"])).toEqual(masters);
  });
  it("keeps an empty catalog empty", () => {
    expect(filterProfessionalsForYou([], [])).toEqual([]);
  });
});
