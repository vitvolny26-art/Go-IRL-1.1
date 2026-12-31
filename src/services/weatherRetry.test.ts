import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const tomorrow = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const json = (value: unknown) => new Response(JSON.stringify(value));

describe("event weather", () => {
  beforeEach(() => { vi.resetModules(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("uses the city when the map does not know the venue", async () => {
    const date = tomorrow();
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
      const url = decodeURIComponent(String(input));
      if (url.includes("nominatim")) return json(url.includes("Unknown club") ? [] : [{ lat: "49.6", lon: "17.2" }]);
      return json({ hourly: { time: [`${date}T14:00`], temperature_2m: [5], precipitation_probability: [10], wind_speed_10m: [3], weather_code: [0] } });
    }));
    const { getEventWeather } = await import("./weather");
    expect(await getEventWeather({ date, time: "14:00", address: "Unknown club", city: "Olomouc" })).toMatchObject({ temperature: 5 });
  });

  it("ends with no forecast instead of an endless loading state, and tries again later", async () => {
    const send = vi.fn(async () => { throw new Error("offline"); });
    vi.stubGlobal("fetch", send);
    const { getEventWeather } = await import("./weather");
    const input = { date: tomorrow(), time: "14:00", city: "Olomouc" };
    expect(await getEventWeather(input)).toBeNull();
    const calls = send.mock.calls.length;
    expect(await getEventWeather(input)).toBeNull();
    expect(send.mock.calls.length).toBeGreaterThan(calls);
  });
});
