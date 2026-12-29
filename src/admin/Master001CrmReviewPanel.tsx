import { useEffect, useRef, useState } from "react";
import { Master001CrmDraftPanel } from "./Master001CrmDraftPanel";
import { listMaster001CrmReviews, readMaster001CrmReview } from "./master001CrmReviewClient";
import { requestedMaster001CrmReviewId, type Master001CrmReceipt, type Master001CrmReview } from "./master001CrmReviewContract";

const professionNames={hairdresser:"Парикмахер",barber:"Барбер",nails:"Маникюр",massage:"Массажист",other:"Другая специализация"};
const bookingNames={call_only:"По телефону",semi_automatic:"Ручное подтверждение",automatic:"Автоматическая запись"};
const weekdays:Record<string,string>={mon:"Пн",tue:"Вт",wed:"Ср",thu:"Чт",fri:"Пт",sat:"Сб",sun:"Вс"};
const infoFields=[
  ["public_location","Публичный адрес"],["exact_address","Точный адрес"],["about","О мастере"],
  ["spoken_languages","Языки"],["experience","Опыт"],["specialization_detail","Специализация"],
  ["hygiene","Гигиена"],["materials","Материалы"],["certificates","Сертификаты"],["booking_notes","Примечания к записи"],
] as const;
export function Master001CrmReviewPanel(){
  const [selected,setSelected]=useState(()=>requestedMaster001CrmReviewId(window.location.href));
  const selectedRef=useRef(selected);
  const [receipts,setReceipts]=useState<Master001CrmReceipt[]>([]);
  const [review,setReview]=useState<Master001CrmReview|null>(null);
  const [listLoading,setListLoading]=useState(true);
  const [detailLoading,setDetailLoading]=useState(Boolean(selected));
  const [listError,setListError]=useState(false);
  const [detailError,setDetailError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    listMaster001CrmReviews({signal:controller.signal}).then(rows=>{
      if(!controller.signal.aborted){setReceipts(rows);setListError(false);setListLoading(false);
        if(!selectedRef.current&&rows.length===1){selectedRef.current=rows[0].requestId;setDetailLoading(true);setSelected(rows[0].requestId);}
      }
    }).catch(()=>{if(!controller.signal.aborted){setReceipts([]);setListError(true);setListLoading(false);}});
    return ()=>controller.abort();
  },[refresh]);
  useEffect(()=>{
    if(!selected)return;
    const controller=new AbortController();
    readMaster001CrmReview(selected,{signal:controller.signal}).then(value=>{
      if(!controller.signal.aborted){setReview(value);setDetailError(false);setDetailLoading(false);}
    }).catch(()=>{if(!controller.signal.aborted){setReview(null);setDetailError(true);setDetailLoading(false);}});
    return ()=>controller.abort();
  },[selected,refresh]);
  const choose=(id:string)=>{
    selectedRef.current=id;setReview(null);setDetailError(false);setDetailLoading(Boolean(id));setSelected(id);
  };
  const reload=()=>{
    setListLoading(true);setListError(false);setReview(null);setDetailError(false);setDetailLoading(Boolean(selected));setRefresh(v=>v+1);
  };
  // No localStorage, database write, synthetic translations, or publish action.
  return <section className="admin-login-card admin-role-invitations master001-crm-review">
    <div className="admin-section-heading"><div><h2>Заявки из Zoho CRM</h2><p>Выберите подтверждённую заявку Webflow. Данные читаются из Zoho только для этой карточки.</p></div>
      <button type="button" onClick={reload} disabled={listLoading||detailLoading}>{listLoading?"Загружаем…":"Обновить"}</button></div>
    <label><span>Request ID · последние 100 заявок</span>
      <select value={selected} onChange={event=>choose(event.target.value)} aria-label="Заявка из Zoho">
        <option value="">{listLoading?"Загрузка заявок…":receipts.length?"Выберите заявку":"Нет подтверждённых заявок"}</option>
        {selected&&!receipts.some(r=>r.requestId===selected)?<option value={selected}>{selected}</option>:null}
        {receipts.map(r=><option key={r.requestId} value={r.requestId}>{r.requestId}</option>)}
      </select>
    </label>
    {listError?<p role="alert">Список Zoho временно недоступен. Повторите загрузку.</p>:null}
    {detailLoading?<p role="status">Проверяем выбранную заявку в Zoho…</p>:null}
    {detailError?<p role="alert">Заявка не подтверждена или недоступна. Ни один кабинет не изменён.</p>:null}
    {review&&review.requestId===selected?<article className="master001-cabinet-details">
      <h3>{review.profile.display_name}</h3>
      <p>{professionNames[review.profession]}{review.otherProfession?" · "+review.otherProfession:""} · {review.city}</p>
      <p className="master001-request-id">{review.requestId}</p>
      <dl>
        {infoFields.map(([key,label])=>review.profile[key]?<div key={key} className="master001-crm-field"><dt>{label}</dt><dd>{review.profile[key]}</dd></div>:null)}
        <div className="master001-crm-field"><dt>Язык заявки</dt><dd>{review.language.toUpperCase()}</dd></div>
        <div className="master001-crm-field"><dt>Запись</dt><dd>{bookingNames[review.bookingMode]}</dd></div>
        <div className="master001-crm-field"><dt>График</dt><dd>{review.availability.weekdays.map(day=>weekdays[day]||day).join(", ")} · {review.availability.start_time}–{review.availability.end_time}{review.availability.break_start?" · перерыв "+review.availability.break_start+"–"+review.availability.break_end:""}</dd></div>
      </dl>
      <h4>Услуги и цены</h4>
      <ul className="master001-crm-services">{review.services.map((service,index)=><li key={index}><strong>{service.name}</strong><span>{service.price_kind==="from"?"от ":""}{service.price_czk} Kč · {service.duration_minutes} мин{service.buffer_minutes?" + "+service.buffer_minutes+" мин перерыв":""}</span></li>)}</ul>
      {review.profile.portrait_url||review.profile.portfolio_urls.length?<p>Портрет: {review.profile.portrait_url?"есть":"нет"} · Работ: {review.profile.portfolio_urls.length}. Источники доступны в Zoho.</p>:null}
      <p>Согласие на обработку данных: версия {review.policyVersion}. Это не согласие на публикацию.</p>
      <p>Контакты остаются в Zoho. Публикации этой заявкой не запускаются.</p>
      <Master001CrmDraftPanel key={review.requestId} review={review} />
      <a href={"https://crm.zoho.eu/crm/org20122393296/tab/Leads/"+review.zohoLeadId} target="_blank" rel="noopener noreferrer">Открыть исходную заявку в Zoho</a>
    </article>:null}
  </section>;
}
