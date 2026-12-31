import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppErrorBoundary, AppErrorScreen, claimChunkReload } from "./AppErrorBoundary";

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
};

describe("crash screen", () => {
  it("switches to the failed state and hides optional parts", () => {
    expect(AppErrorBoundary.getDerivedStateFromError()).toEqual({ failed: true });
    const optional = new AppErrorBoundary({ children: "content", optional: true });
    expect(optional.render()).toBe("content");
    optional.state = { failed: true };
    expect(optional.render()).toBeNull();
  });

  it("offers reload and home in the user's language", () => {
    const html = renderToStaticMarkup(<AppErrorScreen language="cs" />);
    expect(html).toContain("Obnovit");
    expect(html).toContain('href="/"');
    expect(renderToStaticMarkup(<AppErrorScreen language="de" />)).toContain("Reload");
  });

  it("reloads once for files missing after a release", () => {
    const storage = memoryStorage();
    expect(claimChunkReload(storage, 1_000_000)).toBe(true);
    expect(claimChunkReload(storage, 1_010_000)).toBe(false);
    expect(claimChunkReload(storage, 1_100_000)).toBe(true);
    expect(claimChunkReload({ getItem: () => { throw new Error("blocked"); }, setItem: () => undefined }, 1)).toBe(false);
  });
});
