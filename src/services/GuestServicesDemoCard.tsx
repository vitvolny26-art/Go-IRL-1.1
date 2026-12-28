import { useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { beginGoogleWebAuth } from "../auth/googleWebAuth";
import type { Language } from "../types";
import { hairdresserArtwork } from "./serviceArtwork";
import { serviceGuestCopy } from "./servicesGuestPreview";
import { ServiceCardFace } from "./ServiceActivityCard";
import { localeByLanguage } from "../i18n";
import "./guest-services-demo-card.css";

const telegramBot = String(import.meta.env.VITE_GO_IRL_BOT_USERNAME || "GOirl_bot").replace(/^@/, "");
const telegramApp = String(import.meta.env.VITE_GO_IRL_APP_NAME || "").replace(/^\/+|\/+$/g, "");

/** Presentation-only example: no profile, booking, or directory ID exists. */
const samplePresentation = {
  ru: { city: "Ваш город", detail: "Центр", description: "Стрижка, мытьё и укладка. Здесь будут доступны услуги, цены, свободные окна и информация о мастере." },
  uk: { city: "Ваше місто", detail: "Центр", description: "Стрижка, миття та укладання. Тут будуть доступні послуги, ціни, вільні години та інформація про майстра." },
  cs: { city: "Vaše město", detail: "Centrum", description: "Střih, mytí a styling. Zde najdete služby, ceny, volné termíny a informace o specialistovi." },
  en: { city: "Your city", detail: "Centre", description: "Haircut, wash and styling. Discover services, prices, available times and professional details here." },
  pl: { city: "Twoje miasto", detail: "Centrum", description: "Strzyżenie, mycie i stylizacja. Tutaj znajdziesz usługi, ceny, wolne terminy i informacje o specjaliście." },
  sk: { city: "Vaše mesto", detail: "Centrum", description: "Strih, umytie a styling. Tu nájdete služby, ceny, voľné termíny a informácie o odborníkovi." },
} satisfies Record<Language, Record<string, string>>;

export function GuestServicesDemoCard({ language, artworkVariant }: { language: Language; artworkVariant: "sheet" | "card" }) {
  const t = serviceGuestCopy[language];
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const signIn = async () => {
    if (pending) return;
    setPending(true);
    setError(false);
    try { await beginGoogleWebAuth(window.location.href); }
    catch { setPending(false); setError(true); }
  };
  const example = samplePresentation[language];
  const dateLabel = new Intl.DateTimeFormat(localeByLanguage[language], { day: "2-digit", month: "short" }).format(new Date(2027, 0, 15, 12));
  return <div className="guest-services-demo-layout" data-guest-service-example="true" data-example-variant={artworkVariant}>
    <div className="guest-services-demo-face">
      <ServiceCardFace displayName="Demo Master" serviceName={t.service} avatar="DM"
        artwork={hairdresserArtwork} artworkVariant={artworkVariant} dateLabel={dateLabel}
        priceLabel={t.price} city={example.city} locationDetail={example.detail}
        durationMinutes={45} slotSummary="5/5" language={language} exampleBadge={t.badge} />
    </div>
    <aside className="guest-services-demo-content" aria-label={t.title}>
      <strong className="guest-services-demo-title">{t.title}</strong>
      <small>{t.sample}</small>
      <p className="guest-services-demo-description">{example.description}</p>
      <div className="guest-services-demo-lock"><LockKeyhole aria-hidden="true" /><p>{t.prompt}</p></div>
      <div className="guest-services-demo-actions">
        <button type="button" disabled={pending} onClick={() => void signIn()}>{t.google}<ArrowRight size={17} /></button>
        <a href={`https://t.me/${telegramBot}${telegramApp ? `/${telegramApp}` : ""}`}>{t.telegram}<ArrowRight size={17} /></a>
      </div>
      {error && <small role="alert">{t.error}</small>}
    </aside>
  </div>;
}
