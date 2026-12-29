-- MASTER001: reuse SOCIAL021 durable Telegram worker, no extra cron, no bearer token in outbox.
-- Disabled lane until compatible worker and Edge are verified. Explicit existing request recovery only.
do $preflight$
begin
 if (select md5(prosrc) from pg_proc where oid='public.go_irl_claim_event_notifications(text[],integer,integer)'::regprocedure) <> 'ddc011b4420da81f49f94d29bde99d9b'
 or (select md5(prosrc) from pg_proc where oid='public.int009_social021_claim_notifications(integer)'::regprocedure) <> '213edf514f5dc01f9af426df088eb0c7'
 or (select md5(prosrc) from pg_proc where oid='public.int009_social021_wake()'::regprocedure) <> 'c36f4da9822109986c582fec5d5d8179'
 or (select md5(prosrc) from pg_proc where oid='public.int009_social021_wake_trigger()'::regprocedure) <> '96d4de83926e7095e4c8ea9d38dacd5b'
 or (select md5(prosrc) from pg_proc where oid='public.go_irl_claim_beauty_workspace_owner_transfer(text,text)'::regprocedure) <> '45d93b226e29f9e8f52ec650bf99c3bb'
 or (select md5(prosrc) from pg_proc where oid='public.go_irl_get_beauty_workspace_owner_transfer_status(text,text)'::regprocedure) <> 'd5e90b9ffcb4344de6ad4bfb3e478acc'
 then raise exception 'master001_notification_base_drift';end if;
end;$preflight$;

create table public.master001_notification_control(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
alter table public.master001_notification_control enable row level security;
revoke all on public.master001_notification_control from public,anon,authenticated,service_role;
insert into public.master001_notification_control(singleton) values(true);
create function public.master001_notifications_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.master001_notification_control where singleton),false)
$$;
revoke all on function public.master001_notifications_enabled() from public,anon,authenticated,service_role;
grant execute on function public.master001_notifications_enabled() to service_role;

-- Do not grant the service-role Edge direct access to transfer rows or token hashes.
create function public.master001_notification_owns_transfer(p_request_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.master001_notifications_enabled() and exists(select 1 from public.beauty_workspace_ownership_transfers t where t.id=p_request_id and t.transfer_kind='owner_transfer' and t.admin_selected_candidate_user_key is not null and t.admin_requested_by_user_key is not null)
$$;
revoke all on function public.master001_notification_owns_transfer(uuid) from public,anon,authenticated,service_role;
grant execute on function public.master001_notification_owns_transfer(uuid) to service_role;


do $kind$
declare d text;
begin
 select pg_get_constraintdef(oid) into strict d from pg_constraint where conrelid='public.event_notifications'::regclass and conname='event_notifications_kind_check';
 if position('''services.promotion_consent_decided''::text' in d)=0 or position('services.master001_owner_confirmation' in d)>0 then raise exception 'master001_notice_kind_drift';end if;
 alter table public.event_notifications drop constraint event_notifications_kind_check;
 execute 'alter table public.event_notifications add constraint event_notifications_kind_check '||replace(d,'''services.promotion_consent_decided''::text','''services.promotion_consent_decided''::text, ''services.master001_owner_confirmation''::text');
end;$kind$;

-- A UUID is a locator, not a credential. Only service-role Edge with trusted current Google
-- session may use this wrapper; selected identity is locked and checked before old claim RPC.
create function public.master001_targeted_owner_transfer_action(p_request_id uuid,p_candidate_user_key text,p_action text)
returns table(status text,transfer_id uuid,profile_id uuid,current_owner_user_key text,candidate_user_key text)
language plpgsql security definer set search_path='' as $$
declare t public.beauty_workspace_ownership_transfers%rowtype;
begin
 if p_action is null or p_action not in ('claim','status') or p_candidate_user_key is null then return query select 'invalid'::text,null::uuid,null::uuid,null::text,null::text;return;end if;
 select q.* into t from public.beauty_workspace_ownership_transfers q where q.id=p_request_id for update;
 if not found or t.transfer_kind<>'owner_transfer' or t.admin_requested_by_user_key is null or t.admin_selected_candidate_user_key is distinct from p_candidate_user_key
 or not exists(select 1 from public.app_users u join public.user_provider_identities i on i.user_key=u.user_key and i.provider='google' and i.status='active' where u.user_key=p_candidate_user_key and u.status='active')
 then return query select 'invalid'::text,null::uuid,null::uuid,null::text,null::text;return;end if;
 if p_action='claim' then
 return query select r.status,r.transfer_id,r.profile_id,r.current_owner_user_key,r.candidate_user_key from public.go_irl_claim_beauty_workspace_owner_transfer(t.token_hash,p_candidate_user_key) r;
 else
 return query select r.status,r.transfer_id,r.profile_id,null::text,r.candidate_user_key from public.go_irl_get_beauty_workspace_owner_transfer_status(t.token_hash,p_candidate_user_key) r;
 end if;
end;$$;
revoke all on function public.master001_targeted_owner_transfer_action(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.master001_targeted_owner_transfer_action(uuid,text,text) to service_role;

-- Only an exact current state and bound recipient may be queued/claimed.
create function public.master001_notice_current(p_key text,p_recipient text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.beauty_workspace_ownership_transfers t
 where t.id=case when split_part(p_key,':',2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(p_key,':',2)::uuid end and t.transfer_kind='owner_transfer' and t.admin_requested_by_user_key is not null and t.admin_selected_candidate_user_key is not null
 and (
 (p_key='master001-owner:'||t.id||':request' and p_recipient=t.admin_selected_candidate_user_key and t.state='pending_candidate' and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':request-unavailable' and p_recipient=t.admin_requested_by_user_key and t.state='pending_candidate' and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':claimed' and p_recipient=t.admin_requested_by_user_key and t.state='pending_superadmin' and t.candidate_user_key=t.admin_selected_candidate_user_key and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':approved' and p_recipient=t.admin_selected_candidate_user_key and t.state='approved' and t.revoked_at is null and t.candidate_user_key=t.admin_selected_candidate_user_key)
 or (p_key='master001-owner:'||t.id||':rejected' and p_recipient=t.admin_selected_candidate_user_key and t.state='rejected')
 or (p_key='master001-owner:'||t.id||':revoked' and p_recipient=t.admin_selected_candidate_user_key and t.revoked_at is not null and t.state in ('pending_candidate','pending_superadmin'))
 ))
$$;
revoke all on function public.master001_notice_current(text,text) from public,anon,authenticated,service_role;

create function public.master001_queue_transfer_notice(p_request_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare t public.beauty_workspace_ownership_transfers%rowtype; step text; recipient text; destination text; title jsonb; k text; ready boolean;
begin
 select q.* into t from public.beauty_workspace_ownership_transfers q where q.id=p_request_id for update;
 if not found or t.transfer_kind<>'owner_transfer' or t.admin_requested_by_user_key is null or t.admin_selected_candidate_user_key is null then return false;end if;
 recipient:=t.admin_selected_candidate_user_key;
 destination:='/beauty/workspace';
 if t.revoked_at is not null and t.state in ('pending_candidate','pending_superadmin') then
 step:='revoked';title:=jsonb_build_object('ru','GO IRL: запрос подтверждения кабинета отозван.','uk','GO IRL: запит підтвердження кабінету відкликано.','cs','GO IRL: žádost o potvrzení kabinetu byla odvolána.','en','GO IRL: workspace confirmation request withdrawn.','pl','GO IRL: wycofano prośbę o potwierdzenie gabinetu.','sk','GO IRL: žiadosť o potvrdenie kabinetu bola odvolaná.');
 elsif t.state='pending_candidate' then
 step:='request';destination:='/beauty/claim?owner_request='||t.id::text;
 title:=jsonb_build_object('ru','🔐 GO IRL: подтвердите кабинет мастера. Откройте ссылку и войдите в привязанный Google-аккаунт.','uk','🔐 GO IRL: підтвердьте кабінет майстра. Відкрийте посилання та увійдіть у прив’язаний Google-акаунт.','cs','🔐 GO IRL: potvrďte kabinet. Otevřete odkaz a přihlaste se propojeným účtem Google.','en','🔐 GO IRL: confirm your workspace. Open the link and sign in with the linked Google account.','pl','🔐 GO IRL: potwierdź gabinet. Otwórz link i zaloguj się powiązanym kontem Google.','sk','🔐 GO IRL: potvrďte kabinet. Otvorte odkaz a prihláste sa prepojeným účtom Google.');
 elsif t.state='pending_superadmin' then
 -- Legacy direct notifier owns this transitional step until the new lane is enabled.
 if not public.master001_notifications_enabled() then return false;end if;
 step:='claimed';recipient:=t.admin_requested_by_user_key;destination:='/admin?beauty_transfer='||t.id::text;
 title:=jsonb_build_object('ru','✅ GO IRL: мастер подтвердил аккаунт. Проверьте и одобрите кабинет в Admin.','uk','✅ GO IRL: майстер підтвердив акаунт. Перевірте і схваліть кабінет в Admin.','cs','✅ GO IRL: mistr potvrdil účet. Zkontrolujte a schvalte kabinet v Admin.','en','✅ GO IRL: master confirmed their account. Review and approve the workspace in Admin.','pl','✅ GO IRL: mistrz potwierdził konto. Sprawdź i zatwierdź gabinet w Admin.','sk','✅ GO IRL: majster potvrdil účet. Skontrolujte a schváľte kabinet v Admin.');
 elsif t.state='approved' then
 step:='approved';title:=jsonb_build_object('ru','✅ GO IRL: кабинет подтверждён. Согласие на рекламу оформляется отдельно.','uk','✅ GO IRL: кабінет підтверджено. Згода на рекламу оформлюється окремо.','cs','✅ GO IRL: kabinet potvrzen. Souhlas s propagací se uděluje zvlášť.','en','✅ GO IRL: workspace confirmed. Promotion consent is separate.','pl','✅ GO IRL: gabinet potwierdzony. Zgoda na promocję jest oddzielna.','sk','✅ GO IRL: kabinet potvrdený. Súhlas s propagáciou sa udeľuje samostatne.');
 elsif t.state='rejected' then
 step:='rejected';title:=jsonb_build_object('ru','GO IRL: подтверждение кабинета отклонено.','uk','GO IRL: підтвердження кабінету відхилено.','cs','GO IRL: potvrzení kabinetu zamítnuto.','en','GO IRL: workspace confirmation declined.','pl','GO IRL: potwierdzenie gabinetu odrzucono.','sk','GO IRL: potvrdenie kabinetu zamietnuté.');
 else return false;end if;
 k:='master001-owner:'||t.id||':'||step;
 if not public.master001_notice_current(k,recipient) then return false;end if;
 ready:=public.int009_social021_telegram_ready(recipient) and exists(select 1 from public.app_users u where u.user_key=recipient and u.status='active');
 insert into public.event_notifications(user_key,activity_id,kind,payload,provider,delivery_key,status,routing_outcome,last_error_code,resolved_at)
 values(recipient,null,'services.master001_owner_confirmation',jsonb_build_object('ownerRequestId',t.id,'openPath',destination,'title',title),'telegram',k,
 case when ready then 'scheduled' else 'cancelled' end,case when ready then null else 'needs_attention' end,case when ready then null else 'master001_telegram_route_unavailable' end,case when ready then null else now() end)
 on conflict(delivery_key) do nothing;
 return true;
end;$$;
revoke all on function public.master001_queue_transfer_notice(uuid) from public,anon,authenticated,service_role;
grant execute on function public.master001_queue_transfer_notice(uuid) to service_role;

create function public.master001_transfer_notice_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then perform public.master001_queue_transfer_notice(new.id);
 elsif old.state is distinct from new.state or old.revoked_at is distinct from new.revoked_at then perform public.master001_queue_transfer_notice(new.id);end if;
 return new;
end;$$;
revoke all on function public.master001_transfer_notice_trigger() from public,anon,authenticated,service_role;
create trigger master001_transfer_notice after insert or update of state,revoked_at on public.beauty_workspace_ownership_transfers for each row execute function public.master001_transfer_notice_trigger();

-- Surface a terminal candidate-delivery failure to the original requesting admin.
create function public.master001_notice_delivery_problem() returns trigger language plpgsql security definer set search_path='' as $$
declare t public.beauty_workspace_ownership_transfers%rowtype; k text; ready boolean;
begin
 if new.kind<>'services.master001_owner_confirmation' or new.delivery_key !~ '^master001-owner:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:request$'
 or new.status not in ('failed','cancelled') or new.next_attempt_at is not null or new.last_error_code='master001_request_closed' then return new;end if;
 select q.* into t from public.beauty_workspace_ownership_transfers q where q.id=split_part(new.delivery_key,':',2)::uuid;
 if not found or not public.master001_notice_current(new.delivery_key,new.user_key) or t.admin_requested_by_user_key is not distinct from t.admin_selected_candidate_user_key then return new;end if;
 k:='master001-owner:'||t.id||':request-unavailable';
 ready:=public.int009_social021_telegram_ready(t.admin_requested_by_user_key) and exists(select 1 from public.app_users u where u.user_key=t.admin_requested_by_user_key and u.status='active');
 insert into public.event_notifications(user_key,activity_id,kind,payload,provider,delivery_key,status,routing_outcome,last_error_code,resolved_at)
 values(t.admin_requested_by_user_key,null,'services.master001_owner_confirmation',jsonb_build_object('ownerRequestId',t.id,'openPath','/admin?beauty_transfer='||t.id::text,'title',jsonb_build_object('ru','⚠️ GO IRL: Telegram мастера не доставил запрос. Проверьте кабинет в Admin.','uk','⚠️ GO IRL: Telegram майстра не доставив запит. Перевірте Admin.','cs','⚠️ GO IRL: Telegram mistra žádost nedoručil. Zkontrolujte Admin.','en','⚠️ GO IRL: the workspace request was not delivered to the master. Check Admin.','pl','⚠️ GO IRL: nie dostarczono prośby mistrzowi. Sprawdź Admin.','sk','⚠️ GO IRL: žiadosť sa majstrovi nedoručila. Skontrolujte Admin.')),'telegram',k,
 case when ready then 'scheduled' else 'cancelled' end,case when ready then null else 'needs_attention' end,case when ready then null else 'master001_telegram_route_unavailable' end,case when ready then null else now() end)
 on conflict(delivery_key) do nothing;
 return new;
end;$$;
revoke all on function public.master001_notice_delivery_problem() from public,anon,authenticated,service_role;
create trigger master001_notice_delivery_problem after insert or update of status,last_error_code on public.event_notifications for each row execute function public.master001_notice_delivery_problem();

-- Preserve legacy worker and SOCIAL021 code, extend exact private-lane predicates only.
do $lane$
declare d text; needle text; replacement text;
begin
 select pg_get_functiondef('public.go_irl_claim_event_notifications(text[],integer,integer)'::regprocedure) into d;
 needle:='notification.kind not in (';
 if (length(d)-length(replace(d,needle,'')))/length(needle)<>3 then raise exception 'master001_generic_claim_drift';end if;
 execute replace(d,needle,'notification.kind <> ''services.master001_owner_confirmation'' and '||needle);
 needle:='n.kind in (''services.promotion_consent_requested'',''services.promotion_consent_decided'')';
 replacement:='('||needle||' or (n.kind=''services.master001_owner_confirmation'' and public.master001_notifications_enabled()))';
 select pg_get_functiondef('public.int009_social021_claim_notifications(integer)'::regprocedure) into d;
 if (length(d)-length(replace(d,needle,'')))/length(needle)<>3 then raise exception 'master001_fast_claim_drift';end if;
 d:=replace(d,needle,replacement);
 needle:=' return query with due as (';
 if position(needle in d)=0 then raise exception 'master001_fast_claim_anchor';end if;
 d:=replace(d,needle,' update public.event_notifications n set status=''cancelled'',next_attempt_at=null,last_error_code=''master001_request_closed'',updated_at=now() where n.kind=''services.master001_owner_confirmation'' and n.status in (''scheduled'',''failed'') and not public.master001_notice_current(n.delivery_key,n.user_key);'||chr(10)||needle);
 execute d;
 select pg_get_functiondef('public.int009_social021_wake()'::regprocedure) into d;
 needle:='n.kind in (''services.promotion_consent_requested'',''services.promotion_consent_decided'')';
 if (length(d)-length(replace(d,needle,'')))/length(needle)<>1 then raise exception 'master001_wake_drift';end if;
 execute replace(d,needle,replacement);
 select pg_get_functiondef('public.int009_social021_wake_trigger()'::regprocedure) into d;
 needle:='new.kind in (''services.promotion_consent_requested'',''services.promotion_consent_decided'')';
 if (length(d)-length(replace(d,needle,'')))/length(needle)<>1 then raise exception 'master001_wake_trigger_drift';end if;
 execute replace(d,needle,'('||needle||' or (new.kind=''services.master001_owner_confirmation'' and public.master001_notifications_enabled()))');
end;$lane$;

create function public.master001_configure_notifications(p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_enabled is null or (p_enabled and not public.int009_social021_fast_enabled()) then raise exception 'master001_invalid_enable';end if;
 update public.master001_notification_control set enabled=p_enabled where singleton;
 if p_enabled then perform public.int009_social021_wake();end if;
 return p_enabled;
end;$$;
revoke all on function public.master001_configure_notifications(boolean) from public,anon,authenticated,service_role;
grant execute on function public.master001_configure_notifications(boolean) to service_role;
