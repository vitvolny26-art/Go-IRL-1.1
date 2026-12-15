import { useEffect, useRef, useState } from "react";
import { getCurrentAuthSession, getTrustedAccessToken, trustedAuthSessionChangedEvent } from "../authSession";
import { BeautyMasterPriceDraftPanel } from "./BeautyMasterPriceDraftPanel";
import { master001Draft, master001Status } from "./master001CabinetClient";
import { isMaster001DraftKey, type Master001ReviewDraft } from "./master001TestDraftContract";

type Pilot = {bearer:string; expiresAtMs:number};

/** Uses the existing editor. The network import disappears unless server access is confirmed. */
export function Master001CabinetPriceDraftPanel() {
  const [pilot,setPilot] = useState<Pilot|null>(null);
  const [revision,setRevision] = useState(0);
  const [key,setKey] = useState("");
  const [draft,setDraft] = useState<Master001ReviewDraft|null>(null);
  const [message,setMessage] = useState("");
  const [loading,setLoading] = useState(false);
  const request = useRef<AbortController|null>(null);
  useEffect(() => {
    let discovery:AbortController|undefined;
    let timer:number|undefined;
    const stop = () => {
      discovery?.abort();
      request.current?.abort(); request.current=null;
      if (timer !== undefined) window.clearTimeout(timer);
    };
    const close = () => {
      stop(); setPilot(null); setDraft(null); setKey(""); setMessage(""); setLoading(false);
    };
    const discover = () => {
      const controller = new AbortController();
      discovery=controller;
      void (async () => {
        try {
          const bearer = await getTrustedAccessToken();
          if (!bearer || controller.signal.aborted) return;
          const status = await master001Status(bearer,controller.signal);
          if (!status || controller.signal.aborted || getCurrentAuthSession()?.accessToken !== bearer) return;
          setPilot({bearer,expiresAtMs:status.expiresAtMs});
          timer=window.setTimeout(close,Math.max(0,status.expiresAtMs-Date.now()));
        } catch { /* Leave the ordinary manual editor available. */ }
      })();
    };
    const authChanged = () => {close();setRevision((n)=>n+1);discover();};
    window.addEventListener(trustedAuthSessionChangedEvent,authChanged);
    discover();
    return () => {stop();window.removeEventListener(trustedAuthSessionChangedEvent,authChanged);};
  },[]);

  const load = async () => {
    if (!pilot || request.current || draft || !isMaster001DraftKey(key) || Date.now() >= pilot.expiresAtMs ||
      getCurrentAuthSession()?.accessToken !== pilot.bearer) return;
    const controller=new AbortController();
    request.current=controller; setMessage("");setLoading(true);
    try {
      const result=await master001Draft(key,pilot.bearer,controller.signal);
      if (!controller.signal.aborted && getCurrentAuthSession()?.accessToken === pilot.bearer && Date.now() < pilot.expiresAtMs) setDraft(result);
    } catch {
      if (!controller.signal.aborted) setMessage("Черновик недоступен. Проверьте код и вход в аккаунт.");
    } finally {
      if (request.current===controller) request.current=null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return <>
    {pilot && <section className="admin-login-card admin-master-onboarding" aria-label="Закрытый черновик из Telegram">
      {!draft ? <>
        <label>Код черновика из Telegram<input maxLength={23} disabled={loading} placeholder="master:123"
          value={key} onChange={(e)=>setKey(e.target.value)} /></label>
        <button type="button" disabled={loading || !isMaster001DraftKey(key)} onClick={()=>void load()}>
          {loading?"Открываем…":"Открыть на ручную проверку"}
        </button>
      </> : <button type="button" onClick={()=>{setDraft(null);setKey("");}}>Закрыть черновик из Telegram</button>}
      {message && <p role="alert">{message}</p>}
      {draft && draft.issues.length>0 && <p role="status">В черновике есть поля, которые нужно уточнить.</p>}
    </section>}
    <BeautyMasterPriceDraftPanel key={`${revision}:${draft ? key : "manual"}`} initialTelegramDraft={draft ?? undefined} />
  </>;
}
