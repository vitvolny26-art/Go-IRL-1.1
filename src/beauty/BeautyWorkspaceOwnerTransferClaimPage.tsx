import { useEffect, useState } from "react";
import { beginGoogleWebAuth } from "../auth/googleWebAuth";
import { getCurrentAuthSession, initializeTrustedAuth, refreshTrustedAuth } from "../authSession";
import { resolveCurrentUserRole, useAppStore } from "../store";
import type { Language } from "../types";
import {
  checkBeautyWorkspaceOwnerTransfer,
  claimBeautyWorkspaceOwnerTransfer,
  isBeautyWorkspaceOwnerTransferToken,
  isMaster001OwnerRequestId,
} from "./beautyWorkspaceOwnerTransfer";
import { getHandoffFeedOffer, HandoffFeedConsent, type HandoffFeedOffer } from "./Master001RetainedFeed";
import { requestTelegramHandoff } from "./master001TelegramHandoff";
import "./beauty-setup.css";

type ViewState = "checking" | "google_required" | "telegram_required" | "ready" | "claiming" | "pending" | "approved" | "rejected" | "expired" | "conflict" | "unavailable";

const copy: Record<Language, Record<ViewState | "title" | "googleAction" | "acceptAction" | "back", string>> = {
  ru: { telegram_required: "Откройте ссылку в Telegram под выбранным аккаунтом.", title: "Подтверждение кабинета", checking: "Проверяем ссылку…", google_required: "Войдите через Google. После идентификации суперадминистратор получит запрос на подтверждение кабинета.", googleAction: "Войти через Google", ready: "Вы вошли в аккаунт. Подтвердите принятие кабинета. Если вы уже владелец, права не изменятся. Согласие на рекламу оформляется отдельно.", acceptAction: "Принять кабинет", claiming: "Подтверждаем вашу учётную запись…", pending: "Учётная запись подтверждена. Ожидаем решения суперадминистратора. Эта страница обновится автоматически.", approved: "Подтверждение принято. Открываем кабинет…", rejected: "Суперадминистратор отклонил передачу кабинета.", expired: "Ссылка истекла или была отозвана.", conflict: "Эта учётная запись не может стать владельцем кабинета.", unavailable: "Не удалось проверить запрос. Повторите позже.", back: "Вернуться в сервисы" },
  uk: { telegram_required: "Відкрийте посилання у Telegram під вибраним акаунтом.", title: "Підтвердження кабінету", checking: "Перевіряємо посилання…", google_required: "Увійдіть через Google. Після ідентифікації суперадміністратор отримає запит на підтвердження кабінету.", googleAction: "Увійти через Google", ready: "Ви увійшли. Підтвердьте прийняття кабінету. Якщо ви вже власник, права не зміняться. Згода на рекламу оформлюється окремо.", acceptAction: "Прийняти кабінет", claiming: "Підтверджуємо ваш акаунт…", pending: "Акаунт підтверджено. Очікуємо рішення суперадміністратора. Сторінка оновиться автоматично.", approved: "Підтвердження прийнято. Відкриваємо кабінет…", rejected: "Суперадміністратор відхилив передачу кабінету.", expired: "Посилання прострочено або відкликано.", conflict: "Цей акаунт не може стати власником кабінету.", unavailable: "Не вдалося перевірити запит. Спробуйте пізніше.", back: "Повернутися до сервісів" },
  cs: { telegram_required: "Otevřete odkaz v Telegramu pod vybraným účtem.", title: "Potvrzení kabinetu", checking: "Kontrolujeme odkaz…", google_required: "Přihlaste se přes Google. Po ověření dostane superadmin žádost o potvrzení kabinetu.", googleAction: "Přihlásit přes Google", ready: "Jste přihlášeni. Potvrďte převzetí kabinetu. Pokud jste již jeho vlastníkem, práva se nezmění. Souhlas s propagací se potvrzuje samostatně.", acceptAction: "Převzít kabinet", claiming: "Ověřujeme váš účet…", pending: "Účet je ověřen. Čekáme na rozhodnutí superadmina. Stránka se aktualizuje automaticky.", approved: "Potvrzení bylo schváleno. Otevíráme kabinet…", rejected: "Superadmin převod kabinetu zamítl.", expired: "Odkaz vypršel nebo byl odvolán.", conflict: "Tento účet se nemůže stát vlastníkem kabinetu.", unavailable: "Žádost se nepodařilo ověřit. Zkuste to později.", back: "Zpět na služby" },
  en: { telegram_required: "Open this link inside Telegram with the selected account.", title: "Workspace ownership confirmation", checking: "Checking the link…", google_required: "Sign in with Google. After your identity is verified, the superadmin will receive an approval request.", googleAction: "Sign in with Google", ready: "You are signed in. Confirm that you want to accept the workspace. If you already own it, your access stays unchanged. Promotion consent is separate.", acceptAction: "Accept workspace", claiming: "Verifying your account…", pending: "Your account is verified. Waiting for superadmin approval. This page will update automatically.", approved: "Confirmation approved. Opening the workspace…", rejected: "The superadmin rejected the workspace transfer.", expired: "This link expired or was revoked.", conflict: "This account cannot become the workspace owner.", unavailable: "Could not check the request. Try again later.", back: "Back to Services" },
  pl: { telegram_required: "Otwórz odnośnik w Telegramie na wybranym koncie.", title: "Workspace ownership confirmation", checking: "Checking the link…", google_required: "Sign in with Google. After your identity is verified, the superadmin will receive an approval request.", googleAction: "Sign in with Google", ready: "Jesteś zalogowany. Potwierdź przyjęcie gabinetu. Jeśli już jesteś właścicielem, uprawnienia się nie zmienią. Zgoda na promocję jest oddzielna.", acceptAction: "Przyjmij gabinet", claiming: "Verifying your account…", pending: "Your account is verified. Waiting for superadmin approval. This page will update automatically.", approved: "Confirmation approved. Opening the workspace…", rejected: "The superadmin rejected the workspace transfer.", expired: "This link expired or was revoked.", conflict: "This account cannot become the workspace owner.", unavailable: "Could not check the request. Try again later.", back: "Back to Services" },
  sk: { telegram_required: "Otvorte odkaz v Telegrame pod vybraným účtom.", title: "Potvrzení kabinetu", checking: "Kontrolujeme odkaz…", google_required: "Přihlaste se přes Google. Po ověření dostane superadmin žádost o potvrzení kabinetu.", googleAction: "Přihlásit přes Google", ready: "Ste prihlásený. Potvrďte prevzatie kabinetu. Ak ste už vlastníkom, vaše práva sa nezmenia. Súhlas s propagáciou sa udeľuje samostatne.", acceptAction: "Prevziať kabinet", claiming: "Ověřujeme váš účet…", pending: "Účet je ověřen. Čekáme na rozhodnutí superadmina. Stránka se aktualizuje automaticky.", approved: "Potvrzení bylo schváleno. Otevíráme kabinet…", rejected: "Superadmin převod kabinetu zamítl.", expired: "Odkaz vypršel nebo byl odvolán.", conflict: "Tento účet se nemůže stát vlastníkem kabinetu.", unavailable: "Žádost se nepodařilo ověřit. Zkuste to později.", back: "Zpět na služby" },
};

const errorState = (error: unknown): ViewState => {
  const code = error instanceof Error ? error.message : "";
  if (code.includes("expired") || code.includes("revoked") || code.includes("invalid")) return "expired";
  if (code.includes("same_owner") || code.includes("profile_conflict") || code.includes("role_conflict") || code.includes("candidate_unavailable") || code.includes("owner_changed")) return "conflict";
  return "unavailable";
};

export function BeautyWorkspaceOwnerTransferClaimPage() {
  const language = useAppStore((state: { language: Language }) => state.language) as Language;
  const text = copy[language];
  const query = new URL(window.location.href).searchParams;
  const requestId = query.get("owner_request")?.trim() || "";
  const manualToken = query.get("owner_transfer")?.trim() || "";
  const token = requestId && !manualToken && isMaster001OwnerRequestId(requestId) ? requestId : !requestId && isBeautyWorkspaceOwnerTransferToken(manualToken) ? manualToken : "";
  const viaTelegram=query.get("via")==="telegram" && !manualToken && isMaster001OwnerRequestId(requestId);
  const [state, setState] = useState<ViewState>("checking");
  const [accepted, setAccepted] = useState(false);
  const [feedOffer, setFeedOffer] = useState<HandoffFeedOffer | null>(null);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    if (!isBeautyWorkspaceOwnerTransferToken(token) && !isMaster001OwnerRequestId(token)) {
      setState("expired");
      return () => { active = false; };
    }

    const finishApproved = async () => {
      if(viaTelegram) await refreshTrustedAuth();
      if(!active)return;
      const role = resolveCurrentUserRole();
      useAppStore.setState({ userRole: role });
      if (role !== "professional") throw new Error("beauty_owner_transfer_role_refresh_failed");
      setState("approved");
      window.setTimeout(() => window.location.replace("/beauty/workspace"), 350);
    };

    const poll = async () => {
      try {
        const result = await (viaTelegram?requestTelegramHandoff(token,"status"):checkBeautyWorkspaceOwnerTransfer(token));
        if (!active) return;
        if (result.status === "approved") { await finishApproved(); return; }
        if (result.status === "rejected") { setState("rejected"); return; }
        setState("pending");
        timer = window.setTimeout(() => { void poll(); }, 5000);
      } catch (error) {
        if (active) setState(errorState(error));
      }
    };

    void initializeTrustedAuth().catch(() => null).then(async () => {
      if (!active) return;
      const session = getCurrentAuthSession();
      if (viaTelegram ? session?.source!=="trusted-telegram" : (!session || session.source !== "trusted-provider" || session.user.provider !== "google")) {
        setState(viaTelegram?"telegram_required":"google_required");
        return;
      }
      if (!accepted) {
        try { if(viaTelegram){const result=await requestTelegramHandoff(token,"status");if(!active)return;if(result.status==="approved"){await finishApproved();return;}if(result.status==="rejected"){setState("rejected");return;}if(result.status==="pending_superadmin"){setState("pending");timer=window.setTimeout(()=>void poll(),5000);return;}} const offer = await getHandoffFeedOffer(token); if (!active) return; setFeedOffer(offer); setState("ready"); }
        catch (error) { if (active) setState(errorState(error)); }
        return;
      }
      setState("claiming");
      try {
        const result = await (viaTelegram?requestTelegramHandoff(token,"claim"):claimBeautyWorkspaceOwnerTransfer(token));
        if (!active) return;
        if (result.status === "approved") { await finishApproved(); return; }
        if (result.status === "rejected") { setState("rejected"); return; }
        setState("pending");
        timer = window.setTimeout(() => { void poll(); }, 5000);
      } catch (error) {
        if (active) setState(errorState(error));
      }
    });

    return () => {
      active = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [token, accepted,viaTelegram]);

  const startGoogle = async () => {
    setState("checking");
    try { await beginGoogleWebAuth(window.location.href, "sign-in"); }
    catch { setState("unavailable"); }
  };

  return <main className="beauty-shell"><section className="beauty-card" aria-live="polite">
    <h1>{text.title}</h1>
    <div className="beauty-note"><span>{text[state]}</span></div>
    {state === "ready" && feedOffer?.required ? <HandoffFeedConsent offer={feedOffer} language={language} onAccepted={() => setFeedOffer({...feedOffer,accepted:true})}/> : null}
    {state === "ready" ? <button className="beauty-home-button" type="button" disabled={!feedOffer || (feedOffer.required && !feedOffer.accepted)} onClick={() => setAccepted(true)}>{text.acceptAction}</button> : null}
    {state==="telegram_required"?<a className="beauty-home-button" href={"https://t.me/GOirl_bot?startapp=m1-claim-"+requestId}>Telegram</a>:null}
    {state === "google_required" ? <button className="beauty-home-button" type="button" onClick={() => void startGoogle()}>{text.googleAction}</button> : null}
    {state === "rejected" || state === "expired" || state === "conflict" || state === "unavailable" ? <a className="beauty-home-button" href="/services">{text.back}</a> : null}
  </section></main>;
}
