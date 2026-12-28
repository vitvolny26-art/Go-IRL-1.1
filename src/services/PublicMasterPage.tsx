import { useEffect, useRef, useState } from "react";
import type { Language } from "../types";
import { ServiceActivityCard } from "./ServiceActivityCard";
import { BeautyProfessionalProfileContent } from "../beauty/BeautyProfessionalProfilePortal";
import { buildBeautyProfessionalProfileSummary } from "../beauty/beautyProfessionalProfileModel";
import { loadPublicMaster, type ServicesProfessional } from "./servicesProfessionalDirectory";
import { type PublicMasterRoute } from "./masterPublicRoute";
import "./services-client.css";

const labels = {
  ru: ["Загрузка профиля…", "Мастер не найден", "Не удалось загрузить профиль", "Все мастера", "Услуги"],
  uk: ["Завантаження профілю…", "Майстра не знайдено", "Не вдалося завантажити профіль", "Усі майстри", "Послуги"],
  cs: ["Načítání profilu…", "Profesionál nenalezen", "Profil nelze načíst", "Všichni profesionálové", "Služby"],
  en: ["Loading profile…", "Professional not found", "Could not load profile", "All professionals", "Services"],
  pl: ["Ładowanie profilu…", "Nie znaleziono specjalisty", "Nie można wczytać profilu", "Wszyscy specjaliści", "Usługi"],
  sk: ["Načítanie profilu…", "Profesionál nenájdený", "Profil sa nepodarilo načítať", "Všetci profesionáli", "Služby"],
} satisfies Record<Language, string[]>;

export function PublicMasterPage({ route, language }: { route: PublicMasterRoute; language: Language }) {
  const currentLanguage = route.language || language;
  const text = labels[currentLanguage];
  const [rows, setRows] = useState<ServicesProfessional[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  useEffect(() => {
    let active = true;
    void loadPublicMaster(route.slug, route.profession, currentLanguage).then((result) => {
      if (!active) return;
      setRows(result);
      setStatus(result.length ? "ready" : "missing");
    }).catch(() => {
      if (active) setStatus("error");
    });
    return () => { active = false; };
  }, [route.slug, route.profession, currentLanguage]);

  const summary = buildBeautyProfessionalProfileSummary(rows, rows[0]?.slug || route.slug);
  const bookingControls = useRef<HTMLDivElement>(null);
  const profileShell = useRef<HTMLElement>(null);
  const [selectedImage, setSelectedImage] = useState<{ url: string; alt: string } | null>(null);

  useEffect(() => {
    if (!selectedImage) return;
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setSelectedImage(null); };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [selectedImage]);

  const triggerCardAction = (selector: string) => {
    // Existing booking controller handles auth, exact IDs and real server-only slots.
    bookingControls.current?.querySelector<HTMLButtonElement>(selector)?.click();
  };
  const openPriceList = () => profileShell.current?.querySelector(".beauty-pro-profile-price-list")
    ?.scrollIntoView({ behavior: "smooth", block: "start" });

  if (status !== "ready" || !summary) return <section className="page-section services-client-view" data-public-master={route.slug}>
    <a href="/masters">{text[3]}</a>
    <h1 role="status">{text[status === "loading" ? 0 : status === "error" ? 2 : 1]}</h1>
  </section>;

  return <section data-public-master={route.slug} ref={profileShell}>
    <BeautyProfessionalProfileContent summary={summary} language={currentLanguage}
      standalone onClose={() => window.location.assign("/masters")} triggerCardAction={triggerCardAction}
      onPriceListClick={openPriceList} selectedImage={selectedImage} setSelectedImage={setSelectedImage} />
    <div ref={bookingControls} hidden>
      <ServiceActivityCard key={summary.professional.profileId + currentLanguage}
        professional={summary.professional} serviceOptions={summary.services} language={currentLanguage}
        artworkVariant="card" serverOnly />
    </div>
  </section>;
}
