import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { getCurrentAuthSession } from "../authSession";
import { isActivityFinished } from "../eventInteractionState";
import { useAppStore } from "../store";
import { supabase } from "../supabase";
import {
  deliveryNoticeCopy,
  deliveryNoticeDetails,
  deliveryNoticeKinds,
  dismissNotice,
  mayAskForTelegram,
  needsTelegramPermission,
  readDismissedNotices,
  rememberTelegramAsked,
  type DeliveryNoticeRow,
} from "./deliveryNotices";
import { loadCommunicationSettings } from "./repository";
import { enableTelegramNotifications, telegramBotUrl, telegramPermissionCopy, type TelegramPermissionOutcome } from "./telegramPermission";
import "../post-event-in-app.css";
import "./delivery-notice.css";

const noticeAgeMs = 7 * 24 * 60 * 60_000;

/** News that did not reach a messenger; the owner of the rows reads them under RLS. */
const loadNotice = async (): Promise<DeliveryNoticeRow | null> => {
  const { data, error } = await supabase
    .from("event_notifications")
    .select("id,kind,activity_id,payload")
    .in("kind", deliveryNoticeKinds)
    .in("status", ["scheduled", "sent"])
    .in("routing_outcome", ["in_app", "needs_attention", "no_route"])
    .gte("created_at", new Date(Date.now() - noticeAgeMs).toISOString())
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) return null;
  const dismissed = readDismissedNotices(window.localStorage);
  return ((data || []) as DeliveryNoticeRow[]).find(({ id }) => !dismissed.includes(id)) || null;
};

export function DeliveryNoticePortal() {
  const language = useAppStore((state) => state.language);
  const loading = useAppStore((state) => state.loading);
  const hasUpcomingEvent = useAppStore((state) => state.activities.some((activity) =>
    state.joinedIds.includes(activity.id) && !isActivityFinished(activity)));
  const [notice, setNotice] = useState<DeliveryNoticeRow | null>(null);
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"idle" | "working" | "failed" | TelegramPermissionOutcome>("idle");
  const text = deliveryNoticeCopy[language];

  useEffect(() => {
    if (loading || !getCurrentAuthSession()) return;
    let active = true;
    void (async () => {
      const next = await loadNotice().catch(() => null);
      if (!active) return;
      setNotice(next);
      if (!hasUpcomingEvent || !mayAskForTelegram(window.localStorage, Date.now())) return;
      const settings = await loadCommunicationSettings().catch(() => null);
      if (active && settings) setAsking(needsTelegramPermission(settings.routes));
    })();
    return () => { active = false; };
  }, [hasUpcomingEvent, loading]);

  if (notice) {
    const close = () => {
      dismissNotice(window.localStorage, notice.id);
      setNotice(null);
    };
    return (
      <aside className="post-event-banner delivery-notice" aria-live="polite">
        <div><strong>{text[notice.kind]}</strong><span>{deliveryNoticeDetails(notice, language)}</span></div>
        {notice.activity_id && notice.kind !== "event_cancelled"
          ? <a className="post-event-banner-answer" href={`/join/${encodeURIComponent(notice.activity_id)}`} onClick={() => dismissNotice(window.localStorage, notice.id)}>{text.open}</a>
          : null}
        <button className="post-event-banner-close" type="button" aria-label={text.close} onClick={close}><X /></button>
      </aside>
    );
  }

  if (!asking) return null;
  const closeAsk = () => {
    rememberTelegramAsked(window.localStorage, Date.now());
    setAsking(false);
  };
  const allow = async () => {
    setState("working");
    try {
      const outcome = await enableTelegramNotifications();
      setState(outcome);
      if (outcome !== "unreachable") rememberTelegramAsked(window.localStorage, Date.now());
    } catch {
      setState("failed");
    }
  };
  const permissionText = telegramPermissionCopy[language];
  const message = state === "idle" ? text.askText
    : state === "working" ? text.working
      : state === "failed" ? text.failed
        : permissionText[state];
  return (
    <aside className="post-event-banner delivery-notice" aria-live="polite">
      <div><strong>{text.askTitle}</strong><span>{message}</span></div>
      {state === "unreachable" ? <a className="post-event-banner-answer" href={telegramBotUrl} target="_blank" rel="noreferrer" onClick={() => setState("idle")}>{permissionText.openBot}</a> : null}
      {state === "idle" || state === "working" || state === "failed"
        ? <button className="post-event-banner-answer" type="button" disabled={state === "working"} onClick={() => void allow()}>{text.allow}</button>
        : null}
      <button className="post-event-banner-close" type="button" aria-label={text.close} onClick={closeAsk}><X /></button>
    </aside>
  );
}
