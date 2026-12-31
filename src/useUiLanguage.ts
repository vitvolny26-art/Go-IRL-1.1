import { useEffect, useState } from "react";
import { getStoredUiLanguage, uiLanguageChangedEvent, type UiLanguage } from "./i18n";
import { useAppStore } from "./store";

/** The interface language, following both the app setting and the language switch. */
export const useUiLanguage = (): UiLanguage => {
  const appLanguage = useAppStore((state) => state.language);
  const [language, setLanguage] = useState<UiLanguage>(() => getStoredUiLanguage(appLanguage));
  useEffect(() => { setLanguage(getStoredUiLanguage(appLanguage)); }, [appLanguage]);
  useEffect(() => {
    const change = (event: Event) => {
      const next = (event as CustomEvent<UiLanguage>).detail;
      if (next) setLanguage(next);
    };
    window.addEventListener(uiLanguageChangedEvent, change);
    return () => window.removeEventListener(uiLanguageChangedEvent, change);
  }, []);
  return language;
};
