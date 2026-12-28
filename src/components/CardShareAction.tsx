import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, MoreHorizontal, Share2 } from "lucide-react";
import {
  buildCardShareDownloadUrl,
  buildCardShareImageUrl,
  buildCardShareLandingUrl,
  buildMessengerShareBridgeTarget,
  buildCardShareTarget,
  buildOrganicCardShareContent,
  buildCardShareText,
  isActivitySharePublicAlias,
  isBeautyCardShareContent,
} from "../cardShare";
import { openExternalShareTarget, openTelegramShareTarget } from "../cardShareNavigation";
import { getTelegramWebApp } from "../telegram";
import { beautySlugFromPublicLink } from "../beauty/beautyPublicSlug";
import { buildBeautyFileShareBridgeTarget } from "../telegramBeautyFileShareBridge";
import type { PreparedTelegramShareResult } from "../telegramPreparedShare";
import { canPrepareBeautyTelegramShare, sharePreparedTelegramBeauty } from "../telegramPreparedBeautyShare";
import type { ShareProvider } from "../userPreferences";
import { getCurrentChatIdentity, loadActivityChatMessages } from "../activityChatFeature";
import {
  activityChatUnreadChangedEvent,
  countUnreadActivityChatMessages,
  loadActivityChatReadAt,
} from "../activityChatUnread";
import { activityIdFromInviteUrl, canShowEventCardUnread } from "../cardChatUnread";
import { useAppStore } from "../store";
import "./card-chat-unread.css";

type CardShareActionProps = {
  title: string;
  date: string;
  address: string;
  url: string;
  label: string;
  onTelegramShare?: () => Promise<PreparedTelegramShareResult>;
  selectedDate?: string;
  variant?: "icon" | "menu";
};

type ShareChannel = ShareProvider | "facebook" | "native";
type ActivityChatUnreadChangedDetail = { activityId?: string };
type PreparedWhatsAppShare = {
  file: File | null;
  downloadUrl: string;
  shareAlias: string;
  text: string;
  directSend: boolean;
  downloadAccepted: boolean;
  error: string | null;
};

type PreparedMessengerShare = PreparedWhatsAppShare;

const maxPreparedWhatsAppImageBytes = 8 * 1024 * 1024;

const channels: Array<{ id: ShareChannel; label: string; icon: string | null }> = [
  { id: "telegram", label: "Telegram", icon: "/icons/telegram.svg" },
  { id: "facebook", label: "Facebook", icon: "/icons/facebook.svg" },
  { id: "messenger", label: "Messenger", icon: "/icons/messenger.svg" },
  { id: "whatsapp", label: "WhatsApp", icon: "/icons/whatsapp.svg" },
  { id: "instagram", label: "Instagram", icon: "/icons/instagram.svg" },
  { id: "native", label: "Поделиться", icon: null },
];

const moreLabels = {
  ru: "Все варианты",
  uk: "Усі варіанти",
  cs: "Další možnosti",
  en: "More options",
  pl: "More options",
  sk: "Další možnosti",
} as const;

const whatsappLabels = {
  ru: {
    preparing: "Готовим карточку…",
    title: "Карточка готова",
    fallbackHint: "Скачайте карточку, затем откройте WhatsApp и прикрепите JPEG из загрузок.",
    download: "Скачать JPEG",
    open: "Отправить в WhatsApp",
    share: "Поделиться",
    close: "Закрыть",
    cancelled: "Скачивание карточки отменено.",
    failed: "Не удалось подготовить JPEG. Попробуйте ещё раз.",
  },
  uk: {
    preparing: "Готуємо картку…",
    title: "Картка готова",
    fallbackHint: "Завантажте картку, потім відкрийте WhatsApp і прикріпіть JPEG із завантажень.",
    download: "Завантажити JPEG",
    open: "Надіслати у WhatsApp",
    share: "Поділитися",
    close: "Закрити",
    cancelled: "Завантаження картки скасовано.",
    failed: "Не вдалося підготувати JPEG. Спробуйте ще раз.",
  },
  cs: {
    preparing: "Připravuji kartu…",
    title: "Karta je připravena",
    fallbackHint: "Stáhněte kartu, potom otevřete WhatsApp a přiložte JPEG ze stažených souborů.",
    download: "Stáhnout JPEG",
    open: "Odeslat do WhatsApp",
    share: "Sdílet",
    close: "Zavřít",
    cancelled: "Stažení karty bylo zrušeno.",
    failed: "JPEG se nepodařilo připravit. Zkuste to znovu.",
  },
  en: {
    preparing: "Preparing card…",
    title: "Card ready",
    fallbackHint: "Download the card, then open WhatsApp and attach the JPEG from your downloads.",
    download: "Download JPEG",
    open: "Send to WhatsApp",
    share: "Share",
    close: "Close",
    cancelled: "Card download was cancelled.",
    failed: "Could not prepare the JPEG. Please try again.",
  },
  pl: {
    preparing: "Preparing card…",
    title: "Card ready",
    fallbackHint: "Download the card, then open WhatsApp and attach the JPEG from your downloads.",
    download: "Download JPEG",
    open: "Send to WhatsApp",
    share: "Share",
    close: "Close",
    cancelled: "Card download was cancelled.",
    failed: "Could not prepare the JPEG. Please try again.",
  },
  sk: {
    preparing: "Připravuji kartu…",
    title: "Karta je připravena",
    fallbackHint: "Stáhněte kartu, potom otevřete WhatsApp a přiložte JPEG ze stažených souborů.",
    download: "Stáhnout JPEG",
    open: "Odeslat do WhatsApp",
    share: "Sdílet",
    close: "Zavřít",
    cancelled: "Stažení karty bylo zrušeno.",
    failed: "JPEG se nepodařilo připravit. Zkuste to znovu.",
  },
} as const;

const messengerLabels = {
  ru: {
    preparing: "Готовим карточку…",
    title: "Карточка для Messenger готова",
    fallbackHint: "Если отправка JPEG недоступна, скачайте карточку, откройте Messenger и прикрепите её из загрузок.",
    download: "Скачать JPEG",
    open: "Отправить в Messenger",
    close: "Закрыть",
    cancelled: "Отправка карточки отменена.",
    failed: "Не удалось подготовить JPEG. Попробуйте ещё раз.",
  },
  uk: {
    preparing: "Готуємо картку…",
    title: "Картка для Messenger готова",
    fallbackHint: "Якщо надсилання JPEG недоступне, завантажте картку, відкрийте Messenger і прикріпіть її із завантажень.",
    download: "Завантажити JPEG",
    open: "Надіслати у Messenger",
    close: "Закрити",
    cancelled: "Надсилання картки скасовано.",
    failed: "Не вдалося підготувати JPEG. Спробуйте ще раз.",
  },
  cs: {
    preparing: "Připravuji kartu…",
    title: "Karta pro Messenger je připravena",
    fallbackHint: "Pokud nelze JPEG přímo sdílet, stáhněte kartu, otevřete Messenger a přiložte ji ze stažených souborů.",
    download: "Stáhnout JPEG",
    open: "Odeslat do Messengeru",
    close: "Zavřít",
    cancelled: "Sdílení karty bylo zrušeno.",
    failed: "JPEG se nepodařilo připravit. Zkuste to znovu.",
  },
  en: {
    preparing: "Preparing card…",
    title: "Messenger card ready",
    fallbackHint: "If direct JPEG sharing is unavailable, download the card, open Messenger, and attach it from your downloads.",
    download: "Download JPEG",
    open: "Send to Messenger",
    close: "Close",
    cancelled: "Card sharing was cancelled.",
    failed: "Could not prepare the JPEG. Please try again.",
  },
  pl: {
    preparing: "Preparing card…",
    title: "Messenger card ready",
    fallbackHint: "If direct JPEG sharing is unavailable, download the card, open Messenger, and attach it from your downloads.",
    download: "Download JPEG",
    open: "Send to Messenger",
    close: "Close",
    cancelled: "Card sharing was cancelled.",
    failed: "Could not prepare the JPEG. Please try again.",
  },
  sk: {
    preparing: "Připravuji kartu…",
    title: "Karta pro Messenger je připravena",
    fallbackHint: "Pokud nelze JPEG přímo sdílet, stáhněte kartu, otevřete Messenger a přiložte ji ze stažených souborů.",
    download: "Stáhnout JPEG",
    open: "Odeslat do Messengeru",
    close: "Zavřít",
    cancelled: "Sdílení karty bylo zrušeno.",
    failed: "JPEG se nepodařilo připravit. Zkuste to znovu.",
  },
} as const;

export function CardShareAction({
  title,
  date,
  address,
  url,
  label,
  onTelegramShare,
  selectedDate,
  variant = "icon",
}: CardShareActionProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [preparingWhatsApp, setPreparingWhatsApp] = useState(false);
  const [preparedWhatsApp, setPreparedWhatsApp] = useState<PreparedWhatsAppShare | null>(null);
  const [preparedWhatsAppPreviewUrl, setPreparedWhatsAppPreviewUrl] = useState("");
  const [preparingMessenger, setPreparingMessenger] = useState(false);
  const [preparedMessenger, setPreparedMessenger] = useState<PreparedMessengerShare | null>(null);
  const [preparedMessengerPreviewUrl, setPreparedMessengerPreviewUrl] = useState("");
  const [telegramFallback, setTelegramFallback] = useState(false);
  const [preparingTelegram, setPreparingTelegram] = useState(false);
  const [telegramArtworkState, setTelegramArtworkState] = useState<"loading" | "ready" | "error">("loading");
  const telegramShareInFlight = useRef(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const activityId = useMemo(() => activityIdFromInviteUrl(url), [url]);
  const joinedIds = useAppStore((state) => state.joinedIds);
  const language = useAppStore((state) => state.language);
  const content = { title, date, address, url, language };
  const canAccessChat = Boolean(activityId && joinedIds.includes(activityId));
  const showUnread = variant === "icon" && canShowEventCardUnread(activityId, joinedIds, unreadCount);
  const whatsappCopy = whatsappLabels[language];
  const messengerCopy = messengerLabels[language];
  const telegramArtworkUrl = (download = false) => {
    const raw = download ? buildCardShareDownloadUrl(content) : buildCardShareImageUrl(content);
    if (!raw) return "";
    const target = new URL(raw);
    target.searchParams.set("channel", "telegram");
    return target.toString();
  };

  useEffect(() => {
    if (!preparedWhatsApp?.file) {
      setPreparedWhatsAppPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(preparedWhatsApp.file);
    setPreparedWhatsAppPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [preparedWhatsApp?.file]);

  useEffect(() => {
    if (!preparedMessenger?.file) {
      setPreparedMessengerPreviewUrl("");
      return;
    }
    const objectUrl = URL.createObjectURL(preparedMessenger.file);
    setPreparedMessengerPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [preparedMessenger?.file]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setExpanded(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setExpanded(false);
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    let active = true;

    const refreshUnread = async () => {
      if (!canAccessChat || !activityId) {
        if (active) setUnreadCount(0);
        return;
      }

      try {
        const [identity, messages] = await Promise.all([
          getCurrentChatIdentity(),
          loadActivityChatMessages(activityId),
        ]);
        const lastReadAt = loadActivityChatReadAt(activityId, identity.userKey);
        const nextUnreadCount = countUnreadActivityChatMessages(messages, identity.userKey, lastReadAt);
        if (active) setUnreadCount(nextUnreadCount);
      } catch {
        if (active) setUnreadCount(0);
      }
    };

    const handleUnreadChanged = (event: Event) => {
      const detail = (event as CustomEvent<ActivityChatUnreadChangedDetail>).detail;
      if (detail?.activityId && detail.activityId !== activityId) return;
      void refreshUnread();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void refreshUnread();
    };

    void refreshUnread();
    window.addEventListener(activityChatUnreadChangedEvent, handleUnreadChanged);
    window.addEventListener("focus", refreshUnread);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      window.removeEventListener(activityChatUnreadChangedEvent, handleUnreadChanged);
      window.removeEventListener("focus", refreshUnread);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activityId, canAccessChat]);

  const copyShareText = async (shareUrl = url) => {
    const shareText = buildCardShareText({ ...content, url: shareUrl });
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = shareText;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
  };

  const canNativeShareFile = (file: File) => {
    if (typeof navigator.share !== "function") return false;
    try {
      return typeof navigator.canShare !== "function" || navigator.canShare({ files: [file] });
    } catch {
      return false;
    }
  };

  const prepareCardShareFile = async (downloadUrl = buildCardShareDownloadUrl(content)) => {
    if (!downloadUrl) throw new Error("Missing card download URL");
    const response = await fetch(downloadUrl);
    if (!response.ok) throw new Error(`Card image request failed: ${response.status}`);
    const isServiceShare = isBeautyCardShareContent(content);
    const activityShareAlias = response.headers.get("x-go-irl-share-alias")?.trim() || "";
    if (!isServiceShare && !isActivitySharePublicAlias(activityShareAlias)) {
      throw new Error("Missing Activity share alias");
    }
    const contentType = response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() || "";
    if (contentType !== "image/jpeg") throw new Error(`Unexpected card image type: ${contentType || "missing"}`);
    const blob = await response.blob();
    if (blob.size === 0 || blob.size > maxPreparedWhatsAppImageBytes) {
      throw new Error(`Unexpected card image size: ${blob.size}`);
    }
    const landingUrl = buildCardShareLandingUrl(isServiceShare
      ? content
      : { ...content, shareAlias: activityShareAlias });
    const serviceSlug = isServiceShare
      ? beautySlugFromPublicLink(content.url)
      : "";
    const shareAlias = isServiceShare ? serviceSlug : activityShareAlias;
    if (!shareAlias) throw new Error("Missing Service share slug");
    const file = new File([blob], `${shareAlias}.jpg`, { type: "image/jpeg" });
    return { file, downloadUrl, shareAlias, text: landingUrl };
  };

  const prepareWhatsAppCard = async () => {
    setOpen(false);
    setExpanded(false);
    setPreparingWhatsApp(true);
    const downloadUrl = buildCardShareDownloadUrl(content);

    if (!downloadUrl) {
      setPreparedWhatsApp({
        file: null,
        downloadUrl: "",
        shareAlias: "",
        text: "",
        directSend: false,
        downloadAccepted: false,
        error: whatsappCopy.failed,
      });
      setPreparingWhatsApp(false);
      return;
    }

    try {
      const prepared = await prepareCardShareFile(downloadUrl);
      setPreparedWhatsApp({
        ...prepared,
        directSend: false,
        downloadAccepted: false,
        error: null,
      });
    } catch {
      setPreparedWhatsApp({
        file: null,
        downloadUrl,
        shareAlias: "",
        text: "",
        directSend: false,
        downloadAccepted: false,
        error: whatsappCopy.failed,
      });
    } finally {
      setPreparingWhatsApp(false);
    }
  };

  const prepareMessengerCard = async () => {
    setOpen(false);
    setExpanded(false);
    setPreparingMessenger(true);
    const downloadUrl = buildCardShareDownloadUrl(content);

    if (!downloadUrl) {
      setPreparedMessenger({
        file: null,
        downloadUrl: "",
        shareAlias: "",
        text: buildCardShareLandingUrl(content),
        directSend: false,
        downloadAccepted: false,
        error: messengerCopy.failed,
      });
      setPreparingMessenger(false);
      return;
    }

    try {
      const prepared = await prepareCardShareFile(downloadUrl);
      setPreparedMessenger({
        ...prepared,
        directSend: false,
        downloadAccepted: false,
        error: null,
      });
    } catch {
      setPreparedMessenger({
        file: null,
        downloadUrl,
        shareAlias: "",
        text: buildCardShareLandingUrl(content),
        directSend: false,
        downloadAccepted: false,
        error: messengerCopy.failed,
      });
    } finally {
      setPreparingMessenger(false);
    }
  };

  const share = async (channel: Exclude<ShareChannel, "whatsapp">) => {
    setOpen(false);
    setExpanded(false);

    if (channel === "telegram") {
      if (onTelegramShare) {
        const result = await onTelegramShare();
        if (result === "shared" || result === "cancelled") return;
      } else if (canPrepareBeautyTelegramShare(url)) {
        if (telegramShareInFlight.current) return;
        telegramShareInFlight.current = true;
        setPreparingTelegram(true);
        try {
          const result = await sharePreparedTelegramBeauty(url, selectedDate || date, language);
          if (result === "shared" || result === "cancelled") return;
          // Offer an explicit JPEG fallback only if native sharing could not open.
          // Unsupported clients and unauthenticated web cannot send inline photos.
          // Keep the actual JPEG available rather than silently sending only a URL.
          setTelegramArtworkState("loading");
          setTelegramFallback(true);
          return;
        } finally {
          telegramShareInFlight.current = false;
          setPreparingTelegram(false);
        }
      }
      openTelegramShareTarget(buildCardShareTarget(channel, content));
      return;
    }

    if (channel === "facebook") {
      openExternalShareTarget(buildCardShareTarget(channel, content));
      return;
    }

    if (channel === "native") {
      try {
        const prepared = await prepareCardShareFile();
        if (canNativeShareFile(prepared.file) && typeof navigator.share === "function") {
          await navigator.share({ files: [prepared.file], title, text: prepared.text });
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    const organicContent = buildOrganicCardShareContent(content);
    if (navigator.share) {
      try {
        await navigator.share(organicContent);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyShareText(organicContent.url);
    if (channel === "instagram") openExternalShareTarget("https://www.instagram.com/");
  };

  const downloadPreparedWhatsApp = () => {
    const prepared = preparedWhatsApp;
    if (!prepared?.downloadUrl) return;

    const webApp = getTelegramWebApp();
    const canUseTelegramDownload = Boolean(webApp?.downloadFile)
      && (!webApp?.isVersionAtLeast || webApp.isVersionAtLeast("8.0"));

    if (canUseTelegramDownload && webApp?.downloadFile) {
      setPreparedWhatsApp((current) => current
        ? { ...current, downloadAccepted: false, error: null }
        : current);
      try {
        webApp.downloadFile(
          { url: prepared.downloadUrl, file_name: prepared.shareAlias ? `${prepared.shareAlias}.jpg` : "go-irl-card.jpg" },
          (accepted) => {
            setPreparedWhatsApp((current) => current
              ? {
                  ...current,
                  downloadAccepted: accepted,
                  error: accepted ? null : whatsappCopy.cancelled,
                }
              : current);
          },
        );
        return;
      } catch {
        // Fall back to a browser download below.
      }
    }

    if (!prepared.file) {
      setPreparedWhatsApp((current) => current
        ? { ...current, downloadAccepted: false, error: whatsappCopy.failed }
        : current);
      return;
    }

    try {
      const objectUrl = URL.createObjectURL(prepared.file);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = prepared.shareAlias ? `${prepared.shareAlias}.jpg` : "go-irl-card.jpg";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setPreparedWhatsApp((current) => current
        ? { ...current, downloadAccepted: true, error: null }
        : current);
    } catch {
      setPreparedWhatsApp((current) => current
        ? { ...current, downloadAccepted: false, error: whatsappCopy.failed }
        : current);
    }
  };

  const downloadPreparedMessenger = () => {
    const prepared = preparedMessenger;
    if (!prepared?.file) {
      setPreparedMessenger((current) => current
        ? { ...current, downloadAccepted: false, error: messengerCopy.failed }
        : current);
      return;
    }

    try {
      const objectUrl = URL.createObjectURL(prepared.file);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = prepared.shareAlias ? `${prepared.shareAlias}.jpg` : "go-irl-card.jpg";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      setPreparedMessenger((current) => current
        ? { ...current, downloadAccepted: true, error: null }
        : current);
    } catch {
      setPreparedMessenger((current) => current
        ? { ...current, downloadAccepted: false, error: messengerCopy.failed }
        : current);
    }
  };

  const openPreparedMessenger = async () => {
    const prepared = preparedMessenger;
    if (!prepared?.text) return;

    // Telegram Android WebView may not expose navigator.share. Open an external
    // HTTPS handoff through Telegram rather than navigating to intent://.
    if (/android/i.test(navigator.userAgent) && getTelegramWebApp()?.openLink) {
      openExternalShareTarget(buildMessengerShareBridgeTarget(content));
      return;
    }

    if (typeof navigator.share === "function") {
      try {
        if (prepared.file && canNativeShareFile(prepared.file)) {
          await navigator.share({ files: [prepared.file], text: prepared.text });
        } else {
          await navigator.share({ text: prepared.text });
        }
        // The native share sheet resolving does not prove recipient delivery.
        setPreparedMessenger(null);
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }

    await copyShareText(prepared.text);
    setPreparedMessenger((current) => current
      ? { ...current, error: messengerCopy.fallbackHint }
      : current);
  };

  const openPreparedWhatsApp = async () => {
    const prepared = preparedWhatsApp;
    if (!prepared?.text) return;

    openExternalShareTarget(`https://wa.me/?text=${encodeURIComponent(prepared.text)}`);
    setPreparedWhatsApp(null);
  };

  const activate = () => {
    if (open) {
      setOpen(false);
      setExpanded(false);
      return;
    }
    setExpanded(false);
    setOpen(true);
  };

  const openUnreadChat = () => {
    const card = rootRef.current?.closest("article");
    const chatAction = card?.querySelector<HTMLButtonElement>(".compact-sport-actions .sport-coach-action");
    if (!chatAction) return;
    setUnreadCount(0);
    chatAction.click();
  };

  const visibleChannels = expanded ? channels : channels.slice(0, 1);
  const moreLabel = moreLabels[language];

  return (
    <span className={`card-share-action${variant === "menu" ? " card-share-menu-action" : ""}`} ref={rootRef}>
      {showUnread ? (
        <button
          className="event-chat-unread-alert"
          type="button"
          aria-label={`Непрочитанные сообщения: ${unreadCount}`}
          title="Открыть непрочитанные сообщения"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            openUnreadChat();
          }}
        >
          <MessageCircle size={18} aria-hidden="true" />
          <span>{unreadCount > 99 ? "99+" : unreadCount}</span>
        </button>
      ) : null}
      <button
        className={variant === "menu" ? "card-share-menu-trigger" : "sport-card-icon-action"}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-busy={preparingTelegram}
        disabled={preparingTelegram}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          activate();
        }}
      >
        {variant === "menu" ? (
          <><Share2 size={18} aria-hidden="true" /><span>{label}</span></>
        ) : (
          <svg className="card-share-forward-icon" viewBox="8 12 50 36" aria-hidden="true">
            <path d="M10 45C16 30 27 23 42 23V13L56 28 42 43V33C29 33 20 37 10 45Z" />
          </svg>
        )}
      </button>
      {open ? (
        <span className={`card-share-channel-list ${expanded ? "is-expanded" : "is-compact"}`} role="menu" aria-label={label}>
          {visibleChannels.map((channel) => (
            <button
              key={channel.id}
              type="button"
              role="menuitem"
              aria-label={channel.label}
              title={channel.label}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (channel.id === "whatsapp") {
                  void prepareWhatsAppCard();
                } else if (channel.id === "messenger") {
                  void prepareMessengerCard();
                } else {
                  void share(channel.id);
                }
              }}
            >
              <span className="card-share-icon-circle">
                {channel.icon
                  ? <img src={channel.icon} alt="" decoding="async" />
                  : <Share2 size={28} aria-hidden="true" />}
              </span>
            </button>
          ))}
          {!expanded ? (
            <button
              className="card-share-more-action"
              type="button"
              role="menuitem"
              aria-label={moreLabel}
              title={moreLabel}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                setExpanded(true);
              }}
            >
              <span className="card-share-icon-circle">
                <MoreHorizontal size={30} aria-hidden="true" />
              </span>
            </button>
          ) : null}
        </span>
      ) : null}
      {typeof document !== "undefined" && telegramFallback ? createPortal(
        <div className="whatsapp-share-prepared-backdrop telegram-share-prepared-backdrop" role="presentation">
          <section className="whatsapp-share-prepared" role="dialog" aria-modal="true" aria-label="Telegram">
            <>
              <strong>Telegram · {telegramArtworkState === "ready" ? whatsappCopy.title : telegramArtworkState === "loading" ? whatsappCopy.preparing : whatsappCopy.failed}</strong>
              <img src={telegramArtworkUrl()} alt={title} onLoad={() => setTelegramArtworkState("ready")} onError={() => setTelegramArtworkState("error")} />
              <button className="whatsapp-share-send" type="button" disabled={telegramArtworkState !== "ready"} onClick={() => {
                const landing = new URL(buildCardShareLandingUrl(content));
                landing.searchParams.set("language", language);
                const bridge = buildBeautyFileShareBridgeTarget(landing.toString(), title, undefined, "telegram");
                if (bridge) openExternalShareTarget(bridge);
              }}><img src="/icons/telegram.svg" alt="" />{whatsappCopy.share} · Telegram</button>
              <button className="whatsapp-share-download" type="button" disabled={telegramArtworkState !== "ready"} onClick={() => {
                const downloadUrl = telegramArtworkUrl(true);
                if (!downloadUrl) return;
                const webApp = getTelegramWebApp();
                if (webApp?.downloadFile && (!webApp.isVersionAtLeast || webApp.isVersionAtLeast("8.0"))) {
                  try { webApp.downloadFile({ url: downloadUrl, file_name: "go-irl-master.jpg" }); return; } catch { /* use browser */ }
                }
                openExternalShareTarget(downloadUrl);
              }}>{whatsappCopy.download}</button>
              <button className="whatsapp-share-close" type="button" onClick={() => setTelegramFallback(false)}>{whatsappCopy.close}</button>
            </>
          </section>
        </div>, document.body,
      ) : null}
      {typeof document !== "undefined" && (preparingWhatsApp || preparedWhatsApp) ? createPortal(
        <div className="whatsapp-share-prepared-backdrop" role="presentation">
          <section className="whatsapp-share-prepared" role="dialog" aria-modal="true" aria-label={whatsappCopy.title}>
            {preparedWhatsApp ? (
              <>
                <strong>{whatsappCopy.title}</strong>
                {preparedWhatsAppPreviewUrl ? (
                  <img src={preparedWhatsAppPreviewUrl} alt="" />
                ) : null}
                {!preparedWhatsApp.directSend ? (
                  <p className="whatsapp-share-instruction">{whatsappCopy.fallbackHint}</p>
                ) : null}
                {preparedWhatsApp.error ? <p role="alert">{preparedWhatsApp.error}</p> : null}
                {!preparedWhatsApp.directSend ? (
                  <button
                    className="whatsapp-share-download"
                    type="button"
                    onClick={downloadPreparedWhatsApp}
                    disabled={!preparedWhatsApp.downloadUrl}
                  >
                    {whatsappCopy.download}
                  </button>
                ) : null}
                <button
                  className="whatsapp-share-send"
                  type="button"
                  onClick={() => { void openPreparedWhatsApp(); }}
                  disabled={!preparedWhatsApp.text}
                >
                  <img src="/icons/whatsapp.svg" alt="" />
                  {whatsappCopy.open}
                </button>
                <button className="whatsapp-share-close" type="button" onClick={() => setPreparedWhatsApp(null)}>
                  {whatsappCopy.close}
                </button>
              </>
            ) : <strong>{whatsappCopy.preparing}</strong>}
          </section>
        </div>,
        document.body,
      ) : null}
      {typeof document !== "undefined" && (preparingMessenger || preparedMessenger) ? createPortal(
        <div className="whatsapp-share-prepared-backdrop" role="presentation">
          <section className="whatsapp-share-prepared" role="dialog" aria-modal="true" aria-label={messengerCopy.title}>
            {preparedMessenger ? (
              <>
                <strong>{messengerCopy.title}</strong>
                {preparedMessengerPreviewUrl ? (
                  <img src={preparedMessengerPreviewUrl} alt="" />
                ) : null}
                {!preparedMessenger.directSend && !preparedMessenger.error ? (
                  <p className="whatsapp-share-instruction">{messengerCopy.fallbackHint}</p>
                ) : null}
                {preparedMessenger.error ? <p role="alert">{preparedMessenger.error}</p> : null}
                {!preparedMessenger.directSend ? (
                  <button
                    className="whatsapp-share-download"
                    type="button"
                    onClick={downloadPreparedMessenger}
                    disabled={!preparedMessenger.file}
                  >
                    {messengerCopy.download}
                  </button>
                ) : null}
                <button
                  className="whatsapp-share-send"
                  type="button"
                  onClick={() => { void openPreparedMessenger(); }}
                  disabled={!preparedMessenger.text}
                >
                  <img src="/icons/messenger.svg" alt="" />
                  {messengerCopy.open}
                </button>
                <button className="whatsapp-share-close" type="button" onClick={() => setPreparedMessenger(null)}>
                  {messengerCopy.close}
                </button>
              </>
            ) : <strong>{messengerCopy.preparing}</strong>}
          </section>
        </div>,
        document.body,
      ) : null}
    </span>
  );
}
