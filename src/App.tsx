import { uniqueEventsById } from "./uniqueEventsById";
import { eventCardMembership, shouldOpenEventCard } from "./eventCardInteraction";
import "./event-card-membership.css";
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type TouchEvent as ReactTouchEvent } from "react";
import {
  ArrowLeft,
  BellDot,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronRight,
  CircleUserRound,
  Clock3,
  Compass,
  Dices,
  Bug,
  Camera,
  Home,
  MapPin,
  Ellipsis,
  Pencil,
  Copy,
  RotateCw,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  UserRoundCheck,
  UsersRound,
  X,
  Zap,
} from "lucide-react";
import { activityOptions, categories, closedBetaActivityOptions, closedBetaCategories } from "./data";
import { clientNavigationLabels, domainActionLabels, homeCategoriesForPath } from "./domainHomeCategories";
import { AppHeader } from "./components/AppHeader";
import { buildGoogleCalendarUrl } from "./calendar/googleCalendar";
import { openBugReport } from "./bugReport";
import { getCurrentAuthIdentity, canSignOutFromGoIrlWeb, signOutGoIrlOnThisSite, getCurrentRoleInvitationResult, getCurrentStartParam, initializeTrustedAuth } from "./authSession";
import { cities, getCity } from "./config/cities";
import { getStoredUiLanguage, getTranslation, localeByLanguage, uiLanguageChangedEvent, type UiLanguage } from "./i18n";
import { requestLaunchSurface } from "./launchNavigation";
import { formatEventTime } from "./eventTime";
import {
  applyDiscoverFilters,
  matchesActivityInterest,
  searchActivities,
  simpleRecommendationEngine,
  type DiscoverFilter,
} from "./recommendations";
import { useAppStore } from "./store";
import { getUserKey, supabase } from "./supabase";
import { planCityPostersEventBySlug } from "./city-posters/cityPostersPlanned";
import { isCityPostersPromotionActive } from "./city-posters/cityPostersPromotionLifecycle";
import { loadCityPostersEventBySlug, type CityPostersEventRow } from "./city-posters/events/cityPostersEventRepository";
import { closeMiniApp, expandMiniApp, getTelegramWebApp, impactTelegram, notifyTelegram, readyMiniApp, showBackButton } from "./telegram";
import type { Activity, AppView, Category, Language, NewActivity, SportEnvironment, SportFormat, SportLevel, SportMetadata } from "./types";
import {
  MAX_EVENT_ADDRESS_LENGTH,
  MAX_EVENT_CAPACITY,
  MAX_EVENT_DESCRIPTION_LENGTH,
  MAX_EVENT_NOTE_LENGTH,
  MAX_EVENT_PRICE,
  MIN_EVENT_CAPACITY,
  validateEventCapacity,
  validateEventDate,
  validateEventPrice,
  validateMaxLength,
  validateOptionalUrl,
  validateRequiredText,
} from "./validation";
import { ActivityChatPanel } from "./components/ActivityChatPanel";
import { ensureActivityChat, loadActivityChat } from "./activityChatFeature";
import { EventCardMetaItem, EventDetailsAction, OrganizerAvatarAction, OrganizerDetailAction } from "./components/EventCardPrimitives";
import { getOrganizerRoleRequestState } from "./coachFeature";
import { CardShareAction } from "./components/CardShareAction";
import { CardReminderAction } from "./components/CardReminderAction";
import { EventCardArtwork } from "./components/EventCardArtwork";
import { ActivityIcon } from "./components/ActivityIcon";
import { stripLeadingEmoji } from "./cardText";
import { buildEventLocationUrl, loadSavedEventLocations, rememberEventLocation } from "./eventLocations";
import { resolveActivityMapNavigation } from "./activityMapNavigation";
import { requestMapProvider } from "./mapProviderPicker";
import { readUserPreferences } from "./userPreferences";
import { openAvatarCropper } from "./avatarCropper";
import { activityIconFor } from "./activityIcon";
import { buildQuickRepeatInput, type ActivityCopySeed } from "./activityCopySeed";
import { buildOrganizerEventHistory } from "./profile/myGoIrlProjection";
import {
  MAX_WEEKLY_SERIES_OCCURRENCES,
  createActivitySeriesIdempotencyKey,
  resolveWeeklySeriesDates,
} from "./activitySeries";
import type { ActivitySeriesMutationScope } from "./activitySeriesMutation";
import {
  buildBrowserActivityInviteUrl,
  buildTelegramActivityInviteUrl,
  buildTelegramShareUrl,
  parseInvitationStartParam,
} from "./invitationLink";
import { isOffersDomainPath, isServicesDomainPath, shouldShowInternalHeader } from "./appDomainRoutes";
import { EventWeatherStrip } from "./components/EventWeatherStrip";
import { isOutdoorGenericActivity } from "./eventWeather";
import { getEventSheetBackgroundStyle } from "./eventSheetBackground";
import { ServicesCatalogView, ServicesForYouView } from "./services/ServicesClientViews";
import { professionalCountLabel, professionalsForCity } from "./services/servicesProfessionalDirectory";
import { openPreparedTelegramEventInvite, sharePreparedTelegramCityPostersEvent, sharePreparedTelegramEvent } from "./telegramPreparedShare";

import {
  eventActionTranslationKey,
  eventStatusTranslationKey,
  isActivityFinished,
  resolveEventInteractionState,
  runEventPrimaryAction,
} from "./eventInteractionState";
import { isTabSwipeBlockedTarget, resolveAdjacentTab, resolveSwipeDirection } from "./bottom-nav-swipe";
import { isTemplateCarouselDrag } from "./templateCarousel";
import { createProfileRepository, type ProfileRepository } from "./profile/profileRepository";
import type { UserProfile, UserProfileDraft } from "./profile/profileTypes";
import type { ProfilePanelSection } from "./profile/profilePanelTypes";
import { ProfilePanel } from "./components/ProfilePanel";
import { ProfilePreferences } from "./components/ProfilePreferences";
import { isRoleInvitationStartParam } from "./admin/roleInvitations";
import { verifyCurrentAdminSession } from "./admin/adminSession";
import { buildCanonicalActivityEntryPath, resolveActivityEntryIntent } from "./auth/activityEntryIntent";
import { createEventForumTopic, sendInitialActivityInvites } from "./telegramEventSupergroup";
import { buildOrganizerAcceptedTeam } from "./people/organizerTeamRelationships";
import { createOrganizerTeamRelationshipsRepository } from "./people/organizerTeamRelationshipsRepository";
import { publishAssistantContext } from "./assistant/assistantContext";
import { OffersCatalog } from "./offers/OffersCatalog";


const telegramBotUsername = String(import.meta.env.VITE_GO_IRL_BOT_USERNAME || "GOirl_bot").replace(/^@/, "");
const telegramAppName = String(import.meta.env.VITE_GO_IRL_APP_NAME || "").replace(/^\//, "");

type ActivityOpenOptions = { focusChat?: boolean; focusRequests?: boolean };
type OpenActivity = (activity: Activity, options?: ActivityOpenOptions) => void;

const activityInviteUrl = (activity: Activity) => {
  return buildTelegramActivityInviteUrl(activity.id, telegramBotUsername, telegramAppName)
    || buildBrowserActivityInviteUrl(activity.id, window.location.origin);
};

const openActivityMap = (activity: Activity) => {
  const navigation = resolveActivityMapNavigation({ locationUrl: activity.locationUrl, address: activity.address, cityName: getCity(activity.cityId).name.en }, readUserPreferences().mapProvider);
  if (navigation.targetUrl) { window.open(navigation.targetUrl, "_blank", "noopener,noreferrer"); return; }
  requestMapProvider(navigation.sourceUrl);
};

const openActivityCalendar = (activity: Activity, language: Language) => {
  const url = buildGoogleCalendarUrl(activity, {
    language,
    eventUrl: activityInviteUrl(activity),
  });
  const webApp = getTelegramWebApp();
  if (webApp?.openLink) {
    webApp.openLink(url, { try_instant_view: false });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
};

const genericActivityAvatar = (activity: Activity, language: Language, fallback: string) => {
  return activityIconFor(activity, language, fallback || "✨");
};

const eventHelperCardCopy: Record<Language, { needed: string; requested: string; confirmed: string }> = {
  ru: { needed: "Нужен помощник", requested: "Помощник запрошен", confirmed: "Есть помощник" },
  uk: { needed: "Потрібен помічник", requested: "Помічника запитано", confirmed: "Є помічник" },
  cs: { needed: "Potřebujeme pomocníka", requested: "Pomocník vyžádán", confirmed: "Pomocník potvrzen" },
  en: { needed: "Helper needed", requested: "Helper requested", confirmed: "Helper confirmed" },
  pl: { needed: "Helper needed", requested: "Helper requested", confirmed: "Helper confirmed" },
  sk: { needed: "Potřebujeme pomocníka", requested: "Pomocník vyžádán", confirmed: "Pomocník potvrzen" },
};

const LazySportActivityCard = lazy(() => import("./verticals/SportVertical").then((module) => ({ default: module.SportActivityCard })));
const LazySportActivitySheet = lazy(() => import("./verticals/SportVertical").then((module) => ({ default: module.SportActivitySheet })));
const LazySportCreateFields = lazy(() => import("./verticals/SportVertical").then((module) => ({ default: module.SportCreateFields })));

const dateLabel = (date: string, language: Language) =>
  new Intl.DateTimeFormat(localeByLanguage[language], {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(`${date}T12:00:00`));

const compactDateLabel = (date: string, language: Language) => {
  const t = getTranslation(language);
  const eventDate = new Date(`${date}T12:00:00`);
  const today = new Date();
  const todayKey = today.toISOString().slice(0, 10);
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);

  if (date === todayKey) return t.today;
  if (date === tomorrow.toISOString().slice(0, 10)) return t.tomorrow;

  return new Intl.DateTimeFormat(localeByLanguage[language], {
    day: "numeric",
    month: "short",
  }).format(eventDate);
};

const fallbackCategory: Category = {
  id: "custom",
  icon: "✨",
  name: { ru: "Событие", uk: "Подія", cs: "Událost", en: "Event" , pl: "Event", sk: "Událost"},
};

const getActivityCategory = (activity: Activity) =>
  categories.find((item) => item.id === activity.categoryId) || fallbackCategory;

const isSportExperience = (activity: Activity) => activity.type === "sport" || activity.categoryId === "sport";

const safeDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
};

const favoriteActivityOptions = (language: Language) => {
  const t = getTranslation(language);
  return [
    { id: "coffee", label: t.templateCoffee },
    { id: "walks", label: t.templateWalk },
    { id: "skating", label: t.templateSkating },
    { id: "cycling", label: t.favoriteCycling },
    { id: "running", label: t.favoriteRunning },
    { id: "hiking", label: t.favoriteHiking },
    { id: "board-games", label: t.templateBoardGames },
    { id: "football", label: t.favoriteFootball },
    { id: "tennis", label: t.favoriteTennis },
    { id: "volleyball", label: t.favoriteVolleyball },
    { id: "basketball", label: t.favoriteBasketball },
    { id: "swimming", label: t.favoriteSwimming },
    { id: "yoga", label: t.favoriteYoga },
    { id: "fitness", label: t.favoriteFitness },
    { id: "concerts", label: t.favoriteConcerts },
    { id: "cinema", label: t.favoriteCinema },
    { id: "food", label: t.templateFood },
    { id: "language-exchange", label: t.favoriteLanguageExchange },
    { id: "other", label: t.templateOther },
  ];
};

const sportMetadataFromForm = (data: FormData, sportType: string): SportMetadata => ({
  sportType,
  level: String(data.get("sportLevel") || "intermediate") as SportLevel,
  format: String(data.get("sportFormat") || "casual") as SportFormat,
  environment: String(data.get("sportEnvironment") || "outdoor") as SportEnvironment,
  equipmentNeeded: data.get("sportEquipmentNeeded") === "on",
  equipment: String(data.get("sportEquipment") || "").trim(),
  bring: String(data.get("sportBring") || "").trim(),
  requirements: String(data.get("sportRequirements") || "").trim(),
  organizerTips: String(data.get("sportOrganizerTips") || "").trim(),
  durationMinutes: Number(data.get("sportDuration") || 90),
});

function App() {
  const store = useAppStore();
  const [selected, setSelected] = useState<Activity | null>(null);
  const [selectedMembersOpen, setSelectedMembersOpen] = useState(false);
  const [selectedChatRequest, setSelectedChatRequest] = useState(0);
  const [focusedInviteActivityId, setFocusedInviteActivityId] = useState<string | null>(null);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [editingSeriesScope, setEditingSeriesScope] = useState<ActivitySeriesMutationScope | null>(null);
  const [seriesScopeDialog, setSeriesScopeDialog] = useState<{ action: "edit" | "cancel"; activity: Activity } | null>(null);
  const [seriesMutationBusy, setSeriesMutationBusy] = useState(false);
  const [copyingActivity, setCopyingActivity] = useState<Activity | null>(null);
  const [completion, setCompletion] = useState("");
  const [completionActivityId, setCompletionActivityId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const toastTimer = useRef<number | null>(null);
  const showNotice = (msg: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setNotice(msg);
    toastTimer.current = window.setTimeout(() => setNotice(""), 2200);
  };
  const invitationHandled = useRef(false);
  const tabSwipeStart = useRef<{ x: number; y: number } | null>(null);
  const t = getTranslation(store.language);
  const openActivity: OpenActivity = (activity, options) => {
    setSelected(activity);
    setSelectedMembersOpen(Boolean(options?.focusRequests));
    setSelectedChatRequest(options?.focusChat ? (request) => request + 1 : 0);
  };

  useEffect(() => {
    const currentActivity = editingActivity ?? copyingActivity ?? selected;
    const formMode = editingActivity ? "edit" : copyingActivity ? "copy" : store.view === "create" ? "create" : "";
    const screen = editingActivity
      ? "activity-edit"
      : copyingActivity
        ? "activity-copy"
        : store.view === "create"
          ? "activity-create"
          : selected
            ? "activity-details"
            : store.view;
    publishAssistantContext({
      currentRoute: window.location.pathname,
      activeTab: store.view,
      screen,
      entityType: currentActivity || store.view === "create" ? "activity" : "",
      entityId: currentActivity?.id || "",
      selectedItemId: currentActivity?.id || "",
      userRole: store.userRole === "admin" || store.userRole === "superadmin"
        ? "admin"
        : store.userRole === "organizer"
          ? "organizer"
          : "unknown",
      formMode,
      validationErrors: [],
      platform: window.Telegram?.WebApp ? "telegram" : "web",
      uiLocale: store.language,
    });
  }, [copyingActivity, editingActivity, selected, store.language, store.userRole, store.view]);

  useEffect(() => {
    if (!completionActivityId) return;
    const activity = store.activities.find((item) => item.id === completionActivityId);
    if (!activity || selected?.id === activity.id) return;
    store.setView("home");
    openActivity(activity);
  }, [completionActivityId, selected?.id, store.activities]);

  useEffect(() => {
  readyMiniApp();
  expandMiniApp();
  const init = async () => {
    await initializeTrustedAuth();
    await useAppStore.getState().initialize();
  };
  init();

  const handleVisibility = () => {
    if (document.hidden) {
      useAppStore.getState().disposeRealtime();
    } else {
      void (async () => {
        await initializeTrustedAuth();
        await useAppStore.getState().initialize();
      })();
    }
  };

  window.addEventListener("focus", handleVisibility);
  window.addEventListener("blur", handleVisibility);
  document.addEventListener("visibilitychange", handleVisibility);

  return () => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    window.removeEventListener("focus", handleVisibility);
    window.removeEventListener("blur", handleVisibility);
    document.removeEventListener("visibilitychange", handleVisibility);
    useAppStore.getState().disposeRealtime();
  };
}, []);

  useEffect(() => {
    if (selected || store.view !== "home") {
      return showBackButton(() => {
        if (selected) {
          setSelected(null);
          setSelectedChatRequest(0);
        }
        else store.setView("home");
      });
    }
    return undefined;
  }, [selected, store.view, store]);

  useEffect(() => {
    if (invitationHandled.current) return;
    const startParam = getCurrentStartParam();
    if (isRoleInvitationStartParam(startParam)) {
      invitationHandled.current = true;
      void initializeTrustedAuth().then(() => {
        const result = getCurrentRoleInvitationResult();
        if (result?.status === "accepted") {
          showNotice(result.targetRole === "professional" ? t.roleInvitationProfessionalAccepted : t.roleInvitationOrganizerAccepted);
          notifyTelegram("success");
          return;
        }
        showNotice(result?.status === "role_conflict" ? t.roleInvitationConflict : t.roleInvitationInvalid);
        notifyTelegram("error");
      });
      return;
    }
    if (startParam?.startsWith("city-poster-")) {
      invitationHandled.current = true;
      const eventSlug = startParam.slice("city-poster-".length).trim();
      if (eventSlug) {
        window.location.assign(`/city-posters?event=${encodeURIComponent(eventSlug)}`);
      }
      return;
    }
    const activityEntryIntent = resolveActivityEntryIntent(window.location);
    const pathId = activityEntryIntent?.activityId || "";
    const parsedStartParam = startParam ? parseInvitationStartParam(startParam) : null;
    if (parsedStartParam && !parsedStartParam.valid) {
      invitationHandled.current = true;
      showNotice(t.invalidInvitationLink);
      return;
    }
    const invitedId = parsedStartParam?.eventId || pathId;
    if (invitedId) {
      const invitedActivity = store.activities.find((item) => item.id === invitedId);
      if (invitedActivity) {
        invitationHandled.current = true;
        setSelected(null);
        setSelectedMembersOpen(false);
        setSelectedChatRequest(0);
        setFocusedInviteActivityId(invitedActivity.id);
        store.setSelectedCity(invitedActivity.cityId);
        store.setView("discover");
        if (activityEntryIntent?.route === "join") {
          window.history.replaceState(
            {},
            "",
            buildCanonicalActivityEntryPath(activityEntryIntent, window.location.search),
          );
        }
      } else if (!store.loading) {
        invitationHandled.current = true;
        showNotice(t.invitationEventNotFound);
      }
    }
  }, [
    store.activities,
    store.language,
    store.loading,
    t.invalidInvitationLink,
    t.invitationEventNotFound,
    t.roleInvitationConflict,
    t.roleInvitationInvalid,
    t.roleInvitationOrganizerAccepted,
    t.roleInvitationProfessionalAccepted,
  ]);

  useEffect(() => {
    if (store.view !== "discover" && focusedInviteActivityId) {
      setFocusedInviteActivityId(null);
    }
  }, [focusedInviteActivityId, store.view]);

  const flash = (message: string) => {
    setNotice(message);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setNotice(""), 2200);
  };

  const requestCloseMiniApp = () => {
    if (!closeMiniApp()) flash(t.telegramCloseFallback);
  };

  const handleTabTouchStart = (event: ReactTouchEvent<HTMLElement>) => {
    if (isTabSwipeBlockedTarget(event.target)) {
      tabSwipeStart.current = null;
      return;
    }
    const touch = event.touches[0];
    tabSwipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const handleTabTouchEnd = (event: ReactTouchEvent<HTMLElement>) => {
    const start = tabSwipeStart.current;
    tabSwipeStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const direction = resolveSwipeDirection(touch.clientX - start.x, touch.clientY - start.y);
    if (!direction) return;
    const nextView = resolveAdjacentTab(store.view, direction);
    if (nextView !== store.view) {
      setFocusedInviteActivityId(null);
      store.setView(nextView);
      impactTelegram("light");
    }
  };

  const handleJoin = async (activity: Activity) => {
    try {
      if (activity.visibility === "invite" && activity.organizerKey !== getUserKey() && !store.joinedIds.includes(activity.id) && !store.waitingIds.includes(activity.id) && !store.pendingIds.includes(activity.id) && (!getTelegramWebApp()?.initData || getCurrentStartParam()?.toLowerCase() !== activity.id.toLowerCase())) {
        const inviteUrl = buildTelegramActivityInviteUrl(activity.id, telegramBotUsername, telegramAppName);
        if (inviteUrl) {
          window.location.assign(inviteUrl);
          return;
        }
      }
      const result = await store.toggleJoin(activity.id);
      if (result === "left") {
        setSelected(null);
        setSelectedMembersOpen(false);
        setSelectedChatRequest(0);
        store.setView("home");
      }
      const message = result === "joined"
        ? t.joined
        : result === "pending"
          ? t.requested
          : result === "full"
            ? t.eventFull
            : result === "private"
              ? t.privateJoinInfo
              : t.leave;
      flash(message);
      notifyTelegram(result === "left" || result === "full" || result === "private" ? "warning" : "success");
    } catch {
      flash(t.joinError);
    }
  };

  const beginActivityCopy = (activity: Activity) => {
    if (activity.organizerKey !== getUserKey()) return;
    setSelected(null);
    setSelectedMembersOpen(false);
    setEditingActivity(null);
    setEditingSeriesScope(null);
    setCopyingActivity(activity);
    store.setView("create");
  };

  const beginActivityEdit = (activity: Activity, scope: ActivitySeriesMutationScope | null = null) => {
    setSelected(null);
    setSelectedMembersOpen(false);
    setCopyingActivity(null);
    setEditingSeriesScope(scope);
    setEditingActivity(activity);
    store.setView("create");
  };

  const chooseSeriesMutationScope = async (scope: ActivitySeriesMutationScope) => {
    const request = seriesScopeDialog;
    if (!request || seriesMutationBusy) return;
    if (request.action === "edit") {
      setSeriesScopeDialog(null);
      beginActivityEdit(request.activity, scope);
      return;
    }

    setSeriesMutationBusy(true);
    try {
      await store.cancelActivitySeriesOccurrence(request.activity.id, scope);
      setSeriesScopeDialog(null);
      setSelected(null);
      setSelectedMembersOpen(false);
      setSelectedChatRequest(0);
      flash(seriesMutationCopy[store.language].cancelled);
      notifyTelegram("success");
    } catch {
      flash(t.deleteError);
      notifyTelegram("error");
    } finally {
      setSeriesMutationBusy(false);
    }
  };

  const handleDelete = async (activity: Activity) => {
    if (activity.seriesId && activity.organizerKey === getUserKey()) {
      setSeriesScopeDialog({ action: "cancel", activity });
      return;
    }

    const confirmed = window.confirm(`${t.deleteEventTitle}\n\n${t.deleteEventWarning}`);
    if (!confirmed) return;

    try {
      await store.deleteActivity(activity.id);
      setSelected(null);
      setSelectedChatRequest(0);
      flash(t.eventDeleted);
      notifyTelegram("success");
    } catch {
      flash(t.deleteError);
      notifyTelegram("error");
    }
  };

  const saveToGoogleCalendar = (activity: Activity) => {
    const url = buildGoogleCalendarUrl(activity, {
      language: store.language,
      eventUrl: activityInviteUrl(activity),
    });
    const webApp = getTelegramWebApp();
    if (webApp?.openLink) {
      webApp.openLink(url, { try_instant_view: false });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };
  const isServicesDomain = isServicesDomainPath(window.location.pathname);
  const isOffersDomain = isOffersDomainPath(window.location.pathname);
  const showInternalHeader = shouldShowInternalHeader({
    pathname: window.location.pathname,
    selected: Boolean(selected),
    view: store.view,
  });
  const setAppView = (view: AppView) => {
    if (isOffersDomain && view === "home") {
      setFocusedInviteActivityId(null);
      setSelected(null);
      setSelectedMembersOpen(false);
      setSelectedChatRequest(0);
      store.setView("home");
      requestLaunchSurface();
      window.location.assign("/");
      return;
    }
    if (view !== "discover") setFocusedInviteActivityId(null);
    store.setView(view);
  };

  return (
    <div className="app">
      <AppHeader
        language={store.language}
        selectedCityId={store.selectedCityId}
        translation={t}
        variant="internal"
        leadingControl={showInternalHeader ? (
          <button
            className="header-icon-button city-posters-header-back"
            onClick={() => {
              setFocusedInviteActivityId(null);
              setSelected(null);
              setSelectedMembersOpen(false);
              setSelectedChatRequest(0);
              store.setView("home");
              window.history.pushState(null, "", "/");
              window.dispatchEvent(new PopStateEvent("popstate"));
            }}
            type="button"
            aria-label="Back"
            title="Back"
          >
            <ArrowLeft />
          </button>
        ) : undefined}
        onBrandClick={() => {
          setFocusedInviteActivityId(null);
          setSelected(null);
          setSelectedMembersOpen(false);
          setSelectedChatRequest(0);
          store.setView("home");
          window.history.pushState(null, "", "/");
          window.dispatchEvent(new PopStateEvent("popstate"));
        }}
        onCityChange={(cityId) => {
          setFocusedInviteActivityId(null);
          store.setSelectedCity(cityId);
        }}
        onLanguageChange={store.setLanguage}
      />

      <main onTouchStart={handleTabTouchStart} onTouchEnd={handleTabTouchEnd}>
        {store.syncError && <div className="sync-banner">{store.syncError === "database_unavailable" ? t.databaseError : store.syncError}</div>}
        {store.loading && <div className="sync-loading">{t.loadingEvents}</div>}
        {store.view === "home" && (
          <HomeView
            language={store.language}
            onOpen={openActivity}
            onJoin={handleJoin}
          />
        )}
        {store.view === "discover" && (isServicesDomain
          ? <ServicesForYouView language={store.language} selectedCityId={store.selectedCityId} />
          : <DiscoverView language={store.language} onOpen={openActivity} onJoin={handleJoin} focusedActivityId={focusedInviteActivityId} />)}
        {store.view === "explore" && (isServicesDomain
          ? <ServicesCatalogView language={store.language} selectedCityId={store.selectedCityId} />
          : <ExploreView language={store.language} onOpen={openActivity} onJoin={handleJoin} />)}
        {store.view === "bookings" && <BookingsView language={store.language} onOpen={openActivity} onJoin={handleJoin} />}
        {store.view === "create" && copyingActivity && !editingActivity && <QuickRepeatView key={"quick-repeat-" + copyingActivity.id} language={store.language} source={copyingActivity} onCancel={() => { setCopyingActivity(null); store.setView("profile"); }} onCreated={(id, failures) => { const channelCopy = eventChannelCreateCopy[getStoredUiLanguage(store.language)]; const message = failures?.activityChat && failures.telegramTopic ? channelCopy.bothSetupFailed : failures?.activityChat ? channelCopy.activityChatSetupFailed : failures?.telegramTopic ? channelCopy.telegramTopicSetupFailed : t.createdSuccess; flash(message); setCopyingActivity(null); setCompletionActivityId(id); setCompletion(message); }} />}
        {store.view === "create" && !copyingActivity && <CreateView key={editingActivity ? `edit-${editingActivity.id}` : "new-event"} language={store.language} initialActivity={editingActivity} seriesEditScope={editingSeriesScope} copySeed={null} onCancel={() => {
          setEditingActivity(null);
          setEditingSeriesScope(null);
          setCopyingActivity(null);
          store.setView("home");
        }} onCreated={(id, setupFailures) => {
          const channelCopy = eventChannelCreateCopy[getStoredUiLanguage(store.language)];
          const message = setupFailures?.activityChat && setupFailures.telegramTopic
            ? channelCopy.bothSetupFailed
            : setupFailures?.activityChat
              ? channelCopy.activityChatSetupFailed
              : setupFailures?.telegramTopic
                ? channelCopy.telegramTopicSetupFailed
                : editingActivity ? t.updatedSuccess : t.createdSuccess;
          flash(message);
          setEditingActivity(null);
          setEditingSeriesScope(null);
          setCopyingActivity(null);
          setCompletionActivityId(id);
          setCompletion(message);
        }} />}
        {store.view === "profile" && <ProfileView language={store.language} onOpen={openActivity} onJoin={handleJoin} onRepeat={beginActivityCopy} onCloseMiniApp={requestCloseMiniApp} />}
      </main>

      <BottomNav view={store.view} setView={setAppView} language={store.language} offersHomeOnly={isOffersDomain} />

      {selected && (
        <ActivitySheet
          activity={store.activities.find((item) => item.id === selected.id) || selected}
          language={store.language}
          cityName={getCity((store.activities.find((item) => item.id === selected.id) || selected).cityId).name[store.language]}
          loading={store.loading}
          error={store.syncError}
          onClose={() => {
            setSelected(null);
            setSelectedMembersOpen(false);
            setSelectedChatRequest(0);
            setCompletion("");
            setCompletionActivityId(null);
          }}
          onJoin={handleJoin}
          onCalendar={saveToGoogleCalendar}
          onEdit={(activity) => {
            if (activity.seriesId) {
              setSeriesScopeDialog({ action: "edit", activity });
              return;
            }
            beginActivityEdit(activity);
          }}
          onCopy={beginActivityCopy}
          onDelete={handleDelete}
          onCloseMiniApp={requestCloseMiniApp}
          onNotice={showNotice}
          initialMembersOpen={selectedMembersOpen}
          initialChatRequest={selectedChatRequest}
        />
      )}
      {seriesScopeDialog && (
        <SeriesScopeDialog
          language={store.language}
          action={seriesScopeDialog.action}
          busy={seriesMutationBusy}
          onChoose={(scope) => void chooseSeriesMutationScope(scope)}
          onClose={() => { if (!seriesMutationBusy) setSeriesScopeDialog(null); }}
        />
      )}
      {completion && selected?.id === completionActivityId && (
        <CompletionBar
          activity={store.activities.find((item) => item.id === completionActivityId) || selected}
          language={store.language}
          onCalendar={() => {
            const activity = useAppStore.getState().activities.find((item) => item.id === completionActivityId);
            setCompletion("");
            setCompletionActivityId(null);
            if (activity) saveToGoogleCalendar(activity);
          }}
          onCloseMiniApp={() => {
            setCompletion("");
            setCompletionActivityId(null);
            requestCloseMiniApp();
          }}
        />
      )}
      {notice && <div className="toast">{notice}</div>}
    </div>
  );
}

function HomeView({ language, onOpen, onJoin }: { language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void }) {
  const { activities, loading, selectedCityId, setCategory } = useAppStore();
  const t = getTranslation(language);
  const today = new Date().toISOString().slice(0, 10);
  const cityActivities = activities.filter((item) => item.cityId === selectedCityId);
  const nearby = cityActivities.filter((item) => item.date >= today).slice(0, 4);
  const popular = cityActivities.filter((item) => item.popular);
  const urgent = cityActivities.filter((item) => item.urgent);
  const homeCategories = homeCategoriesForPath(window.location.pathname, language);
  const servicesDomain = window.location.pathname.replace(/\/+$/, "") === "/services";
  const professionalCount = servicesDomain ? professionalsForCity(selectedCityId).length : 0;

  return (
    <>
      <div className={homeCategories.length === 1 ? "category-grid module-grid services-category-grid" : "category-grid module-grid"}>
        {homeCategories.map((category) => (
          <button className="category-button" data-category={category.id} key={category.id} onClick={() => setCategory(category.id)} type="button">
            <span>{category.icon}</span>
            <strong>{category.name[language]}</strong>
            <small>{servicesDomain ? professionalCount + " " + professionalCountLabel(language, professionalCount) : cityActivities.filter((activity) => activity.categoryId === category.id).length + " " + t.eventCountLabel}</small>
          </button>
        ))}
      </div>

      {loading ? <EventListSkeleton /> : nearby.length ? <ActivitySection title={t.nearby} activities={nearby} language={language} onOpen={onOpen} onJoin={onJoin} /> : <EmptyState text={t.noEvents} />}
      {urgent.length > 0 && <ActivitySection title={t.urgent} icon={<Zap size={18} />} activities={urgent} language={language} onOpen={onOpen} onJoin={onJoin} urgent />}
      <ActivitySection title={t.popular} activities={popular} language={language} onOpen={onOpen} onJoin={onJoin} />
    </>
  );
}

function BookingsView({ language, onOpen, onJoin }: { language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void }) {
  const { activities, joinedIds, waitingIds, pendingIds } = useAppStore();
  const serviceDomain = window.location.pathname.replace(/\/+$/, "") === "/services";
  const relevantIds = new Set([...joinedIds, ...waitingIds, ...pendingIds]);
  const bookings = activities.filter((activity) => relevantIds.has(activity.id) && (!serviceDomain || activity.categoryId === "creativity"));
  const title = clientNavigationLabels[language][3];

  return (
    <section>
      <SectionHeader title={title} icon={<CalendarDays />} />
      {bookings.length
        ? <ActivitySection title={title} activities={bookings} language={language} onOpen={onOpen} onJoin={onJoin} />
        : <EmptyState text={language === "ru" ? "У вас пока нет записей" : language === "uk" ? "У вас поки немає записів" : language === "cs" ? "Zatím nemáte žádné rezervace" : "You have no bookings yet"} />}
    </section>
  );
}

const cineStarKinoDaysOfferByCity: Partial<Record<string, { venue: string; sourceUrl: string; canonicalSlug: string }>> = {
  olomouc: {
    venue: "CineStar Olomouc",
    sourceUrl: "https://cinestar.cz/cz/olomouc/akce/kino-dny-v-cinestar",
    canonicalSlug: "cinestar-kino-days-2026-olomouc",
  },
  praha: {
    venue: "CineStar Praha",
    sourceUrl: "https://cinestar.cz/cz/praha5/akce/kino-dny-v-cinestar",
    canonicalSlug: "cinestar-kino-days-2026-praha",
  },
  ostrava: {
    venue: "CineStar Ostrava",
    sourceUrl: "https://cinestar.cz/cz/ostrava/akce/kino-dny-v-cinestar",
    canonicalSlug: "cinestar-kino-days-2026-ostrava",
  },
};
const cinemaCity25OfferByCity: Partial<Record<string, { venue: string; sourceUrl: string; canonicalSlug: string }>> = {
  praha: {
    venue: "Cinema City Praha",
    sourceUrl: "https://www.cinemacity.cz/static/cs/cz/offers/25let",
    canonicalSlug: "cinema-city-25-let-praha",
  },
  brno: {
    venue: "Cinema City Brno",
    sourceUrl: "https://www.cinemacity.cz/static/cs/cz/offers/25let",
    canonicalSlug: "cinema-city-25-let-brno",
  },
  ostrava: {
    venue: "Cinema City Ostrava",
    sourceUrl: "https://www.cinemacity.cz/static/cs/cz/offers/25let",
    canonicalSlug: "cinema-city-25-let-ostrava",
  },
};
const nocVedyOfferCities = new Set(["praha", "brno", "ostrava", "olomouc"]);
const nocVedyOfferCopy: Record<Language, { cta: string; share: string; wantToGo: string; free: string }> = {
  ru: { cta: "Подробнее", share: "Поделиться", wantToGo: "Хочу пойти", free: "Вход бесплатно" },
  uk: { cta: "Детальніше", share: "Поділитися", wantToGo: "Хочу піти", free: "Вхід безкоштовний" },
  cs: { cta: "Více", share: "Sdílet", wantToGo: "Chci jít", free: "Vstup zdarma" },
  en: { cta: "Details", share: "Share", wantToGo: "Want to go", free: "Free entry" },
  pl: { cta: "Szczegóły", share: "Udostępnij", wantToGo: "Chcę iść", free: "Wstęp bezpłatny" },
  sk: { cta: "Viac", share: "Zdieľať", wantToGo: "Chcem ísť", free: "Vstup zdarma" },
};

const cineStarKinoDaysOfferCopy: Record<Language, { title: string; description: string; date: string; cta: string; share: string; wantToGo: string }> = {
  ru: { title: "Дни кино в CineStar", description: "Фильмы за 100 Kč, специальная программа и скидки на снеки.", date: "19–20 сентября", cta: "Подробнее в CineStar", share: "Поделиться", wantToGo: "Хочу пойти" },
  uk: { title: "Дні кіно в CineStar", description: "Фільми за 100 Kč, спеціальна програма та знижки на снеки.", date: "19–20 вересня", cta: "Детальніше в CineStar", share: "Поділитися", wantToGo: "Хочу піти" },
  cs: { title: "Kino dny v CineStar", description: "Filmy za 100 Kč, speciální program a slevy na občerstvení.", date: "19.–20. září", cta: "Více v CineStar", share: "Sdílet", wantToGo: "Chci jít" },
  en: { title: "Cinema Days at CineStar", description: "Movies for CZK 100, a special programme and snack discounts.", date: "19–20 September", cta: "See details at CineStar", share: "Share", wantToGo: "Want to go" },
  pl: { title: "Dni kina w CineStar", description: "Filmy za 100 Kč, program specjalny i zniżki na przekąski.", date: "19–20 września", cta: "Szczegóły w CineStar", share: "Udostępnij", wantToGo: "Chcę iść" },
  sk: { title: "Kino dni v CineStar", description: "Filmy za 100 Kč, špeciálny program a zľavy na občerstvenie.", date: "19.–20. septembra", cta: "Viac v CineStar", share: "Zdieľať", wantToGo: "Chcem ísť" },
};

const cinemaCity25OfferCopy: Record<Language, { title: string; description: string; date: string; cta: string; share: string; wantToGo: string }> = {
  ru: { title: "Cinema City 25 лет", description: "Культовые фильмы на большом экране. Билеты на кассе — 125 Kč.", date: "с 5 октября", cta: "Смотреть расписание", share: "Поделиться", wantToGo: "Хочу пойти" },
  uk: { title: "Cinema City 25 років", description: "Культові фільми на великому екрані. Квитки в касі — 125 Kč.", date: "з 5 жовтня", cta: "Дивитися розклад", share: "Поділитися", wantToGo: "Хочу піти" },
  cs: { title: "Cinema City slaví 25 let", description: "Filmové hity na velkém plátně. Vstupenky na pokladně za 125 Kč.", date: "od 5. října", cta: "Zobrazit program", share: "Sdílet", wantToGo: "Chci jít" },
  en: { title: "Cinema City turns 25", description: "Big-screen hits return. Box-office tickets are CZK 125.", date: "from 5 October", cta: "See schedule", share: "Share", wantToGo: "Want to go" },
  pl: { title: "Cinema City ma 25 lat", description: "Kultowe filmy wracają na wielki ekran. Bilety w kasie za 125 Kč.", date: "od 5 października", cta: "Zobacz program", share: "Udostępnij", wantToGo: "Chcę iść" },
  sk: { title: "Cinema City oslavuje 25 rokov", description: "Filmové hity na veľkom plátne. Vstupenky v pokladni za 125 Kč.", date: "od 5. októbra", cta: "Zobraziť program", share: "Zdieľať", wantToGo: "Chcem ísť" },
};

function DiscoverView({ language, onOpen, onJoin, focusedActivityId }: { language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void; focusedActivityId?: string | null }) {
  const { activities, loading, selectedCityId } = useAppStore();
  const t = getTranslation(language);
  const [locationState, setLocationState] = useState<"idle" | "ready" | "blocked">("idle");
  const focusedScrollHandled = useRef<string | null>(null);
  const profile = useMemo(() => loadProfile(t.guestName, selectedCityId), [selectedCityId, t.guestName]);
  const favoriteTerms = profile.favoriteActivities;
  const [nowMs, setNowMs] = useState(() => Date.now());
  const now = useMemo(() => new Date(nowMs), [nowMs]);
  const isOffersDomain = window.location.pathname.replace(/\/+$/, "") === "/offers";
  const requestedOfferSlug = isOffersDomain ? new URLSearchParams(window.location.search).get("event") || "" : "";
  const requestedNocVedyCity = requestedOfferSlug.match(/^noc-vedy-2026-(praha|brno|ostrava|olomouc)$/)?.[1] || "";
  const nocVedySlug = isOffersDomain && nocVedyOfferCities.has(requestedNocVedyCity || selectedCityId)
    ? `noc-vedy-2026-${requestedNocVedyCity || selectedCityId}`
    : "";
  const [loadedNocVedyOffer, setNocVedyOffer] = useState<CityPostersEventRow | null>(null);
  const cineStarKinoDaysOffer = cineStarKinoDaysOfferByCity[selectedCityId];
  const [cineStarKinoDaysEvent, setCineStarKinoDaysEvent] = useState<CityPostersEventRow | null>(null);
  const cinemaCity25Offer = cinemaCity25OfferByCity[selectedCityId];
  const [cinemaCity25Event, setCinemaCity25Event] = useState<CityPostersEventRow | null>(null);
  const nocVedyOffer = isCityPostersPromotionActive(loadedNocVedyOffer, nowMs) ? loadedNocVedyOffer : null;
  const showCineStarKinoDaysOffer = isOffersDomain
    && Boolean(cineStarKinoDaysOffer)
    && isCityPostersPromotionActive(cineStarKinoDaysEvent, nowMs);
  const showCinemaCity25Offer = isOffersDomain
    && Boolean(cinemaCity25Offer)
    && isCityPostersPromotionActive(cinemaCity25Event, nowMs);
  const cineStarKinoDaysCopy = cineStarKinoDaysOfferCopy[language];
  const cinemaCity25Copy = cinemaCity25OfferCopy[language];
  const nocVedyCopy = nocVedyOfferCopy[language];
  const hasLegacyOffers = Boolean(nocVedyOffer || showCinemaCity25Offer || showCineStarKinoDaysOffer);
  const city = getCity(selectedCityId);
  const cityActivities = activities.filter((activity) => activity.cityId === selectedCityId);
  const baseRecommended = simpleRecommendationEngine.recommend(cityActivities, {
    cityId: selectedCityId,
    favoriteActivities: favoriteTerms,
    language,
    now,
  });
  const focusedActivity = focusedActivityId ? activities.find((activity) => activity.id === focusedActivityId) || null : null;
  const recommended = focusedActivity
    ? [focusedActivity, ...baseRecommended.filter((activity) => activity.id !== focusedActivity.id)]
    : baseRecommended;
  const today = now.toISOString().slice(0, 10);
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const tomorrowDate = tomorrow.toISOString().slice(0, 10);
  const weekLimit = new Date(now);
  weekLimit.setDate(now.getDate() + 7);
  const weekLimitDate = weekLimit.toISOString().slice(0, 10);
  const displayedIds = new Set<string>();
  const uniqueSection = (candidates: Activity[], limit = Infinity) => uniqueEventsById(candidates, displayedIds, limit);
  const interestMatches = uniqueSection(favoriteTerms.length
    ? recommended.filter((activity) => matchesActivityInterest(activity, favoriteTerms, language))
    : recommended, favoriteTerms.length ? 8 : 4);
  const nearest = uniqueSection(recommended, 8);
  const popular = uniqueSection(recommended.filter((activity) => activity.popular), 8);
  const newest = uniqueSection([...recommended].reverse(), 8);
  const todayEvents = uniqueSection(recommended.filter((activity) => activity.date === today));
  const tomorrowEvents = uniqueSection(recommended.filter((activity) => activity.date === tomorrowDate));
  const weekEvents = uniqueSection(recommended.filter((activity) => activity.date >= today && activity.date <= weekLimitDate), 8);
  const nearby = uniqueSection(recommended.filter((activity) => activity.cityId === city.id), 8);

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const interval = window.setInterval(syncNow, 30_000);
    window.addEventListener("focus", syncNow);
    document.addEventListener("visibilitychange", syncNow);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", syncNow);
      document.removeEventListener("visibilitychange", syncNow);
    };
  }, []);

  useEffect(() => {
    if (requestedNocVedyCity && requestedNocVedyCity !== selectedCityId) {
      useAppStore.getState().setSelectedCity(requestedNocVedyCity);
    }
  }, [requestedNocVedyCity, selectedCityId]);

  useEffect(() => {
    let active = true;
    if (!nocVedySlug) {
      setNocVedyOffer(null);
      return () => { active = false; };
    }
    void loadCityPostersEventBySlug(nocVedySlug, language)
      .then((event) => { if (active) setNocVedyOffer(event); })
      .catch(() => { if (active) setNocVedyOffer(null); });
    return () => { active = false; };
  }, [language, nocVedySlug]);

  useEffect(() => {
    let active = true;
    const slug = isOffersDomain ? cineStarKinoDaysOffer?.canonicalSlug || "" : "";
    if (!slug) {
      setCineStarKinoDaysEvent(null);
      return () => { active = false; };
    }
    void loadCityPostersEventBySlug(slug, language)
      .then((event) => { if (active) setCineStarKinoDaysEvent(event); })
      .catch(() => { if (active) setCineStarKinoDaysEvent(null); });
    return () => { active = false; };
  }, [cineStarKinoDaysOffer?.canonicalSlug, isOffersDomain, language]);

  useEffect(() => {
    let active = true;
    const slug = isOffersDomain ? cinemaCity25Offer?.canonicalSlug || "" : "";
    if (!slug) {
      setCinemaCity25Event(null);
      return () => { active = false; };
    }
    void loadCityPostersEventBySlug(slug, language)
      .then((event) => { if (active) setCinemaCity25Event(event); })
      .catch(() => { if (active) setCinemaCity25Event(null); });
    return () => { active = false; };
  }, [cinemaCity25Offer?.canonicalSlug, isOffersDomain, language]);

  useEffect(() => {
    if (!focusedActivityId || loading || focusedScrollHandled.current === focusedActivityId) return;
    const frame = window.requestAnimationFrame(() => {
      const marker = Array.from(document.querySelectorAll<HTMLElement>(".discover-page [data-activity-id]"))
        .find((element) => element.dataset.activityId === focusedActivityId);
      const card = marker?.closest<HTMLElement>("article.unified-event-card");
      if (!card) return;
      card.scrollIntoView({ block: "center", inline: "center" });
      focusedScrollHandled.current = focusedActivityId;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusedActivityId, loading, recommended.length]);

  useEffect(() => {
    if (!requestedOfferSlug || !nocVedyOffer || requestedOfferSlug !== nocVedyOffer.canonical_slug) return;
    const frame = window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[data-offer-id="noc-vedy-2026"]')?.scrollIntoView({ block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [requestedOfferSlug, nocVedyOffer]);

  const enableLocation = () => {
    if (!navigator.geolocation) {
      setLocationState("blocked");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => setLocationState("ready"),
      () => setLocationState("blocked"),
      { enableHighAccuracy: false, maximumAge: 300_000, timeout: 5000 },
    );
  };

  const openNocVedyOffer = () => {
    if (!nocVedyOffer?.occurrence_url) return;
    const webApp = getTelegramWebApp();
    if (webApp?.openLink) {
      webApp.openLink(nocVedyOffer.occurrence_url, { try_instant_view: false });
      return;
    }
    window.open(nocVedyOffer.occurrence_url, "_blank", "noopener,noreferrer");
  };

  const planNocVedyOffer = async () => {
    if (!nocVedyOffer) return;
    try {
      await planCityPostersEventBySlug(selectedCityId, nocVedyOffer.canonical_slug);
      notifyTelegram("success");
    } catch {
      notifyTelegram("error");
    }
  };

  const nocVedyDate = nocVedyOffer
    ? new Intl.DateTimeFormat(localeByLanguage[language], {
        day: "numeric",
        month: "long",
        timeZone: nocVedyOffer.timezone || "Europe/Prague",
      }).format(new Date(nocVedyOffer.starts_at))
    : "";

  const openCineStarKinoDaysOffer = () => {
    const webApp = getTelegramWebApp();
    if (webApp?.openLink) {
      webApp.openLink(cineStarKinoDaysOffer?.sourceUrl || "", { try_instant_view: false });
      return;
    }
    window.open(cineStarKinoDaysOffer?.sourceUrl || "", "_blank", "noopener,noreferrer");
  };

  const planCineStarKinoDaysOffer = async () => {
    try {
      await planCityPostersEventBySlug(selectedCityId, cineStarKinoDaysOffer?.canonicalSlug || "");
      notifyTelegram("success");
    } catch {
      notifyTelegram("error");
    }
  };

  const openCinemaCity25Offer = () => {
    const webApp = getTelegramWebApp();
    if (webApp?.openLink) {
      webApp.openLink(cinemaCity25Offer?.sourceUrl || "", { try_instant_view: false });
      return;
    }
    window.open(cinemaCity25Offer?.sourceUrl || "", "_blank", "noopener,noreferrer");
  };

  const planCinemaCity25Offer = async () => {
    try {
      await planCityPostersEventBySlug(selectedCityId, cinemaCity25Offer?.canonicalSlug || "");
      notifyTelegram("success");
    } catch {
      notifyTelegram("error");
    }
  };

  return (
    <section className="page-section discover-page">
      {isOffersDomain
        ? <OffersCatalog language={language} cityId={selectedCityId} hasLegacyOffers={hasLegacyOffers} />
        : <div className="page-title"><Sparkles /><div><h1>{t.forYou}</h1><p>{t.discoverSubtitle}</p></div></div>}
      {hasLegacyOffers && (
        <div className="offers-promo-grid">
          {nocVedyOffer && (
        <article
          className="offer-promo-card"
          data-offer-id="noc-vedy-2026"
        >
          <img
            className="offer-promo-campaign-artwork"
            src="/afishi/noc-vedy-2026.webp"
            alt=""
            aria-hidden="true"
          />
          <div className="offer-promo-share-action">
            <CardShareAction
              title={nocVedyOffer.title}
              date={nocVedyDate}
              address={city.name[language]}
              url={nocVedyOffer.occurrence_url || ""}
              label={nocVedyCopy.share}
              onTelegramShare={() => sharePreparedTelegramCityPostersEvent(nocVedyOffer.canonical_slug, language)}
            />
          </div>
          <div className="offer-promo-copy">
            <span className="offer-promo-eyebrow">{city.name[language]}</span>
            <h2>{nocVedyOffer.title}</h2>
            <p className="offer-promo-description">{nocVedyOffer.description}</p>
            <div className="offer-promo-meta">
              <span>{nocVedyCopy.free}</span>
              <span>{city.name[language]}</span>
              <span>{nocVedyDate}</span>
            </div>
            <div className="offer-promo-actions">
              <button className="offer-promo-plan" type="button" onClick={() => void planNocVedyOffer()}>
                <CalendarPlus />
                <span>{nocVedyCopy.wantToGo}</span>
              </button>
              <button className="offer-promo-cta" type="button" onClick={openNocVedyOffer}>
                <span>{nocVedyCopy.cta}</span>
                <ChevronRight />
              </button>
            </div>
          </div>
        </article>
          )}
          {showCinemaCity25Offer && (
        <article
          className="offer-promo-card"
          data-offer-id="cinema-city-25-let"
        >
          <img className="offer-promo-campaign-artwork" src="/offers/cinema-city-25-let.webp" alt="" aria-hidden="true" />
          <div className="offer-promo-share-action">
            <CardShareAction
              title={cinemaCity25Copy.title}
              date={cinemaCity25Copy.date}
              address={cinemaCity25Offer?.venue || "Cinema City"}
              url={cinemaCity25Offer?.sourceUrl || ""}
              label={cinemaCity25Copy.share}
              onTelegramShare={() => sharePreparedTelegramCityPostersEvent(cinemaCity25Offer?.canonicalSlug || "", language)}
            />
          </div>
          <div className="offer-promo-copy">
            <span className="offer-promo-eyebrow">{cinemaCity25Offer?.venue || "Cinema City"}</span>
            <h2>{cinemaCity25Copy.title}</h2>
            <p className="offer-promo-description">{cinemaCity25Copy.description}</p>
            <div className="offer-promo-meta">
              <span>125 Kč</span>
              <span>{city.name[language]}</span>
              <span>{cinemaCity25Copy.date}</span>
            </div>
            <div className="offer-promo-actions">
              <button className="offer-promo-plan" type="button" onClick={() => void planCinemaCity25Offer()}>
                <CalendarPlus />
                <span>{cinemaCity25Copy.wantToGo}</span>
              </button>
              <button className="offer-promo-cta" type="button" onClick={openCinemaCity25Offer}>
                <span>{cinemaCity25Copy.cta}</span>
                <ChevronRight />
              </button>
            </div>
          </div>
        </article>
          )}
          {showCineStarKinoDaysOffer && (
        <article
          className="offer-promo-card"
          data-offer-id="cinestar-kino-days-2026"
        >
          <img className="offer-promo-campaign-artwork" src="/offers/cinestar-kino-days-2026.webp" alt="" aria-hidden="true" />
          <div className="offer-promo-share-action">
            <CardShareAction
              title={cineStarKinoDaysCopy.title}
              date={cineStarKinoDaysCopy.date}
              address={cineStarKinoDaysOffer?.venue || "CineStar"}
              url={cineStarKinoDaysOffer?.sourceUrl || ""}
              label={cineStarKinoDaysCopy.share}
              onTelegramShare={() => sharePreparedTelegramCityPostersEvent(cineStarKinoDaysOffer?.canonicalSlug || "", language)}
            />
          </div>
          <div className="offer-promo-copy">
            <span className="offer-promo-eyebrow">{cineStarKinoDaysOffer?.venue || "CineStar"}</span>
            <h2>{cineStarKinoDaysCopy.title}</h2>
            <p className="offer-promo-description">{cineStarKinoDaysCopy.description}</p>
            <div className="offer-promo-meta">
              <span>100 Kč</span>
              <span>{city.name[language]}</span>
              <span>{cineStarKinoDaysCopy.date}</span>
            </div>
            <div className="offer-promo-actions">
              <button className="offer-promo-plan" type="button" onClick={() => void planCineStarKinoDaysOffer()}>
                <CalendarPlus />
                <span>{cineStarKinoDaysCopy.wantToGo}</span>
              </button>
              <button className="offer-promo-cta" type="button" onClick={openCineStarKinoDaysOffer}>
                <span>{cineStarKinoDaysCopy.cta}</span>
                <ChevronRight />
              </button>
            </div>
          </div>
        </article>
          )}
        </div>
      )}
      {!isOffersDomain && (loading ? (
        <EventListSkeleton />
      ) : (
        <>
          <DiscoverSection title={t.byInterestsSection} activities={interestMatches} language={language} onOpen={onOpen} onJoin={onJoin} />
          <DiscoverSection title={t.nearestEvents} activities={nearest} language={language} onOpen={onOpen} onJoin={onJoin} />
          <DiscoverSection title={t.popularEvents} activities={popular} language={language} onOpen={onOpen} onJoin={onJoin} />
          <DiscoverSection title={t.newEvents} activities={newest} language={language} onOpen={onOpen} onJoin={onJoin} />
          <DiscoverSection title={t.todaySection} activities={todayEvents} language={language} onOpen={onOpen} onJoin={onJoin} />
          <DiscoverSection title={t.tomorrowSection} activities={tomorrowEvents} language={language} onOpen={onOpen} onJoin={onJoin} />
          <DiscoverSection title={t.thisWeekSection} activities={weekEvents} language={language} onOpen={onOpen} onJoin={onJoin} />
          <section className="discover-section">
            <div className="section-title discover-section-title">
              <MapPin />
              <h2>{t.nearMeSection}</h2>
              {locationState === "idle" && <button onClick={enableLocation} type="button">{t.enableLocation}</button>}
            </div>
            {locationState === "blocked" && <div className="nearby-note">{t.nearMeUnavailable}</div>}
            <div className="horizontal-events">
              {nearby.length ? nearby.map((activity) => <DiscoverActivityCard key={activity.id} activity={activity} language={language} onOpen={onOpen} onJoin={onJoin} />) : <EmptyState text={t.noEvents} />}
            </div>
          </section>
        </>
      ))}
    </section>
  );
}

function DiscoverSection({ title, activities, language, onOpen, onJoin }: { title: string; activities: Activity[]; language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void }) {
  if (!activities.length) return null;
  return (
    <section className="discover-section">
      <SectionHeader title={title} />
      <div className="horizontal-events">
        {activities.map((activity) => <DiscoverActivityCard key={activity.id} activity={activity} language={language} onOpen={onOpen} onJoin={onJoin} />)}
      </div>
    </section>
  );
}

function DiscoverActivityCard({ activity, language, onOpen, onJoin }: { activity: Activity; language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void }) {
  return <ActivityCard activity={activity} language={language} onOpen={onOpen} onJoin={onJoin} showWeather />;
}

function ExploreView({ language, onOpen, onJoin }: { language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void }) {
  const { activities, loading, selectedCategory, selectedCityId, setCategory } = useAppStore();
  const t = getTranslation(language);
  const city = getCity(selectedCityId);
  const [query, setQuery] = useState("");
  const [activeFilters, setActiveFilters] = useState<DiscoverFilter[]>([]);
  const now = useMemo(() => new Date(), []);
  const cityActivities = activities.filter((item) => item.cityId === selectedCityId);
  const categoryActivities = selectedCategory ? cityActivities.filter((item) => item.categoryId === selectedCategory) : cityActivities;
  const filtered = uniqueEventsById(applyDiscoverFilters(searchActivities(categoryActivities, query, language), activeFilters, language, now));
  const filterOptions: Array<{ id: DiscoverFilter; label: string }> = [
    { id: "today", label: t.today },
    { id: "tomorrow", label: t.tomorrow },
    { id: "weekend", label: t.weekend },
    { id: "free", label: t.free },
    { id: "up-to-200", label: t.upTo200 },
    { id: "beginners", label: t.beginners },
    { id: "public-only", label: t.publicOnly },
  ];
  const toggleFilter = (filter: DiscoverFilter) => {
    setActiveFilters((current) => current.includes(filter) ? current.filter((item) => item !== filter) : [...current, filter]);
  };

  return (
    <section className="page-section discover-page">
      <div className="page-title"><Compass /><div><h1>{t.all}</h1><p>{city.name[language]}</p></div></div>
      <label className="discover-search">
        <Search />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t.searchPlaceholder} />
      </label>
      <div className="filter-row">
        <button className={!selectedCategory ? "filter active" : "filter"} onClick={() => setCategory(null)} type="button">{t.all}</button>
        {categories.map((category) => (
          <button className={selectedCategory === category.id ? "filter active" : "filter"} key={category.id} onClick={() => setCategory(category.id)} type="button">
            {category.icon} {category.name[language]}
          </button>
        ))}
      </div>
      <div className="discover-filter-block">
        <span>{t.quickFilters}</span>
        <div className="filter-row discover-filters">
          {filterOptions.map((filter) => (
            <button className={activeFilters.includes(filter.id) ? "filter active" : "filter"} key={filter.id} onClick={() => toggleFilter(filter.id)} type="button">
              {filter.label}
            </button>
          ))}
        </div>
      </div>
      <div className="activity-stack">
        {loading ? <EventListSkeleton /> : filtered.length ? filtered.map((item) => <ActivityCard key={item.id} activity={item} language={language} onOpen={onOpen} onJoin={onJoin} />) : <EmptyState text={t.noEvents} />}
      </div>
    </section>
  );
}

const weeklyActivitySeriesCopy: Record<Language, {
  legend: string;
  none: string;
  weekly: string;
  boundaryLegend: string;
  untilDate: string;
  occurrenceCount: string;
  invalidBoundary: string;
  telegramFirstOnly: string;
  inviteAutomationLegend: string;
  inviteAutomationYes: string;
  inviteAutomationNo: string;
  inviteAutomationHint: string;
}> = {
  ru: {
    legend: "Повторение",
    none: "Не повторять",
    weekly: "Каждую неделю",
    boundaryLegend: "Когда закончить",
    untilDate: "По дате",
    occurrenceCount: "После количества событий",
    invalidBoundary: "Укажите корректную дату окончания или количество событий от 1 до 104.",
    telegramFirstOnly: "Telegram-тема автоматически создаётся только для первого события серии. Остальные события можно привязать отдельно.",
    inviteAutomationLegend: "Автоповтор для события по приглашению",
    inviteAutomationYes: "Создавать за 2 дня и приглашать участников",
    inviteAutomationNo: "Только обычное повторение",
    inviteAutomationHint: "Следующее событие создастся за 2 дня до начала. Приглашения получат участники со статусом «участвует» в предыдущем событии.",
  },
  uk: {
    legend: "Повторення",
    none: "Не повторювати",
    weekly: "Щотижня",
    boundaryLegend: "Коли завершити",
    untilDate: "За датою",
    occurrenceCount: "Після кількості подій",
    invalidBoundary: "Вкажіть коректну дату завершення або кількість подій від 1 до 104.",
    telegramFirstOnly: "Telegram-тема автоматично створюється лише для першої події серії. Інші події можна прив'язати окремо.",
    inviteAutomationLegend: "Автоповтор для події за запрошенням",
    inviteAutomationYes: "Створювати за 2 дні та запрошувати учасників",
    inviteAutomationNo: "Лише звичайне повторення",
    inviteAutomationHint: "Наступна подія створиться за 2 дні до початку. Запрошення отримають учасники зі статусом участі в попередній події.",
  },
  cs: {
    legend: "Opakování",
    none: "Neopakovat",
    weekly: "Každý týden",
    boundaryLegend: "Kdy skončit",
    untilDate: "Podle data",
    occurrenceCount: "Po počtu událostí",
    invalidBoundary: "Zadejte platné datum ukončení nebo počet událostí od 1 do 104.",
    telegramFirstOnly: "Telegram téma se automaticky vytvoří jen pro první událost série. Ostatní události lze připojit samostatně.",
    inviteAutomationLegend: "Automatické opakování události na pozvánku",
    inviteAutomationYes: "Vytvořit 2 dny předem a pozvat účastníky",
    inviteAutomationNo: "Jen běžné opakování",
    inviteAutomationHint: "Další událost se vytvoří 2 dny před začátkem. Pozvánku dostanou účastníci s potvrzenou účastí na předchozí události.",
  },
  en: {
    legend: "Repeat",
    none: "Do not repeat",
    weekly: "Every week",
    boundaryLegend: "When to end",
    untilDate: "By date",
    occurrenceCount: "After number of events",
    invalidBoundary: "Enter a valid end date or an event count from 1 to 104.",
    telegramFirstOnly: "A Telegram topic is created automatically only for the first event in the series. Other events can be linked separately.",
    inviteAutomationLegend: "Invite-only auto repeat",
    inviteAutomationYes: "Create 2 days before and invite participants",
    inviteAutomationNo: "Regular repeat only",
    inviteAutomationHint: "The next event is created 2 days before it starts. Participants joined to the previous event receive the invite.",
  },
  pl: {
    legend: "Powtarzanie",
    none: "Nie powtarzaj",
    weekly: "Co tydzień",
    boundaryLegend: "Kiedy zakończyć",
    untilDate: "Według daty",
    occurrenceCount: "Po liczbie wydarzeń",
    invalidBoundary: "Podaj prawidłową datę zakończenia lub liczbę wydarzeń od 1 do 104.",
    telegramFirstOnly: "Temat Telegram jest tworzony automatycznie tylko dla pierwszego wydarzenia serii. Pozostałe można połączyć osobno.",
    inviteAutomationLegend: "Automatyczne powtarzanie wydarzenia na zaproszenie",
    inviteAutomationYes: "Utwórz 2 dni wcześniej i zaproś uczestników",
    inviteAutomationNo: "Tylko zwykłe powtarzanie",
    inviteAutomationHint: "Następne wydarzenie zostanie utworzone 2 dni przed rozpoczęciem. Zaproszenie otrzymają uczestnicy poprzedniego wydarzenia.",
  },
  sk: {
    legend: "Opakovanie",
    none: "Neopakovať",
    weekly: "Každý týždeň",
    boundaryLegend: "Kedy skončiť",
    untilDate: "Podľa dátumu",
    occurrenceCount: "Po počte udalostí",
    invalidBoundary: "Zadajte platný dátum ukončenia alebo počet udalostí od 1 do 104.",
    telegramFirstOnly: "Telegram téma sa automaticky vytvorí len pre prvú udalosť série. Ostatné udalosti možno pripojiť samostatne.",
    inviteAutomationLegend: "Automatické opakovanie udalosti na pozvánku",
    inviteAutomationYes: "Vytvoriť 2 dni vopred a pozvať účastníkov",
    inviteAutomationNo: "Len bežné opakovanie",
    inviteAutomationHint: "Ďalšia udalosť sa vytvorí 2 dni pred začiatkom. Pozvánku dostanú účastníci predchádzajúcej udalosti.",
  },
};

const seriesMutationCopy: Record<Language, {
  editTitle: string;
  cancelTitle: string;
  hint: string;
  single: string;
  following: string;
  cancelled: string;
}> = {
  ru: { editTitle: "Что изменить?", cancelTitle: "Что отменить?", hint: "Выберите область изменений в серии.", single: "Только это событие", following: "Это и следующие", cancelled: "Событие отменено" },
  uk: { editTitle: "Що змінити?", cancelTitle: "Що скасувати?", hint: "Оберіть область змін у серії.", single: "Тільки цю подію", following: "Цю та наступні", cancelled: "Подію скасовано" },
  cs: { editTitle: "Co změnit?", cancelTitle: "Co zrušit?", hint: "Vyberte rozsah změny v sérii.", single: "Pouze tuto událost", following: "Tuto a následující", cancelled: "Událost byla zrušena" },
  en: { editTitle: "What should change?", cancelTitle: "What should be cancelled?", hint: "Choose the scope within the series.", single: "Only this event", following: "This and following", cancelled: "Event cancelled" },
  pl: { editTitle: "What should change?", cancelTitle: "What should be cancelled?", hint: "Choose the scope within the series.", single: "Only this event", following: "This and following", cancelled: "Event cancelled" },
  sk: { editTitle: "Co změnit?", cancelTitle: "Co zrušit?", hint: "Vyberte rozsah změny v sérii.", single: "Pouze tuto událost", following: "Tuto a následující", cancelled: "Událost byla zrušena" },
};

type EventChannelSetupFailures = {
  activityChat: boolean;
  telegramTopic: boolean;
};

const eventChannelCreateCopy: Record<UiLanguage, {
  activityChatLegend: string;
  telegramTopicLegend: string;
  yes: string;
  no: string;
  activityChatRequired: string;
  telegramTopicRequired: string;
  activityChatSetupFailed: string;
  telegramTopicSetupFailed: string;
  bothSetupFailed: string;
  firstOccurrenceOnly: string;
}> = {
  ru: {
    activityChatLegend: "Создать чат GO IRL для события?",
    telegramTopicLegend: "Создать Telegram-топик для события?",
    yes: "Да",
    no: "Нет",
    activityChatRequired: "Выберите, создавать ли чат GO IRL для события",
    telegramTopicRequired: "Выберите, создавать ли Telegram-топик для события",
    activityChatSetupFailed: "Событие создано, но чат GO IRL создать не удалось. Его можно создать из карточки события.",
    telegramTopicSetupFailed: "Событие создано, но Telegram-топик создать не удалось. Его можно создать из карточки события.",
    bothSetupFailed: "Событие создано, но чат GO IRL и Telegram-топик создать не удалось. Их можно создать из карточки события.",
    firstOccurrenceOnly: "Для серии выбранные каналы создаются только для первого события. Для остальных их можно включить отдельно.",
  },
  uk: {
    activityChatLegend: "Створити чат GO IRL для події?",
    telegramTopicLegend: "Створити Telegram-тему для події?",
    yes: "Так",
    no: "Ні",
    activityChatRequired: "Оберіть, чи створювати чат GO IRL для події",
    telegramTopicRequired: "Оберіть, чи створювати Telegram-тему для події",
    activityChatSetupFailed: "Подію створено, але чат GO IRL створити не вдалося. Його можна створити з картки події.",
    telegramTopicSetupFailed: "Подію створено, але Telegram-тему створити не вдалося. Її можна створити з картки події.",
    bothSetupFailed: "Подію створено, але чат GO IRL і Telegram-тему створити не вдалося. Їх можна створити з картки події.",
    firstOccurrenceOnly: "Для серії вибрані канали створюються лише для першої події. Для інших їх можна ввімкнути окремо.",
  },
  cs: {
    activityChatLegend: "Vytvořit chat GO IRL pro událost?",
    telegramTopicLegend: "Vytvořit Telegram téma pro událost?",
    yes: "Ano",
    no: "Ne",
    activityChatRequired: "Vyberte, zda se má pro událost vytvořit chat GO IRL",
    telegramTopicRequired: "Vyberte, zda se má pro událost vytvořit Telegram téma",
    activityChatSetupFailed: "Událost byla vytvořena, ale chat GO IRL se nepodařilo vytvořit. Lze ho vytvořit z karty události.",
    telegramTopicSetupFailed: "Událost byla vytvořena, ale Telegram téma se nepodařilo vytvořit. Lze ho vytvořit z karty události.",
    bothSetupFailed: "Událost byla vytvořena, ale chat GO IRL ani Telegram téma se nepodařilo vytvořit. Lze je vytvořit z karty události.",
    firstOccurrenceOnly: "U série se vybrané kanály vytvoří jen pro první událost. U dalších je lze zapnout samostatně.",
  },
  en: {
    activityChatLegend: "Create a GO IRL chat for this event?",
    telegramTopicLegend: "Create a Telegram topic for this event?",
    yes: "Yes",
    no: "No",
    activityChatRequired: "Choose whether to create a GO IRL chat for this event",
    telegramTopicRequired: "Choose whether to create a Telegram topic for this event",
    activityChatSetupFailed: "The event was created, but its GO IRL chat could not be created. You can create it from the event card.",
    telegramTopicSetupFailed: "The event was created, but its Telegram topic could not be created. You can create it from the event card.",
    bothSetupFailed: "The event was created, but its GO IRL chat and Telegram topic could not be created. You can create them from the event card.",
    firstOccurrenceOnly: "For a series, selected channels are created only for the first event. You can enable them separately for later events.",
  },
  pl: {
    activityChatLegend: "Utworzyć czat GO IRL dla tego wydarzenia?",
    telegramTopicLegend: "Utworzyć temat Telegram dla tego wydarzenia?",
    yes: "Tak",
    no: "Nie",
    activityChatRequired: "Wybierz, czy utworzyć czat GO IRL dla tego wydarzenia",
    telegramTopicRequired: "Wybierz, czy utworzyć temat Telegram dla tego wydarzenia",
    activityChatSetupFailed: "Wydarzenie utworzono, ale nie udało się utworzyć czatu GO IRL. Możesz utworzyć go z karty wydarzenia.",
    telegramTopicSetupFailed: "Wydarzenie utworzono, ale nie udało się utworzyć tematu Telegram. Możesz utworzyć go z karty wydarzenia.",
    bothSetupFailed: "Wydarzenie utworzono, ale nie udało się utworzyć czatu GO IRL ani tematu Telegram. Możesz utworzyć je z karty wydarzenia.",
    firstOccurrenceOnly: "Dla serii wybrane kanały są tworzone tylko dla pierwszego wydarzenia. Dla kolejnych możesz włączyć je osobno.",
  },
  sk: {
    activityChatLegend: "Vytvoriť chat GO IRL pre túto udalosť?",
    telegramTopicLegend: "Vytvoriť Telegram tému pre túto udalosť?",
    yes: "Áno",
    no: "Nie",
    activityChatRequired: "Vyber, či sa má pre túto udalosť vytvoriť chat GO IRL",
    telegramTopicRequired: "Vyber, či sa má pre túto udalosť vytvoriť Telegram téma",
    activityChatSetupFailed: "Udalosť bola vytvorená, ale chat GO IRL sa nepodarilo vytvoriť. Môžeš ho vytvoriť z karty udalosti.",
    telegramTopicSetupFailed: "Udalosť bola vytvorená, ale Telegram tému sa nepodarilo vytvoriť. Môžeš ju vytvoriť z karty udalosti.",
    bothSetupFailed: "Udalosť bola vytvorená, ale chat GO IRL ani Telegram tému sa nepodarilo vytvoriť. Môžeš ich vytvoriť z karty udalosti.",
    firstOccurrenceOnly: "Pri sérii sa vybrané kanály vytvoria iba pre prvú udalosť. Pri ďalších ich môžeš zapnúť samostatne.",
  },
};

function SeriesScopeDialog({ language, action, busy, onChoose, onClose }: { language: Language; action: "edit" | "cancel"; busy: boolean; onChoose: (scope: ActivitySeriesMutationScope) => void; onClose: () => void }) {
  const copy = seriesMutationCopy[language];
  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <article className="activity-sheet" role="dialog" aria-modal="true" aria-label={action === "edit" ? copy.editTitle : copy.cancelTitle} onMouseDown={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={onClose} type="button" aria-label={getTranslation(language).close} disabled={busy}><X /></button>
        <div className="page-title"><CalendarDays /><div><h1>{action === "edit" ? copy.editTitle : copy.cancelTitle}</h1><p>{copy.hint}</p></div></div>
        <button className="publish-button" onClick={() => onChoose("single")} type="button" disabled={busy}>{copy.single}</button>
        <button className={action === "cancel" ? "danger-action" : "telegram-close-button compact"} onClick={() => onChoose("following")} type="button" disabled={busy}>{copy.following}</button>
      </article>
    </div>
  );
}

const initialInviteCopy: Record<Language, {
  title: string;
  hint: string;
  loading: string;
  empty: string;
  fallbackMember: string;
  required: string;
  sent: (count: number) => string;
  failed: string;
}> = {
  ru: { title: "Пригласить *", hint: "Для режима «По ссылке» выберите минимум одного пользователя GO IRL.", loading: "Загружаем получателей…", empty: "Пока нет доступных пользователей GO IRL, которым можно отправить приглашение.", fallbackMember: "Пользователь GO IRL", required: "Обязательное поле: выберите хотя бы одного получателя.", sent: (count) => `Приглашения отправлены: ${count}`, failed: "Не удалось отправить ни одного приглашения. Событие не создано." },
  uk: { title: "Запросити *", hint: "Для режиму «За посиланням» оберіть щонайменше одного користувача GO IRL.", loading: "Завантажуємо одержувачів…", empty: "Поки немає доступних користувачів GO IRL, яким можна надіслати запрошення.", fallbackMember: "Користувач GO IRL", required: "Обов’язкове поле: оберіть хоча б одного одержувача.", sent: (count) => `Запрошення надіслано: ${count}`, failed: "Не вдалося надіслати жодного запрошення. Подію не створено." },
  cs: { title: "Pozvat *", hint: "Pro režim „Přes odkaz“ vyberte alespoň jednoho uživatele GO IRL.", loading: "Načítáme příjemce…", empty: "Zatím nejsou k dispozici žádní uživatelé GO IRL, kterým lze poslat pozvánku.", fallbackMember: "Uživatel GO IRL", required: "Povinné pole: vyberte alespoň jednoho příjemce.", sent: (count) => `Odeslané pozvánky: ${count}`, failed: "Nepodařilo se odeslat žádnou pozvánku. Událost nebyla vytvořena." },
  en: { title: "Invite *", hint: "For the “By link” mode, choose at least one GO IRL user.", loading: "Loading recipients…", empty: "There are no available GO IRL users who can receive an invitation yet.", fallbackMember: "GO IRL user", required: "Required: select at least one recipient.", sent: (count) => `Invitations sent: ${count}`, failed: "No invitation could be sent. The Activity was not created." },
  pl: { title: "Zaproś *", hint: "Dla trybu „Przez link” wybierz co najmniej jednego użytkownika GO IRL.", loading: "Ładowanie odbiorców…", empty: "Nie ma jeszcze dostępnych użytkowników GO IRL, którym można wysłać zaproszenie.", fallbackMember: "Użytkownik GO IRL", required: "Pole obowiązkowe: wybierz co najmniej jednego odbiorcę.", sent: (count) => `Wysłane zaproszenia: ${count}`, failed: "Nie udało się wysłać żadnego zaproszenia. Wydarzenie nie zostało utworzone." },
  sk: { title: "Pozvať *", hint: "Pre režim „Cez odkaz“ vyberte aspoň jedného používateľa GO IRL.", loading: "Načítavam príjemcov…", empty: "Zatiaľ nie sú k dispozícii žiadni používatelia GO IRL, ktorým možno poslať pozvánku.", fallbackMember: "Používateľ GO IRL", required: "Povinné pole: vyberte aspoň jedného príjemcu.", sent: (count) => `Odoslané pozvánky: ${count}`, failed: "Nepodarilo sa odoslať žiadnu pozvánku. Udalosť nebola vytvorená." },
};


type InitialInviteSource = "team" | "telegram";

const initialInviteSourceCopy: Record<Language, { team: string; telegram: string; hint: string; required: string; telegramHint: string; share: (title: string) => string }> = {
  ru:{team:"Моя команда",telegram:"Telegram",hint:"Выберите: «Моя команда» или контакты/чаты Telegram.",required:"Выберите «Моя команда» или Telegram.",telegramHint:"Сначала выберите получателей в Telegram. Событие появится после подтверждения отправки.",share:(title)=>`GO IRL — приглашение на «${title}»`},
  uk:{team:"Моя команда",telegram:"Telegram",hint:"Оберіть «Моя команда» або контакти/чати Telegram.",required:"Оберіть «Моя команда» або Telegram.",telegramHint:"Спочатку оберіть одержувачів у Telegram. Подія буде створена після підтвердження надсилання.",share:(title)=>`GO IRL — запрошення на «${title}»`},
  cs:{team:"Můj tým",telegram:"Telegram",hint:"Vyberte „Můj tým“ nebo kontakty/chaty Telegram.",required:"Vyberte „Můj tým“ nebo Telegram.",telegramHint:"Nejprve vyberte příjemce v Telegramu. Událost vznikne až po potvrzení odeslání.",share:(title)=>`GO IRL — pozvánka na „${title}“`},
  en:{team:"My team",telegram:"Telegram",hint:"Choose My team or Telegram contacts/chats.",required:"Choose My team or Telegram.",telegramHint:"Choose recipients in Telegram first. The event is created after sending is confirmed.",share:(title)=>`GO IRL — invitation to “${title}”`},
  pl:{team:"Mój zespół",telegram:"Telegram",hint:"Wybierz „Mój zespół” albo kontakty/czaty Telegram.",required:"Wybierz „Mój zespół” albo Telegram.",telegramHint:"Najpierw wybierz odbiorców w Telegramie. Wydarzenie powstanie po potwierdzeniu wysyłki.",share:(title)=>`GO IRL — zaproszenie na „${title}”`},
  sk:{team:"Môj tím",telegram:"Telegram",hint:"Vyberte „Môj tím“ alebo kontakty/chaty Telegram.",required:"Vyberte „Môj tím“ alebo Telegram.",telegramHint:"Najprv vyberte príjemcov v Telegrame. Udalosť vznikne až po potvrdení odoslania.",share:(title)=>`GO IRL — pozvánka na „${title}“`}
};

const initialInvitePickerCopy: Record<Language, { choose: string; done: string; selected: (count: number) => string }> = {
  ru: { choose: "Выбрать получателей", done: "Готово", selected: (count) => `Выбрано: ${count}` },
  uk: { choose: "Обрати одержувачів", done: "Готово", selected: (count) => `Обрано: ${count}` },
  cs: { choose: "Vybrat příjemce", done: "Hotovo", selected: (count) => `Vybráno: ${count}` },
  en: { choose: "Choose recipients", done: "Done", selected: (count) => `Selected: ${count}` },
  pl: { choose: "Wybierz odbiorców", done: "Gotowe", selected: (count) => `Wybrano: ${count}` },
  sk: { choose: "Vybrať príjemcov", done: "Hotovo", selected: (count) => `Vybrané: ${count}` },
};

function QuickRepeatView({ language, source, onCreated, onCancel }: { language: Language; source: Activity; onCreated: (id: string, setupFailures?: EventChannelSetupFailures) => void; onCancel: () => void }) {
  const createActivity = useAppStore((state) => state.createActivity);
  const createWeeklyActivitySeries = useAppStore((state) => state.createWeeklyActivitySeries);
  const [date, setDate] = useState("");
  const [time, setTime] = useState(() => formatEventTime(source.time));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [settings, setSettings] = useState<{ chat: boolean; topic: boolean; occurrenceCount: number | null } | null>(null);
  const t = getTranslation(language);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    let active = true;
    setSettings(null);
    setError("");
    void (async () => {
      const [chat, series] = await Promise.all([
        loadActivityChat(source.id),
        source.seriesId
          ? supabase.from("activity_series").select("occurrence_count,until_date,start_date").eq("id", source.seriesId).maybeSingle()
          : Promise.resolve(null),
      ]);
      if (series?.error) throw series.error;
      // The number of occurrences is retained, but the original calendar dates are not reused.
      const count = series?.data?.occurrence_count || (source.seriesId ? null : 1);
      if (source.seriesId && !count) throw new Error("series_details_unavailable");
      if (active) setSettings({ chat: Boolean(chat), topic: Boolean(source.metadata?.telegramCommunity && !source.metadata.telegramCommunity.removedAt), occurrenceCount: count === 1 ? null : count });
    })().catch(() => { if (active) setError(language === "ru" ? "Не удалось загрузить настройки исходного события." : "Could not load original event settings."); });
    return () => { active = false; };
  }, [source, language]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!settings || loading) return;
    const fieldError = validateEventDate(date, t);
    if (fieldError) { setError(fieldError); return; }
    const normalizedTime = formatEventTime(time);
    if (!normalizedTime) { setError(t.requiredField); return; }
    if (source.organizerKey !== getUserKey()) { setError(t.publishError); return; }
    setLoading(true);
    setError("");
    try {
      const input = buildQuickRepeatInput(source, date, normalizedTime, language);
      const result = settings.occurrenceCount
        ? await createWeeklyActivitySeries({ ...input, occurrenceCount: settings.occurrenceCount, idempotencyKey: createActivitySeriesIdempotencyKey() })
        : null;
      const id = settings.occurrenceCount
        ? (result?.activityIds[0] || "")
        : await createActivity(input);
      if (!id) throw new Error("missing_series_activity");
      const failures: EventChannelSetupFailures = { activityChat: false, telegramTopic: false };
      if (settings.chat) { try { await ensureActivityChat(id); } catch { failures.activityChat = true; } }
      if (settings.topic) { try { await createEventForumTopic(id); } catch { failures.telegramTopic = true; } }
      onCreated(id, failures);
    } catch {
      setError(t.publishError);
    } finally { setLoading(false); }
  };

  return (
    <section className="page-section create-page">
      <button className="back-button" onClick={onCancel} type="button" aria-label={t.close}><ArrowLeft size={20} /></button>
      <div className="page-title"><Copy /><div><h1>{t.repeatEvent}</h1><p>{source.title[language]}</p></div></div>
      <form className="create-form" onSubmit={submit}>
        <div className="form-row">
          <label><span>{t.date}</span><input type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} required /></label>
          <label><span>{t.time}</span><input type="time" value={time} onChange={(event) => setTime(event.target.value)} required /></label>
        </div>
        {error && <div role="alert" className="form-error">{error}</div>}
        <button className="publish-button" type="submit" disabled={!settings || loading || Boolean(error && !settings)}><Copy size={20} />{loading ? "…" : !settings && !error ? "…" : t.publish}</button>
      </form>
    </section>
  );
}

function CreateView({ language, initialActivity, seriesEditScope, copySeed, onCreated, onCancel }: { language: Language; initialActivity: Activity | null; seriesEditScope: ActivitySeriesMutationScope | null; copySeed: ActivityCopySeed | null; onCreated: (id: string, setupFailures?: EventChannelSetupFailures) => void; onCancel: () => void }) {
  const createActivity = useAppStore((state) => state.createActivity);
  const createWeeklyActivitySeries = useAppStore((state) => state.createWeeklyActivitySeries);
  const updateActivitySeriesOccurrence = useAppStore((state) => state.updateActivitySeriesOccurrence);
  const updateActivity = useAppStore((state) => state.updateActivity);
  const deleteActivity = useAppStore((state) => state.deleteActivity);
  const selectedCityId = useAppStore((state) => state.selectedCityId);
  const setSelectedCity = useAppStore((state) => state.setSelectedCity);
  const formRef = useRef<HTMLFormElement>(null);
  const templateGesture = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const seriesIdempotencyRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const seed = initialActivity || copySeed;
  const [categoryId, setCategoryId] = useState(seed?.categoryId || "sport");
  const [cityId, setCityId] = useState(seed?.cityId || selectedCityId);
  const [recurrenceMode, setRecurrenceMode] = useState<"none" | "weekly">("none");
  const [recurrenceBoundary, setRecurrenceBoundary] = useState<"untilDate" | "occurrenceCount">("untilDate");
  const [visibility, setVisibility] = useState<NewActivity["visibility"]>(seed?.visibility || "public");
  const [initialInviteSource, setInitialInviteSource] = useState<InitialInviteSource | null>(null);
  const [initialInviteLoading, setInitialInviteLoading] = useState(false);
  const [initialInviteCandidates, setInitialInviteCandidates] = useState<Array<{ userKey: string; displayName: string; avatarCode: string | null }>>([]);
  const [selectedInitialInviteUserKeys, setSelectedInitialInviteUserKeys] = useState<string[]>([]);
  const [initialInvitePickerOpen, setInitialInvitePickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [priceError, setPriceError] = useState("");
  const [uiLanguage, setCreateUiLanguage] = useState<UiLanguage>(() => getStoredUiLanguage(language));
  const t = getTranslation(language);
  const seriesCopy = weeklyActivitySeriesCopy[language];
  const channelCreateCopy = eventChannelCreateCopy[uiLanguage];
  const inviteCopy = initialInviteCopy[language];
  const invitePickerCopy = initialInvitePickerCopy[language];
  const inviteSourceCopy = initialInviteSourceCopy[language];
  const selectedCity = getCity(cityId);
  const initialAddress = seed?.address || getCity(seed?.cityId || selectedCityId).name[language];
  const [addressValue, setAddressValue] = useState(initialAddress);
  const [locationUrlValue, setLocationUrlValue] = useState(
    seed?.locationUrl || buildEventLocationUrl(initialAddress, getCity(seed?.cityId || selectedCityId).name[language]),
  );
  const [savedLocations] = useState(loadSavedEventLocations);
  const today = new Date().toISOString().slice(0, 10);
  const initialSport = seed?.metadata?.sport || {};
  const createCategories = seed ? categories : closedBetaCategories;
  const createActivityOptions: Partial<typeof activityOptions> = seed ? activityOptions : closedBetaActivityOptions;

  useEffect(() => {
    setCreateUiLanguage(getStoredUiLanguage(language));
  }, [language]);

  useEffect(() => {
    const handleUiLanguageChange = (event: Event) => {
      const nextLanguage = (event as CustomEvent<UiLanguage>).detail;
      if (nextLanguage) setCreateUiLanguage(nextLanguage);
    };
    window.addEventListener(uiLanguageChangedEvent, handleUiLanguageChange);
    return () => window.removeEventListener(uiLanguageChangedEvent, handleUiLanguageChange);
  }, []);

  useEffect(() => {
    if (initialActivity || visibility !== "invite") { setInitialInviteSource(null); setInitialInviteLoading(false); setInitialInviteCandidates([]); setSelectedInitialInviteUserKeys([]); setInitialInvitePickerOpen(false); return; }
    if (initialInviteSource !== "team") { setInitialInviteLoading(false); setInitialInviteCandidates([]); setSelectedInitialInviteUserKeys([]); setInitialInvitePickerOpen(false); return; }
    let active=true;
    const actorUserKey=getUserKey();
    const relationships=createOrganizerTeamRelationshipsRepository(supabase,actorUserKey);
    const profiles=createProfileRepository({identity:getCurrentAuthIdentity(),supabaseClient:supabase,storage:localStorage,fallbackDisplayName:inviteCopy.fallbackMember,fallbackCityId:selectedCityId});
    setInitialInviteLoading(true); setInitialInviteCandidates([]); setSelectedInitialInviteUserKeys([]);
    void relationships.loadForActor().then((records)=>buildOrganizerAcceptedTeam(records,actorUserKey)).then(async(team)=>{
      const userKeys=team.map((item)=>item.memberUserKey);
      const publicProfiles=await profiles.loadPublicProfiles(userKeys);
      if(!active)return;
      setInitialInviteCandidates(userKeys.map((userKey)=>({userKey,displayName:publicProfiles.get(userKey)?.displayName||inviteCopy.fallbackMember,avatarCode:publicProfiles.get(userKey)?.avatarCode||null})));
    }).catch(()=>{if(active)setInitialInviteCandidates([])}).finally(()=>{if(active)setInitialInviteLoading(false)});
    return()=>{active=false};
  },[initialActivity,initialInviteSource,inviteCopy.fallbackMember,selectedCityId,visibility]);

  const selectInitialInviteSource=(source:InitialInviteSource)=>{setInitialInviteSource(source);setSelectedInitialInviteUserKeys([]);setInitialInvitePickerOpen(false)};

  const toggleInitialInviteUser = (userKey: string) => {
    setSelectedInitialInviteUserKeys((current) => current.includes(userKey)
      ? current.filter((item) => item !== userKey)
      : [...current, userKey]);
  };
  const quickTemplates = [
    { id: "volleyball", label: t.favoriteVolleyball, icon: "🏐", categoryId: "sport", activity: "🏐", title: t.favoriteVolleyball, description: t.favoriteVolleyball, capacity: 8 },
    { id: "running", label: t.favoriteRunning, icon: "🏃", categoryId: "sport", activity: "🏃", title: t.favoriteRunning, description: t.favoriteRunning, capacity: 6 },
    { id: "coffee", label: t.templateCoffee, icon: "☕", categoryId: "activities", activity: "☕", title: t.templateCoffee, description: t.templateCoffee, capacity: 4 },
    { id: "walk", label: t.templateWalk, icon: "🚶", categoryId: "social", activity: "🚶", title: t.templateWalk, description: t.templateWalk, capacity: 6 },
    { id: "board-games", label: t.templateBoardGames, icon: "🎲", categoryId: "activities", activity: "🎲", title: t.templateBoardGames, description: t.templateBoardGames, capacity: 6 },
    { id: "language-exchange", label: t.favoriteLanguageExchange, icon: "🗣️", categoryId: "social", activity: "🗣️", title: t.favoriteLanguageExchange, description: t.favoriteLanguageExchange, capacity: 6 },
  ];

  const setFieldValue = (name: string, value: string) => {
    const field = formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    if (field) field.value = value;
  };

  const applyTemplate = (template: (typeof quickTemplates)[number]) => {
    const options = createActivityOptions[template.categoryId] || closedBetaActivityOptions.sport;
    const option = options.find((item) => item.icon === template.activity) || options[0];
    setCategoryId(template.categoryId);
    window.requestAnimationFrame(() => {
      setFieldValue("activityText", option.name[language]);
      setFieldValue("descriptionText", template.description);
      setFieldValue("capacity", String(template.capacity));
    });
  };

  const handleTemplatePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    templateGesture.current = { x: event.clientX, y: event.clientY, dragged: false };
  };

  const handleTemplatePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = templateGesture.current;
    if (!gesture || gesture.dragged) return;
    if (isTemplateCarouselDrag(gesture, { x: event.clientX, y: event.clientY })) gesture.dragged = true;
  };

  const finishTemplateGesture = () => {
    window.setTimeout(() => { templateGesture.current = null; }, 0);
  };

  const handleTemplateClick = (template: (typeof quickTemplates)[number]) => {
    if (templateGesture.current?.dragged) {
      templateGesture.current = null;
      return;
    }
    applyTemplate(template);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setFormError("");
    const data = new FormData(event.currentTarget);
    const activityText = stripLeadingEmoji(String(data.get("activityText")));
    const rawDescription = String(data.get("descriptionText")).trim();
    const rawAddress = String(data.get("address")).trim();
    const rawLocationUrl = String(data.get("locationUrl") || "").trim()
      || buildEventLocationUrl(rawAddress, selectedCity.name[language]);
    const rawParticipantNote = String(data.get("participantNote") || "").trim();
    const date = String(data.get("date"));
    const price = Number(data.get("price"));
    const capacity = Number(data.get("capacity"));
    const activityChatChoice = initialActivity ? "no" : String(data.get("activityChatChoice") || "");
    const telegramTopicChoice = initialActivity ? "no" : String(data.get("telegramTopicChoice") || "");
    const recurringInviteAutomation = !initialActivity
      && recurrenceMode === "weekly"
      && visibility === "invite"
      && initialInviteSource === "team"
      && String(data.get("recurringInviteAutomation") || "") === "yes";
    const recurrenceUntilDate = recurrenceMode === "weekly" && recurrenceBoundary === "untilDate"
      ? String(data.get("recurrenceUntilDate") || "")
      : undefined;
    const recurrenceOccurrenceCount = recurrenceMode === "weekly" && recurrenceBoundary === "occurrenceCount"
      ? Number(data.get("recurrenceOccurrenceCount"))
      : undefined;
    const fieldError =
      validateRequiredText(activityText, t)
      || validateRequiredText(rawDescription, t)
      || validateRequiredText(rawAddress, t)
      || validateEventDate(date, t)
      || validateMaxLength(rawDescription, MAX_EVENT_DESCRIPTION_LENGTH, t.descriptionTooLong)
      || validateMaxLength(rawAddress, MAX_EVENT_ADDRESS_LENGTH, t.addressTooLong)
      || validateMaxLength(rawParticipantNote, MAX_EVENT_NOTE_LENGTH, t.noteTooLong)
      || validateEventCapacity(capacity, t)
      || validateOptionalUrl(rawLocationUrl, t);
    if (!initialActivity && !["yes", "no"].includes(activityChatChoice)) {
      setFormError(channelCreateCopy.activityChatRequired);
      setSubmitting(false);
      return;
    }
    if (!initialActivity && !["yes", "no"].includes(telegramTopicChoice)) {
      setFormError(channelCreateCopy.telegramTopicRequired);
      setSubmitting(false);
      return;
    }
    if (fieldError) {
      setFormError(fieldError);
      setSubmitting(false);
      return;
    }
    if (!initialActivity && visibility === "invite" && !initialInviteSource) { setFormError(inviteSourceCopy.required); setSubmitting(false); return; }
    if (!initialActivity && visibility === "invite" && initialInviteSource === "team" && selectedInitialInviteUserKeys.length < 1) { setFormError(inviteCopy.required); setSubmitting(false); return; }
    if (!initialActivity && visibility === "invite" && initialInviteSource === "telegram" && recurrenceMode === "weekly") {
      setFormError("Telegram sharing before creation is available for single events only.");
      setSubmitting(false);
      return;
    }
    if (!initialActivity && recurrenceMode === "weekly") {
      const resolution = resolveWeeklySeriesDates(date, {
        untilDate: recurrenceUntilDate,
        occurrenceCount: recurrenceOccurrenceCount,
      });
      if (!resolution.ok) {
        setFormError(seriesCopy.invalidBoundary);
        setSubmitting(false);
        return;
      }
    }
    const priceError = validateEventPrice(price, t);
    if (priceError) {
      setPriceError(priceError);
      setFormError("");
      setSubmitting(false);
      return;
    }

    const activity: NewActivity = {
      type: categoryId === "sport" ? "sport" : "custom",
      categoryId,
      activityText,
      titleText: activityText,
      descriptionText: rawDescription,
      date,
      time: String(data.get("time")),
      cityId,
      address: rawAddress,
      locationUrl: rawLocationUrl || undefined,
      participantNote: rawParticipantNote || undefined,
      price,
      capacity,
      visibility,
      metadata: {
        ...(categoryId === "sport" ? { sport: sportMetadataFromForm(data, activityText) } : {}),
        ...(recurringInviteAutomation && selectedInitialInviteUserKeys.length > 0 ? { initialInviteUserKeys: [...selectedInitialInviteUserKeys] } : {}),
        ...(recurringInviteAutomation ? {
          recurringInvite: {
            enabled: true as const,
            cadence: "weekly" as const,
            leadDays: 2 as const,
            autoInvitePreviousJoined: true,
            seriesKey: crypto.randomUUID(),
            occurrence: 1,
            invitedUserKeys: [],
          },
        } : {}),
      },
    };
    try {
      let id: string;
      if (initialActivity) {
        if (initialActivity.seriesId) {
          if (!seriesEditScope) throw new Error("Recurring Activity edit scope is required");
          id = await updateActivitySeriesOccurrence(initialActivity.id, activity, seriesEditScope);
        } else {
          id = await updateActivity(initialActivity.id, activity);
        }
      } else if (recurringInviteAutomation) {
        id = await createActivity(activity);
      } else if (recurrenceMode === "weekly") {
        const boundary = {
          untilDate: recurrenceUntilDate,
          occurrenceCount: recurrenceOccurrenceCount,
        };
        const fingerprint = JSON.stringify({ activity, boundary });
        if (!seriesIdempotencyRef.current || seriesIdempotencyRef.current.fingerprint !== fingerprint) {
          seriesIdempotencyRef.current = { fingerprint, key: createActivitySeriesIdempotencyKey() };
        }
        const result = await createWeeklyActivitySeries({
          ...activity,
          ...boundary,
          idempotencyKey: seriesIdempotencyRef.current.key,
        });
        id = result.activityIds[0] || "";
        if (!id) throw new Error("Weekly activity series returned no occurrences");
      } else {
        id = await createActivity(activity);
      }
      if (!initialActivity && visibility === "invite" && initialInviteSource === "team") {
        try {
          const inviteResult = await sendInitialActivityInvites(id, selectedInitialInviteUserKeys);
          if (inviteResult.sent < 1) throw new Error("initial_activity_invite_required");
        } catch {
          try {
            await deleteActivity(id);
          } catch {
            // Preserve the original invite failure as the user-visible create error.
          }
          throw new Error("initial_activity_invite_required");
        }
      }

      const setupFailures: EventChannelSetupFailures = { activityChat: false, telegramTopic: false };
      if (!initialActivity && activityChatChoice === "yes") {
        try {
          await ensureActivityChat(id);
        } catch {
          setupFailures.activityChat = true;
        }
      }
      if (!initialActivity && telegramTopicChoice === "yes") {
        try {
          await createEventForumTopic(id);
        } catch {
          setupFailures.telegramTopic = true;
        }
      }
      if (!initialActivity && visibility === "invite" && initialInviteSource === "telegram") { const opened = await openPreparedTelegramEventInvite(id, language); if (!opened) { const inviteUrl=buildTelegramActivityInviteUrl(id,telegramBotUsername,telegramAppName) || buildBrowserActivityInviteUrl(id,window.location.origin); const shareUrl=buildTelegramShareUrl(inviteUrl,inviteSourceCopy.share(activityText)); const webApp=getTelegramWebApp(); if(webApp?.openTelegramLink)webApp.openTelegramLink(shareUrl); else window.location.assign(shareUrl); } }
      rememberEventLocation(rawAddress, rawLocationUrl);
      setSelectedCity(cityId);
      seriesIdempotencyRef.current = null;
      onCreated(id, setupFailures);
      if (!initialActivity) event.currentTarget.reset();
    } catch {
      setFormError(t.publishError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="page-section create-page">
      <button className="back-button" onClick={onCancel} type="button"><ArrowLeft size={20} /></button>
      <div className="page-title">{initialActivity ? <Pencil /> : <Plus />}<div><h1>{initialActivity ? t.edit : t.createTitle}</h1><p>{t.createHint}</p></div></div>
      <form className="create-form" ref={formRef} onSubmit={submit}>
        <div className="template-row" aria-label={t.quickTemplates}>
          <span>{t.quickTemplates}</span>
          <div
            data-no-tab-swipe
            onPointerDown={handleTemplatePointerDown}
            onPointerMove={handleTemplatePointerMove}
            onPointerUp={finishTemplateGesture}
            onPointerCancel={finishTemplateGesture}
          >
            {quickTemplates.map((template) => (
              <button key={template.id} onClick={() => handleTemplateClick(template)} type="button">
                {template.icon} {template.label}
              </button>
            ))}
          </div>
        </div>
        <label><span>{t.category}</span><select name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required>{createCategories.map((category) => <option key={category.id} value={category.id}>{category.icon} {category.name[language]}</option>)}</select></label>
        <label><span>{t.activity}</span><select key={`${categoryId}-${language}`} name="activityText" defaultValue={seed?.categoryId === categoryId ? stripLeadingEmoji(seed.activity[language]) : undefined} required>{(createActivityOptions[categoryId] || []).map((option) => <option key={`${option.icon}-${option.name[language]}`} value={option.name[language]}>{option.icon} {option.name[language]}</option>)}</select></label>
        {categoryId === "sport" && (
          <Suspense fallback={<div className="sport-create-panel">{t.loadingEvents}</div>}>
            <LazySportCreateFields language={language} initialSport={initialSport} />
          </Suspense>
        )}
        <label><span>{t.description}</span><textarea name="descriptionText" rows={4} defaultValue={seed?.description[language]} maxLength={MAX_EVENT_DESCRIPTION_LENGTH} required /></label>
        <div className="form-row">
          <label><span>{t.date}</span><input name="date" type="date" min={today} defaultValue={initialActivity?.date || (copySeed ? "" : today)} required /></label>
          <label><span>{t.time}</span><input name="time" type="time" defaultValue={initialActivity?.time || (copySeed ? "" : "18:00")} required /></label>
        </div>
        <label><span>{t.city}</span><select name="cityId" value={cityId} onChange={(event) => {
          const nextCityId = event.target.value;
          const oldAutoUrl = buildEventLocationUrl(addressValue, selectedCity.name[language]);
          const nextCityName = getCity(nextCityId).name[language];
          setCityId(nextCityId);
          if (!locationUrlValue || locationUrlValue === oldAutoUrl) setLocationUrlValue(buildEventLocationUrl(addressValue, nextCityName));
        }} required>{cities.map((city) => <option key={city.id} value={city.id}>{city.name[language]}</option>)}</select></label>
        <label><span>{t.address}</span><input name="address" list="saved-event-locations" value={addressValue} onChange={(event) => {
          const nextAddress = event.target.value;
          const previousAutoUrl = buildEventLocationUrl(addressValue, selectedCity.name[language]);
          const saved = savedLocations.find((item) => item.address.toLocaleLowerCase() === nextAddress.trim().toLocaleLowerCase());
          setAddressValue(nextAddress);
          if (saved?.locationUrl) setLocationUrlValue(saved.locationUrl);
          else if (!locationUrlValue || locationUrlValue === previousAutoUrl) setLocationUrlValue(buildEventLocationUrl(nextAddress, selectedCity.name[language]));
        }} maxLength={MAX_EVENT_ADDRESS_LENGTH} required /></label>
        <datalist id="saved-event-locations">{savedLocations.map((item) => <option key={item.address} value={item.address} />)}</datalist>
        <label><span>{t.locationUrl}</span><input name="locationUrl" type="url" value={locationUrlValue} onChange={(event) => setLocationUrlValue(event.target.value)} placeholder={t.locationPlaceholder} /></label>
        <label><span>{t.participantNote}</span><textarea name="participantNote" rows={3} defaultValue={seed?.participantNote} maxLength={MAX_EVENT_NOTE_LENGTH} placeholder={t.participantNotePlaceholder} /></label>
        <div className="form-row">
          <label className="price-field"><span>{t.price}</span><input name="price" type="number" min="0" max={MAX_EVENT_PRICE} defaultValue={seed?.price ?? 0} onInput={(event) => setPriceError(validateEventPrice(Number(event.currentTarget.value), t))} onChange={(event) => setPriceError(validateEventPrice(Number(event.currentTarget.value), t))} required /><small className="field-error">{priceError || t.priceTooHigh}</small></label>
          <label><span>{t.capacity}</span><input name="capacity" type="number" min={MIN_EVENT_CAPACITY} max={MAX_EVENT_CAPACITY} defaultValue={seed?.capacity || 8} required /></label>
        </div>
        <fieldset>
          <legend>{t.visibility}</legend>
          <div className="segmented">
            <label><input name="visibility" type="radio" value="public" checked={visibility === "public"} onChange={() => setVisibility("public")} /><span>{t.public}</span></label>
            <label><input name="visibility" type="radio" value="private" checked={visibility === "private"} onChange={() => setVisibility("private")} /><span>{t.private}</span></label>
            <label><input name="visibility" type="radio" value="invite" checked={visibility === "invite"} onChange={() => setVisibility("invite")} /><span>{t.invite}</span></label>
          </div>
        </fieldset>
        {!initialActivity && visibility === "invite" ? (
          <fieldset>
            <legend>{inviteCopy.title}</legend>
            <small>{inviteSourceCopy.hint}</small>
            <div className="segmented">
              <label><input name="initialInviteSource" type="radio" value="team" checked={initialInviteSource === "team"} onChange={() => selectInitialInviteSource("team")} /><span>{inviteSourceCopy.team}</span></label>
              <label><input name="initialInviteSource" type="radio" value="telegram" checked={initialInviteSource === "telegram"} onChange={() => selectInitialInviteSource("telegram")} /><span>{inviteSourceCopy.telegram}</span></label>
            </div>
            {initialInviteSource === "team" ? <>
              <button className="telegram-close-button compact" type="button" onClick={() => setInitialInvitePickerOpen(true)} disabled={submitting || initialInviteLoading}>{initialInviteLoading ? inviteCopy.loading : invitePickerCopy.choose}</button>
              {selectedInitialInviteUserKeys.length > 0 ? <small>{invitePickerCopy.selected(selectedInitialInviteUserKeys.length)}</small> : null}
              {!initialInviteLoading && initialInviteCandidates.length < 1 ? <div className="initial-invite-empty"><div className="form-error">{inviteCopy.empty}</div></div> : null}
              {selectedInitialInviteUserKeys.length < 1 ? <small className="field-error">{inviteCopy.required}</small> : null}
            </> : null}
            {initialInviteSource === "telegram" ? <small>{inviteSourceCopy.telegramHint}</small> : null}
            {!initialInviteSource ? <small className="field-error">{inviteSourceCopy.required}</small> : null}
          </fieldset>
        ) : null}
        {initialInvitePickerOpen && !initialActivity && visibility === "invite" && initialInviteSource === "team" ? (
          <div className="sheet-backdrop" onMouseDown={() => setInitialInvitePickerOpen(false)}>
            <article className="activity-sheet" role="dialog" aria-modal="true" aria-label={inviteCopy.title} onMouseDown={(event) => event.stopPropagation()}>
              <div className="sheet-handle" />
              <button className="sheet-close" onClick={() => setInitialInvitePickerOpen(false)} type="button" aria-label={t.close} disabled={submitting}><X /></button>
              <div className="page-title"><div><h1>{inviteCopy.title}</h1><p>{inviteCopy.hint}</p></div></div>
              {initialInviteCandidates.length > 0 ? (
                <div className="interest-picker">
                  <div>
                    {initialInviteCandidates.map((candidate) => (
                      <label key={candidate.userKey}>
                        <input
                          type="checkbox"
                          checked={selectedInitialInviteUserKeys.includes(candidate.userKey)}
                          onChange={() => toggleInitialInviteUser(candidate.userKey)}
                          disabled={submitting}
                        />
                        <span>{candidate.avatarCode || "GI"} {candidate.displayName}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : <div className="initial-invite-empty"><div className="form-error">{inviteCopy.empty}</div></div>}
              <button className="publish-button" type="button" onClick={() => setInitialInvitePickerOpen(false)} disabled={submitting || selectedInitialInviteUserKeys.length < 1}>
                {invitePickerCopy.done}
              </button>
            </article>
          </div>
        ) : null}
        {!initialActivity ? (
          <>
            <fieldset>
              <legend>{seriesCopy.legend}</legend>
              <div className="segmented">
                <label><input name="recurrenceMode" type="radio" value="none" checked={recurrenceMode === "none"} onChange={() => setRecurrenceMode("none")} /><span>{seriesCopy.none}</span></label>
                <label><input name="recurrenceMode" type="radio" value="weekly" checked={recurrenceMode === "weekly"} onChange={() => setRecurrenceMode("weekly")} /><span>{seriesCopy.weekly}</span></label>
              </div>
            </fieldset>
            {recurrenceMode === "weekly" ? (
              <fieldset>
                <legend>{seriesCopy.boundaryLegend}</legend>
                <div className="segmented">
                  <label><input name="recurrenceBoundary" type="radio" value="untilDate" checked={recurrenceBoundary === "untilDate"} onChange={() => setRecurrenceBoundary("untilDate")} /><span>{seriesCopy.untilDate}</span></label>
                  <label><input name="recurrenceBoundary" type="radio" value="occurrenceCount" checked={recurrenceBoundary === "occurrenceCount"} onChange={() => setRecurrenceBoundary("occurrenceCount")} /><span>{seriesCopy.occurrenceCount}</span></label>
                </div>
                <div className="form-row">
                  {recurrenceBoundary === "untilDate"
                    ? <label><span>{seriesCopy.untilDate}</span><input name="recurrenceUntilDate" type="date" min={today} required /></label>
                    : <label><span>{seriesCopy.occurrenceCount}</span><input name="recurrenceOccurrenceCount" type="number" min="1" max={MAX_WEEKLY_SERIES_OCCURRENCES} defaultValue="4" required /></label>}
                </div>
              </fieldset>
            ) : null}
            {recurrenceMode === "weekly" && visibility === "invite" && initialInviteSource === "team" ? (
              <fieldset>
                <legend>{seriesCopy.inviteAutomationLegend}</legend>
                <div className="segmented">
                  <label><input name="recurringInviteAutomation" type="radio" value="yes" defaultChecked /><span>{seriesCopy.inviteAutomationYes}</span></label>
                  <label><input name="recurringInviteAutomation" type="radio" value="no" /><span>{seriesCopy.inviteAutomationNo}</span></label>
                </div>
                <small>{seriesCopy.inviteAutomationHint}</small>
              </fieldset>
            ) : null}
            <fieldset>
              <legend>{channelCreateCopy.activityChatLegend}</legend>
              <div className="segmented">
                <label><input name="activityChatChoice" type="radio" value="yes" required /><span>{channelCreateCopy.yes}</span></label>
                <label><input name="activityChatChoice" type="radio" value="no" required /><span>{channelCreateCopy.no}</span></label>
              </div>
            </fieldset>
            <fieldset>
              <legend>{channelCreateCopy.telegramTopicLegend}</legend>
              <div className="segmented">
                <label><input name="telegramTopicChoice" type="radio" value="yes" required /><span>{channelCreateCopy.yes}</span></label>
                <label><input name="telegramTopicChoice" type="radio" value="no" required /><span>{channelCreateCopy.no}</span></label>
              </div>
            </fieldset>
            {recurrenceMode === "weekly" ? <small>{channelCreateCopy.firstOccurrenceOnly}</small> : null}
          </>
        ) : null}
        {formError && <div className="form-error">{formError}</div>}
        <button className="publish-button" type="submit" disabled={submitting || Boolean(priceError) || (!initialActivity && visibility === "invite" && (!initialInviteSource || (initialInviteSource === "team" && (initialInviteLoading || selectedInitialInviteUserKeys.length < 1))))}>{initialActivity ? <Pencil size={20} /> : <Sparkles size={20} />}{submitting ? "…" : initialActivity ? t.save : t.publish}</button>
      </form>
    </section>
  );
}

type LocalProfile = {
  name: string;
  bio: string;
  cityId: string;
  avatar: string;
  registeredAt: string;
  favoriteActivities: string[];
};

const avatarOptions = ["GI", "GO", "IRL", "🏐", "🎉", "🌿"];
const maxAvatarBytes = 5 * 1024 * 1024;
const profilePolishCopy: Record<Language, { title: string; hint: string; upload: string; formats: string; invalid: string }> = {
  ru: { title: "Профиль", hint: "Настройте профиль и интересы", upload: "Нажмите или перетащите фото", formats: "JPG или PNG до 5 МБ", invalid: "Выберите JPG или PNG размером до 5 МБ" },
  uk: { title: "Профіль", hint: "Налаштуйте профіль та інтереси", upload: "Натисніть або перетягніть фото", formats: "JPG або PNG до 5 МБ", invalid: "Виберіть JPG або PNG розміром до 5 МБ" },
  cs: { title: "Profil", hint: "Nastavte profil a zájmy", upload: "Klikněte nebo přetáhněte fotku", formats: "JPG nebo PNG do 5 MB", invalid: "Vyberte JPG nebo PNG do 5 MB" },
  en: { title: "Profile", hint: "Set up your profile and interests", upload: "Click or drag a photo here", formats: "JPG or PNG up to 5 MB", invalid: "Choose a JPG or PNG up to 5 MB" },
  pl: { title: "Profile", hint: "Set up your profile and interests", upload: "Click or drag a photo here", formats: "JPG or PNG up to 5 MB", invalid: "Choose a JPG or PNG up to 5 MB" },
  sk: { title: "Profil", hint: "Nastavte profil a zájmy", upload: "Klikněte nebo přetáhněte fotku", formats: "JPG nebo PNG do 5 MB", invalid: "Vyberte JPG nebo PNG do 5 MB" },
};

const loadProfile = (fallbackName: string, fallbackCityId: string): LocalProfile => {
  const stored = localStorage.getItem("go-irl-profile");
  const registeredAt = localStorage.getItem("go-irl-registered-at") || new Date().toISOString();
  localStorage.setItem("go-irl-registered-at", registeredAt);
  if (!stored) return { name: fallbackName, bio: "", cityId: fallbackCityId, avatar: "GI", registeredAt, favoriteActivities: [] };

  try {
    const parsed = JSON.parse(stored) as Partial<LocalProfile>;
    return {
      name: parsed.name || fallbackName,
      bio: parsed.bio || "",
      cityId: parsed.cityId || fallbackCityId,
      avatar: parsed.avatar || "GI",
      registeredAt: parsed.registeredAt || registeredAt,
      favoriteActivities: Array.isArray(parsed.favoriteActivities) ? parsed.favoriteActivities : [],
    };
  } catch {
    return { name: fallbackName, bio: "", cityId: fallbackCityId, avatar: "GI", registeredAt, favoriteActivities: [] };
  }
};

type ProfileViewState = {
  name: string;
  bio: string;
  cityId: string;
  avatar: string;
  avatarPath: string | null;
  avatarCode: string | null;
  registeredAt: string;
  favoriteActivities: string[];
  isPublic: boolean;
  showFavorites: boolean;
};

const createFallbackProfileViewState = (name: string, cityId: string): ProfileViewState => ({
  name,
  bio: "",
  cityId,
  avatar: "GI",
  avatarPath: null,
  avatarCode: "GI",
  registeredAt: new Date().toISOString(),
  favoriteActivities: [],
  isPublic: true,
  showFavorites: true,
});

const mapProfileViewState = (profile: UserProfile, avatar: string): ProfileViewState => ({
  name: profile.displayName,
  bio: profile.bio,
  cityId: profile.cityId,
  avatar: avatar || profile.avatarCode || "GI",
  avatarPath: profile.avatarPath,
  avatarCode: profile.avatarCode,
  registeredAt: profile.createdAt,
  favoriteActivities: profile.favoriteActivityIds,
  isPublic: profile.isPublic,
  showFavorites: profile.showFavorites,
});

const isProfileAvatarImage = (value: string) => value.startsWith("data:image/") || /^https?:\/\//.test(value);

function ProfileView({ language, onOpen, onJoin, onRepeat, onCloseMiniApp }: { language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void; onRepeat: (activity: Activity) => void; onCloseMiniApp: () => void }) {
  const { activities, organizerHistory, organizerHistoryError, participantHistory, participantHistoryError, joinedIds, pendingIds, loading, syncError, selectedCityId, setSelectedCity } = useAppStore();
  const [editing, setEditing] = useState(false);
  const t = getTranslation(language);
  const tgUser = getTelegramWebApp()?.initDataUnsafe?.user;
  const fallbackName = [tgUser?.first_name, tgUser?.last_name].filter(Boolean).join(" ") || t.guestName;
  const identity = getCurrentAuthIdentity();
  const identityKey = identity?.source === "trusted-telegram" ? identity.user.userKey : getUserKey();
  const repository = useMemo<ProfileRepository>(() => createProfileRepository({
    identity,
    supabaseClient: supabase,
    storage: localStorage,
    fallbackDisplayName: fallbackName,
    fallbackCityId: selectedCityId,
  }), [fallbackName, identityKey, selectedCityId]);
  const [profile, setProfile] = useState<ProfileViewState>(() => createFallbackProfileViewState(fallbackName, selectedCityId));
  const [avatarDraft, setAvatarDraft] = useState(profile.avatar);
  const [avatarPathDraft, setAvatarPathDraft] = useState<string | null>(profile.avatarPath);
  const [avatarCodeDraft, setAvatarCodeDraft] = useState<string | null>(profile.avatarCode);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState("");
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState(false);
  const userKey = getUserKey();
  const city = getCity(profile.cityId);
  const now = new Date();
  const history = buildOrganizerEventHistory([...activities, ...organizerHistory], userKey, now);
  const upcoming = activities.filter((item) => !isActivityFinished(item, now) && item.seriesOccurrenceStatus !== "cancelled");
  const organized = upcoming.filter((item) => item.organizerKey === userKey);
  const participating = upcoming.filter((item) => joinedIds.includes(item.id) && item.organizerKey !== userKey);
  const pendingRequests = upcoming.filter((item) => pendingIds.includes(item.id));
  const activeEvents = upcoming.filter((item) => item.organizerKey === userKey || joinedIds.includes(item.id) || pendingIds.includes(item.id));
  const confirmedCount = participantHistory.filter((entry) => entry.resolution === "attended").length;
  const registeredCount = participantHistory.length;
  const registeredLabel = new Intl.DateTimeFormat(localeByLanguage[language], { day: "numeric", month: "short", year: "numeric" }).format(safeDate(profile.registeredAt));
  const favoriteOptions = favoriteActivityOptions(language);
  const selectedFavorites = favoriteOptions.filter((option) => profile.favoriteActivities.includes(option.id));
  const profileCopy = profilePolishCopy[language];

  useEffect(() => {
    let active = true;
    setProfileLoading(true);
    setProfileError(false);
    void repository.loadOwnProfile()
      .then(async (loaded) => {
        if (!active) return;
        if (!loaded) {
          const fallback = createFallbackProfileViewState(fallbackName, selectedCityId);
          setProfile(fallback);
          setAvatarDraft(fallback.avatar);
          setAvatarPathDraft(null);
          setAvatarCodeDraft("GI");
          return;
        }
        const resolvedAvatar = loaded.avatarPath
          ? await repository.resolveAvatarUrl(loaded.avatarPath)
          : loaded.avatarCode || "GI";
        if (!active) return;
        const next = mapProfileViewState(loaded, resolvedAvatar);
        setProfile(next);
        setAvatarDraft(next.avatar);
        setAvatarPathDraft(next.avatarPath);
        setAvatarCodeDraft(next.avatarCode);
      })
      .catch(() => { if (active) setProfileError(true); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [fallbackName, repository, selectedCityId]);

  const processAvatarFile = async (file?: File) => {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type) || file.size > maxAvatarBytes) {
      setAvatarError(profileCopy.invalid);
      return;
    }

    setAvatarError("");
    setAvatarBusy(true);
    try {
      const cropped = await openAvatarCropper(file);
      if (!cropped) return;
      const stored = await repository.uploadAvatar(cropped);
      const display = stored.startsWith("data:image/") ? stored : await repository.resolveAvatarUrl(stored);
      setAvatarDraft(display);
      setAvatarPathDraft(stored);
      setAvatarCodeDraft(null);
    } catch {
      setAvatarError(profileCopy.invalid);
    } finally {
      setAvatarBusy(false);
    }
  };

  const selectAvatarCode = (avatar: string) => {
    setAvatarDraft(avatar);
    setAvatarPathDraft(null);
    setAvatarCodeDraft(avatar);
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const draft: UserProfileDraft = {
      displayName: String(data.get("profileName") || fallbackName).trim() || fallbackName,
      bio: String(data.get("profileBio") || "").trim(),
      cityId: String(data.get("profileCity") || selectedCityId),
      avatarPath: avatarPathDraft,
      avatarCode: avatarCodeDraft,
      isPublic: profile.isPublic,
      showFavorites: profile.showFavorites,
      favoriteActivityIds: data.getAll("favoriteActivities").map(String),
    };
    setAvatarBusy(true);
    setProfileError(false);
    try {
      const saved = await repository.saveOwnProfile(draft);
      const resolvedAvatar = saved.avatarPath
        ? await repository.resolveAvatarUrl(saved.avatarPath)
        : saved.avatarCode || "GI";
      const next = mapProfileViewState(saved, resolvedAvatar);
      setProfile(next);
      setAvatarDraft(next.avatar);
      setAvatarPathDraft(next.avatarPath);
      setAvatarCodeDraft(next.avatarCode);
      setSelectedCity(next.cityId);
      setEditing(false);
      notifyTelegram("success");
    } catch {
      setProfileError(true);
      notifyTelegram("error");
    } finally {
      setAvatarBusy(false);
    }
  };

  const renderProfileSection = (section: ProfilePanelSection) => {
    if (section === "preferences") return <ProfilePreferences language={language} />;

    if (section === "diagnostics") {
      return (
        <div className="profile-diagnostics">
          {(syncError || profileError) && <div className="details-error profile-error"><ShieldCheck /><span>{t.databaseError}</span></div>}
          <button className="telegram-close-button" onClick={onCloseMiniApp} type="button">{t.backToTelegram}</button>
        </div>
      );
    }

    if (section === "my-go-irl") {
      return (
        <div className="profile-my-go-irl">
          {(loading || profileLoading) && <ProfileSkeleton />}
          {(syncError || profileError) && <div className="details-error profile-error"><ShieldCheck /><span>{t.databaseError}</span></div>}
          <SectionHeader title={t.favoriteActivities} />
          {selectedFavorites.length ? (
            <div className="profile-interest-list">
              {selectedFavorites.map((option) => <span key={option.id}>{option.label}</span>)}
            </div>
          ) : (
            <EmptyState text={t.noFavoriteActivities} />
          )}
          <SectionHeader title={t.profileStats} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
            <ProfileStatButton icon={<Star size={18} />} value={organized.length + history.length} label={t.createdEvents} target="profile-organizing" />
            <ProfileStatButton icon={<UserRoundCheck size={18} />} value={confirmedCount + "/" + registeredCount} label={t.visitedEvents} target="profile-participant-history" />
            <ProfileStatButton icon={<Zap size={18} />} value={activeEvents.length} label={t.activeEvents} target="profile-my-events" />
            <ProfileStatButton icon={<Clock3 size={18} />} value={pendingRequests.length} label={t.pendingRequests} target="profile-pending" />
          </div>
          <div id="profile-my-events" style={{ scrollMarginTop: 120 }}><SectionHeader title={t.myEvents} /></div>
          <ProfileEventGroup id="profile-organizing" title={t.organizing} activities={organized} language={language} emptyText={t.noOrganizedEvents} onOpen={onOpen} onJoin={onJoin} />
          <ProfileEventGroup id="profile-participating" title={t.participating} activities={participating} language={language} emptyText={t.noJoinedEvents} onOpen={onOpen} onJoin={onJoin} />
          <ProfileEventGroup id="profile-pending" title={t.waitingDecision} activities={pendingRequests} language={language} emptyText={t.noPendingRequests} onOpen={onOpen} onJoin={onJoin} />
          <ParticipantHistoryGroup entries={participantHistory} language={language} loading={loading} error={participantHistoryError} onOpen={onOpen} />
          <OrganizerHistoryGroup activities={history} language={language} loading={loading} error={organizerHistoryError} onOpen={onOpen} onRepeat={onRepeat} />
          <button className="telegram-close-button" onClick={onCloseMiniApp} type="button">{t.backToTelegram}</button>
        </div>
      );
    }

    return (
      <div className="profile-identity">
        {(loading || profileLoading) && <ProfileSkeleton />}
        {(syncError || profileError) && <div className="details-error profile-error"><ShieldCheck /><span>{t.databaseError}</span></div>}
        {!editing && <div className="profile-hero">
          <div className="profile-avatar">{isProfileAvatarImage(profile.avatar) ? <img src={profile.avatar} alt={t.avatar} /> : profile.avatar}</div>
          <div className="profile-main">
            <div className="profile-kicker"><MapPin />{city.name[language]}</div>
            <h1>{profile.name}</h1>
            <p>{profile.bio || t.profileBioFallback}</p>
            <small>{t.registeredAt}: {registeredLabel}</small>
          </div>
          <button className="profile-edit-button" onClick={() => setEditing(true)} type="button"><Pencil size={18} />{t.editProfile}</button>
        </div>}
        {editing && (
          <form id="profile-edit-form" className="profile-edit-form" onSubmit={saveProfile}>
            <button
              className="profile-edit-close"
              onClick={() => {
                setAvatarDraft(profile.avatar);
                setAvatarPathDraft(profile.avatarPath);
                setAvatarCodeDraft(profile.avatarCode);
                setAvatarError("");
                setEditing(false);
              }}
              type="button"
              aria-label={t.close}
              disabled={avatarBusy}
            ><X /></button>
            <div className="profile-edit-intro">
              <h1>{profileCopy.title}</h1>
              <p>{profileCopy.hint}</p>
              <label className={`profile-edit-avatar${avatarBusy ? " is-busy" : ""}`}>
                <input type="file" accept="image/jpeg,image/png" disabled={avatarBusy} aria-label={t.avatar} onChange={(event) => {
                  const input = event.currentTarget;
                  void processAvatarFile(input.files?.[0]).finally(() => { input.value = ""; });
                }} />
                {isProfileAvatarImage(avatarDraft) ? <img src={avatarDraft} alt={t.avatar} /> : <span>{avatarDraft}</span>}
                <i aria-hidden="true"><Camera size={20} /></i>
              </label>
            </div>
            <label><span>{t.name}</span><input name="profileName" defaultValue={profile.name} required /></label>
            <label><span>{t.shortBio}</span><textarea name="profileBio" rows={3} defaultValue={profile.bio} placeholder={t.profileBioPlaceholder} /></label>
            <label><span>{t.city}</span><select name="profileCity" defaultValue={profile.cityId}>{cities.map((item) => <option key={item.id} value={item.id}>{item.name[language]}</option>)}</select></label>
            <div className="interest-picker">
              <span>{t.favoriteActivities}</span>
              <p>{t.favoriteActivitiesHint}</p>
              <div>
                {favoriteOptions.map((option) => (
                  <label key={option.id}>
                    <input name="favoriteActivities" type="checkbox" value={option.id} defaultChecked={profile.favoriteActivities.includes(option.id)} />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="profile-avatar-choice-label">{t.avatar}</div>
            <div className="avatar-picker" role="radiogroup" aria-label={t.avatar}>
              {avatarOptions.map((avatar) => (
                <label key={avatar}>
                  <input name="profileAvatar" type="radio" value={avatar} defaultChecked={profile.avatarCode === avatar} onChange={() => selectAvatarCode(avatar)} />
                  <span>{avatar}</span>
                </label>
              ))}
            </div>
            {avatarError && <div className="profile-avatar-error" role="alert">{avatarError}</div>}
            <button className="publish-button" type="submit" disabled={avatarBusy}><Pencil size={18} />{avatarBusy ? "…" : t.save}</button>
          </form>
        )}
      </div>
    );
  };

  return (
    <section className={`page-section profile-page${editing ? " is-editing" : ""}`}>
      <ProfilePanel
        language={language}
        editing={editing}
        renderSection={renderProfileSection}
        onSignOut={canSignOutFromGoIrlWeb() ? signOutGoIrlOnThisSite : undefined}
      />
    </section>
  );
}

const organizerHistoryCopy: Record<Language, { title: string; empty: string; remove: string; confirm: string; failed: string }> = {
  ru: { title: "Прошедшие события", empty: "У вас пока нет завершённых событий.", remove: "Удалить из истории", confirm: "Удалить событие из истории на этом устройстве?", failed: "Не удалось сохранить изменение." },
  uk: { title: "Минулі події", empty: "У вас поки немає завершених подій.", remove: "Видалити з історії", confirm: "Видалити подію з історії на цьому пристрої?", failed: "Не вдалося зберегти зміну." },
  cs: { title: "Minulé události", empty: "Zatím nemáte žádné dokončené události.", remove: "Odebrat z historie", confirm: "Odebrat událost z historie na tomto zařízení?", failed: "Změnu se nepodařilo uložit." },
  en: { title: "Past events", empty: "You have no completed events yet.", remove: "Remove from history", confirm: "Remove this event from history on this device?", failed: "Could not save the change." },
  pl: { title: "Minione wydarzenia", empty: "Nie masz jeszcze zakończonych wydarzeń.", remove: "Usuń z historii", confirm: "Usunąć wydarzenie z historii na tym urządzeniu?", failed: "Nie udało się zapisać zmiany." },
  sk: { title: "Minulé udalosti", empty: "Zatiaľ nemáte žiadne dokončené udalosti.", remove: "Odstrániť z histórie", confirm: "Odstrániť udalosť z histórie na tomto zariadení?", failed: "Zmenu sa nepodarilo uložiť." },
};

function OrganizerHistoryGroup({ activities, language, loading, error, onOpen, onRepeat }: { activities: Activity[]; language: Language; loading: boolean; error: boolean; onOpen: OpenActivity; onRepeat: (activity: Activity) => void }) {
  const t = getTranslation(language);
  const copy = organizerHistoryCopy[language];
  const storageKey = "go-irl-hidden-organizer-history:" + getUserKey();
  const [revision, setRevision] = useState(0);
  const [saveError, setSaveError] = useState(false);
  const hidden = useMemo(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(storageKey) || "[]");
      return new Set<string>(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
    } catch { return new Set<string>(); }
  }, [storageKey, revision]);
  const visible = activities.filter((activity) => !hidden.has(activity.id));
  const remove = (activity: Activity) => {
    if (activity.organizerKey !== getUserKey() || !window.confirm(copy.confirm)) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify([...hidden, activity.id]));
      setSaveError(false);
      setRevision((value) => value + 1);
    } catch { setSaveError(true); }
  };
  return (
    <section className="profile-event-group" aria-labelledby="organizer-history-title">
      <h3 id="organizer-history-title">{copy.title}</h3>
      {error && <div className="details-error" role="alert"><ShieldCheck /><span>{t.databaseError}</span></div>}
      {saveError && <div className="details-error" role="alert">{copy.failed}</div>}
      {visible.length ? (
        <div className="activity-stack">{visible.map((activity) => (
          <article key={activity.id} className="activity-card sport-card compact-sport-card unified-event-card glass-event-card">
            <EventCardArtwork icon={genericActivityAvatar(activity, language, getActivityCategory(activity).icon)} activity={activity.activity[language]} title={activity.title[language]} />
            <div className="sport-card-top-actions" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
              <button className="sport-coach-action" type="button" aria-label={copy.remove} title={copy.remove} onClick={() => remove(activity)}><Trash2 size={20} /></button>
              <button className="sport-coach-action" type="button" aria-label={t.repeatEvent} title={t.repeatEvent} onClick={() => onRepeat(activity)}><RotateCw size={20} /></button>
            </div>
            <button className="sport-card-main glass-event-card-main" type="button" onClick={() => onOpen(activity)}>
              <h3>{stripLeadingEmoji(activity.activity[language])}</h3>
              <p>{stripLeadingEmoji(activity.title[language])}</p>
            </button>
            <div className="activity-card-details sport-details-grid">
              <EventCardMetaItem icon={<CalendarDays />} caption={t.date} value={compactDateLabel(activity.date, language) + " · " + formatEventTime(activity.time)} />
              <EventCardMetaItem icon={<UsersRound />} caption={t.participants} value={activity.participants + " / " + activity.capacity} />
              <EventCardMetaItem icon={<MapPin />} caption={t.address} value={activity.address || getCity(activity.cityId).name[language]} />
              <OrganizerAvatarAction organizerKey={activity.organizerKey} organizerName={activity.organizer} />
            </div>
            <div className="activity-card-footer compact-sport-actions">
              <button className="sport-coach-action" type="button" onClick={() => onOpen(activity)}>{t.details}</button>
            </div>
          </article>
        ))}</div>
      ) : !loading && !error ? <ProfileCompactEmpty text={copy.empty} /> : null}
    </section>
  );
}

const participantHistoryCopy: Record<Language, { title: string; empty: string; confirmed: string; unconfirmed: string; voided: string }> = {
  ru: { title: "История участия", empty: "Пока нет регистраций на прошедшие события.", confirmed: "Посещение подтверждено", unconfirmed: "Посещение не подтверждено", voided: "Событие не состоялось" },
  uk: { title: "Історія участі", empty: "Поки немає реєстрацій на минулі події.", confirmed: "Відвідування підтверджено", unconfirmed: "Відвідування не підтверджено", voided: "Подія не відбулася" },
  cs: { title: "Historie účasti", empty: "Zatím nemáte registrace na minulé události.", confirmed: "Účast potvrzena", unconfirmed: "Účast nepotvrzena", voided: "Událost se nekonala" },
  en: { title: "Participation history", empty: "No registrations for past events yet.", confirmed: "Attendance confirmed", unconfirmed: "Attendance not confirmed", voided: "Event did not take place" },
  pl: { title: "Historia udziału", empty: "Brak rejestracji na minione wydarzenia.", confirmed: "Obecność potwierdzona", unconfirmed: "Obecność niepotwierdzona", voided: "Wydarzenie się nie odbyło" },
  sk: { title: "História účasti", empty: "Zatiaľ nemáte registrácie na minulé udalosti.", confirmed: "Účasť potvrdená", unconfirmed: "Účasť nepotvrdená", voided: "Udalosť sa nekonala" },
};

function ParticipantHistoryGroup({ entries, language, loading, error, onOpen }: { entries: import("./store").ParticipantHistoryEntry[]; language: Language; loading: boolean; error: boolean; onOpen: OpenActivity }) {
  const t = getTranslation(language);
  const copy = participantHistoryCopy[language];
  return (
    <section id="profile-participant-history" className="profile-event-group" style={{ scrollMarginTop: 120 }}>
      <h3>{copy.title}</h3>
      {error && <div className="details-error" role="alert"><ShieldCheck /><span>{t.databaseError}</span></div>}
      {entries.length ? (
        <div className="activity-stack">{entries.map(({ activity, resolution }) => (
          <article key={activity.id} className="activity-card sport-card compact-sport-card unified-event-card glass-event-card">
            <EventCardArtwork icon={genericActivityAvatar(activity, language, getActivityCategory(activity).icon)} activity={activity.activity[language]} title={activity.title[language]} />
            <button className="sport-card-main glass-event-card-main" type="button" onClick={() => onOpen(activity)}>
              <h3>{stripLeadingEmoji(activity.activity[language])}</h3>
              <p>{stripLeadingEmoji(activity.title[language])}</p>
            </button>
            <div className="activity-card-details sport-details-grid">
              <EventCardMetaItem icon={<CalendarDays />} caption={t.date} value={compactDateLabel(activity.date, language) + " · " + formatEventTime(activity.time)} />
              <EventCardMetaItem icon={<MapPin />} caption={t.address} value={activity.address || getCity(activity.cityId).name[language]} />
              <OrganizerAvatarAction organizerKey={activity.organizerKey} organizerName={activity.organizer} />
            </div>
            <div className="activity-card-footer compact-sport-actions">
              <span role="status" style={{ fontSize: 13, opacity: 0.85 }}>{resolution === "attended" ? copy.confirmed : resolution === "voided" ? copy.voided : copy.unconfirmed}</span>
              <button className="sport-coach-action" type="button" onClick={() => onOpen(activity)}>{t.details}</button>
            </div>
          </article>
        ))}</div>
      ) : !loading && !error ? <ProfileCompactEmpty text={copy.empty} /> : null}
    </section>
  );
}

function ProfileStatButton({ icon, value, label, target }: { icon: React.ReactNode; value: number | string; label: string; target: string }) {
  return <button type="button" aria-label={label + ": " + value} onClick={() => document.getElementById(target)?.scrollIntoView({ block: "start", behavior: "smooth" })} style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, minWidth: 0, minHeight: 64, padding: "8px 2px", border: "1px solid #35373b", borderRadius: 10, background: "#151619", color: "inherit", cursor: "pointer" }}>
    <span style={{ display: "flex", alignItems: "center", gap: 4 }}><span style={{ display: "flex", color: "#62d3df" }}>{icon}</span><strong>{value}</strong></span>
    <span style={{ fontSize: 11, lineHeight: 1.15, overflowWrap: "anywhere", textAlign: "center" }}>{label}</span>
  </button>;
}

function ProfileCompactEmpty({ text }: { text: string }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", opacity: 0.7, fontSize: 14, lineHeight: 1.4 }}><Dices size={18} style={{ flexShrink: 0 }} aria-hidden="true" /><span>{text}</span></div>;
}

function ProfileEventGroup({ id, title, activities, language, emptyText, onOpen, onJoin }: { id: string; title: string; activities: Activity[]; language: Language; emptyText: string; onOpen: OpenActivity; onJoin: (activity: Activity) => void }) {
  return (
    <section id={id} className="profile-event-group" style={{ scrollMarginTop: 120 }}>
      <h3>{title}</h3>
      {activities.length ? (
        <div className="activity-stack">{activities.map((activity) => <ActivityCard key={activity.id} activity={activity} language={language} onOpen={onOpen} onJoin={onJoin} />)}</div>
      ) : (
        <ProfileCompactEmpty text={emptyText} />
      )}
    </section>
  );
}

function ProfileSkeleton() {
  return (
    <div className="profile-skeleton" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

function ActivitySection({ title, activities, language, onOpen, onJoin, icon, urgent = false }: { title: string; activities: Activity[]; language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void; icon?: React.ReactNode; urgent?: boolean }) {
  if (!activities.length) return null;
  return (
    <section className={urgent ? "activity-section urgent-section" : "activity-section"}>
      <SectionHeader title={title} icon={icon} />
      <div className="activity-stack">{activities.map((activity) => <ActivityCard key={activity.id} activity={activity} language={language} onOpen={onOpen} onJoin={onJoin} />)}</div>
    </section>
  );
}

function ActivityCard(props: { activity: Activity; language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void; onOpenMembers?: (activity: Activity) => void; showWeather?: boolean }) {
  if (!isSportExperience(props.activity)) return <GenericActivityCard {...props} />;
  return (
    <Suspense fallback={<GenericActivityCard {...props} />}>
      <LazySportActivityCard {...props} />
    </Suspense>
  );
}

function GenericActivityCard({ activity, language, onOpen, onJoin }: { activity: Activity; language: Language; onOpen: OpenActivity; onJoin: (activity: Activity) => void; showWeather?: boolean }) {
  const { joinedIds, waitingIds, pendingIds } = useAppStore();
  const t = getTranslation(language);
  const category = getActivityCategory(activity);
  const joined = joinedIds.includes(activity.id);
  const waiting = waitingIds.includes(activity.id);
  const pending = pendingIds.includes(activity.id);
  const isOrganizer = activity.organizerKey === getUserKey();
  const full = activity.participants >= activity.capacity;
  const interaction = resolveEventInteractionState({
    isOrganizer,
    isJoined: joined,
    isWaiting: waiting,
    isPending: pending,
    isFull: full,
    visibility: activity.visibility,
    isFinished: isActivityFinished(activity),
    hasWaitingList: false,
  });
  const [membersPreviewOpen, setMembersPreviewOpen] = useState(false);
  const [helperState, setHelperState] = useState<"none" | "requested" | "confirmed">("none");
  const joinedMembers = activity.members.filter((member) => member.status === "joined");
  const pendingRequestCount = isOrganizer
    ? activity.members.filter((member) => member.status === "pending").length
    : 0;
  const shareTitle = stripLeadingEmoji(activity.activity[language]);
  const shareDate = `${compactDateLabel(activity.date, language)}${formatEventTime(activity.time) ? ` · ${formatEventTime(activity.time)}` : ""}`;
  const avatar = genericActivityAvatar(activity, language, category.icon);
  const mapLabel = activity.address.trim() || getCity(activity.cityId).name[language];
  const action = t[eventActionTranslationKey(interaction.primaryAction, "card")];
  const membershipActive = joined || pending || waiting;
  const cardRightLabel = joined || waiting ? t.leave : pending ? t.cancelRequest : action;
  const cardRightDisabled = !membershipActive && interaction.disabled;
  const cardLeftLabel = joined ? t.cardOpenChat : t.details;
  const handleCardLeftAction = () => {
    if (joined) {
      onOpen(activity, { focusChat: true });
      return;
    }
    onOpen(activity);
  };
  const handleCardRightAction = () => {
    if (membershipActive) {
      onJoin(activity);
      return;
    }
    runEventPrimaryAction(interaction.primaryAction, {
      open: () => onOpen(activity),
      openChat: () => onOpen(activity, { focusChat: true }),
      join: () => onJoin(activity),
    });
  };
  const helperAction = isOrganizer
    ? helperState === "confirmed"
      ? eventHelperCardCopy[language].confirmed
      : helperState === "requested"
        ? eventHelperCardCopy[language].requested
        : eventHelperCardCopy[language].needed
    : helperState === "confirmed"
      ? eventHelperCardCopy[language].confirmed
      : t.details;
  const showHelperAction = interaction.showHelperAction && (isOrganizer || helperState === "confirmed");

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void getOrganizerRoleRequestState(activity.id)
        .then((state) => { if (active) setHelperState(state); })
        .catch(() => { if (active) setHelperState("none"); });
    };
    const onChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ activityId?: string }>).detail;
      if (!detail?.activityId || detail.activityId === activity.id) refresh();
    };
    refresh();
    window.addEventListener("go-irl-coach-requests-changed", onChanged);
    return () => {
      active = false;
      window.removeEventListener("go-irl-coach-requests-changed", onChanged);
    };
  }, [activity.id]);
  return (
    <article className="activity-card sport-card compact-sport-card unified-event-card glass-event-card" data-event-membership={eventCardMembership(isOrganizer, joined)} onClick={(event) => { if (shouldOpenEventCard(event)) onOpen(activity); }} >
      <EventCardArtwork icon={avatar} activity={activity.activity[language]} title={activity.title[language]} />
      <div className="sport-card-top-actions">
        {pendingRequestCount > 0 ? (
          <button
            className="event-request-alert"
            type="button"
            aria-label={`${t.requests}: ${pendingRequestCount}`}
            onClick={() => onOpen(activity, { focusRequests: true })}
          >
            <BellDot aria-hidden="true" />
            <span>{pendingRequestCount}</span>
          </button>
        ) : null}
        <CardReminderAction activityId={activity.id} date={activity.date} time={activity.time} />
        <CardShareAction
          title={shareTitle}
          date={shareDate}
          address={activity.address}
          url={activityInviteUrl(activity)}
          label={t.share}
          onTelegramShare={() => sharePreparedTelegramEvent(activity, language)}
        />
      </div>
      <button className="sport-card-main glass-event-card-main" onClick={() => onOpen(activity)} type="button">
        <h3>{shareTitle}</h3>
        <p>{stripLeadingEmoji(activity.title[language]) || mapLabel}</p>
      </button>
      <div className="sport-chip-row">
        <button
          className="sport-card-participants-chip"
          type="button"
          aria-label={`${t.participants}: ${activity.participants} / ${activity.capacity}`}
          aria-expanded={membersPreviewOpen}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setMembersPreviewOpen((open) => !open);
          }}
        ><UsersRound size={16} aria-hidden="true" /><span>{activity.participants} / {activity.capacity}</span></button>
      </div>
      {membersPreviewOpen && (
        <div className="sport-card-members-preview">
          {joinedMembers.length ? joinedMembers.map((member) => (
            <div key={member.userKey} className="sport-card-member-preview-row">
              <span className="sport-card-member-avatar">{member.name?.slice(0, 2).toUpperCase() || "GO"}</span>
              <span className="sport-card-member-name">{member.name || "GO IRL User"}</span>
            </div>
          )) : <div className="sport-card-members-empty">{t.noParticipants || "Пока никого нет"}</div>}
        </div>
      )}
      <EventWeatherStrip activity={activity} language={language} enabled={isOutdoorGenericActivity(activity)} />
      <div className="activity-card-details sport-details-grid">
        <EventCardMetaItem icon={<CalendarDays />} caption={t.date} value={shareDate} ariaLabel={t.addToGoogleCalendar} onClick={() => openActivityCalendar(activity, language)} />
        <EventCardMetaItem icon={<Ticket />} caption={t.price.split(",")[0]} value={activity.price ? `${activity.price} Kč` : t.free} />
        <EventCardMetaItem icon={<MapPin />} caption={t.address} value={mapLabel} ariaLabel={`${t.address}: ${mapLabel}`} onClick={() => openActivityMap(activity)} />
        <OrganizerAvatarAction organizerKey={activity.organizerKey} organizerName={activity.organizer} />
      </div>
      <div className="activity-card-footer compact-sport-actions">
        {joined
          ? <button className="sport-coach-action" onClick={handleCardLeftAction} type="button"><UsersRound size={18} /><span>{cardLeftLabel}</span></button>
          : showHelperAction
            ? <button className="sport-coach-action" onClick={() => onOpen(activity)} type="button"><UsersRound size={18} /><span>{helperAction}</span></button>
            : <EventDetailsAction label={t.details} onClick={() => onOpen(activity)} />}
        <button className={membershipActive ? "card-join card-leave" : interaction.canJoin && !pending ? "card-join" : "card-join secondary"} onClick={handleCardRightAction} type="button" disabled={cardRightDisabled}>
          {cardRightLabel}
        </button>
      </div>
    </article>
  );
}

type ActivitySheetProps = {
  activity: Activity;
  language: Language;
  cityName: string;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onJoin: (activity: Activity) => void;
  onCalendar: (activity: Activity) => void;
  onEdit: (activity: Activity) => void;
  onCopy: (activity: Activity) => void;
  onDelete: (activity: Activity) => void;
  onCloseMiniApp: () => void;
  onNotice: (msg: string) => void;
  initialMembersOpen?: boolean;
  initialChatRequest?: number;
};

function ActivitySheet(props: ActivitySheetProps) {
  if (!isSportExperience(props.activity)) return <GenericActivitySheet {...props} />;
  return (
    <Suspense fallback={<GenericActivitySheet {...props} />}>
      <LazySportActivitySheet {...props} />
    </Suspense>
  );
}

function GenericActivitySheet({
  activity,
  language,
  cityName,
  loading,
  error,
  onClose,
  onJoin,
  onCalendar,
  onEdit,
  onCopy,
  onDelete,
  onCloseMiniApp,
  initialMembersOpen = false,
  initialChatRequest = 0,
}: ActivitySheetProps) {
  const { joinedIds, waitingIds, pendingIds, reviewRequest, userRole } = useAppStore();
  const [membersOpen, setMembersOpen] = useState(initialMembersOpen);
  const [chatOpenRequest, setChatOpenRequest] = useState(initialChatRequest);
  const moreActionsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    setMembersOpen(initialMembersOpen);
  }, [activity.id, initialMembersOpen]);

  useEffect(() => {
    setChatOpenRequest(initialChatRequest);
  }, [activity.id, initialChatRequest]);

  useEffect(() => {
    const closeMoreActions = () => {
      if (moreActionsRef.current?.open) moreActionsRef.current.open = false;
    };
    const handlePointerDown = (event: Event) => {
      const details = moreActionsRef.current;
      if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("scroll", closeMoreActions, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("scroll", closeMoreActions, true);
    };
  }, [activity.id]);

  const t = getTranslation(language);
  const shareTitle = stripLeadingEmoji(activity.activity[language]);
  const shareDate = `${compactDateLabel(activity.date, language)}${formatEventTime(activity.time) ? ` · ${formatEventTime(activity.time)}` : ""}`;
  const category = getActivityCategory(activity);
  const isOrganizer = activity.organizerKey === getUserKey();
  const canDelete = isOrganizer || userRole === "admin";
  const joined = joinedIds.includes(activity.id);
  const waiting = waitingIds.includes(activity.id);
  const pending = pendingIds.includes(activity.id);
  const full = activity.participants >= activity.capacity;
  const interaction = resolveEventInteractionState({
    isOrganizer,
    isJoined: joined,
    isWaiting: waiting,
    isPending: pending,
    isFull: full,
    visibility: activity.visibility,
    isFinished: isActivityFinished(activity),
    hasWaitingList: false,
  });
  const action = t[eventActionTranslationKey(interaction.primaryAction, "sheet")];
  const status = t[eventStatusTranslationKey(interaction)];
  const accessLabel = activity.visibility === "public" ? t.publicAccess : activity.visibility === "private" ? t.privateAccess : t.inviteAccess;
  const joinedMembers = activity.members.filter((member) => member.status === "joined");
  const waitingMembers = activity.members.filter((member) => member.status === "waiting");
  const pendingMembers = activity.members.filter((member) => member.status === "pending");
  const activityAvatar = genericActivityAvatar(activity, language, category.icon);
  const sheetBackgroundStyle = getEventSheetBackgroundStyle({
    icon: activityAvatar,
    activity: activity.activity[language],
    title: activity.title[language],
  });

  const handleReview = async (memberKey: string, approved: boolean) => {
    await reviewRequest(activity.id, memberKey, approved);
  };

  const handlePrimaryAction = () => runEventPrimaryAction(interaction.primaryAction, {
    open: () => onEdit(activity),
    openChat: () => setChatOpenRequest((request) => request + 1),
    join: () => onJoin(activity),
  });

  return (
    <div className="sheet-backdrop" onMouseDown={onClose}>
      <article className="activity-sheet" style={sheetBackgroundStyle} onMouseDown={(event) => event.stopPropagation()}>
        <div className="sheet-handle" />
        <button className="sheet-close" onClick={onClose} type="button" aria-label={t.close}><X /></button>
        {loading && <EventDetailsSkeleton />}
        {error && <div className="details-error"><ShieldCheck /><span>{t.databaseError}</span></div>}
        <div className={`sheet-symbol category-${category.id}`}>
          <ActivityIcon emoji={activityAvatar} label={activity.activity[language]} />
        </div>
        <div className="sheet-label">{category.name[language]} · {stripLeadingEmoji(activity.activity[language])}</div>
        <h2>{stripLeadingEmoji(activity.title[language])}</h2>
        <p className="sheet-description">{stripLeadingEmoji(activity.description[language])}</p>
        <div className="details-status-row">
          <span className={isOrganizer ? "details-status organizer" : pending ? "details-status pending" : joined ? "details-status joined" : full ? "details-status full" : "details-status"}>{status}</span>
          <span className="details-access">{accessLabel}</span>
        </div>
        <div className="detail-list">
          <div><Sparkles /><span>{t.category}</span><strong>{category.name[language]}</strong></div>
          <div className="calendar-date-action" onClick={() => onCalendar(activity)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onCalendar(activity); } }} role="button" tabIndex={0} aria-label={t.addToGoogleCalendar}><CalendarDays /><span>{dateLabel(activity.date, language)}</span>{formatEventTime(activity.time) ? <strong>{formatEventTime(activity.time)}</strong> : null}</div>
          <div><Compass /><span>{t.city}</span><strong>{cityName}</strong></div>
          <div><MapPin /><span>{t.address}</span>{activity.locationUrl ? <a href={activity.locationUrl} target="_blank" rel="noreferrer">{activity.address}</a> : <strong>{activity.address}</strong>}</div>
          <div><Ticket /><span>{t.price}</span><strong>{activity.price ? `${activity.price} Kč` : t.free}</strong></div>
          {activity.participantNote && <div><Sparkles /><span>{t.participantNote}</span><strong>{activity.participantNote}</strong></div>}
          <OrganizerDetailAction organizerKey={activity.organizerKey} organizerName={activity.organizer} label={t.organizer} />
          <div><ShieldCheck /><span>{t.visibility}</span><strong>{accessLabel}</strong></div>
        </div>
        <button className="detail-members-toggle" onClick={() => setMembersOpen((open) => !open)} type="button">
          <UsersRound />
          <span>{t.participants}</span>
          <strong>{activity.participants} / {activity.capacity}</strong>
          <ChevronRight className={membersOpen ? "open" : ""} />
        </button>
        {membersOpen && (
          <div className="members-popover-backdrop" onMouseDown={() => setMembersOpen(false)}>
            <div className="members-section members-popover" role="dialog" aria-modal="true" aria-label={t.participants} onMouseDown={(event) => event.stopPropagation()}>
              <button className="members-popover-close" onClick={() => setMembersOpen(false)} type="button" aria-label={t.close}><X /></button>
              <div className="members-list">
              {joinedMembers.map((member) => (
                <div className="member-row" key={member.userKey}>
                  <span className="member-avatar">{member.name.slice(0, 2).toUpperCase()}</span>
                  <strong>{member.name}</strong>
                  <UserRoundCheck />
                </div>
              ))}
              {!joinedMembers.length && <p>{t.noParticipants}</p>}
              {waitingMembers.length > 0 && <div className="waiting-heading">{t.waitingList} · {waitingMembers.length}</div>}
              {waitingMembers.map((member) => (
                <div className="member-row waiting-member" key={member.userKey}>
                  <span className="member-avatar">{member.name.slice(0, 2).toUpperCase()}</span>
                  <strong>{member.name}</strong>
                  <Clock3 />
                </div>
              ))}
              {isOrganizer && pendingMembers.length > 0 && <div className="pending-heading">{t.requests} · {pendingMembers.length}</div>}
              {isOrganizer && pendingMembers.map((member) => (
                <div className="member-row pending-member" key={member.userKey}>
                  <span className="member-avatar">{member.name.slice(0, 2).toUpperCase()}</span>
                  <strong>{member.name}</strong>
                  <span className="request-actions">
                    <button onClick={() => void handleReview(member.userKey, true)} type="button" aria-label={t.approve} title={t.approve}><Check /><span>{t.approve}</span></button>
                    <button onClick={() => void handleReview(member.userKey, false)} type="button" aria-label={t.reject} title={t.reject}><X /><span>{t.reject}</span></button>
                  </span>
                </div>
              ))}
              </div>
            </div>
          </div>
        )}
        {!isOrganizer && (joined || waiting || pending) && <div className="status-banner">{joined ? <UserRoundCheck /> : <Clock3 />}<span>{joined ? t.joined : waiting ? t.waiting : t.requested}</span></div>}
        {!isOrganizer && activity.visibility === "private" && !joined && !waiting && !pending && <div className="status-banner neutral"><ShieldCheck /><span>{t.privateJoinInfo}</span></div>}
        {full && !joined && !waiting && !pending && !isOrganizer && <div className="status-banner danger"><UsersRound /><span>{t.eventFull}</span></div>}
              <ActivityChatPanel activity={activity} openRequest={chatOpenRequest} showHelperAction={interaction.showHelperAction} />

      <div className="sheet-actions compact-sheet-actions">
          <button className="main-action" onClick={handlePrimaryAction} type="button" disabled={interaction.disabled}>{interaction.primaryAction === "manage" && <Pencil size={18} />}{action}</button>
          <details ref={moreActionsRef} className="event-more-actions">
            <summary className="square-action" aria-label="Еще" title="Еще"><Ellipsis aria-hidden="true" /></summary>
            <div className="event-more-menu">
              <CardShareAction
                title={shareTitle}
                date={shareDate}
                address={activity.address}
                url={activityInviteUrl(activity)}
                label={t.share}
                onTelegramShare={() => sharePreparedTelegramEvent(activity, language)}
                variant="menu"
              />
              <button onClick={() => onCalendar(activity)} type="button"><CalendarPlus size={18} />{t.addToGoogleCalendar}</button>
              {isOrganizer && <button onClick={() => onCopy(activity)} type="button"><Copy size={18} />{t.repeatEvent}</button>}
              <button onClick={() => openBugReport(activity, language)} type="button"><Bug size={18} />{t.report}</button>
            </div>
          </details>
        </div>
        {!isOrganizer && (joined || waiting || pending) && (
          <button className="danger-action membership-leave-action" onClick={() => onJoin(activity)} type="button">
            <X size={18} />
            {pending ? t.cancelRequest : t.leave}
          </button>
        )}
        {canDelete && (
          <button className="danger-action" onClick={() => onDelete(activity)} type="button">
            <Trash2 size={18} />
            {t.delete}
          </button>
        )}
        <button className="telegram-close-button compact" onClick={onCloseMiniApp} type="button">{t.backToTelegram}</button>
      </article>
    </div>
  );
}

function CompletionBar({
  activity,
  language,
  onCalendar,
  onCloseMiniApp,
}: {
  activity: Activity;
  language: Language;
  onCalendar: () => void;
  onCloseMiniApp: () => void;
}) {
  const t = getTranslation(language);
  const shareTitle = stripLeadingEmoji(activity.activity[language]);
  const shareDate = `${compactDateLabel(activity.date, language)}${formatEventTime(activity.time) ? ` · ${formatEventTime(activity.time)}` : ""}`;
  return (
    <div className="completion-bar post-save-actions" aria-label={t.createdSuccess}>
      <CardShareAction title={shareTitle} date={shareDate} address={activity.address} url={activityInviteUrl(activity)} label={t.share} onTelegramShare={() => sharePreparedTelegramEvent(activity, language)} />
      <button className="secondary" onClick={onCalendar} type="button"><CalendarPlus /><span>{t.addToGoogleCalendar}</span></button>
      <button className="secondary" onClick={onCloseMiniApp} type="button"><ArrowLeft /><span>{t.backToTelegram}</span></button>
    </div>
  );
}

function EventDetailsSkeleton() {
  return (
    <div className="details-skeleton" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  );
}

function BottomNav({ view, setView, language, offersHomeOnly = false }: { view: AppView; setView: (view: AppView) => void; language: Language; offersHomeOnly?: boolean }) {
  const labels = clientNavigationLabels[language];
  const actions = domainActionLabels[language];
  const [offersCreateEnabled, setOffersCreateEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    if (!offersHomeOnly) return () => { active = false; };
    setOffersCreateEnabled(false);
    void verifyCurrentAdminSession()
      .then((authorized) => { if (active) setOffersCreateEnabled(authorized); })
      .catch(() => { if (active) setOffersCreateEnabled(false); });
    return () => { active = false; };
  }, [offersHomeOnly]);

  if (offersHomeOnly) {
    return <nav className="bottom-nav">
      <button onClick={() => setView("home")} type="button"><Home /><span>{labels[0]}</span></button>
      {offersCreateEnabled && <button onClick={() => window.dispatchEvent(new Event("go-irl:offers-create"))} type="button"><Plus /><span>{actions.create}</span></button>}
    </nav>;
  }
  const isServicesDomain = isServicesDomainPath(window.location.pathname);
  const items: Array<{ id: AppView; label: string; icon: React.ReactNode }> = [
      { id: "home", label: labels[0], icon: <Home /> },
      { id: "discover", label: labels[1], icon: <Sparkles /> },
      { id: "explore", label: labels[2], icon: <Compass /> },
      isServicesDomain
        ? { id: "bookings", label: labels[3], icon: <CalendarDays /> }
        : { id: "create", label: actions.create, icon: <Plus /> },
      { id: "profile", label: isServicesDomain ? actions.professional : labels[4], icon: isServicesDomain ? <Sparkles /> : <CircleUserRound /> },
    ];
  return <nav className="bottom-nav">{items.map((item, index) => {
    if (isServicesDomain && index === items.length - 1) {
      return <a className="bottom-nav-link" href="/beauty/workspace" key="professional-workspace">{item.icon}<span>{item.label}</span></a>;
    }
    return <button className={view === item.id ? "active" : ""} key={item.id} onClick={() => setView(item.id)} type="button">{item.icon}<span>{item.label}</span></button>;
  })}</nav>;
}

function SectionHeader({ title, icon }: { title: string; icon?: React.ReactNode }) {
  return <div className="section-title">{icon}<h2>{title}</h2></div>;
}



function EmptyState({ text }: { text: string }) {
  return <div className="empty-state"><Dices /><p>{text}</p></div>;
}

function EventListSkeleton() {
  return (
    <div className="event-list-skeleton" aria-hidden="true">
      {[0, 1, 2].map((item) => (
        <div className="event-skeleton-card" key={item}>
          <span />
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  );
}

export default App;
