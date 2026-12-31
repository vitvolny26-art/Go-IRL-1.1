import {Social019ConsentRequest} from './Social019ConsentRequest';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentAuthSession, getTrustedAccessToken, trustedAuthSessionChangedEvent } from '../authSession';

type Identifier = {provider:string;username?:string;email_hint?:string};
type AuditItem = {event_id:string;actor_user_key:string;action:string;created_at:string;details:Record<string,string>};
type Cabinet = {profession:string;created_at:string;owner_identifiers:Identifier[];pending_transfer_id:string|null;pending_transfer_state:string|null;admin_disabled_at:string|null;admin_archived_at:string|null;admin_disabled_reason:string|null; profile_id: string; slug: string; display_name: string; publication_state: string; management_state: string; owner_user_key: string; owner_label: string; revision: string; block_reason: string | null };
type Candidate = { user_id: string; label: string; username: string; provider_label: string; role: string; eligible: boolean; telegram_identity_id?:string; telegram_id?:string };
type CrmHandoffStatus={transfer_id:string;candidate_id:string;state:string;verified_at:string|null;error_code:string|null};
type HandoffResponse = { items?: unknown[]; result?: { status: string; expires_at?:string }; claimUrl?:string };
type HandoffRequest = (body: Record<string, unknown>, current: () => boolean) => Promise<HandoffResponse>;
const professionLabel: Record<string,string> = { hairdresser:'Парикмахер',barber:'Барбер',massage:'Массажист',nails:'Маникюр' };
const stateLabel: Record<string, string> = { draft: 'Черновик', published: 'Опубликован', hidden: 'Скрыт' };
const errorLabel: Record<string, string> = {
  conflict: 'Кабинет изменился. Обновите список.', transfer_active: 'Есть незавершённая передача.',
  private_activity_exists: 'Есть записи, личные интеграции или незавершённая рекламная кампания. Требуется отдельная обработка.',
  candidate_unavailable: 'Аккаунт не активен или не подтверждён выбранным способом.', candidate_pending: 'Для получателя уже есть активная передача.', profile_conflict: 'У получателя уже есть кабинет.',
  already_confirmed: 'Текущий владелец уже подтверждён.', role_conflict: 'Роль получателя несовместима.', archived: 'Сначала восстановите кабинет из архива.', invalid_state: 'Состояние кабинета изменилось.', same_owner: 'Это текущий владелец.', access_denied: 'Необходим доступ superadmin.',
};
const request: HandoffRequest = async (body, current) => {
  const token = await getTrustedAccessToken();
  if (!token || !current() || getCurrentAuthSession()?.accessToken !== token) throw Error('access_denied');
  const response = await fetch('/api/admin/session', {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!current() || getCurrentAuthSession()?.accessToken !== token) throw Error('access_denied');
  if (!response.ok) throw Error(payload?.result?.status || payload?.error || 'request_failed');
  return payload || {};
};

export function Master001CabinetHandoffPanel({ requestAction = request }: { requestAction?: HandoffRequest } = {}) {
  const [cabinets, setCabinets] = useState<Cabinet[]>([]);
  const [profileId, setProfileId] = useState('');
  const [query, setQuery] = useState('');
  const [zohoLeadId,setZohoLeadId]=useState('');
  const [crmStatus,setCrmStatus]=useState<CrmHandoffStatus|null>(null);
  const [provider,setProvider]=useState<'google'|'telegram'>('google');
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [candidateId, setCandidateId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [lookup,setLookup]=useState(''); const [filter,setFilter]=useState('all');
  const [history,setHistory]=useState<AuditItem[]>([]); const [claim,setClaim]=useState<{url:string;expires:string}|null>(null);
  const [reason,setReason]=useState('');
  const epoch = useRef(0);
  const cabinet = cabinets.find(x => x.profile_id === profileId);
  const candidate = candidates.find(x => x.user_id === candidateId);

  const load = useCallback(async (term = '') => {
    const generation = ++epoch.current;
    const current = () => generation === epoch.current;
    setBusy(true); setMessage(''); setCabinets([]); setCandidateId(''); setCandidates([]); setQuery(''); setProfileId('');setHistory([]);setCrmStatus(null);setZohoLeadId('');setClaim(null);setReason('');
    try {
      const result = await requestAction({ action: 'master001_list_handoff_cabinets',query:term }, current);
      if (current()) setCabinets(Array.isArray(result.items) ? result.items as Cabinet[] : []);
    } catch (e) {
      if (current()) setMessage(errorLabel[(e as Error).message] || 'Не удалось загрузить кабинеты.');
    } finally { if (current()) setBusy(false); }
  }, [requestAction]);
  useEffect(() => {
    const authChanged = () => { void load(); };
    window.addEventListener(trustedAuthSessionChangedEvent, authChanged);
    void load();
    return () => { epoch.current++; window.removeEventListener(trustedAuthSessionChangedEvent, authChanged); };
  }, [load]);

  async function search() {
    const generation = ++epoch.current;
    const current = () => generation === epoch.current;
    setBusy(true); setMessage(''); setCandidateId(''); setCandidates([]);
    try {
      const result = await requestAction({ action: provider==='telegram'?'master001_search_handoff_telegram_candidates':'master001_search_handoff_candidates', query }, current);
      if (!current()) return;
      const items = Array.isArray(result.items) ? result.items as Candidate[] : [];
      setCandidates(items);
      if (!items.length) setMessage('Подтверждённых аккаунтов не найдено.');
    } catch (e) { if (current()) setMessage(errorLabel[(e as Error).message] || 'Не удалось найти пользователя.'); }
    finally { if (current()) setBusy(false); }
  }

  async function prepare() {
    if (!cabinet || !candidate || !candidate.eligible || cabinet.block_reason || busy) return;
    const generation = epoch.current;
    const current = () => generation === epoch.current;
    if (!window.confirm(`Подготовить передачу кабинета «${cabinet.display_name}»\nОт: ${cabinet.owner_label}\nКому: ${candidate.label} ${candidate.username ? '@' + candidate.username : ''} · ${candidate.provider_label} · ID ${candidate.telegram_id||candidate.user_id}\nВладелец изменится только после входа получателя и окончательного подтверждения superadmin.`) || !current()) return;
    setBusy(true); setMessage('');
    try {
      const result = await requestAction({ action: provider==='telegram'?'master001_prepare_telegram_handoff':'master001_prepare_handoff', ...(provider==='telegram'?{telegramIdentityId:candidate.telegram_identity_id,telegramId:candidate.telegram_id}:{}), profileId: cabinet.profile_id, expectedOwner: cabinet.owner_user_key, expectedRevision: cabinet.revision, candidateId: candidate.user_id, confirmed: true }, current);
      if (!current()) return;
      if (result.result?.status !== 'prepared' || !result.claimUrl || !result.result.expires_at) throw Error(result.result?.status || 'invalid_result');
      setClaim({url:result.claimUrl,expires:result.result.expires_at});
      setCandidateId('');setCandidates([]);setQuery('');setZohoLeadId('');
      setMessage(`Ссылка подготовлена для ${candidate.label}. Владелец пока не изменён.`);
      const fresh=await requestAction({action:'master001_list_handoff_cabinets',query:lookup},current).catch(()=>null);
      if(current()&&fresh&&Array.isArray(fresh.items))setCabinets(fresh.items as Cabinet[]);
    } catch(e){if(current())setMessage(errorLabel[(e as Error).message]||'Результат не подтверждён. Обновите список.');}
    finally{if(current())setBusy(false);}
  }
  async function linkCrm(){
    const selectedCandidate=candidate?.eligible?candidate.user_id:crmStatus?.state==='waiting_link'?crmStatus.candidate_id:null;
    if(!cabinet||!selectedCandidate||busy||!/^\d{10,24}$/.test(zohoLeadId))return;
    const generation=epoch.current;const current=()=>generation===epoch.current;
    if(!window.confirm(`Связать кабинет «${cabinet.display_name}» с выбранным получателем ${candidate?.eligible?candidate.label:cabinet.owner_label} и проверенной записью Zoho ID ${zohoLeadId}? Статус изменится только после подтверждения передачи.`)||!current())return;
    setBusy(true);setMessage('');
    try{const r=await requestAction({action:'master001_crm_handoff_link',profileId:cabinet.profile_id,candidateId:selectedCandidate,expectedRevision:cabinet.revision,zohoLeadId,confirmed:true},current);if(current()&&r.result?.status==='linked')setMessage('CRM связана с выбранным получателем. Статус обновляется только по подтверждённой передаче.');}
    catch(e){if(current())setMessage(errorLabel[(e as Error).message]||'Не удалось связать CRM. Проверьте запись.');}
    finally{if(current())setBusy(false);}
  }
  async function loadCrmStatus(){
    if(!cabinet||busy)return;const generation=epoch.current;const current=()=>generation===epoch.current;
    setBusy(true);setCrmStatus(null);
    try{const r=await requestAction({action:'master001_crm_handoff_status',profileId:cabinet.profile_id},current);if(current())setCrmStatus(Array.isArray(r.items)&&r.items.length?r.items[0] as CrmHandoffStatus:null);}
    catch{if(current())setMessage('Статус CRM недоступен.');}finally{if(current())setBusy(false);}
  }
  async function prepareOwnerConfirmation() {
    if (!cabinet || !['platform_managed','master_managed'].includes(cabinet.management_state) || cabinet.admin_disabled_at || cabinet.admin_archived_at || cabinet.pending_transfer_id || cabinet.block_reason || busy) return;
    const generation = epoch.current;
    const current = () => generation === epoch.current;
    if (!window.confirm(`Запросить подтверждение кабинета «${cabinet.display_name}» текущим владельцем ${cabinet.owner_label}? Владелец останется прежним. Он должен войти в привязанный Google-аккаунт и подтвердить кабинет, затем superadmin подтвердит факт владения. Уже активные права не меняются.`) || !current()) return;
    setBusy(true);setMessage('');
    try {
      const result = await requestAction({action:'master001_prepare_owner_confirmation',profileId:cabinet.profile_id,expectedOwner:cabinet.owner_user_key,expectedRevision:cabinet.revision,confirmed:true},current);
      if(!current())return;
      if(result.result?.status!=='prepared'||!result.claimUrl||!result.result.expires_at)throw Error(result.result?.status||'invalid_result');
      setClaim({url:result.claimUrl,expires:result.result.expires_at});setMessage('Ссылка готова для текущего владельца. Ожидается его подтверждение.');
      const fresh=await requestAction({action:'master001_list_handoff_cabinets',query:lookup},current).catch(()=>null);
      if(current()&&fresh&&Array.isArray(fresh.items))setCabinets(fresh.items as Cabinet[]);
    } catch(e){if(current())setMessage(errorLabel[(e as Error).message]||'Результат не подтверждён. Обновите список.');}
    finally{if(current())setBusy(false);}
  }
  async function selectCabinet(id:string) {
    if(busy)return;const generation=++epoch.current;const current=()=>generation===epoch.current;
    setProfileId(id);setCrmStatus(null);setZohoLeadId('');setHistory([]);setClaim(null);setReason('');setCandidateId('');setCandidates([]);setQuery('');setZohoLeadId('');setMessage('');
    if(!id)return;
    try{const r=await requestAction({action:'master001_cabinet_audit',profileId:id},current);if(current()&&Array.isArray(r.items))setHistory(r.items as AuditItem[]);}catch{if(current())setMessage('Журнал сейчас недоступен.');}
  }
  async function revoke() {
    if (!cabinet?.pending_transfer_id || busy || !window.confirm(`Отозвать запрос передачи «${cabinet.display_name}»? Владелец не изменится.`)) return;
    const generation=epoch.current;const current=()=>generation===epoch.current;
    setBusy(true);setMessage('');
    try { const r=await requestAction({action:'master001_revoke_handoff',transferId:cabinet.pending_transfer_id,confirmed:true},current);
      if(!current())return;if(r.result?.status!=='revoked')throw Error(r.result?.status||'invalid_result');
      setClaim(null);setMessage('Запрос отозван. Владелец не изменён.');
      const fresh=await requestAction({action:'master001_list_handoff_cabinets',query:lookup},current).catch(()=>null);
      if(current()&&fresh&&Array.isArray(fresh.items))setCabinets(fresh.items as Cabinet[]);
    }catch(e){if(current())setMessage(errorLabel[(e as Error).message]||'Отзыв не подтверждён. Обновите список.');}finally{if(current())setBusy(false);}
  }
  async function changeState(operation:'disable'|'enable'|'archive'|'restore') {
    if(!cabinet||busy||reason.trim().length<3)return;
    const names={disable:'Отключить',enable:'Включить',archive:'Архивировать (без удаления)',restore:'Восстановить в черновик'};
    const generation=epoch.current;const current=()=>generation===epoch.current;
    if(!window.confirm(`${names[operation]} кабинет «${cabinet.display_name}»? Записи и история не удаляются. Причина: ${reason}`)||!current())return;
    setBusy(true);setMessage('');
    try{const r=await requestAction({action:'master001_cabinet_state',profileId:cabinet.profile_id,expectedRevision:cabinet.revision,operation,reason,confirmed:true},current);if(!current())return;
      setReason('');setMessage(`Состояние изменено: ${r.result?.status||'проверяется'}.`);
      const [fresh,events]=await Promise.all([requestAction({action:'master001_list_handoff_cabinets',query:lookup},current),requestAction({action:'master001_cabinet_audit',profileId:cabinet.profile_id},current)]);
      if(current()){setCabinets(Array.isArray(fresh.items)?fresh.items as Cabinet[]:[]);setHistory(Array.isArray(events.items)?events.items as AuditItem[]:[]);}
    }catch(e){if(current())setMessage(errorLabel[(e as Error).message]||'Результат не подтверждён. Обновите список.');}finally{if(current())setBusy(false);}
  }
  const statusText=(c:Cabinet)=>c.admin_archived_at?'Архив':c.admin_disabled_at?'Отключён':stateLabel[c.publication_state]||c.publication_state;
  const filtered=cabinets.filter(c=>filter==='all'||(filter==='pending'&&!!c.pending_transfer_id)||(filter==='archived'&&!!c.admin_archived_at)||(filter==='disabled'&&!!c.admin_disabled_at&&!c.admin_archived_at)||(['draft','published'].includes(filter)&&!c.admin_disabled_at&&c.publication_state===filter));
  return <section className="admin-login-card admin-master-onboarding master001-directory">
    <div className="admin-section-heading"><div><h2>Кабинеты мастеров</h2><p>Только superadmin. Выберите кабинет, действие и подтвердите получателя.</p></div><button type="button" onClick={()=>void load(lookup)} disabled={busy}>Обновить</button></div>
    <form onSubmit={e=>{e.preventDefault();void load(lookup);}}><label><span>Поиск кабинета или владельца</span><input value={lookup} onChange={e=>setLookup(e.target.value)} placeholder="Имя, ник, email, slug, Profile ID" maxLength={180} disabled={busy}/></label><button type="submit" disabled={busy}>Найти кабинет</button></form>
    <label><span>Фильтр кабинетов</span><select value={filter} onChange={e=>{setFilter(e.target.value);void selectCabinet('');}}><option value="all">Все</option><option value="published">Опубликованные</option><option value="draft">Черновики</option><option value="disabled">Отключённые</option><option value="archived">Архивные</option><option value="pending">Ожидают передачи</option></select></label>
    {!filtered.length&&!busy&&<p>Кабинеты не найдены.</p>}
    {filtered.map(c=><article className="admin-role-row master001-directory-card" key={c.profile_id}><button type="button" className="master001-cabinet-toggle" aria-expanded={profileId===c.profile_id} disabled={busy} onClick={()=>void selectCabinet(profileId===c.profile_id?'':c.profile_id)}><strong>{c.display_name}</strong><span>{professionLabel[c.profession] || c.profession} · {statusText(c)} · {c.owner_label}{c.pending_transfer_id?' · ожидает передачи':''}</span></button>
      {profileId===c.profile_id&&<div className="master001-cabinet-details"><dl><dt>Profile ID</dt><dd>{c.profile_id}</dd><dt>Slug / ссылка</dt><dd><a href={`/beauty/${encodeURIComponent(c.slug)}`}>{c.slug}</a></dd><dt>Владелец</dt><dd>{c.owner_user_key}</dd><dt>Подключённые аккаунты</dt><dd>{(c.owner_identifiers||[]).map(i=>[i.provider,i.username,i.email_hint].filter(Boolean).join(' · ')).join('; ')||'Нет данных'}</dd><dt>Управление</dt><dd>{c.management_state}</dd><dt>Создан / изменён</dt><dd>{new Date(c.created_at).toLocaleString()} / {new Date(c.revision).toLocaleString()}</dd></dl>
      {c.pending_transfer_id&&<><p role="status">{c.pending_transfer_state==='pending_superadmin'?'Получатель принял. Подтвердите в разделе «Передача по заявке мастера».':'Ожидается подтверждение получателя.'}</p><button type="button" disabled={busy} onClick={()=>void revoke()}>Отозвать выбранную передачу</button></>}
      {claim&&<div className="admin-role-invitation-result"><strong>Одноразовая ссылка (для выбранного аккаунта)</strong><input readOnly aria-label="Ссылка для принятия кабинета" value={claim.url}/><span>Действует до {new Date(claim.expires).toLocaleString()}</span><button type="button" onClick={()=>void navigator.clipboard.writeText(claim.url).then(()=>setMessage('Ссылка скопирована.')).catch(()=>setMessage('Скопируйте ссылку вручную.'))}>Скопировать ссылку</button></div>}
      {!c.pending_transfer_id&&!c.admin_archived_at&&(c.block_reason?<p role="alert">{errorLabel[c.block_reason]||'Передача заблокирована.'}</p>:<details><summary>Передать</summary><p>Если посты уже опубликованы, новый владелец отдельно подтверждает сохранение именно этих постов; новые публикации не запускаются.</p><label><span>Способ подтверждения</span><select disabled={busy} value={provider} onChange={e=>{setProvider(e.target.value as 'google'|'telegram');setQuery('');setCandidates([]);setCandidateId('');}}><option value="google">Google</option><option value="telegram">Telegram (без Google)</option></select></label><form onSubmit={e=>{e.preventDefault();void search();}}><label><span>{provider==='telegram'?'Кому передать: точное имя, @username или Telegram ID':'Кому передать: имя, ник или точный email'}</span><input value={query} onChange={e=>{setQuery(e.target.value);setCandidates([]);setCandidateId('');}} disabled={busy} maxLength={180}/></label><button type="submit" disabled={busy||query.trim().length<2}>Найти пользователя</button></form><label><span>Получатель (подтверждённый {provider==='telegram'?'Telegram':'Google'})</span><select value={candidateId} onChange={e=>setCandidateId(e.target.value)} disabled={busy||!candidates.length}><option value="">Выберите аккаунт…</option>{candidates.map(u=><option key={u.user_id} value={u.user_id} disabled={!u.eligible}>{u.label} {u.username?'@'+u.username:''} · {u.provider_label} · {u.telegram_id||u.user_id.slice(-8)}{u.eligible?'':' · недоступен'}</option>)}</select></label><button type="button" disabled={busy||!candidate||!candidate.eligible} onClick={()=>void prepare()}>Подготовить передачу</button>{candidate&&candidate.eligible&&<div><label><span>Zoho Lead ID (для старых кабинетов, уже проверенный в CRM)</span><input value={zohoLeadId} maxLength={24} onChange={e=>setZohoLeadId(e.target.value)} inputMode="numeric" disabled={busy}/></label><button type="button" disabled={busy||!/^\d{10,24}$/.test(zohoLeadId)} onClick={()=>void linkCrm()}>Связать с CRM</button></div>}</details>)}
      {!c.pending_transfer_id&&!c.block_reason&&!c.admin_archived_at&&!c.admin_disabled_at&&['platform_managed','master_managed'].includes(c.management_state)&&<details><summary>Подтверждение текущего владельца</summary><p>Для уже привязанного Google-аккаунта. Не меняет владельца и не даёт согласия на рекламу автоматически.</p><button type="button" disabled={busy} onClick={()=>void prepareOwnerConfirmation()}>Подготовить ссылку принятия</button></details>}
      {c.management_state==='master_managed'&&c.publication_state==='published'&&!c.pending_transfer_id&&!c.admin_archived_at&&!c.admin_disabled_at&&['nails','barber','massage','hairdresser'].includes(c.profession)&&<Social019ConsentRequest key={c.profile_id+':'+c.owner_user_key} profileId={c.profile_id} owner={c.owner_user_key} canonical={`https://go-irl.fun/master/${c.profession}/${c.slug}/cs`}/>}
      <details><summary>Управление состоянием</summary><p>Отключение скрывает профиль, не удаляя записи. Архивирование сохраняет данные; окончательное удаление — отдельная процедура.</p><label><span>Причина</span><input value={reason} onChange={e=>setReason(e.target.value)} maxLength={250}/></label>{c.admin_archived_at?<button disabled={busy||reason.trim().length<3} onClick={()=>void changeState('restore')}>Восстановить в черновик</button>:<div className="admin-master-copy-actions"><button disabled={busy||reason.trim().length<3} onClick={()=>void changeState(c.admin_disabled_at?'enable':'disable')}>{c.admin_disabled_at?'Включить':'Отключить'}</button><button className="admin-danger-button" disabled={busy||reason.trim().length<3||!!c.block_reason} onClick={()=>void changeState('archive')}>Удалить / архивировать</button></div>}</details>
      <details><summary>Статус Zoho CRM</summary><button type="button" disabled={busy} onClick={()=>void loadCrmStatus()}>Проверить синхронизацию</button>{crmStatus?.state==='waiting_link'&&<div><label><span>Проверенный Zoho Lead ID</span><input value={zohoLeadId} onChange={e=>setZohoLeadId(e.target.value)} inputMode="numeric" maxLength={24}/></label><button disabled={busy||!/^\d{10,24}$/.test(zohoLeadId)} onClick={()=>void linkCrm()}>Связать текущего владельца с CRM</button></div>}{crmStatus&&<p>{({queued:'В очереди',waiting_link:'Требуется связать CRM',leased:'Синхронизация',verified:'Статус синхронизации подтверждён Zoho',needs_attention:'Требуется проверка',superseded:'Устарело'} as Record<string,string>)[crmStatus.state]||crmStatus.state}</p>}</details><details><summary>История действий ({history.length})</summary>{history.length? <ul>{history.map(a=><li key={a.event_id}><strong>{a.action}</strong> · {new Date(a.created_at).toLocaleString()} · {a.actor_user_key}<div>{Object.entries(a.details||{}).map(([k,v])=>`${k}: ${v}`).join(' · ')}</div></li>)}</ul>:<p>Нет событий в журнале.</p>}</details></div>}
    </article>)}
    {message&&<p role="status">{message}</p>}
  </section>;
}
