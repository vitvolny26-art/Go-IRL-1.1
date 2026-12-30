import { serviceQuoteCopy } from "../services/serviceQuotePricing";
import { ArrowLeft, Save, Settings2, Sparkles, Zap, Scissors } from "lucide-react";
import { trustedAuthSessionChangedEvent } from "../authSession";
import type { BeautyWorkspaceScope } from "./beautyWorkspaceAccountScope";
import { assertBeautyWorkspaceScope, captureBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { AppHeader } from "../components/AppHeader";
import { GoIrlSignOutButton } from "../components/GoIrlSignOutButton";
import { signOutGoIrlOnThisSite } from "../authSession";
import { getTranslation } from "../i18n";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useAppStore } from "../store";
import type { Language } from "../types";
import { BeautyPilotWorkspace } from "./BeautyPilotWorkspace";
import { BeautyWorkspaceContentEditor } from "./BeautyWorkspaceContentEditor";
import { MasterSocialLaunchPanel } from "./MasterSocialLaunchPanel";
import { BeautyWorkspaceSettingsDialog } from "./BeautyWorkspaceSettingsDialog";
import { createDefaultBeautyWorkspace, validateBeautyStep, type BeautyServiceSpecialization, type BeautyWorkspace } from "./beautySetupModel";
import { applyBeautyProfession, beautyProfessionIds, beautyProfessionRegistry, resolveBeautyProfessionId } from "./beautyProfessionRegistry";
import { resolveBeautySpecializationPresentation } from "./beautySpecializationPresentation";
import { getBeautyShareCardGeneratedBatch } from "./beautyShareCardBatchCache";
import { buildBeautyShareCardFingerprint } from "./beautyShareCardModel";
import { clearBeautyWorkspaceDraft, hasBeautyWorkspaceDraft, loadBeautyWorkspace, saveBeautyWorkspace, saveBeautyWorkspaceDraft } from "./beautyWorkspaceStorage";
import { getBeautyWorkspaceServerProfession } from "./beautyWorkspaceRepository";
import { canShowBeautyWorkspaceEntry } from "./servicesRoleNavigation";
import { Masters002MyClientsPanel } from "../masters002/Masters002MyClientsPanel";
import { Masters002PrivateInbox } from "../masters002/Masters002PrivateInbox";
import { Masters002MyBookingsPanel } from "../masters002/Masters002MyBookingsPanel";
import "./beauty-setup.css";
import "./beauty-multilingual-editor.css";
import "./beauty-master-mobile-nav.css";
import "./beauty-workspace-desktop.css";
import "./beauty-workspace-organization.css";

const loadingCopy: Record<Language, string> = {
  ru: "Загружаем кабинет…",
  uk: "Завантажуємо кабінет…",
  cs: "Načítáme kabinet…",
  en: "Loading workspace…",
  pl: "Loading workspace…",
  sk: "Načítáme kabinet…",
};

const accessibilityCopy: Record<Language, { settings: string }> = {
  ru: { settings: "Основные настройки" },
  uk: { settings: "Основні налаштування" },
  cs: { settings: "Hlavní nastavení" },
  en: { settings: "Main settings" },
  pl: { settings: "Main settings" },
  sk: { settings: "Hlavní nastavení" },
};

const professionCopy: Record<Language, { label: string; hint: string }> = {
  ru: { label: "Профессия", hint: "Определяет кабинет, услуги и оформление" },
  uk: { label: "Професія", hint: "Визначає кабінет, послуги й оформлення" },
  cs: { label: "Profese", hint: "Určuje kabinet, služby a vzhled" },
  en: { label: "Profession", hint: "Controls workspace, services and artwork" },
  pl: { label: "Profession", hint: "Controls workspace, services and artwork" },
  sk: { label: "Profese", hint: "Určuje kabinet, služby a vzhled" },
};

const saveCopy: Record<Language, { save: string; saving: string; saved: string; error: string }> = {
  ru: { save: "Сохранить", saving: "Сохраняем…", saved: "Сохранено", error: "Не удалось сохранить изменения." },
  uk: { save: "Зберегти", saving: "Зберігаємо…", saved: "Збережено", error: "Не вдалося зберегти зміни." },
  cs: { save: "Uložit", saving: "Ukládáme…", saved: "Uloženo", error: "Změny se nepodařilo uložit." },
  en: { save: "Save", saving: "Saving…", saved: "Saved", error: "Could not save changes." },
  pl: { save: "Save", saving: "Saving…", saved: "Saved", error: "Could not save changes." },
  sk: { save: "Uložit", saving: "Ukládáme…", saved: "Uloženo", error: "Změny se nepodařilo uložit." },
};

const publicationCopy: Record<Language, { publish: string; unpublish: string; publishing: string; unpublishing: string; error: string }> = {
  ru: { publish: "Опубликовать", unpublish: "Снять с публикации", publishing: "Публикуем…", unpublishing: "Снимаем…", error: "Не удалось изменить публикацию." },
  uk: { publish: "Опублікувати", unpublish: "Зняти з публікації", publishing: "Публікуємо…", unpublishing: "Знімаємо публікацію…", error: "Не вдалося змінити публікацію." },
  cs: { publish: "Publikovat", unpublish: "Zrušit publikování", publishing: "Publikujeme…", unpublishing: "Rušíme publikování…", error: "Publikaci se nepodařilo změnit." },
  en: { publish: "Publish", unpublish: "Unpublish", publishing: "Publishing…", unpublishing: "Unpublishing…", error: "Could not change publication state." },
  pl: { publish: "Publish", unpublish: "Unpublish", publishing: "Publishing…", unpublishing: "Unpublishing…", error: "Could not change publication state." },
  sk: { publish: "Publikovat", unpublish: "Zrušit publikování", publishing: "Publikujeme…", unpublishing: "Rušíme publikování…", error: "Publikaci se nepodařilo změnit." },
};

const BeautyShareCardEditor = lazy(() => import("./BeautyShareCardEditor").then((module) => ({ default: module.BeautyShareCardEditor })));
const BeautyShareCardController = lazy(() => import("./BeautyShareCardEditor").then((module) => ({ default: module.BeautyShareCardController })));

export function BeautyMasterWorkspacePage() {
  const [sessionGeneration, setSessionGeneration] = useState(0);
  useEffect(() => {
    const onSessionChange = () => setSessionGeneration((current) => current + 1);
    window.addEventListener(trustedAuthSessionChangedEvent, onSessionChange);
    return () => window.removeEventListener(trustedAuthSessionChangedEvent, onSessionChange);
  }, []);
  let scope: BeautyWorkspaceScope;
  try {
    scope = captureBeautyWorkspaceScope();
  } catch {
    // Do not render the previous account's editor while identity is unavailable.
    return null;
  }
  return <BeautyMasterWorkspaceContent key={`${scope.key}:${scope.generation}:${sessionGeneration}`} scope={scope} />;
}

function BeautyMasterWorkspaceContent({ scope }: { scope: BeautyWorkspaceScope }) {
  const language = useAppStore((state) => state.language);
  const userRole = useAppStore((state) => state.userRole);
  const setLanguage = useAppStore((state) => state.setLanguage);
  const [workspace, setWorkspace] = useState<BeautyWorkspace>(() => createDefaultBeautyWorkspace(language));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveDirty, setSaveDirty] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [publicationBusy, setPublicationBusy] = useState(false);
  const [publicationError, setPublicationError] = useState("");
  const workspaceRevisionRef = useRef(0);
  const persistenceActionRef = useRef<"save" | "publication" | null>(null);

  useEffect(() => {
    let active = true;
    void loadBeautyWorkspace(language, scope)
      .then(async (loaded) => {
        const dirty = await hasBeautyWorkspaceDraft(scope);
        assertBeautyWorkspaceScope(scope);
        if (active) {
          setWorkspace(loaded);
          setSaveDirty(dirty);
        }
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : "beauty_workspace_load_failed");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [language, scope]);

  useEffect(() => {
    if (loading || !saveDirty) return;
    void saveBeautyWorkspaceDraft(workspace, scope).catch(() => undefined);
  }, [loading, saveDirty, workspace, scope]);

  if (!canShowBeautyWorkspaceEntry(userRole)) return null;
  if (loading) return <main className="beauty-shell beauty-workspace-shell"><div className="beauty-loading">{loadingCopy[language]}</div></main>;
  if (loadError) return <main className="beauty-shell beauty-workspace-shell"><div className="beauty-error" role="alert">{loadError}</div></main>;

  const presentation = resolveBeautySpecializationPresentation(workspace);
  const translation = getTranslation(language);
  const professionId = resolveBeautyProfessionId(workspace);
  const assignedProfession = getBeautyWorkspaceServerProfession(scope);
  const visibleProfessions = assignedProfession ? [assignedProfession] : beautyProfessionIds;
  const shareCardFingerprint = buildBeautyShareCardFingerprint(workspace);
  const shareCardBatchReady = Boolean(getBeautyShareCardGeneratedBatch(shareCardFingerprint));
  const shareCardRenderPending = workspace.shareCard.enabled
    && workspace.shareCard.status !== "deleted"
    && !(
      workspace.shareCard.sourceFingerprint === shareCardFingerprint
      && Boolean(workspace.shareCard.generatedImageDataUrl)
      && (workspace.shareCard.status === "ready" || shareCardBatchReady)
    );

  const changeWorkspace = (next: BeautyWorkspace) => {
    assertBeautyWorkspaceScope(scope);
    workspaceRevisionRef.current += 1;
    setSaveDirty(true);
    setSaveError("");
    setPublicationError("");
    setWorkspace(next);
  };
  const reconcileWorkspace = (next: BeautyWorkspace, persistenceRequired = false) => {
    assertBeautyWorkspaceScope(scope);
    if (persistenceRequired) setSaveDirty(true);
    setWorkspace(next);
  };
  const changeProfession = (profession: BeautyServiceSpecialization) => {
    if (getBeautyWorkspaceServerProfession(scope)) return;
    changeWorkspace(applyBeautyProfession(workspace, profession, language));
  };
  const openSettings = () => setSettingsOpen(true);
  const saveWorkspace = async () => {
    if (!saveDirty || shareCardRenderPending || persistenceActionRef.current) return;
    const snapshot = workspace;
    const revision = workspaceRevisionRef.current;
    persistenceActionRef.current = "save";
    setSaveBusy(true);
    setSaveError("");
    try {
      await saveBeautyWorkspace(snapshot, scope);
      if (workspaceRevisionRef.current === revision) {
        await clearBeautyWorkspaceDraft(scope);
        assertBeautyWorkspaceScope(scope);
        if (workspaceRevisionRef.current === revision) setSaveDirty(false);
      }
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : saveCopy[language].error;
      setSaveError(reason);
    } finally {
      persistenceActionRef.current = null;
      setSaveBusy(false);
    }
  };
  const togglePublication = async () => {
    if (shareCardRenderPending || persistenceActionRef.current) return;
    const nextPublished = !workspace.published;
    if (nextPublished && workspace.services.some(item => item.active && item.priceKind === "from") && workspace.bookingMode !== "semi_automatic") {
      setPublicationError(serviceQuoteCopy(language).manual);
      return;
    }
    if (nextPublished && professionId === "hairdresser" && (validateBeautyStep(workspace, "pro_setup_profile").length > 0 || validateBeautyStep(workspace, "pro_setup_service").length > 0 || (workspace.bookingMode !== "call_only" && validateBeautyStep(workspace, "pro_setup_availability").length > 0))) {
      setPublicationError(({ru:"Заполните реальные данные, длительности, услуги и цены перед публикацией.",uk:"Заповніть реальні дані, тривалість, послуги та ціни перед публікацією.",cs:"Před zveřejněním doplňte skutečné údaje, délky služeb a ceny.",en:"Enter real details, durations, services and prices before publishing.",pl:"Przed publikacją uzupełnij prawdziwe dane, czasy usług i ceny.",sk:"Pred zverejnením doplňte skutočné údaje, dĺžky služieb a ceny."})[language]);
      return;
    }
    const next: BeautyWorkspace = {
      ...workspace,
      published: nextPublished,
      currentStep: nextPublished ? "pro_setup_published" : "pro_workspace",
    };
    const revision = workspaceRevisionRef.current;
    persistenceActionRef.current = "publication";
    setPublicationBusy(true);
    setPublicationError("");
    setSaveError("");
    try {
      await saveBeautyWorkspace(next, scope);
      if (workspaceRevisionRef.current === revision) {
        await clearBeautyWorkspaceDraft(scope);
        setWorkspace(next);
        assertBeautyWorkspaceScope(scope);
        if (workspaceRevisionRef.current === revision) setSaveDirty(false);
      } else {
        assertBeautyWorkspaceScope(scope);
        setWorkspace((current) => ({
          ...current,
          published: nextPublished,
          currentStep: nextPublished ? "pro_setup_published" : "pro_workspace",
        }));
      }
    } catch (error) {
      const reason = error instanceof Error && error.message ? error.message : publicationCopy[language].error;
      setPublicationError(reason);
    } finally {
      persistenceActionRef.current = null;
      setPublicationBusy(false);
    }
  };
  const saveLabel = saveBusy ? saveCopy[language].saving : (saveDirty ? saveCopy[language].save : saveCopy[language].saved);

  return <>
    <Suspense fallback={null}>
      <BeautyShareCardController workspace={workspace} language={language} onChange={reconcileWorkspace} />
    </Suspense>
    <AppHeader
      variant="internal"
      language={language}
      selectedCityId={useAppStore.getState().selectedCityId}
      translation={translation}
      leadingControl={(
        <button
          className="header-icon-button city-posters-header-back"
          onClick={() => window.location.assign("/services")}
          type="button"
          aria-label="Back"
          title="Back"
        >
          <ArrowLeft />
        </button>
      )}
      brandHome={false}
      onBrandClick={() => window.location.assign("/services")}
      onCityChange={useAppStore.getState().setSelectedCity}
      onLanguageChange={setLanguage}
    />
    <main className="beauty-shell beauty-workspace-shell" data-service-specialization={presentation.specialization} data-beauty-master-route="/services/beauty/master">
      <div className="beauty-header-controls">
        <div className={`beauty-profession-options${assignedProfession ? " is-assigned" : ""}`} role="group" aria-label={professionCopy[language].label}>{visibleProfessions.map((profession) => {
          const definition = beautyProfessionRegistry[profession];
          const label = profession === "hairdresser" ? ({ ru: "Парикмахер", uk: "Перукар", cs: "Kadeřnictví", en: "Hairdresser", pl: "Fryzjer", sk: "Kaderníctvo" }[language]) : definition.publicLabel;
          return <button key={profession} className={professionId === profession ? "is-active" : ""} type="button" onClick={() => changeProfession(profession)} disabled={Boolean(assignedProfession) || (workspace.published && profession === "hairdresser" && professionId !== profession)} title={label} aria-label={label} aria-pressed={professionId === profession}><span className="beauty-profession-icon"><Scissors aria-hidden="true" /><img src={definition.defaultIcon} alt="" onError={event => {event.currentTarget.hidden = true;}} /></span> <span className="beauty-profession-label">{label}</span></button>;
        })}</div>
        <button className="beauty-secondary beauty-header-save" type="button" onClick={() => { void saveWorkspace(); }} disabled={!saveDirty || shareCardRenderPending || saveBusy || publicationBusy} aria-label={saveLabel} title={saveLabel}><Save aria-hidden="true" /> <span>{saveLabel}</span></button>
        <button className="header-icon-button beauty-header-settings" type="button" onClick={openSettings} aria-label={accessibilityCopy[language].settings}><Settings2 /></button>
        <GoIrlSignOutButton language={language} onSignOut={signOutGoIrlOnThisSite} />
      </div>
      {saveError && <div className="beauty-error" role="alert">{saveError}</div>}
      <section className="beauty-workspace-page">
        <nav className="beauty-domain-rail" aria-label="GO IRL domains">
          <button type="button" aria-label="Activity" title="Activity" onClick={() => window.location.assign("/activities")}><Zap /><span>Activity</span></button>
          <button className="is-active" type="button" aria-label="Services" aria-current="page" title="Services" onClick={() => window.location.assign("/services")}><Sparkles /><span>Services</span></button>
        </nav>
        <div className="beauty-workspace-main-column">
        <BeautyPilotWorkspace
          scope={scope}
          setup={workspace}
          onEdit={openSettings}
          onPublicationToggle={() => { void togglePublication(); }}
          publicationBusy={publicationBusy || saveBusy || shareCardRenderPending}
          publicationError={publicationError}
          publicationActionLabel={publicationBusy
            ? (workspace.published ? publicationCopy[language].unpublishing : publicationCopy[language].publishing)
            : (workspace.published ? publicationCopy[language].unpublish : publicationCopy[language].publish)}
          privatePanels={(view) => <>
            <div hidden={view !== "overview"}>
              <Masters002MyClientsPanel scope={scope} />
            </div>
            <Masters002PrivateInbox scope={scope} services={workspace.services} language={language} view={view} />
            <div hidden={view !== "appointments"}>
              <Masters002MyBookingsPanel scope={scope} />
            </div>
          </>}
          pageEditor={<><MasterSocialLaunchPanel workspace={workspace} scope={scope} language={language} disabled={saveBusy||publicationBusy||shareCardRenderPending} /><BeautyWorkspaceContentEditor workspace={workspace} language={language} onChange={changeWorkspace} /></>}
          businessCardEditor={
            <Suspense fallback={<div className="beauty-loading">{loadingCopy[language]}</div>}>
              <BeautyShareCardEditor
                workspace={workspace}
                language={language}
                onChange={changeWorkspace}
                onSave={() => { void saveWorkspace(); }}
                saveLabel={saveLabel}
                saveDisabled={!saveDirty || shareCardRenderPending || saveBusy || publicationBusy}
              />
            </Suspense>
          }
        />
        </div>
      </section>
      {settingsOpen && <BeautyWorkspaceSettingsDialog
        workspace={workspace}
        language={language}
        onChange={changeWorkspace}
        onClose={() => setSettingsOpen(false)}
      />}
    </main>
  </>;
}
