import { useCallback, useEffect, useState } from 'react';
import type { BeautyWorkspaceScope } from '../beauty/beautyWorkspaceAccountScope';
import { assertBeautyWorkspaceScope } from '../beauty/beautyWorkspaceAccountSession';
import { beautyWorkspaceSupabase } from '../beauty/beautyWorkspaceSupabase';
import { loadMasters002Dispatches } from './technicalDispatchRepository';
import type { Masters002TechnicalBooking } from './technicalBookingContract';
import { importPrivateHandoff, readPrivateHandoffs } from './privateHandoff';
import { PrivateGoogleCalendarPanel } from './PrivateGoogleCalendarPanel';
import type { BeautyService } from '../beauty/beautySetupModel';
import type { BeautyWorkspaceView } from "../beauty/BeautyPilotWorkspace";
import type { Language } from '../types';

export function Masters002PrivateInbox({scope,services,language,view}:{scope:BeautyWorkspaceScope;services:readonly BeautyService[];language:Language;view:BeautyWorkspaceView}) {
  const [rows,setRows]=useState<Masters002TechnicalBooking[]>([]);
  const [cards,setCards]=useState(()=>readPrivateHandoffs(scope.key,localStorage));
  const [message,setMessage]=useState('');
  const refresh=useCallback(async()=>{
    assertBeautyWorkspaceScope(scope);
    const data=await loadMasters002Dispatches(beautyWorkspaceSupabase(scope));
    assertBeautyWorkspaceScope(scope);setRows(data);return data;
  },[scope]);
  useEffect(()=>{void refresh().catch(()=>setMessage('Не удалось загрузить технические записи.'));},[refresh]);
  async function receive(file:File) {
    try {
      if(file.size>8192) throw Error('invalid_private_card');
      const data=await refresh();const text=await file.text();assertBeautyWorkspaceScope(scope);
      importPrivateHandoff(scope.key,text,data,localStorage);
      setCards(readPrivateHandoffs(scope.key,localStorage));setMessage('Карточка сохранена только на этом устройстве.');
    } catch {setMessage('Карточка не соответствует вашей записи или повреждена.');}
  }
  async function transition(id:string,status:'confirmed'|'declined') {
    try { assertBeautyWorkspaceScope(scope);if(status==='confirmed'&&!cards.some(c=>c.bookingId===id)) throw Error('missing_private_card');
      const r=await beautyWorkspaceSupabase(scope).rpc('go_irl_masters002_transition_dispatch',{p_booking_id:id,p_status:status});
      if(r.error)throw r.error;assertBeautyWorkspaceScope(scope);await refresh();setMessage('Статус записи обновлён.');
    }catch{setMessage('Не удалось изменить статус записи.');}
  }
  return <><section className="masters002-my-bookings masters002-private-inbox" hidden={view!=="requests"}><h2>Входящие записи</h2><p>Клиент передаёт карточку напрямую. Импортируйте полученный файл; имя и контакт не отправляются в GO IRL.</p><div className="masters002-panel-actions"><button className="beauty-secondary" type="button" onClick={()=>void refresh().catch(()=>setMessage('Не удалось обновить записи.'))}>Обновить</button><label>Импортировать карточку клиента<input type="file" accept="application/json,.json" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void receive(file)}}/></label></div>{message&&<p role="status">{message}</p>}{rows.length===0?<p className="masters002-empty">Входящих карточек пока нет.</p>:<ul>{rows.map(row=>{const card=cards.find(c=>c.bookingId===row.bookingId&&c.masterId===row.masterId);return <li key={row.bookingId}><time>{new Date(row.startsAtUtc).toLocaleString()}</time> · {row.status}{card?<><strong>{card.fullName}</strong><p>{card.contact}</p>{card.contactBeforeConfirmation&&<p>Связаться до подтверждения</p>}</>:<p>Ожидается приватная карточка</p>}{row.status==='pending'&&<><button className="beauty-primary" type="button" disabled={!card} onClick={()=>void transition(row.bookingId,'confirmed')}>Подтвердить</button><button className="beauty-danger" type="button" onClick={()=>void transition(row.bookingId,'declined')}>Отклонить</button></>}</li>})}</ul>}</section><div hidden={view!=="appointments"}><PrivateGoogleCalendarPanel key={scope.generation} scope={scope} services={services} language={language} refresh={refresh}/></div></>;
}
