import type { Language } from "../types";

// Full private sync is in the account-scoped appointments panel, separate
// from the confirmation-mode selector. No backend Google token or event data.
const copy={
 ru:"Google Calendar — синхронизируй полную запись в разделе «Записи». Данные клиентов остаются на твоём устройстве и в выбранном личном календаре.",
 uk:"Google Calendar — синхронізуйте повний запис у розділі «Записи». Дані клієнтів залишаються на пристрої й у вибраному календарі.",
 cs:"Google Calendar — synchronizujte celou rezervaci v rezervacích. Údaje klientů zůstávají v zařízení a ve vybraném kalendáři.",
 en:"Google Calendar — sync the full appointment under Appointments. Client information stays on this device and in the selected calendar.",
 pl:"Google Calendar — synchronizuj pełną wizytę w rezerwacjach. Dane pozostają na urządzeniu i w wybranym kalendarzu.",
 sk:"Google Calendar — synchronizujte rezerváciu v rezerváciách. Údaje zostávajú na zariadení a vo vybranom kalendári.",
} satisfies Record<Language,string>;
export function BeautyGoogleCalendarSyncControl({language}:{language:Language}){
 return <p className="beauty-note">{copy[language]}</p>;
}
