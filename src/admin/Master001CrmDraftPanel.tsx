import {useEffect,useRef,useState} from "react";
import {getCurrentAuthSession,getTrustedAccessToken} from "../authSession";
import type {Master001CrmReview} from "./master001CrmReviewContract";
import {buildMaster001CrmDraft,master001CrmDraftHash,type Master001CrmDraftStatus} from "./master001CrmDraftContract";

type Candidate={user_id:string;label:string;username:string;provider_label:string;role:string;eligible:boolean};
type Result={result?:Master001CrmDraftStatus;items?:Candidate[];claimUrl?:string;error?:string};
const messages:Record<string,string>={
  unsupported_city:"Сейчас кабинеты мастеров поддерживаются только в Оломоуце.",
  unsupported_profession:"Для этой специальности ещё нет шаблона кабинета.",
  profile_requires_review:"Имя или описание превышает допустимый размер кабинета. Уточните данные в Zoho.",
  source_changed:"Данные изменились в Zoho. Обновите заявку и подтвердите черновик заново.",
  candidate_email_mismatch:"Google-аккаунт получателя не совпадает с адресом в заявке Zoho. Выберите правильный аккаунт.",
  candidate_unavailable:"Нужен существующий активный аккаунт с подтверждённым Google.",
  candidate_conflict:"Эта заявка уже привязана к другому аккаунту.",
  profile_conflict:"У получателя уже есть кабинет.",
  candidate_pending:"У получателя уже есть незавершённое согласование.",
  booking_mode_unavailable:"Режим «по телефону» пока не поддержан текущей production-схемой. Черновик сохранён, передача не запущена.",
  not_prepared:"Сначала подготовьте черновик.",
};
async function action(body:Record<string,unknown>,signal?:AbortSignal):Promise<Result>{
  const token=await getTrustedAccessToken();
  if(!token||signal?.aborted||getCurrentAuthSession()?.accessToken!==token)throw Error("access_denied");
  const res=await fetch("/api/admin/session",{method:"POST",cache:"no-store",redirect:"error",signal,headers:{"Content-Type":"application/json",authorization:"Bearer "+token},body:JSON.stringify(body)});
  const payload=await res.json() as Result;
  if(signal?.aborted||getCurrentAuthSession()?.accessToken!==token)throw Error("access_denied");
  if(!res.ok)throw Error(payload.error||payload.result?.status||"draft_unavailable");
  return payload;
}
export function Master001CrmDraftPanel({review}:{review:Master001CrmReview}){
  const [status,setStatus]=useState<Master001CrmDraftStatus|null>(null);
  const [hash,setHash]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [query,setQuery]=useState("");
  const [candidates,setCandidates]=useState<Candidate[]>([]);
  const [candidateId,setCandidateId]=useState("");
  const [claimUrl,setClaimUrl]=useState("");
  const [blocked,setBlocked]=useState("");
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>{
    const c=new AbortController();controller.current=c;
    Promise.resolve().then(()=>master001CrmDraftHash(buildMaster001CrmDraft(review))).then(value=>{if(!c.signal.aborted)setHash(value);})
      .catch(e=>{if(!c.signal.aborted)setBlocked(messages[e.message]||"Заявка требует проверки перед подготовкой.");});
    action({action:"master001_crm_draft_status",requestId:review.requestId},c.signal).then(p=>{
      if(!c.signal.aborted&&p.result?.request_id===review.requestId)setStatus(p.result);
    }).catch(()=>{if(!c.signal.aborted)setMessage("Не удалось проверить сохранённый черновик. Обновите заявку.");});
    return ()=>{c.abort();if(controller.current===c)controller.current=null;};
  },[review]);
  const candidate=candidates.find(c=>c.user_id===candidateId);
  const prepared=status?.status==="prepared"&&status.source_hash===hash;
  const provisioned=status?.status==="provisioned"||status?.status==="already_provisioned";
  const run=async(body:Record<string,unknown>,onDone:(value:Result)=>void)=>{
    const c=controller.current;if(!c||busy)return;
    setBusy(true);setMessage("");
    try{const p=await action(body,c.signal);if(!c.signal.aborted)onDone(p);}
    catch(e){if(!c.signal.aborted)setMessage(messages[(e as Error).message]||"Действие не подтверждено. Обновите заявку.");}
    finally{if(!c.signal.aborted)setBusy(false);}
  };
  const prepare=()=>{
    if(!hash||provisioned||!window.confirm("Подготовить черновик из указанных профессиональных данных? Контакты, точный адрес и фотографии остаются в Zoho. Публикации не будет."))return;
    void run({action:"master001_crm_prepare_draft",requestId:review.requestId,expectedHash:hash,confirmed:true},p=>{
      if(p.result?.request_id===review.requestId){setStatus(p.result);setMessage("Черновик подготовлен. Можно выбрать получателя.");}
      else setMessage("Результат не подтверждён.");
    });
  };
  const search=()=>{
    setCandidates([]);setCandidateId("");
    void run({action:"master001_search_handoff_candidates",query:query.trim()},p=>{setCandidates(Array.isArray(p.items)?p.items:[]);if(!p.items?.length)setMessage("Подтверждённый аккаунт не найден. Мастер может сначала зарегистрироваться через Google.");});
  };
  const provision=()=>{
    if(!prepared||!candidate?.eligible||!window.confirm("Создать непубличный кабинет для "+candidate.label+" · "+candidate.provider_label+"? Получатель должен подтвердить через тот же Google, затем superadmin подтвердит согласование. Публикации и новых бронирований не будет."))return;
    void run({action:"master001_crm_provision_draft",requestId:review.requestId,expectedHash:hash,candidateId:candidate.user_id,confirmed:true},p=>{
      if(p.result?.request_id===review.requestId){setStatus(p.result);setClaimUrl(p.claimUrl||"");setMessage(p.result.status==="already_provisioned"?"Кабинет уже создан. Используйте существующий запрос в разделе «Кабинеты мастеров».":"Кабинет создан как черновик. Ожидается подтверждение мастера.");}
      else setMessage("Результат не подтверждён.");
    });
  };
  return <section className="master001-crm-draft">
    <h4>Подготовка кабинета</h4>
    <p>В черновик попадут публичное имя, район, описание на языке анкеты, услуги и график. Контакты, точный адрес и ссылки на фото остаются в Zoho до решения мастера. Не заполняем переводы выдуманным текстом.</p>
    {review.bookingMode==="automatic"?<p>Автоматическая запись включится только после подключения календаря мастером. Пока черновик с ручным подтверждением.</p>:null}
    {review.bookingMode==="call_only"?<p>Режим записи по телефону: требуется согласование текущей схемы бронирования перед созданием кабинета.</p>:null}
    {blocked?<p role="alert">{blocked}</p>:null}
    {!provisioned?<button type="button" disabled={busy||!hash||Boolean(blocked)||prepared||!status} onClick={prepare}>{prepared?"Черновик подготовлен":"Подготовить черновик"}</button>:null}
    {prepared&&!provisioned?<div className="master001-crm-recipient">
      <label><span>Аккаунт мастера (Google)</span><input value={query} onChange={event=>{setQuery(event.target.value);setCandidates([]);setCandidateId("");}} placeholder="Имя, Telegram или Google" disabled={busy}/></label>
      <button type="button" disabled={busy||query.trim().length<2} onClick={search}>Найти аккаунт</button>
      {candidates.length?<label><span>Получатель</span><select value={candidateId} onChange={e=>setCandidateId(e.target.value)} disabled={busy}>
        <option value="">Выберите аккаунт</option>{candidates.map(c=><option key={c.user_id} value={c.user_id} disabled={!c.eligible}>{c.label} · {c.provider_label}{!c.eligible?" (недоступен)":""}</option>)}
      </select></label>:null}
      <button type="button" disabled={busy||!candidate?.eligible||review.bookingMode==="call_only"} onClick={provision}>Создать кабинет и запросить подтверждение</button>
    </div>:null}
    {provisioned?<p><strong>Кабинет создан; повторное создание исключено.</strong> Подтверждение и управление доступны в разделе «Кабинеты мастеров».</p>:null}
    {claimUrl?<div className="master001-crm-recipient"><label><span>Одноразовая ссылка мастеру</span><input readOnly value={claimUrl}/></label><button type="button" onClick={()=>void navigator.clipboard.writeText(claimUrl).then(()=>setMessage("Ссылка скопирована."))}>Скопировать ссылку</button></div>:null}
    {message?<p role="status">{message}</p>:null}
  </section>;
}
