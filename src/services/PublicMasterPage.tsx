import { useEffect, useState } from "react";
import type { Language } from "../types";
import { ServiceActivityCard } from "./ServiceActivityCard";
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

  const [master, ...serviceOptions] = rows;
  return <section className="page-section services-client-view" data-public-master={route.slug}
    style={{ width: "100%", maxWidth: 640, margin: "0 auto" }}>
    <a href="/masters">{text[3]}</a>
    {status !== "ready" || !master ? <h1 role="status">{text[status === "loading" ? 0 : status === "error" ? 2 : 1]}</h1> : <>
      <header className="page-title"><div><h1>{master.displayName}</h1><p>{master.publicLocation}</p></div></header>
      {master.description && <p>{master.description}</p>}
      <ServiceActivityCard key={master.profileId + currentLanguage}
        professional={master} serviceOptions={serviceOptions} language={currentLanguage} artworkVariant="sheet" serverOnly />
      <section><h2>{text[4]}</h2><ul>{rows.map((service) => <li key={service.serviceId}>
        {service.serviceName} — {service.durationMinutes} min — {service.priceCzk} {service.currency}
      </li>)}</ul></section>
    </>}
  </section>;
}
