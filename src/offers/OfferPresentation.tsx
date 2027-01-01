import { useState, type MouseEvent } from "react";
import { CalendarPlus, ChevronRight } from "lucide-react";
import { getCity } from "../config/cities";
import { CardShareAction } from "../components/CardShareAction";
import { planCityPostersEventBySlug } from "../city-posters/cityPostersPlanned";
import { sharePreparedTelegramCityPostersEvent } from "../telegramPreparedShare";
import { getTelegramWebApp, notifyTelegram } from "../telegram";
import type { Language } from "../types";
import { closeOfferDetail, openOfferDetail } from "./offerNavigation";
import { buildOfferDetailsHref, formatOfferDates, formatOfferPrice, safeOfferSource } from "./offerDisplay";

export type PublicOffer = {
  eventId: string;
  cityId: string;
  canonicalSlug: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  coverUrl: string;
  portraitUrl?: string | null;
  officialUrl: string;
  priceFrom: number | null;
  priceTo: number | null;
  currency: string | null;
  free: boolean;
};

const copy: Record<Language, { details: string; share: string; back: string; source: string; plan: string }> = {
  ru: { details: "Подробнее", share: "Поделиться", back: "Все акции", source: "Оригинал акции", plan: "Хочу пойти" },
  uk: { details: "Детальніше", share: "Поділитися", back: "Усі акції", source: "Оригінал акції", plan: "Хочу піти" },
  cs: { details: "Více", share: "Sdílet", back: "Všechny nabídky", source: "Původní nabídka", plan: "Chci jít" },
  en: { details: "Details", share: "Share", back: "All offers", source: "Original offer", plan: "Want to go" },
  pl: { details: "Szczegóły", share: "Udostępnij", back: "Wszystkie promocje", source: "Oryginalna oferta", plan: "Chcę iść" },
  sk: { details: "Viac", share: "Zdieľať", back: "Všetky ponuky", source: "Pôvodná ponuka", plan: "Chcem ísť" },
};

const plan = (offer: PublicOffer) =>
  void planCityPostersEventBySlug(offer.cityId, offer.canonicalSlug)
    .then(() => notifyTelegram("success")).catch(() => notifyTelegram("error"));

export function OfferPreviewCard({ offer, language }: { offer: PublicOffer; language: Language }) {
  const t = copy[language];
  const href = buildOfferDetailsHref(offer);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || window.location.pathname.replace(/\/+$/, "") !== "/offers") return;
    event.preventDefault();
    openOfferDetail(window.history, href);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  return (
    <article className="offer-promo-card offer-promo-card--catalog" data-offer-id={offer.canonicalSlug}>
      <a className="offer-promo-media" href={href} onClick={open} aria-label={t.details + ": " + offer.title}>
        {offer.coverUrl && <img src={offer.coverUrl} alt="" loading="lazy" decoding="async" />}
        <span className="offer-promo-preview-title">{offer.title}</span>
        <span className="offer-promo-details-cta">{t.details}<ChevronRight size={20} aria-hidden="true" /></span>
      </a>
      <div className="offer-promo-share-action">
        <CardShareAction title={offer.title} date={formatOfferDates(offer, language)} address={getCity(offer.cityId).name[language]}
          url={typeof window === "undefined" ? href : new URL(href, window.location.origin).href}
          label={t.share} onTelegramShare={() => sharePreparedTelegramCityPostersEvent(offer.canonicalSlug, language)} />
      </div>
    </article>
  );
}

export function OfferDetails({ offer, language }: { offer: PublicOffer; language: Language }) {
  const t = copy[language];
  const [failedPortrait, setFailedPortrait] = useState<string>();
  const portrait = offer.portraitUrl && offer.portraitUrl !== failedPortrait;
  const image = portrait ? offer.portraitUrl : offer.coverUrl;
  const date = formatOfferDates(offer, language);
  const price = formatOfferPrice(offer, language);
  const source = safeOfferSource(offer.officialUrl);
  return (
    <article className="offer-detail-page" data-offer-detail={offer.canonicalSlug}>
      <div className="offer-detail-header">
        <a className="offer-detail-back" href={"/offers?" + new URLSearchParams({ city: offer.cityId })} onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          const result = closeOfferDetail(window.history, window.location.href);
          if (!result) return;
          event.preventDefault();
          if (result === "replaced") window.dispatchEvent(new PopStateEvent("popstate"));
        }}>‹ {t.back}</a>
        {source && <a className="offer-promo-cta" href={source} target="_blank" rel="noopener noreferrer" onClick={event => {
            const webApp = getTelegramWebApp();
            if (!webApp?.openLink) return;
            event.preventDefault();
            webApp.openLink(source, { try_instant_view: false });
        }}><span>{t.source}</span><ChevronRight /></a>}
          <div className="offer-detail-share">
          <CardShareAction title={offer.title} date={date} address={getCity(offer.cityId).name[language]}
            url={typeof window === "undefined" ? buildOfferDetailsHref(offer) : new URL(buildOfferDetailsHref(offer), window.location.origin).href}
            label={t.share} onTelegramShare={() => sharePreparedTelegramCityPostersEvent(offer.canonicalSlug, language)} />
          </div>
      </div>
      {image && <div className={portrait ? "offer-detail-media" : "offer-detail-media offer-detail-media--landscape"}>
        {!portrait && <img className="offer-detail-media-blur" src={image} alt="" aria-hidden="true" />}
        <img src={image} alt="" onError={() => { if (portrait) setFailedPortrait(image); }} />
      </div>}
      <div className="offer-detail-content">
        <h1>{offer.title}</h1>
        <div className="offer-promo-meta">
          <span>{getCity(offer.cityId).name[language]}</span>{date && <span>{date}</span>}{price && <span>{price}</span>}
        </div>
        <p className="offer-detail-description">{offer.description}</p>
        <div className="offer-promo-actions">
          <button type="button" className="offer-promo-plan" onClick={() => plan(offer)}><CalendarPlus /><span>{t.plan}</span></button>
        </div>
      </div>
    </article>
  );
}
