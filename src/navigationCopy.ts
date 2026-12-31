import type { Language } from "./types";

export const navigationCopy: Record<Language, { home: string; back: string }> = {
  ru: { home: "На главную", back: "Назад" },
  uk: { home: "На головну", back: "Назад" },
  cs: { home: "Domů", back: "Zpět" },
  en: { home: "Home", back: "Back" },
  pl: { home: "Strona główna", back: "Wstecz" },
  sk: { home: "Domov", back: "Späť" },
};
