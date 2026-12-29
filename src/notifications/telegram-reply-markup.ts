import { buildOrganizerSurveyKeyboard } from "../../api/_shared/post-event-organizer-survey.js";
import type { UserLanguage } from "../userLanguage.js";
import type { EventNotificationDelivery } from "./types.js";

type TelegramInlineButton = { text: string; callback_data: string } | { text: string; url: string };
const participantCallback = (feedbackId: string, value: "a" | "x" | "n") => `pe:p:${feedbackId}:${value}`;
const postEventButtons: Record<UserLanguage, { openEvent: string; openApp: string; attended: string; absent: string; eventMissing: string }> = {
  ru: { openEvent: "Открыть событие", openApp: "Открыть GO IRL", attended: "Участвовал(а)", absent: "Не участвовал(а)", eventMissing: "Событие не состоялось" },
  uk: { openEvent: "Відкрити подію", openApp: "Відкрити GO IRL", attended: "Був(ла)", absent: "Не був(ла)", eventMissing: "Подія не відбулася" },
  cs: { openEvent: "Otevřít událost", openApp: "Otevřít GO IRL", attended: "Byl/a jsem", absent: "Nebyl/a jsem", eventMissing: "Událost se nekonala" },
  en: { openEvent: "Open event", openApp: "Open GO IRL", attended: "I attended", absent: "I did not attend", eventMissing: "Event did not happen" },
  pl: { openEvent: "Otwórz wydarzenie", openApp: "Otwórz GO IRL", attended: "Uczestniczyłem(-am)", absent: "Nie uczestniczyłem(-am)", eventMissing: "Wydarzenie się nie odbyło" },
  sk: { openEvent: "Otvoriť udalosť", openApp: "Otvoriť GO IRL", attended: "Zúčastnil/a som sa", absent: "Nezúčastnil/a som sa", eventMissing: "Udalosť sa neuskutočnila" },
};

export const buildEventNotificationTelegramReplyMarkup = (delivery: EventNotificationDelivery, openUrl: string) => {
  if (delivery.kind === "activity.organizer_join_alert") return { inline_keyboard: [] };
  if (delivery.kind === "services.master001_owner_confirmation") {
    const requestId = delivery.payload.ownerRequestId;
    if (delivery.payload.master001DecisionEnabled === true && typeof requestId === "string"
      && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(requestId)
      && delivery.payload.openPath === "/admin?beauty_transfer=" + requestId) {
      const decisions = {
        ru:["Подтвердить кабинет","Отклонить"],uk:["Підтвердити кабінет","Відхилити"],cs:["Potvrdit kabinet","Odmítnout"],
        en:["Confirm workspace","Decline"],pl:["Potwierdź gabinet","Odrzuć"],sk:["Potvrdiť kabinet","Odmietnuť"],
      }[delivery.language];
      return {inline_keyboard:[[{text:decisions[0],callback_data:"m1:a:"+requestId},{text:decisions[1],callback_data:"m1:r:"+requestId}],[{text:"Admin",url:openUrl}]]};
    }
    const claim = delivery.payload.openPath?.startsWith("/beauty/claim?owner_request=");
    const action = claim ? {ru:"Подтвердить кабинет",uk:"Підтвердити кабінет",cs:"Potvrdit kabinet",en:"Confirm workspace",pl:"Potwierdź gabinet",sk:"Potvrdiť kabinet"}[delivery.language]
      : delivery.payload.openPath?.startsWith("/admin") ? "Admin" : postEventButtons[delivery.language].openApp;
    return {inline_keyboard:[[ { text:action,url:openUrl } ]]};
  }

  const copy = postEventButtons[delivery.language];
  const openButton: TelegramInlineButton = { text: delivery.payload.eventId || delivery.activityId ? copy.openEvent : copy.openApp, url: openUrl };
  if (delivery.kind === "post_event.organizer_confirmation") {
    if (delivery.payload.postEventStage === "organizer_cleanup" || delivery.payload.postEventStage === "organizer_feedback") return { inline_keyboard: [] };
    const eventId = delivery.payload.eventId || delivery.activityId;
    if (!eventId) return { inline_keyboard: [] };
    return buildOrganizerSurveyKeyboard(delivery.language, "outcome", eventId);
  }
  if (delivery.kind === "post_event.participant_confirmation") {
    const feedbackId = delivery.payload.feedbackId; if (!feedbackId) return { inline_keyboard: [[openButton]] };
    return { inline_keyboard: [[{ text: copy.attended, callback_data: participantCallback(feedbackId, "a") }, { text: copy.absent, callback_data: participantCallback(feedbackId, "x") }], [{ text: copy.eventMissing, callback_data: participantCallback(feedbackId, "n") }], [openButton]] };
  }
  return { inline_keyboard: [[openButton]] };
};
