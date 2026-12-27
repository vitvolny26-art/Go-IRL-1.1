import { useCallback, useEffect, useRef, useState } from "react";
import { getTrustedAccessToken, trustedAuthSessionChangedEvent } from "../authSession";
import { assertBeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountSession";
import type { BeautyWorkspaceScope } from "../beauty/beautyWorkspaceAccountScope";
import type { Language } from "../types";
import type { BeautyService } from "../beauty/beautySetupModel";
import { readPrivateHandoffs } from "./privateHandoff";
import type { Masters002TechnicalBooking } from "./technicalBookingContract";
import { GOOGLE_CALENDAR_SCOPES, getGoogleCalendarAccount, syncPrivateGoogleBooking, type GoogleCalendarAccess } from "./privateGoogleCalendar";

type BrowserConfig={enabled?:boolean;clientId?:string;legacyConnection?:boolean;error?:string};
type TokenReply={access_token?:string;expires_in?:number|string;scope?:string;error?:string};
type TokenClient={requestAccessToken:(config:{prompt:string})=>void};
type Gis={accounts:{oauth2:{initTokenClient:(config:{client_id:string;scope:string;include_granted_scopes:boolean;callback:(r:TokenReply)=>void;error_callback:()=>void})=>TokenClient}}};
const gis=()=>(window as Window&{google?:Gis}).google;
let gisLoad:Promise<void>|undefined;
function prepareGoogleIdentity(){
  if(gis())return Promise.resolve();
  if(gisLoad)return gisLoad;
  gisLoad=new Promise<void>((resolve,reject)=>{
    const script=document.createElement("script");script.src="https://accounts.google.com/gsi/client";script.async=true;script.defer=true;script.referrerPolicy="no-referrer";
    const timeout=window.setTimeout(()=>{script.remove();gisLoad=undefined;reject(Error("google_calendar_oauth_unavailable"));},15000);
    script.onload=()=>{window.clearTimeout(timeout);if(gis()){resolve();}else{gisLoad=undefined;reject(Error("google_calendar_oauth_unavailable"));}};
    script.onerror=()=>{window.clearTimeout(timeout);script.remove();gisLoad=undefined;reject(Error("google_calendar_oauth_unavailable"));};
    document.head.appendChild(script);
  });
  return gisLoad;
}
async function calendarConfig(action:"browser_config"|"disconnect"="browser_config"):Promise<BrowserConfig>{
  const token=await getTrustedAccessToken();if(!token)throw Error("trusted_session_required");
  const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if(!url||!key)throw Error("google_calendar_unavailable");
  const response=await fetch(`${url}/functions/v1/beautyGoogleCalendar`,{method:"POST",headers:{apikey:key,Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({action}),cache:"no-store"});
  if(!response.ok)throw Error("google_calendar_unavailable");
  return response.json() as Promise<BrowserConfig>;
}
const labels={
 ru:{title:"Синхронизация с личным Google Calendar",hint:"Подтверждённые записи с именем, контактом, услугой и временем отправляются прямо с этого устройства в выбранный календарь. GO IRL не получает карточку или токен Google.",connect:"Выбрать мой Google-аккаунт",sync:"Синхронизировать записи",auto:"Автосинхронизация, пока кабинет открыт",disconnect:"Отключить на этом устройстве",revoke:"Управление разрешениями Google",unavailable:"Интеграция пока доступна только тестовым аккаунтам.",legacy:"Сначала отключите прежнюю серверную интеграцию.",oldDisconnect:"Отключить старое подключение",error:"Не удалось синхронизировать. Проверьте доступ и повторите.",expired:"Срок Google-доступа истёк. Подключитесь повторно.",done:"Синхронизировано",skipped:"Без локальной карточки или услуги",account:"Календарь аккаунта"},
 uk:{title:"Синхронізація з Google Calendar",hint:"Підтверджені записи з іменем, контактом, послугою та часом надсилаються безпосередньо з цього пристрою до вибраного календаря. GO IRL не отримує картку або токен Google.",connect:"Вибрати мій Google-акаунт",sync:"Синхронізувати записи",auto:"Автосинхронізація, поки кабінет відкритий",disconnect:"Відключити на цьому пристрої",revoke:"Керування дозволами Google",unavailable:"Інтеграція поки доступна лише тестовим акаунтам.",legacy:"Спочатку відключіть попередню серверну інтеграцію.",oldDisconnect:"Відключити старе підключення",error:"Не вдалося синхронізувати. Перевірте доступ і повторіть.",expired:"Доступ Google закінчився. Підключіться повторно.",done:"Синхронізовано",skipped:"Без локальної картки або послуги",account:"Календар акаунта"},
 en:{title:"Sync with your Google Calendar",hint:"Confirmed appointments with name, contact, service and time are sent directly from this device to the selected calendar. GO IRL never receives the private card or Google token.",connect:"Choose my Google account",sync:"Sync appointments",auto:"Auto-sync while the workspace is open",disconnect:"Disconnect on this device",revoke:"Manage Google permissions",unavailable:"Integration is currently limited to test accounts.",legacy:"Disconnect the previous server integration first.",oldDisconnect:"Disconnect previous connection",error:"Could not synchronize. Check access and try again.",expired:"Google access expired. Connect again.",done:"Synced",skipped:"Missing local card or service",account:"Account calendar"},
 cs:{title:"Synchronizace s Google Calendar",hint:"Potvrzené rezervace se jménem, kontaktem, službou a časem se odesílají přímo z tohoto zařízení do vybraného kalendáře. GO IRL neobdrží kartu ani token Google.",connect:"Vybrat můj účet Google",sync:"Synchronizovat rezervace",auto:"Automatická synchronizace při otevřeném kabinetu",disconnect:"Odpojit na tomto zařízení",revoke:"Správa oprávnění Google",unavailable:"Integrace je zatím jen pro testovací účty.",legacy:"Nejprve odpojte předchozí serverovou integraci.",oldDisconnect:"Odpojit předchozí spojení",error:"Synchronizace selhala. Zkontrolujte přístup.",expired:"Platnost přístupu Google vypršela. Připojte se znovu.",done:"Synchronizováno",skipped:"Chybí místní karta nebo služba",account:"Kalendář účtu"},
 pl:{title:"Synchronizacja z Google Calendar",hint:"Potwierdzone wizyty z imieniem, kontaktem, usługą i czasem są przesyłane bezpośrednio z tego urządzenia do kalendarza. GO IRL nie otrzymuje karty ani tokena Google.",connect:"Wybierz konto Google",sync:"Synchronizuj wizyty",auto:"Automatyczna synchronizacja przy otwartym panelu",disconnect:"Odłącz na tym urządzeniu",revoke:"Zarządzaj uprawnieniami Google",unavailable:"Integracja tylko dla kont testowych.",legacy:"Najpierw odłącz poprzednią integrację.",oldDisconnect:"Odłącz poprzednie połączenie",error:"Synchronizacja nie powiodła się.",expired:"Dostęp Google wygasł. Połącz ponownie.",done:"Zsynchronizowano",skipped:"Brak lokalnej karty lub usługi",account:"Kalendarz konta"},
 sk:{title:"Synchronizácia s Google Calendar",hint:"Potvrdené rezervácie s menom, kontaktom, službou a časom sa posielajú priamo z tohto zariadenia do kalendára. GO IRL nedostáva kartu ani token Google.",connect:"Vybrať účet Google",sync:"Synchronizovať rezervácie",auto:"Automatická synchronizácia pri otvorenom kabinete",disconnect:"Odpojiť na tomto zariadení",revoke:"Správa povolení Google",unavailable:"Integrácia je zatiaľ len pre testovacie účty.",legacy:"Najprv odpojte predchádzajúcu serverovú integráciu.",oldDisconnect:"Odpojiť predchádzajúce spojenie",error:"Synchronizácia zlyhala.",expired:"Platnosť prístupu Google vypršala. Pripojte sa znova.",done:"Synchronizované",skipped:"Chýba lokálna karta alebo služba",account:"Kalendár účtu"},
} satisfies Record<Language,Record<string,string>>;

export function PrivateGoogleCalendarPanel({scope,services,language,refresh}:{scope:BeautyWorkspaceScope;services:readonly BeautyService[];language:Language;refresh:()=>Promise<Masters002TechnicalBooking[]>}){
  const copy=labels[language];const [config,setConfig]=useState<BrowserConfig|null>(null);
  const [ready,setReady]=useState(false),[access,setAccess]=useState<GoogleCalendarAccess|null>(null),[busy,setBusy]=useState(false),[auto,setAuto]=useState(false),[message,setMessage]=useState("");
  const session=useRef<GoogleCalendarAccess|null>(null),work=useRef(false),generation=useRef(0),synced=useRef(new Map<string,string>());
  const disconnect=useCallback(()=>{generation.current++;session.current=null;synced.current.clear();setAccess(null);setAuto(false);setBusy(false);},[]);
  const getConfig=useCallback(async()=>{assertBeautyWorkspaceScope(scope);const result=await calendarConfig();assertBeautyWorkspaceScope(scope);setConfig(result);if(result.enabled){await prepareGoogleIdentity();assertBeautyWorkspaceScope(scope);setReady(true);}},[scope]);
  useEffect(()=>{
    let active=true;const invalidate=()=>disconnect();
    window.addEventListener(trustedAuthSessionChangedEvent,invalidate);
    void getConfig().catch(()=>{if(active)setConfig({enabled:false});});
    return()=>{active=false;generation.current++;session.current=null;synced.current.clear();window.removeEventListener(trustedAuthSessionChangedEvent,invalidate);};
  },[getConfig,disconnect]);
  const connect=()=>{
    if(!ready||!config?.enabled||!config.clientId||!gis()||work.current||busy)return;
    try{assertBeautyWorkspaceScope(scope);const epoch=++generation.current;setBusy(true);setMessage("");
      const client=gis()!.accounts.oauth2.initTokenClient({client_id:config.clientId,scope:GOOGLE_CALENDAR_SCOPES,include_granted_scopes:false,
        callback:r=>{void(async()=>{
          try{if(epoch!==generation.current||r.error||!r.access_token)throw Error("google_calendar_auth_failed");assertBeautyWorkspaceScope(scope);
            const next=await getGoogleCalendarAccount(r.access_token,Number(r.expires_in),r.scope);
            if(epoch!==generation.current) return;assertBeautyWorkspaceScope(scope);session.current=next;synced.current.clear();setAccess(next);
          }catch{if(epoch===generation.current)setMessage(copy.error);}finally{if(epoch===generation.current)setBusy(false);}
        })();},error_callback:()=>{if(epoch===generation.current){setBusy(false);setMessage(copy.error);}}});
      client.requestAccessToken({prompt:"select_account"});
    }catch{setBusy(false);setMessage(copy.error);}
  };
  const sync=useCallback(async(force:boolean)=>{
    const current=session.current;if(!current||work.current)return;work.current=true;setBusy(true);
    const epoch=generation.current;const guard=()=>{assertBeautyWorkspaceScope(scope);if(epoch!==generation.current||session.current!==current)throw Error("google_calendar_session_changed");};
    try{
      guard();const rows=await refresh();guard();const cards=readPrivateHandoffs(scope.key,localStorage);
      let count=0,skipped=0;
      for(const row of rows){
        guard();if(row.status==="pending")continue;
        const card=cards.find(c=>c.bookingId===row.bookingId&&c.masterId===row.masterId);
        const name=services.find(s=>s.id===row.serviceId)?.nameByLanguage[language]||services.find(s=>s.id===row.serviceId)?.name;
        if(row.status==="confirmed"&&(!card||!name)){skipped++;continue;}
        const fingerprint=JSON.stringify([row.status,row.startsAtUtc,row.endsAtUtc,row.updatedAtUtc,card?.fullName,card?.contact,name]);
        if(!force&&synced.current.get(row.bookingId)===fingerprint)continue;
        const result=await syncPrivateGoogleBooking({row,card,serviceName:name},current,guard);guard();
        if(result!=="skipped"){synced.current.set(row.bookingId,fingerprint);count++;}
      }
      if(force||count||skipped)setMessage(`${copy.done}: ${count}. ${copy.skipped}: ${skipped}.`);
    }catch(e){if(epoch===generation.current){if(e instanceof Error&&e.message==="google_calendar_token_expired"){disconnect();setMessage(copy.expired);}else setMessage(copy.error);}}
    finally{work.current=false;if(epoch===generation.current)setBusy(false);}
  },[scope,refresh,services,language,copy,disconnect]);
  useEffect(()=>{if(!auto||!access)return;void sync(false);const timer=window.setInterval(()=>void sync(false),60000);return()=>window.clearInterval(timer);},[auto,access,sync]);
  return <details className="beauty-google-calendar-sync"><summary>{copy.title}</summary><p>{copy.hint}</p>
    {config?.legacyConnection?<><p>{copy.legacy}</p><button type="button" onClick={()=>void calendarConfig("disconnect").then(getConfig).catch(()=>setMessage(copy.error))}>{copy.oldDisconnect}</button></>:!config?.enabled?<p>{copy.unavailable}</p>:!access?<button type="button" disabled={!ready||busy} onClick={connect}>{copy.connect}</button>:<>
      <p>{copy.account}: <strong>{access.email}</strong></p>
      <button type="button" disabled={busy} onClick={()=>void sync(true)}>{copy.sync}</button>
      <label><input type="checkbox" checked={auto} disabled={busy} onChange={e=>setAuto(e.target.checked)}/>{copy.auto}</label>
      <button type="button" onClick={disconnect}>{copy.disconnect}</button>
      <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">{copy.revoke}</a></>}
    {message&&<p role="status">{message}</p>}
  </details>;
}
