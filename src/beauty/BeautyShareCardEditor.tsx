import { beautyShareTitleFonts, beautyShareDescriptionFonts, normalizeBeautyShareTypography } from "../../api/_shared/beauty-share-typography.js";
import { captureBeautyWorkspaceScope } from "./beautyWorkspaceAccountSession";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Download, ImagePlus, RefreshCw, Save, Trash2, Upload } from "lucide-react";
import type { Language } from "../types";
import {
  beautyTranslationLanguages,
  formatBeautyDraftPrice,
  resolveBeautyLocalizedText,
  type BeautyContentLanguage,
  type BeautyShareCard,
  type BeautyWorkspace,
} from "./beautySetupModel";
import {
  buildBeautyShareCardFingerprint,
  resolveBeautyShareCardServices,
} from "./beautyShareCardModel";
import {
  cacheBeautyShareCardGeneratedBatch,
  clearBeautyShareCardGeneratedBatch,
  getBeautyShareCardGeneratedBatch,
} from "./beautyShareCardBatchCache";
import { resolveBeautySpecializationPresentation } from "./beautySpecializationPresentation";
import { buildBeautyShareCardPreviewSvg } from "./beautyShareCardPreview";
import {
  beautyShareCardPersistenceEvent,
  type BeautyShareCardPersistenceDetail,
} from "./beautyWorkspaceStorage";
import "./beauty-share-card-editor.css";

const localeByLanguage: Record<Language, string> = {
  ru: "ru-RU",
  uk: "uk-UA",
  cs: "cs-CZ",
  en: "en-GB",
  pl: "en-GB",
  sk: "cs-CZ",
};

const copy = {
  ru: {
    title: "Визитка для шаринга",
    hint: "Предпросмотр Telegram-визитки. Данные берутся из профиля и прайса.",
    background: "Фон визитки",
    logo: "Логотип или аватар",
    uploadBackground: "Загрузить фон",
    uploadLogo: "Загрузить лого",
    reset: "Вернуть стандартный",
    position: "Положение фона",
    titleOverlay: "Затемнение под именем и описанием",
    services: "Услуги на визитке",
    servicesHint: "Выберите до трёх активных услуг и задайте порядок.",
    ready: "● Визитка готова",
    updating: "◌ Визитка обновляется…",
    error: "⚠ Не удалось обновить",
    deleted: "— Визитка удалена",
    retry: "Повторить",
    update: "Обновить визитку",
    create: "Создать визитку",
    remove: "Удалить визитку",
    download: "Скачать JPEG",
    imageError: "Не удалось обработать изображение. Используйте JPG, PNG или WebP до 6 МБ.",
    maxServices: "Можно выбрать не более трёх услуг.",
    emptyServices: "Сначала добавьте активную услугу в прайс.",
  },
  uk: {
    title: "Візитка для поширення",
    hint: "Попередній перегляд Telegram-візитки. Дані беруться з профілю та прайса.",
    background: "Фон візитки",
    logo: "Логотип або аватар",
    uploadBackground: "Завантажити фон",
    uploadLogo: "Завантажити лого",
    reset: "Повернути стандартний",
    position: "Положення фону",
    titleOverlay: "Затемнення під ім’ям та описом",
    services: "Послуги на візитці",
    servicesHint: "Оберіть до трьох активних послуг і задайте порядок.",
    ready: "● Візитка готова",
    updating: "◌ Візитка оновлюється…",
    error: "⚠ Не вдалося оновити",
    deleted: "— Візитка видалена",
    retry: "Повторити",
    update: "Оновити визитку",
    create: "Створити визитку",
    remove: "Видалити визитку",
    download: "Завантажити JPEG",
    imageError: "Не вдалося обробити зображення. Використовуйте JPG, PNG або WebP до 6 МБ.",
    maxServices: "Можна обрати не більше трьох послуг.",
    emptyServices: "Спочатку додайте активну послугу до прайса.",
  },
  cs: {
    title: "Vizitka pro sdílení",
    hint: "Náhled Telegram vizitky. Údaje se přebírají z profilu a ceníku.",
    background: "Pozadí vizitky",
    logo: "Logo nebo avatar",
    uploadBackground: "Nahrát pozadí",
    uploadLogo: "Nahrát logo",
    reset: "Obnovit výchozí",
    position: "Pozice pozadí",
    titleOverlay: "Ztmavení pod jménem a popisem",
    services: "Služby na vizitce",
    servicesHint: "Vyberte až tři aktivní služby a nastavte pořadí.",
    ready: "● Vizitka je připravena",
    updating: "◌ Vizitka se aktualizuje…",
    error: "⚠ Aktualizace se nezdařila",
    deleted: "— Vizitka byla odstraněna",
    retry: "Zkusit znovu",
    update: "Aktualizovat vizitku",
    create: "Vytvořit vizitku",
    remove: "Odstranit vizitku",
    download: "Stáhnout JPEG",
    imageError: "Obrázek se nepodařilo zpracovat. Použijte JPG, PNG nebo WebP do 6 MB.",
    maxServices: "Lze vybrat nejvýše tři služby.",
    emptyServices: "Nejprve přidejte aktivní službu do ceníku.",
  },
  en: {
    title: "Sharing business card",
    hint: "Telegram business-card preview. Content comes from the profile and price list.",
    background: "Card background",
    logo: "Logo or avatar",
    uploadBackground: "Upload background",
    uploadLogo: "Upload logo",
    reset: "Restore default",
    position: "Background position",
    titleOverlay: "Name and description dimming",
    services: "Services on the card",
    servicesHint: "Choose up to three active services and set their order.",
    ready: "● Business card ready",
    updating: "◌ Business card updating…",
    error: "⚠ Update failed",
    deleted: "— Business card deleted",
    retry: "Retry",
    update: "Update business card",
    create: "Create business card",
    remove: "Delete business card",
    download: "Download JPEG",
    imageError: "The image could not be processed. Use JPG, PNG or WebP up to 6 MB.",
    maxServices: "You can select up to three services.",
    emptyServices: "Add an active service to the price list first.",
  },
  pl: {
    title: "Sharing business card",
    hint: "Telegram business-card preview. Content comes from the profile and price list.",
    background: "Card background",
    logo: "Logo or avatar",
    uploadBackground: "Upload background",
    uploadLogo: "Upload logo",
    reset: "Restore default",
    position: "Background position",
    titleOverlay: "Name and description dimming",
    services: "Services on the card",
    servicesHint: "Choose up to three active services and set their order.",
    ready: "● Business card ready",
    updating: "◌ Business card updating…",
    error: "⚠ Update failed",
    deleted: "— Business card deleted",
    retry: "Retry",
    update: "Update business card",
    create: "Create business card",
    remove: "Delete business card",
    download: "Download JPEG",
    imageError: "The image could not be processed. Use JPG, PNG or WebP up to 6 MB.",
    maxServices: "You can select up to three services.",
    emptyServices: "Add an active service to the price list first.",
  },
  sk: {
    title: "Vizitka pro sdílení",
    hint: "Náhled Telegram vizitky. Údaje se přebírají z profilu a ceníku.",
    background: "Pozadí vizitky",
    logo: "Logo nebo avatar",
    uploadBackground: "Nahrát pozadí",
    uploadLogo: "Nahrát logo",
    reset: "Obnovit výchozí",
    position: "Pozice pozadí",
    titleOverlay: "Ztmavení pod jménem a popisem",
    services: "Služby na vizitce",
    servicesHint: "Vyberte až tři aktivní služby a nastavte pořadí.",
    ready: "● Vizitka je připravena",
    updating: "◌ Vizitka se aktualizuje…",
    error: "⚠ Aktualizace se nezdařila",
    deleted: "— Vizitka byla odstraněna",
    retry: "Zkusit znovu",
    update: "Aktualizovat vizitku",
    create: "Vytvořit vizitku",
    remove: "Odstranit vizitku",
    download: "Stáhnout JPEG",
    imageError: "Obrázek se nepodařilo zpracovat. Použijte JPG, PNG nebo WebP do 6 MB.",
    maxServices: "Lze vybrat nejvýše tři služby.",
    emptyServices: "Nejprve přidejte aktivní službu do ceníku.",
  },
} satisfies Record<Language, Record<string, string>>;

const typographyCopy = {
  ru: { title: "Шрифты визитки", name: "Имя мастера", description: "Описание", classic: "Каллиграфический", serif: "Классический с засечками", sans: "Современный без засечек" },
  uk: { title: "Шрифти візитки", name: "Ім’я майстра", description: "Опис", classic: "Каліграфічний", serif: "Класичний із зарубками", sans: "Сучасний без зарубок" },
  cs: { title: "Písma vizitky", name: "Jméno profesionála", description: "Popis", classic: "Kaligrafické", serif: "Klasické patkové", sans: "Moderní bezpatkové" },
  en: { title: "Card fonts", name: "Professional name", description: "Description", classic: "Calligraphic", serif: "Classic serif", sans: "Modern sans-serif" },
  pl: { title: "Kroje pisma wizytówki", name: "Imię specjalisty", description: "Opis", classic: "Kaligraficzny", serif: "Klasyczny szeryfowy", sans: "Nowoczesny bezszeryfowy" },
  sk: { title: "Písma vizitky", name: "Meno profesionála", description: "Opis", classic: "Kaligrafické", serif: "Klasické pätkové", sans: "Moderné bezpätkové" },
} satisfies Record<Language, Record<string, string>>;

const beautyShareImageTimeoutMs = 4_000;

const loadImage = (source: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  let settled = false;
  let timeout = 0;
  const finish = (callback: () => void) => {
    if (settled) return;
    settled = true;
    window.clearTimeout(timeout);
    image.onload = null;
    image.onerror = null;
    callback();
  };
  timeout = window.setTimeout(
    () => finish(() => reject(new Error("beauty_share_image_load_timeout"))),
    beautyShareImageTimeoutMs,
  );
  if (source.startsWith("https://") || source.startsWith("http://")) image.crossOrigin = "anonymous";
  image.onload = () => finish(() => resolve(image));
  image.onerror = () => finish(() => reject(new Error("beauty_share_image_load_failed")));
  image.src = source;
});

const drawCoverAt = (
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  width: number,
  height: number,
  positionY: number,
) => {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const scaledWidth = image.naturalWidth * scale;
  const scaledHeight = image.naturalHeight * scale;
  const left = x + (width - scaledWidth) / 2;
  const top = y - (scaledHeight - height) * (positionY / 100);
  context.drawImage(image, left, top, scaledWidth, scaledHeight);
};

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
};

const beautyShareTitlePattern = /<text data-beauty-premium-title="true"[^>]*>[\s\S]*?<\/text>/u;

export const renderBeautyShareCard = async (workspace: BeautyWorkspace, language: BeautyContentLanguage) => {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 900;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("beauty_share_canvas_unavailable");

  const presentation = resolveBeautySpecializationPresentation(workspace);
  const background = await loadImage(workspace.shareCard.backgroundImageDataUrl || presentation.defaultArtwork);
  drawCoverAt(context, background, 0, 0, canvas.width, canvas.height, workspace.shareCard.backgroundPositionY);

  const svg = buildBeautyShareCardPreviewSvg(workspace, language).replace(beautyShareTitlePattern, "");
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const overlay = await loadImage(svgUrl);
    context.drawImage(overlay, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
  const { drawBeautyShareTitle } = await import("./beautyShareTitleCanvas");
  await drawBeautyShareTitle(context, workspace);

  const logoSource = workspace.shareCard.logoImageDataUrl || presentation.defaultIcon;
  if (logoSource) {
    const logo = await loadImage(logoSource);
    context.save();
    roundedRect(context, 841, 71, 158, 158, 12);
    context.clip();
    drawCoverAt(context, logo, 841, 71, 158, 158, 50);
    context.restore();
  }

  return canvas.toDataURL("image/jpeg", 0.9);
};

const prepareUploadedImage = (file: File, preserveTransparency: boolean) => new Promise<string>((resolve, reject) => {
  if (!file.type.startsWith("image/") || file.size > 6 * 1024 * 1024) return reject(new Error("beauty_share_image_invalid"));
  const reader = new FileReader();
  reader.onerror = () => reject(reader.error || new Error("beauty_share_image_read_failed"));
  reader.onload = async () => {
    try {
      const image = await loadImage(String(reader.result || ""));
      const maxSide = preserveTransparency ? 900 : 1800;
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("beauty_share_canvas_unavailable");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL(preserveTransparency ? "image/png" : "image/jpeg", 0.88));
    } catch (error) {
      reject(error);
    }
  };
  reader.readAsDataURL(file);
});

const statusClass = (status: BeautyShareCard["status"]) => `is-${status}`;

type BeautyShareCardControllerProps = {
  workspace: BeautyWorkspace;
  language: Language;
  onChange: (next: BeautyWorkspace, persistenceRequired?: boolean) => void;
};

export function BeautyShareCardController({ workspace, language, onChange }: BeautyShareCardControllerProps) {
  const workspaceRef = useRef(workspace);
  const onChangeRef = useRef(onChange);
  workspaceRef.current = workspace;
  onChangeRef.current = onChange;

  const fingerprint = useMemo(
    () => buildBeautyShareCardFingerprint(workspace),
    [workspace],
  );

  useEffect(() => {
    const handlePersistence = (event: Event) => {
      const detail = (event as CustomEvent<BeautyShareCardPersistenceDetail>).detail;
      const current = workspaceRef.current;
      if (!detail || current.shareCard.sourceFingerprint !== detail.sourceFingerprint) return;
      onChangeRef.current({
        ...current,
        shareCard: {
          ...current.shareCard,
          status: detail.status,
          errorMessage: detail.errorMessage,
        },
      });
    };
    window.addEventListener(beautyShareCardPersistenceEvent, handlePersistence);
    return () => window.removeEventListener(beautyShareCardPersistenceEvent, handlePersistence);
  }, []);

  useEffect(() => {
    if (!workspace.shareCard.enabled) return;
    const matchingFingerprint = workspace.shareCard.sourceFingerprint === fingerprint;
    if (workspace.shareCard.status === "ready" && matchingFingerprint && workspace.shareCard.generatedImageDataUrl) return;
    if (workspace.shareCard.status === "error" && matchingFingerprint) return;
    if (
      workspace.shareCard.status === "updating"
      && matchingFingerprint
      && workspace.shareCard.generatedImageDataUrl
      && getBeautyShareCardGeneratedBatch(fingerprint)
    ) return;

    if (workspace.shareCard.status !== "updating") {
      const current = workspaceRef.current;
      onChangeRef.current({
        ...current,
        shareCard: { ...current.shareCard, status: "updating", errorMessage: "" },
      });
    }

    const scope = captureBeautyWorkspaceScope();
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const source = workspaceRef.current;
      const expectedFingerprint = buildBeautyShareCardFingerprint(source);
      void Promise.all(beautyTranslationLanguages.map(async (shareLanguage) => [
        shareLanguage,
        await renderBeautyShareCard(source, shareLanguage),
      ] as const))
        .then((entries) => {
          if (cancelled) return;
          const current = workspaceRef.current;
          if (buildBeautyShareCardFingerprint(current) !== expectedFingerprint) return;
          const generatedBatch = Object.fromEntries(entries) as Record<BeautyContentLanguage, string>;
          cacheBeautyShareCardGeneratedBatch(expectedFingerprint, generatedBatch, scope);
          onChangeRef.current({
            ...current,
            shareCard: {
              ...current.shareCard,
              status: "updating",
              generatedImageDataUrl: generatedBatch[language],
              generatedAt: new Date().toISOString(),
              sourceFingerprint: expectedFingerprint,
              errorMessage: "",
            },
          }, true);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          const current = workspaceRef.current;
          onChangeRef.current({
            ...current,
            shareCard: {
              ...current.shareCard,
              status: "error",
              sourceFingerprint: expectedFingerprint,
              generatedImageDataUrl: "",
              generatedAt: "",
              errorMessage: error instanceof Error ? error.message : "beauty_share_generation_failed",
            },
          });
        });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fingerprint, language, workspace.shareCard.enabled, workspace.shareCard.generatedImageDataUrl, workspace.shareCard.sourceFingerprint, workspace.shareCard.status]);

  return null;
}

export function BeautyShareCardEditor({
  workspace,
  language,
  onChange,
  onSave,
  saveLabel,
  saveDisabled = false,
}: {
  workspace: BeautyWorkspace;
  language: Language;
  onChange: (next: BeautyWorkspace) => void;
  onSave?: () => void;
  saveLabel?: string;
  saveDisabled?: boolean;
}) {
  const text = copy[language];
  const fontText = typographyCopy[language];
  const typography = normalizeBeautyShareTypography(workspace.shareCard);
  const [uploadError, setUploadError] = useState("");
  const workspaceRef = useRef(workspace);
  const onChangeRef = useRef(onChange);
  workspaceRef.current = workspace;
  onChangeRef.current = onChange;

  const selectedServices = useMemo(
    () => resolveBeautyShareCardServices(workspace, language),
    [language, workspace],
  );
  const activeServices = workspace.services.filter((service) => service.active);
  const currentFingerprint = buildBeautyShareCardFingerprint(workspace);
  // A previous bitmap never represents the current owner’s profile/price list.
  const hasCurrentGeneratedCard = Boolean(workspace.shareCard.generatedImageDataUrl
    && workspace.shareCard.sourceFingerprint === currentFingerprint
    && (workspace.shareCard.status === "ready" || (workspace.shareCard.status === "updating" && getBeautyShareCardGeneratedBatch(currentFingerprint))));

  const updateShareCard = (patch: Partial<BeautyShareCard>) => {
    const current = workspaceRef.current;
    onChangeRef.current({ ...current, shareCard: { ...current.shareCard, ...patch } });
  };

  const upload = async (file: File | undefined, kind: "background" | "logo") => {
    if (!file) return;
    setUploadError("");
    try {
      const dataUrl = await prepareUploadedImage(file, kind === "logo");
      updateShareCard({
        [kind === "background" ? "backgroundImageDataUrl" : "logoImageDataUrl"]: dataUrl,
        status: "updating",
        sourceFingerprint: "",
        errorMessage: "",
      });
    } catch {
      setUploadError(text.imageError);
    }
  };

  const setServiceIds = (serviceIds: string[]) => updateShareCard({
    serviceIds: serviceIds.slice(0, 3),
    status: "updating",
    sourceFingerprint: "",
    errorMessage: "",
  });

  const toggleService = (id: string) => {
    const ids = selectedServices.map((service) => service.id);
    if (ids.includes(id)) return setServiceIds(ids.filter((serviceId) => serviceId !== id));
    if (ids.length >= 3) return setUploadError(text.maxServices);
    setUploadError("");
    setServiceIds([...ids, id]);
  };

  const moveService = (id: string, direction: -1 | 1) => {
    const ids = selectedServices.map((service) => service.id);
    const index = ids.indexOf(id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setServiceIds(ids);
  };

  const generatedTime = workspace.shareCard.generatedAt
    ? new Intl.DateTimeFormat(localeByLanguage[language], { hour: "2-digit", minute: "2-digit" })
      .format(new Date(workspace.shareCard.generatedAt))
    : "";
  const statusText = text[workspace.shareCard.status];

  return <section className="beauty-share-card-editor">
    <header className="beauty-share-card-heading">
      <div><span>SHARE CARD</span><h2>{text.title}</h2><p>{text.hint}</p></div>
    </header>

    <div className="beauty-share-card-layout">
      <div className="beauty-share-card-preview-column">
        <div className="beauty-share-card-preview" aria-label={text.title}>
          {hasCurrentGeneratedCard
            ? <img src={workspace.shareCard.generatedImageDataUrl} alt={text.title} />
            : <div className="beauty-share-card-empty"><ImagePlus /><span>{statusText}</span></div>}
        </div>
        <div className={`beauty-share-card-status ${statusClass(workspace.shareCard.status)}`} role="status" aria-live="polite">
          <strong>{statusText}{workspace.shareCard.status === "ready" && generatedTime ? ` · ${generatedTime}` : ""}</strong>
          {workspace.shareCard.status === "error" && <button type="button" onClick={() => updateShareCard({ status: "updating", sourceFingerprint: "", errorMessage: "" })}>{text.retry}</button>}
        </div>
        <div className="beauty-share-card-controls beauty-share-card-preview-settings">
          <section className="beauty-share-card-typography">
            <h3>{fontText.title}</h3>
            <label>
              <span>{fontText.name}</span>
              <select value={typography.titleFont} disabled={!workspace.shareCard.enabled}
                onChange={(event) => updateShareCard({ ...normalizeBeautyShareTypography({ ...typography, titleFont: event.target.value }), status: "updating", sourceFingerprint: "", errorMessage: "" })}>
                {beautyShareTitleFonts.map((font) => <option key={font} value={font}>{fontText[font]}</option>)}
              </select>
            </label>
            <label>
              <span>{fontText.description}</span>
              <select value={typography.descriptionFont} disabled={!workspace.shareCard.enabled}
                onChange={(event) => updateShareCard({ ...normalizeBeautyShareTypography({ ...typography, descriptionFont: event.target.value }), status: "updating", sourceFingerprint: "", errorMessage: "" })}>
                {beautyShareDescriptionFonts.map((font) => <option key={font} value={font}>{fontText[font]}</option>)}
              </select>
            </label>
          </section>
        </div>
      </div>

      <div className="beauty-share-card-controls beauty-share-card-appearance">
        <div className="beauty-share-card-controls beauty-share-card-upload-row beauty-share-card-media-actions">
          <section className="beauty-share-card-background">
            <h3>{text.background}</h3>
            <div className="beauty-share-card-upload-row">
              <label><Upload />{text.uploadBackground}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void upload(event.target.files?.[0], "background")} /></label>
              {workspace.shareCard.backgroundImageDataUrl && <button type="button" onClick={() => updateShareCard({ backgroundImageDataUrl: "", status: "updating", sourceFingerprint: "" })}>{text.reset}</button>}
            </div>
            <label className="beauty-share-card-range"><span>{text.titleOverlay}: {workspace.shareCard.titleOverlayOpacity ?? 15}%</span><input type="range" min="0" max="60" step="5" value={workspace.shareCard.titleOverlayOpacity ?? 15} onChange={(event) => updateShareCard({ titleOverlayOpacity: Number(event.target.value), status: "updating", sourceFingerprint: "", errorMessage: "" })} /></label>
            <label className="beauty-share-card-range"><span>{text.position}</span><input type="range" min="0" max="100" value={workspace.shareCard.backgroundPositionY} onChange={(event) => updateShareCard({ backgroundPositionY: Number(event.target.value), status: "updating", sourceFingerprint: "" })} /></label>
          </section>

          <section className="beauty-share-card-logo">
            <h3>{text.logo}</h3>
            <div className="beauty-share-card-upload-row">
              <label><Upload />{text.uploadLogo}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void upload(event.target.files?.[0], "logo")} /></label>
              {workspace.shareCard.logoImageDataUrl && <button type="button" onClick={() => updateShareCard({ logoImageDataUrl: "", status: "updating", sourceFingerprint: "" })}>{text.reset}</button>}
            </div>
          </section>

          <section className="beauty-share-card-text-color">
            <h3>Цвет имени и описания</h3>
            <label className="beauty-share-card-color-control">
              <span>Общий цвет текста</span>
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/iu.test(workspace.shareCard.textColor) ? workspace.shareCard.textColor : "#ffffff"}
                onChange={(event) => updateShareCard({ textColor: event.target.value, status: "updating", sourceFingerprint: "", errorMessage: "" })}
                aria-label="Цвет имени и описания"
              />
            </label>
          </section>
        </div>

      </div>

      <div className="beauty-share-card-controls beauty-share-card-services-controls">
        <section>
          <h3>{text.services}</h3><p>{text.servicesHint}</p>
          {activeServices.length ? <div className="beauty-share-card-services">
            {activeServices.map((service) => {
              const selectedIndex = selectedServices.findIndex((item) => item.id === service.id);
              return <div className={selectedIndex >= 0 ? "is-selected" : ""} key={service.id}>
                <label><input type="checkbox" checked={selectedIndex >= 0} onChange={() => toggleService(service.id)} /><span>{resolveBeautyLocalizedText(service.nameByLanguage, language, service.name)}</span><b>{service.specialization === "hairdresser" && service.priceCzk <= 0 ? "—" : formatBeautyDraftPrice(service,language)}</b></label>
                {selectedIndex >= 0 && <div><button type="button" disabled={selectedIndex === 0} onClick={() => moveService(service.id, -1)}><ArrowUp /></button><button type="button" disabled={selectedIndex === selectedServices.length - 1} onClick={() => moveService(service.id, 1)}><ArrowDown /></button></div>}
              </div>;
            })}
          </div> : <p className="beauty-share-card-warning">{text.emptyServices}</p>}
        </section>

        {uploadError && <p className="beauty-share-card-warning" role="alert">{uploadError}</p>}

        <div className="beauty-share-card-actions">
          {onSave && <button className="beauty-primary beauty-share-card-save" type="button" onClick={onSave} disabled={saveDisabled}><Save /><span>{saveLabel}</span></button>}
          {!workspace.shareCard.enabled
            ? <button className="beauty-primary" type="button" onClick={() => updateShareCard({ enabled: true, status: "updating", sourceFingerprint: "" })}>{text.create}</button>
            : <>
              {!onSave && <button className="beauty-primary" type="button" onClick={() => updateShareCard({ status: "updating", sourceFingerprint: "", errorMessage: "" })}><RefreshCw />{text.update}</button>}
              {hasCurrentGeneratedCard && (resolveBeautySpecializationPresentation(workspace).specialization !== "hairdresser" || workspace.published) && <a href={workspace.shareCard.generatedImageDataUrl} download="go-irl-beauty-card.jpg"><Download />{text.download}</a>}
              <button className="beauty-share-card-delete" type="button" onClick={() => { clearBeautyShareCardGeneratedBatch(); updateShareCard({ enabled: false, status: "deleted", generatedImageDataUrl: "", generatedAt: "", sourceFingerprint: "", errorMessage: "" }); }}><Trash2 />{text.remove}</button>
            </>}
        </div>
      </div>
    </div>
  </section>;
}
