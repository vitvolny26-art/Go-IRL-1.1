import { Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createPreloadedModule } from "./preloadedLazy";

const Card = ({ title }: { title: string }) => <b>{title}</b>;

describe("preloaded lazy components", () => {
  it("shows the component at once when its file is already loaded", async () => {
    const load = vi.fn(async () => ({ Card }));
    const sport = createPreloadedModule(load);
    await sport.preload();
    const First = sport.component((module) => module.Card);
    const Second = sport.component((module) => module.Card);
    expect(renderToStaticMarkup(<Suspense fallback="wait"><First title="one" /><Second title="two" /></Suspense>)).toBe("<b>one</b><b>two</b>");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shows the placeholder while the file is loading", () => {
    const sport = createPreloadedModule(() => new Promise<{ Card: typeof Card }>(() => undefined));
    const LazyCard = sport.component((module) => module.Card);
    expect(renderToStaticMarkup(<Suspense fallback={<i>wait</i>}><LazyCard title="one" /></Suspense>)).toContain("<i>wait</i>");
  });

  it("tries again after a failed download", async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ Card });
    const sport = createPreloadedModule<{ Card: typeof Card }>(load);
    await expect(sport.preload()).rejects.toThrow("offline");
    await expect(sport.preload()).resolves.toEqual({ Card });
  });
});
