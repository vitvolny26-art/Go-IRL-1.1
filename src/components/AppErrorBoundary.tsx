import { Component, type ReactNode } from "react";
import { isChunkLoadError, reportClientError } from "../clientErrorReporting";
import type { Language } from "../types";
import "./app-error-boundary.css";

const copy: Record<Language, { title: string; text: string; reload: string; home: string }> = {
  ru: { title: "Что-то сломалось", text: "Обновите страницу. Если не поможет, вернитесь на главную.", reload: "Обновить", home: "На главную" },
  uk: { title: "Щось зламалося", text: "Оновіть сторінку. Якщо не допоможе, поверніться на головну.", reload: "Оновити", home: "На головну" },
  cs: { title: "Něco se pokazilo", text: "Obnovte stránku. Pokud to nepomůže, vraťte se na úvod.", reload: "Obnovit", home: "Domů" },
  en: { title: "Something broke", text: "Reload the page. If that does not help, go back home.", reload: "Reload", home: "Home" },
  pl: { title: "Coś się zepsuło", text: "Odśwież stronę. Jeśli to nie pomoże, wróć na stronę główną.", reload: "Odśwież", home: "Strona główna" },
  sk: { title: "Niečo sa pokazilo", text: "Obnovte stránku. Ak to nepomôže, vráťte sa na úvod.", reload: "Obnoviť", home: "Domov" },
};

const reloadKey = "go-irl-chunk-reload-at";
const reloadPauseMs = 60_000;

/** A page opened before a release asks for files that no longer exist; one reload fixes it. */
export const claimChunkReload = (storage: Pick<Storage, "getItem" | "setItem">, now: number) => {
  try {
    const last = Number(storage.getItem(reloadKey));
    if (last && now - last < reloadPauseMs) return false;
    storage.setItem(reloadKey, String(now));
    return true;
  } catch {
    return false;
  }
};

export function AppErrorScreen({ language }: { language: string }) {
  const text = copy[language as Language] ?? copy.en;
  return (
    <main className="app-error-screen" role="alert">
      <h1>{text.title}</h1>
      <p>{text.text}</p>
      <button type="button" onClick={() => window.location.reload()}>{text.reload}</button>
      <a href="/">{text.home}</a>
    </main>
  );
}

type Props = { children: ReactNode; /** Optional parts disappear instead of replacing the page. */ optional?: boolean };

export class AppErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    if (!this.props.optional && isChunkLoadError(error) && navigator.onLine !== false
      && claimChunkReload(window.sessionStorage, Date.now())) {
      window.location.reload();
      return;
    }
    reportClientError("render", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.optional ? null : <AppErrorScreen language={document.documentElement.lang} />;
  }
}
