import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CalendarDays, CircleUserRound, Compass, Film, Home, Landmark, Music, PartyPopper, Sparkles, Trophy } from "lucide-react";
import { AppHeader } from "../components/AppHeader";
import { cities, getCity } from "../config/cities";
import { getTranslation } from "../i18n";
import { navigationCopy } from "../navigationCopy";
import { requestLaunchSurface } from "../launchNavigation";
import { enterCanonicalProfile } from "../profile/profileEntry";
import { useAppStore } from "../store";
import { expandMiniApp, readyMiniApp, showBackButton } from "../telegram";
import type { Language } from "../types";
import { CinemaPostersCatalog } from "./cinema/CinemaPostersCatalog";
import { cinemaSocialMovieTarget } from "./cinema/cinemaSocialLink";
import { loadCityPostersCinema } from "./cinema/cinemaRepository";
import { CityPostersPlanned } from "./CityPostersPlannedView";
import { CityPostersEventCatalog } from "./events/CityPostersEventCatalog";
import { loadCityPostersEventBySlug, loadCityPostersEvents, type CityPostersEventVertical } from "./events/cityPostersEventRepository";

import { closeCityPostersDetail, openCityPostersDetail, readCityPostersView, type CityPostersPrimaryView, type CityPostersCategoryView, type CityPostersCategory } from "./cityPostersNavigation";

type CityPostersCopy = {
  eyebrow: string;
  homeTitle: string;
  homeDescription: string;
  emptyForYou: string;
  emptyCatalog: string;
  emptyPlanned: string;
  cinema: string;
  concerts: string;
  festivals: string;
  sport: string;
  culture: string;
  events: string;
  eventCount: (count: number) => string;
  navHome: string;
  navForYou: string;
  navCatalog: string;
  navPlanned: string;
  navProfile: string;
};

const copy: Record<Language, CityPostersCopy> = {
  ru: {
    eyebrow: "События города", homeTitle: "Афиша", homeDescription: "Кино, концерты, фестивали, спорт и другие события города.",
    emptyForYou: "Персональные рекомендации подключим отдельно.", emptyCatalog: "Каталог событий подключим отдельным этапом.", emptyPlanned: "Запланированные события подключим отдельно.",
    cinema: "Кино", concerts: "Концерты", festivals: "Фестивали", sport: "Спорт", culture: "Культура", events: "События", eventCount: (count) => `${count} событий`,
    navHome: "Главная", navForYou: "Для вас", navCatalog: "Каталог", navPlanned: "Запланировано", navProfile: "Профиль",
  },
  uk: {
    eyebrow: "Події міста", homeTitle: "Афіша", homeDescription: "Кіно, концерти, фестивалі, спорт та інші події міста.",
    emptyForYou: "Персональні рекомендації підключимо окремо.", emptyCatalog: "Каталог подій підключимо окремим етапом.", emptyPlanned: "Заплановані події підключимо окремо.",
    cinema: "Кіно", concerts: "Концерти", festivals: "Фестивалі", sport: "Спорт", culture: "Культура", events: "Події", eventCount: (count) => `${count} подій`,
    navHome: "Головна", navForYou: "Для вас", navCatalog: "Каталог", navPlanned: "Заплановано", navProfile: "Профіль",
  },
  cs: {
    eyebrow: "Městské akce", homeTitle: "Program města", homeDescription: "Kino, koncerty, festivaly, sport a další městské akce.",
    emptyForYou: "Osobní doporučení připojíme samostatně.", emptyCatalog: "Katalog akcí připojíme v samostatné etapě.", emptyPlanned: "Naplánované akce připojíme samostatně.",
    cinema: "Kino", concerts: "Koncerty", festivals: "Festivaly", sport: "Sport", culture: "Kultura", events: "Události", eventCount: (count) => `${count} událostí`,
    navHome: "Domů", navForYou: "Pro vás", navCatalog: "Katalog", navPlanned: "Naplánováno", navProfile: "Profil",
  },
  en: {
    eyebrow: "City events", homeTitle: "City Posters", homeDescription: "Cinema, concerts, festivals, sport and other city events.",
    emptyForYou: "Personal recommendations will be connected separately.", emptyCatalog: "The event catalog will be connected in a separate stage.", emptyPlanned: "Planned events will be connected separately.",
    cinema: "Cinema", concerts: "Concerts", festivals: "Festivals", sport: "Sport", culture: "Culture", events: "Events", eventCount: (count) => `${count} events`,
    navHome: "Home", navForYou: "For you", navCatalog: "Catalog", navPlanned: "Planned", navProfile: "Profile",
  },
  pl: {
    eyebrow: "Wydarzenia w mieście", homeTitle: "Program miasta", homeDescription: "Kino, koncerty, festiwale, sport i inne wydarzenia w mieście.",
    emptyForYou: "Rekomendacje osobiste podłączymy osobno.", emptyCatalog: "Katalog wydarzeń podłączymy w osobnym etapie.", emptyPlanned: "Zaplanowane wydarzenia podłączymy osobno.",
    cinema: "Kino", concerts: "Koncerty", festivals: "Festiwale", sport: "Sport", culture: "Kultura", events: "Wydarzenia", eventCount: (count) => `${count} wydarzeń`,
    navHome: "Główna", navForYou: "Dla Ciebie", navCatalog: "Katalog", navPlanned: "Zaplanowane", navProfile: "Profil",
  },
  sk: {
    eyebrow: "Podujatia v meste", homeTitle: "Program mesta", homeDescription: "Kino, koncerty, festivaly, šport a ďalšie mestské podujatia.",
    emptyForYou: "Osobné odporúčania pripojíme samostatne.", emptyCatalog: "Katalóg podujatí pripojíme v samostatnej etape.", emptyPlanned: "Naplánované podujatia pripojíme samostatne.",
    cinema: "Kino", concerts: "Koncerty", festivals: "Festivaly", sport: "Šport", culture: "Kultúra", events: "Podujatia", eventCount: (count) => `${count} podujatí`,
    navHome: "Domov", navForYou: "Pre vás", navCatalog: "Katalóg", navPlanned: "Naplánované", navProfile: "Profil",
  },
};

const homeCategories: CityPostersCategory[] = ["cinema", "concerts", "festivals", "sport", "culture", "events"];

const categoryForVertical = (vertical: CityPostersEventVertical): CityPostersCategory => {
  if (["theatre", "comedy", "exhibitions"].includes(vertical)) return "culture";
  if (["family", "education", "nightlife", "city_special", "other"].includes(vertical)) return "events";
  return vertical as CityPostersCategory;
};

export function CityPostersPage() {
  const language = useAppStore((state) => state.language);
  const selectedCityId = useAppStore((state) => state.selectedCityId);
  const setLanguage = useAppStore((state) => state.setLanguage);
  const setSelectedCity = useAppStore((state) => state.setSelectedCity);
  const [primaryView, setPrimaryView] = useState<CityPostersPrimaryView>(() => readCityPostersView(window.history.state).primaryView);
  const [selectedCategory, setSelectedCategory] = useState<CityPostersCategory | null>(() => readCityPostersView(window.history.state).selectedCategory);
  const [categoryView, setCategoryView] = useState<CityPostersCategoryView>(() => readCityPostersView(window.history.state).categoryView);
  const [categoryCounts, setCategoryCounts] = useState<Partial<Record<CityPostersCategory, number>>>({});
  const [focusedEventSlug, setFocusedEventSlug] = useState(() => new URLSearchParams(window.location.search).get("event")?.trim() || null);
  const [detailEventSlug, setDetailEventSlug] = useState(() => new URLSearchParams(window.location.search).get("detail")?.trim() || null);
  const [focusedMovie, setFocusedMovie] = useState(() => cinemaSocialMovieTarget(window.location.search, cities.map((city) => city.id)));
  const clearFocusedMovie = () => { setFocusedMovie(null); window.history.replaceState(null, "", "/city-posters"); };
  const t = copy[language];
  const cityName = getCity(selectedCityId).name[language];

  useEffect(() => {
    readyMiniApp();
    expandMiniApp();
  }, []);

  const openEventDetail = (slug: string) => {
    openCityPostersDetail(window.history, window.location.href, slug, { primaryView, selectedCategory, categoryView });
    setFocusedEventSlug(null);
    setDetailEventSlug(slug);
  };

  const resolveDetailCategory = useCallback((vertical: CityPostersEventVertical) => {
    setSelectedCategory((current) => current ?? categoryForVertical(vertical));
  }, []);

  const handleBack = useCallback(() => {
    if (detailEventSlug) {
      if (closeCityPostersDetail(window.history, window.location.href, { primaryView, selectedCategory, categoryView }) === "replaced") setDetailEventSlug(null);
      return;
    }
    if (focusedMovie) {
      setFocusedMovie(null);
      window.history.replaceState(null, "", "/city-posters");
      setSelectedCategory("cinema");
      return;
    }
    if (selectedCategory) {
      setSelectedCategory(null);
      setFocusedEventSlug(null);
      return;
    }
    if (primaryView !== "home") {
      setPrimaryView("home");
      return;
    }
    requestLaunchSurface();
    window.location.assign("/");
  }, [categoryView, detailEventSlug, focusedMovie, primaryView, selectedCategory]);

  useEffect(() => showBackButton(handleBack), [handleBack]);

  // Preserve the city subcategory/tab across a full-document Home/Back round trip.
  useEffect(() => {
    if (detailEventSlug || focusedMovie) return;
    window.history.replaceState({
      ...window.history.state,
      goIrlCityPosters: { primaryView, selectedCategory, categoryView },
      goIrlCityPostersDetailFromList: false,
    }, "", window.location.href);
  }, [categoryView, detailEventSlug, focusedMovie, primaryView, selectedCategory]);


  useEffect(() => {
    const syncHistory = () => {
      const params = new URLSearchParams(window.location.search);
      const view = readCityPostersView(window.history.state);
      setPrimaryView(view.primaryView);
      setSelectedCategory(view.selectedCategory);
      setCategoryView(view.categoryView);
      setDetailEventSlug(params.get("detail")?.trim() || null);
      setFocusedEventSlug(params.get("event")?.trim() || null);
      setFocusedMovie(cinemaSocialMovieTarget(window.location.search, cities.map((city) => city.id)));
    };
    window.addEventListener("popstate", syncHistory);
    return () => window.removeEventListener("popstate", syncHistory);
  }, []);

  useEffect(() => { if (focusedMovie) setSelectedCity(focusedMovie.cityId); }, [focusedMovie, setSelectedCity]);

  useEffect(() => {
    if (!focusedEventSlug) return;
    let cancelled = false;
    void loadCityPostersEventBySlug(focusedEventSlug, language).then((row) => {
      if (cancelled || !row) return;
      if (row.city_id) setSelectedCity(row.city_id);
      setSelectedCategory(categoryForVertical(row.vertical));
      setCategoryView("for-you");
      window.requestAnimationFrame(() => {
        document.querySelector(`[data-city-posters-slug="${CSS.escape(focusedEventSlug)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
    return () => { cancelled = true; };
  }, [focusedEventSlug, language, setSelectedCity]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all(homeCategories.map(async (category) => {
      try {
        if (category === "cinema") {
          const screenings = await loadCityPostersCinema(selectedCityId, language);
          const now = Date.now();
          const movieIds = new Set(screenings.filter((row) => {
            const start = new Date(row.starts_at).getTime();
            const end = row.ends_at ? new Date(row.ends_at).getTime() : Number.NaN;
            return (Number.isFinite(end) && end >= now)
              || (Number.isFinite(start) && start >= now - 30 * 60_000);
          }).map((row) => row.movie_id));
          return [category, movieIds.size] as const;
        }
        const rows = await loadCityPostersEvents({ cityId: selectedCityId, category, language, timeFilter: "upcoming", query: "" });
        return [category, rows.length] as const;
      } catch {
        return [category, 0] as const;
      }
    })).then((entries) => {
      if (!cancelled) setCategoryCounts(Object.fromEntries(entries) as Record<CityPostersCategory, number>);
    });
    return () => { cancelled = true; };
  }, [selectedCityId, language]);

  const cinemaCountLabel = (count: number) => {
    const last = count % 10, lastTwo = count % 100;
    if (language === "ru") return `${count} ${last === 1 && lastTwo !== 11 ? "фильм" : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "фильма" : "фильмов"}`;
    if (language === "uk") return `${count} ${last === 1 && lastTwo !== 11 ? "фільм" : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "фільми" : "фільмів"}`;
    if (language === "cs") return `${count} ${count === 1 ? "film" : count >= 2 && count <= 4 ? "filmy" : "filmů"}`;
    if (language === "pl") return `${count} ${count === 1 ? "film" : last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? "filmy" : "filmów"}`;
    if (language === "sk") return `${count} ${count === 1 ? "film" : count >= 2 && count <= 4 ? "filmy" : "filmov"}`;
    return `${count} ${count === 1 ? "movie" : "movies"}`;
  };

  const categoryLabel: Record<CityPostersCategory, string> = {
    cinema: t.cinema,
    concerts: t.concerts,
    festivals: t.festivals,
    sport: t.sport,
    culture: t.culture,
    events: t.events,
  };

  const categoryIcon: Record<CityPostersCategory, React.ReactNode> = {
    cinema: <Film />,
    concerts: <Music />,
    festivals: <PartyPopper />,
    sport: <Trophy />,
    culture: <Landmark />,
    events: <CalendarDays />,
  };

  const openCategory = (category: CityPostersCategory, view: CityPostersCategoryView = "catalog") => {
    setCategoryView(view);
    setSelectedCategory(category);
  };

  const openProfile = () => {
    const currentView = useAppStore.getState().view;
    enterCanonicalProfile({
      currentView,
      setView: (nextView) => useAppStore.getState().setView(nextView),
      history: window.history,
      schedule: (callback) => window.requestAnimationFrame(() => callback()),
    });
  };

  const renderCategoryCards = () => (
    <div className="category-grid module-grid services-category-grid city-posters-category-grid">
      {homeCategories.map((item) => (
        <button
          className="category-button city-posters-category-card"
          data-category={item}
          key={item}
          onClick={() => openCategory(item, item === "cinema" ? "for-you" : "catalog")}
          type="button"
        >
          <strong>{categoryLabel[item]}</strong>
          <small>{item === "cinema" ? cinemaCountLabel(categoryCounts[item] ?? 0) : t.eventCount(categoryCounts[item] ?? 0)}</small>
        </button>
      ))}
    </div>
  );

  const placeholder = (icon: React.ReactNode, text: string) => (
    <div className="empty-state city-posters-empty-state">{icon}<p>{text}</p></div>
  );

  const renderCategory = (category: CityPostersCategory) => {
    const label = categoryLabel[category];
    const body = category === "cinema"
      ? <CinemaPostersCatalog cityId={selectedCityId} language={language} variant={categoryView} />
      : categoryView === "for-you"
        ? category === "sport" || category === "festivals" || category === "concerts" || category === "culture" || category === "events"
          ? <CityPostersEventCatalog cityId={selectedCityId} category={category} language={language} timeFilter="upcoming" variant="for-you" focusedSlug={focusedEventSlug} onOpenDetail={openEventDetail} />
          : placeholder(<Sparkles />, t.emptyForYou)
        : categoryView === "planned"
          ? placeholder(<CalendarDays />, t.emptyPlanned)
          : <CityPostersEventCatalog cityId={selectedCityId} category={category} language={language} timeFilter="upcoming" variant="catalog" onOpenDetail={openEventDetail} />;

    return (
      <section className="page-section city-posters-page">
        <div className="page-title"><span className="city-posters-title-icon">{categoryIcon[category]}</span><div><h1>{label}</h1><p>{cityName} · {t.homeTitle}</p></div></div>
        {body}
      </section>
    );
  };

  const renderPrimaryView = () => {
    if (primaryView === "for-you") {
      return <section className="page-section city-posters-page"><div className="page-title"><Sparkles /><div><h1>{t.navForYou}</h1><p>{cityName} · {t.homeTitle}</p></div></div>{placeholder(<Sparkles />, t.emptyForYou)}</section>;
    }
    if (primaryView === "catalog") {
      return <section className="page-section city-posters-page"><div className="page-title"><Compass /><div><h1>{t.navCatalog}</h1><p>{cityName} · {t.homeTitle}</p></div></div>{renderCategoryCards()}</section>;
    }
    if (primaryView === "planned") {
      return <section className="page-section city-posters-page"><div className="page-title"><CalendarDays /><div><h1>{t.navPlanned}</h1><p>{cityName} · {t.homeTitle}</p></div></div>{<CityPostersPlanned cityId={selectedCityId} language={language} />}</section>;
    }
    return (
      <section className="page-section city-posters-page city-posters-home">
        <div className="city-posters-kicker">{t.eyebrow}</div>
        <div className="page-title"><Home /><div><h1>{t.homeTitle}</h1><p>{cityName} · {t.homeDescription}</p></div></div>
        {renderCategoryCards()}
      </section>
    );
  };

  const navItems: Array<{ id: CityPostersPrimaryView | "profile"; label: string; icon: React.ReactNode }> = [
    { id: "home", label: t.navHome, icon: <Home /> },
    { id: "for-you", label: t.navForYou, icon: <Sparkles /> },
    { id: "catalog", label: t.navCatalog, icon: <Compass /> },
    { id: "planned", label: t.navPlanned, icon: <CalendarDays /> },
    { id: "profile", label: t.navProfile, icon: <CircleUserRound /> },
  ];

  const navItemActive = (id: CityPostersPrimaryView | "profile") => {
    if (id === "profile") return false;
    if (!selectedCategory) return primaryView === id;
    if (id === "home") return false;
    return categoryView === id;
  };

  const navigateFromBottomNav = (id: CityPostersPrimaryView | "profile") => {
    if (focusedMovie) clearFocusedMovie();
    if (id === "profile") {
      setSelectedCategory(null);
      openProfile();
      return;
    }
    if (id === "home") {
      setSelectedCategory(null);
      setPrimaryView("home");
      return;
    }
    if (selectedCategory && (id === "for-you" || id === "catalog" || id === "planned")) {
      setCategoryView(id);
      return;
    }
    setSelectedCategory(null);
    setPrimaryView(id);
  };

  const focusedEvent = detailEventSlug
    ? <section className="page-section city-posters-page"><CityPostersEventCatalog cityId={selectedCityId} language={language} eventSlug={detailEventSlug} onResolvedCity={setSelectedCity} onResolvedCategory={resolveDetailCategory} onCloseDetail={handleBack} /></section>
    : null;

  return (
    <div className="app city-posters-app">
      <AppHeader
        language={language}
        selectedCityId={selectedCityId}
        translation={getTranslation(language)}
        variant="internal"
        leadingControl={(
          <button
            className="header-icon-button city-posters-header-back"
            onClick={handleBack}
            type="button"
            aria-label={navigationCopy[language].back}
            title={navigationCopy[language].back}
          >
            <ArrowLeft />
          </button>
        )}
        onBrandClick={() => { requestLaunchSurface(); window.location.assign("/"); }}
        onCityChange={(cityId) => {
          setFocusedMovie(null);
          setFocusedEventSlug(null);
          setDetailEventSlug(null);
          window.history.replaceState(null, "", "/city-posters");
          setSelectedCity(cityId);
        }}
        onLanguageChange={setLanguage}
      />
      <main className="main-content city-posters-content">
        {focusedMovie ? <section className="page-section city-posters-page"><CinemaPostersCatalog cityId={focusedMovie.cityId} language={language} variant="catalog" focusedMovieId={focusedMovie.movieId} /></section> : focusedEvent || (selectedCategory ? renderCategory(selectedCategory) : renderPrimaryView())}
      </main>
      <nav className="bottom-nav" aria-label={`${t.homeTitle} navigation`}>
        {navItems.map((item) => (
          <button className={navItemActive(item.id) ? "active" : ""} key={item.id} onClick={() => navigateFromBottomNav(item.id)} type="button">
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
