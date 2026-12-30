import { describe, expect, it, vi } from "vitest";
import { mapConcurrent, mapConcurrentOrThrow, withCinemaFetchRetry } from "./fetch-support.js";

const noDelay = async () => {};

describe("cinema fetch support", () => {
  it("recovers from a transient page failure", async () => {
    const request = vi.fn()
      .mockRejectedValueOnce(new Error("http_503"))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValue("ok");
    await expect(withCinemaFetchRetry(request, noDelay)).resolves.toBe("ok");
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("does not retry permanent failures", async () => {
    const request = vi.fn().mockRejectedValue(new Error("http_404"));
    await expect(withCinemaFetchRetry(request, noDelay)).rejects.toThrow("http_404");
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("gives up after the attempt limit", async () => {
    const request = vi.fn().mockRejectedValue(new Error("http_500"));
    await expect(withCinemaFetchRetry(request, noDelay)).rejects.toThrow("http_500");
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("bounds concurrency and keeps input order", async () => {
    let active = 0;
    let peak = 0;
    const output = await mapConcurrentOrThrow([4, 1, 3, 2], 2, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, value));
      active -= 1;
      return value * 10;
    });
    expect(output).toEqual([40, 10, 30, 20]);
    expect(peak).toBe(2);
  });

  it("reports each failure separately, or throws when required", async () => {
    const fail = async (value: number) => {
      if (value === 2) throw new Error("http_404");
      return value;
    };
    expect((await mapConcurrent([1, 2, 3], 3, fail)).map((result) => result.status))
      .toEqual(["fulfilled", "rejected", "fulfilled"]);
    await expect(mapConcurrentOrThrow([1, 2, 3], 3, fail)).rejects.toThrow("http_404");
  });
});
