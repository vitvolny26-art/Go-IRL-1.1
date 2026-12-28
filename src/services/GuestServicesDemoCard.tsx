import { useState } from "react";
import { ArrowRight, Clock3, LockKeyhole, Scissors } from "lucide-react";
import { beginGoogleWebAuth } from "../auth/googleWebAuth";
import type { Language } from "../types";
import { hairdresserArtwork } from "./serviceArtwork";
import { serviceGuestCopy } from "./servicesGuestPreview";
import "./guest-services-demo-card.css";

const telegramBot = String(import.meta.env.VITE_GO_IRL_BOT_USERNAME || "GOirl_bot").replace(/^@/, "");
const telegramApp = String(import.meta.env.VITE_GO_IRL_APP_NAME || "").replace(/^\/+|\/+$/g, "");

/** Presentation-only example: no profile, booking, or directory ID exists. */
export function GuestServicesDemoCard({ language }: { language: Language }) {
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
  return <article className="guest-services-demo-card" data-guest-service-example="true" aria-label={t.title}>
    <div className="guest-services-demo-art">
      <img src={hairdresserArtwork.sheet} alt="" aria-hidden="true" />
      <span className="guest-services-demo-badge">{t.badge}</span>
      <div className="guest-services-demo-heading"><Scissors aria-hidden="true" /><strong>{t.title}</strong><span>{t.service}</span></div>
    </div>
    <div className="guest-services-demo-content">
      <div className="guest-services-demo-facts"><span><Clock3 size={18} /> {t.duration}</span><strong>{t.price}</strong><small>{t.sample}</small></div>
      <div className="guest-services-demo-lock"><LockKeyhole aria-hidden="true" /><p>{t.prompt}</p></div>
      <div className="guest-services-demo-actions">
        <button type="button" disabled={pending} onClick={() => void signIn()}>{t.google}<ArrowRight size={17} /></button>
        <a href={`https://t.me/${telegramBot}${telegramApp ? `/${telegramApp}` : ""}`}>{t.telegram}<ArrowRight size={17} /></a>
      </div>
      {error && <small role="alert">{t.error}</small>}
    </div>
  </article>;
}
