import { useEffect, useState, type ReactNode } from "react";
import { initializeTrustedAuth } from "../authSession";
import { resolveCurrentUserRole, useAppStore } from "../store";
import type { Language, UserRole } from "../types";
import { BeautyMasterWorkspacePage } from "./BeautyMasterWorkspacePage";
import { BeautyPublicSlugEditor } from "./BeautyPublicSlugEditor";
import { beautyRouteAccess } from "./beautyRouteAccess";
import { beginGoogleWebAuth } from "../auth/googleWebAuth";
import { isCalendarBrowserHandoff, isEmbeddedCalendarContext } from "../masters002/googleCalendarBrowserHandoff";
import "./beauty-setup.css";

const accessCopy: Record<Language, { loading: string; title: string; message: string; action: string }> = {
  ru: { loading: "Проверяем доступ…", title: "Доступ ограничен", message: "Кабинет Beauty доступен только мастеру-владельцу. Возвращаем вас в сервисы.", action: "Вернуться в сервисы" },
  uk: { loading: "Перевіряємо доступ…", title: "Доступ обмежено", message: "Кабінет Beauty доступний лише майстру-власнику. Повертаємо вас до сервісів.", action: "Повернутися до сервісів" },
  cs: { loading: "Ověřujeme přístup…", title: "Přístup omezen", message: "Beauty workspace je dostupný pouze profesionálnímu vlastníkovi. Vracíme vás do služeb.", action: "Zpět na služby" },
  en: { loading: "Checking access…", title: "Access denied", message: "The Beauty workspace is available only to its professional owner. Returning you to Services.", action: "Back to Services" },
  pl: { loading: "Checking access…", title: "Access denied", message: "The Beauty workspace is available only to its professional owner. Returning you to Services.", action: "Back to Services" },
  sk: { loading: "Ověřujeme přístup…", title: "Přístup omezen", message: "Beauty workspace je dostupný pouze profesionálnímu vlastníkovi. Vracíme vás do služeb.", action: "Zpět na služby" },
};

const calendarHandoffCopy: Record<Language, { title: string; hint: string; signIn: string; error: string }> = {
  ru:{title:"Подключение Google Calendar",hint:"Войдите в GO IRL тем же Google-аккаунтом, который связан с кабинетом мастера в Telegram.",signIn:"Войти в GO IRL через Google",error:"Не удалось начать вход. Повторите."},
  uk:{title:"Підключення Google Calendar",hint:"Увійдіть у GO IRL тим самим Google-акаунтом, пов’язаним з кабінетом у Telegram.",signIn:"Увійти через Google",error:"Не вдалося почати вхід. Спробуйте ще раз."},
  cs:{title:"Připojení Google Calendar",hint:"Přihlaste se do GO IRL účtem Google propojeným s kabinetem v Telegramu.",signIn:"Přihlásit se přes Google",error:"Přihlášení se nepodařilo spustit."},
  en:{title:"Connect Google Calendar",hint:"Sign in to GO IRL using the Google account already linked to your Telegram professional workspace.",signIn:"Sign in to GO IRL with Google",error:"Could not start sign-in. Try again."},
  pl:{title:"Połącz Google Calendar",hint:"Zaloguj się do GO IRL kontem Google powiązanym z panelem w Telegramie.",signIn:"Zaloguj się przez Google",error:"Nie udało się rozpocząć logowania."},
  sk:{title:"Pripojenie Google Calendar",hint:"Prihláste sa do GO IRL účtom Google prepojeným s kabinetom v Telegrame.",signIn:"Prihlásiť sa cez Google",error:"Prihlásenie sa nepodarilo spustiť."},
};

const isWorkspaceRoute = () => window.location.pathname.replace(/\/+$/, "") === "/beauty/workspace";

export function BeautyRouteGuard({ children }: { children: ReactNode }) {
  const language = useAppStore((state) => state.language);
  const [role, setRole] = useState<UserRole | null>(null);
  const text = accessCopy[language];
  const calendarHandoff = isCalendarBrowserHandoff() && !isEmbeddedCalendarContext();
  const [authPending,setAuthPending] = useState(false);
  const [authError,setAuthError] = useState(false);
  const calendarCopy = calendarHandoffCopy[language];
  const signIn = async () => {
    if (authPending || !calendarHandoff) return;
    setAuthPending(true);setAuthError(false);
    try { await beginGoogleWebAuth(window.location.href, "sign-in"); }
    catch { setAuthError(true);setAuthPending(false); }
  };

  useEffect(() => {
    let active = true;
    void initializeTrustedAuth().catch(() => null).then(() => {
      if (!active) return;
      const currentRole = resolveCurrentUserRole();
      useAppStore.setState({ userRole: currentRole });
      setRole(currentRole);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!role || beautyRouteAccess(role) === "allowed" || calendarHandoff) return;
    window.history.replaceState(null, "", "/services");
    const redirect = window.setTimeout(() => window.location.replace("/services"), 1800);
    return () => window.clearTimeout(redirect);
  }, [role, calendarHandoff]);

  if (!role) {
    return <main className="beauty-shell"><div className="beauty-loading" role="status">{text.loading}</div></main>;
  }

  if (beautyRouteAccess(role) === "blocked" && calendarHandoff) {
    return <main className="beauty-shell"><section className="beauty-card"><h1>{calendarCopy.title}</h1><p>{calendarCopy.hint}</p><button className="beauty-home-button" type="button" disabled={authPending} onClick={()=>void signIn()}>{calendarCopy.signIn}</button>{authError&&<p role="alert">{calendarCopy.error}</p>}</section></main>;
  }

  if (beautyRouteAccess(role) === "blocked") {
    return <main className="beauty-shell"><section className="beauty-card" role="alert"><div className="beauty-note"><strong>{text.title}</strong><span>{text.message}</span></div><a className="beauty-home-button" href="/services">{text.action}</a></section></main>;
  }

  return <>{isWorkspaceRoute() ? <BeautyMasterWorkspacePage /> : children}<BeautyPublicSlugEditor /></>;
}
