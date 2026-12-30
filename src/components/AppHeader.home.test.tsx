import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AppHeader } from "./AppHeader";
import { getTranslation } from "../i18n";
import type { Language } from "../types";
import { navigationCopy } from "../navigationCopy";

const expected: Record<Language, string> = { ru: "На главную", uk: "На головну", cs: "Domů", en: "Home", pl: "Strona główna", sk: "Domov" };

describe("unified GO IRL Home control", () => {
  for (const [language, label] of Object.entries(expected) as [Language, string][]) {
    it(`renders one native button containing image and ${language} caption`, () => {
      const html = renderToStaticMarkup(<AppHeader language={language} selectedCityId="olomouc" translation={getTranslation(language)} onBrandClick={vi.fn()} onCityChange={vi.fn()} onLanguageChange={vi.fn()} />);
      const button = html.match(/<button[^>]*header-brand--home[^>]*>[\s\S]*?<\/button>/g) ?? [];
      expect(button).toHaveLength(1);
      expect(button[0]).toContain(`aria-label="GO IRL · ${label}"`);
      expect(button[0]).toContain(`<span class="header-brand-home-label">${label}</span>`);
      expect(button[0]).toMatch(/<img[^>]*alt=""/);
      expect(navigationCopy[language].home).toBe(label);
    });
  }
});
