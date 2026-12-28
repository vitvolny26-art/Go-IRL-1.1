import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuestServicesDemoCard } from "./GuestServicesDemoCard";
import { serviceGuestCopy } from "./servicesGuestPreview";
import type { Language } from "../types";

describe("Guest Services sample", () => {
  it.each(Object.keys(serviceGuestCopy) as Language[])("labels illustrative data and sign-in controls in %s", (language) => {
    const html = renderToStaticMarkup(createElement(GuestServicesDemoCard, { language }));
    const t = serviceGuestCopy[language];
    expect(html).toContain('data-guest-service-example="true"');
    for (const value of [t.badge, t.title, t.sample, t.prompt, t.google, t.telegram]) expect(html).toContain(value);
    expect(html).toContain('href="https://t.me/');
    expect(html).not.toContain('data-beauty-slug');
    expect(html).not.toMatch(/Studio Vita|Ludmyla|Viktor/);
    expect(html).not.toContain('service-free-slots-badge');
  });
});
