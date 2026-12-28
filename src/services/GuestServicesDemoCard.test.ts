import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuestServicesDemoCard } from "./GuestServicesDemoCard";
import { serviceGuestCopy } from "./servicesGuestPreview";
import type { Language } from "../types";
import launchSource from "../LaunchPage.tsx?raw";
import appSource from "../App.tsx?raw";
import clientViews from "./ServicesClientViews.tsx?raw";

describe("Guest Services sample", () => {
  it.each(Object.keys(serviceGuestCopy) as Language[])("labels illustrative data and sign-in controls in %s", (language) => {
    for (const artworkVariant of ["sheet", "card"] as const) {
      const html = renderToStaticMarkup(createElement(GuestServicesDemoCard, { language, artworkVariant }));
      const t = serviceGuestCopy[language];
      expect(html).toContain('data-guest-service-example="true"');
      expect(html).toContain('data-guest-example-card="true"');
      expect(html).toContain(`data-artwork-variant="${artworkVariant}"`);
      expect(html).toContain('class="services-professional-card service-activity-card"');
      expect(html).toContain('service-free-slots-badge');
      expect(html).toContain('disabled=""');
      for (const value of [t.badge, t.title, t.sample, t.prompt, t.google, t.telegram]) expect(html).toContain(value);
      expect(html).toContain('href="https://t.me/');
      expect(html).not.toContain('data-beauty-slug');
      expect(html).not.toMatch(/Studio Vita|Ludmyla|Viktor/);
    }
  });

  it("only mounts the example in For You and Catalog, never the two home screens", () => {
    expect(launchSource).not.toContain("GuestServicesDemoCard");
    expect(appSource).not.toContain("GuestServicesDemoCard");
    expect(clientViews).toContain('artworkVariant="sheet"');
    expect(clientViews).toContain('artworkVariant="card"');
  });
});
