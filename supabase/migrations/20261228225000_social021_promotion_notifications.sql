-- SOCIAL021: private, two-sided consent receipts and a separate fast outbox lane.
-- Install disabled; activate only after authenticated production capability verification.
begin;
alter table public.event_notifications drop constraint event_notifications_kind_check;
alter table public.event_notifications add constraint event_notifications_kind_check check (kind in ('join_confirmed','join_pending','join_waitlisted','request_approved','request_rejected','event_changed','event_cancelled','social.favorited','social.favorite_organizer_event_created','services.booking_requested','services.booking_confirmed','services.booking_declined','services.booking_cancelled','services.booking_rescheduled','services.waitlist_slot_available','services.booking_reminder_24h','services.booking_reminder_3h','services.booking_visit_confirmation_24h','post_event.organizer_confirmation','post_event.participant_confirmation','activity.organizer_join_alert','activity.coach_interest','services.promotion_consent_requested','services.promotion_consent_decided'));
create table public.int009_social021_control(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
alter table public.int009_social021_control enable row level security;
revoke all on public.int009_social021_control from public,anon,authenticated,service_role;
insert into public.int009_social021_control(singleton) values(true);
create function public.int009_social021_fast_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.int009_social021_control where singleton),false)
$$;
revoke all on function public.int009_social021_fast_enabled() from public,anon,authenticated,service_role;
grant execute on function public.int009_social021_fast_enabled() to service_role;

-- Reserve promotion kinds to the new lane only when it is enabled. Keep the legacy worker's other scopes byte-for-byte unchanged.
do $claim$
declare d text; needle text:='notification.kind not in ('; repl text:='notification.kind <> ''services.promotion_consent_decided'' and (not public.int009_social021_fast_enabled() or notification.kind <> ''services.promotion_consent_requested'') and notification.kind not in (';
begin
 select pg_get_functiondef('public.go_irl_claim_event_notifications(text[],integer,integer)'::regprocedure) into d;
 if (length(d)-length(replace(d,needle,'')))/length(needle)<>3 then raise exception 'social021_generic_claim_contract_changed'; end if;
 execute replace(d,needle,repl);
end;$claim$;

-- Actual Telegram opt-in and ready primary route are required. No fallback to a different person or external channel.
create function public.int009_social021_telegram_ready(p_user text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.communication_routes cr join public.communication_preferences cp on cp.user_key=cr.user_key and cp.primary_route_id=cr.id and cp.state='configured' join public.user_provider_identities i on i.id=cr.provider_identity_id and i.user_key=cr.user_key and i.provider='telegram' and i.status='active' where cr.user_key=p_user and cr.channel='telegram' and cr.readiness='ready' and cr.consent_state='granted' and cr.health_state in ('unknown','healthy') and cr.capabilities @> array['outbound','notification']::text[])
$$;
revoke all on function public.int009_social021_telegram_ready(text) from public,anon,authenticated,service_role;

create function public.int009_social021_enqueue(p_request uuid,p_recipient text,p_kind text,p_key text,p_path text,p_title jsonb) returns void language plpgsql security definer set search_path='' as $$
declare ready boolean;
begin
 if p_recipient is null or p_kind not in ('services.promotion_consent_requested','services.promotion_consent_decided') or p_path not in ('/beauty/workspace','/admin') then raise exception 'social021_invalid_notice';end if;
 if not exists(select 1 from public.app_users u where u.user_key=p_recipient) then return;end if;
 ready:=public.int009_social021_telegram_ready(p_recipient) and exists(select 1 from public.app_users u where u.user_key=p_recipient and u.status='active');
 insert into public.event_notifications(user_key,activity_id,kind,payload,provider,delivery_key,status,routing_outcome,last_error_code,resolved_at)
 values(p_recipient,null,p_kind,jsonb_build_object('promotionRequestId',p_request,'openPath',p_path,'title',p_title),'telegram',p_key,
 case when ready then 'scheduled' else 'cancelled' end,case when ready then null else 'needs_attention' end,case when ready then null else 'promotion_telegram_route_unavailable' end,case when ready then null else now() end)
 on conflict(delivery_key) do nothing;
end;$$;
revoke all on function public.int009_social021_enqueue(uuid,text,text,text,text,jsonb) from public,anon,authenticated,service_role;

-- Same delivery_key as SOCIAL020; its existing insert becomes an idempotent no-op.
create function public.int009_social021_queue_request() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.consent_version='meta-social-feed-only-lifetime-v1' then
 perform public.int009_social021_enqueue(new.id,new.owner_user_key,'services.promotion_consent_requested','social020-consent:'||new.id::text,'/beauty/workspace',jsonb_build_object(
 'ru','GO IRL: новый запрос согласия на готовый пост. Откройте кабинет и подтвердите или отклоните, если ещё не ответили.',
 'uk','GO IRL: новий запит згоди на допис. Відкрийте кабінет і підтвердьте або відхиліть, якщо ще не відповіли.',
 'cs','GO IRL: nová žádost o souhlas s příspěvkem. Otevřete kabinet a potvrďte nebo odmítněte, pokud jste ještě neodpověděli.',
 'en','GO IRL: new prepared-post consent request. Open your workspace to accept or decline if you have not answered.',
 'pl','GO IRL: nowa prośba o zgodę na post. Otwórz panel, aby zaakceptować lub odrzucić, jeśli jeszcze nie odpowiedziałeś.',
 'sk','GO IRL: nová žiadosť o súhlas s príspevkom. Otvorte kabinet a potvrďte alebo odmietnite, ak ste ešte neodpovedali.'));
 if not public.int009_social021_telegram_ready(new.owner_user_key) and new.created_by is distinct from new.owner_user_key then
 perform public.int009_social021_enqueue(new.id,new.created_by,'services.promotion_consent_decided','social021-consent:'||new.id::text||':route-unavailable:requester','/admin',jsonb_build_object('ru','⚠️ Запрос сохранён, но Telegram мастера недоступен.','uk','⚠️ Запит збережено, але Telegram майстра недоступний.','cs','⚠️ Žádost uložena, ale Telegram mistra není dostupný.','en','⚠️ Request saved, but the master’s Telegram is unavailable.','pl','⚠️ Zapisano prośbę, ale Telegram mistrza jest niedostępny.','sk','⚠️ Žiadosť uložená, ale Telegram majstra nie je dostupný.'));end if;
 end if;
 return new;
end;$$;
revoke all on function public.int009_social021_queue_request() from public,anon,authenticated,service_role;
create trigger social021_queue_request after insert on public.int009_social_019_feed_consent_requests for each row execute function public.int009_social021_queue_request();

-- Only genuine recorded decisions; exact request ID, exact owner and original requester. No content/PII beyond the public profile display name.
create function public.int009_social021_decision_receipts(p_id uuid,p_decision text) returns boolean language plpgsql security definer set search_path='' as $$
declare r public.int009_social_019_feed_consent_requests%rowtype; public_name text; t jsonb; owner_t jsonb;
begin
 select * into r from public.int009_social_019_feed_consent_requests where id=p_id;
 if not found or r.consent_version<>'meta-social-feed-only-lifetime-v1' then return false;end if;
 if p_decision='accepted' and (r.consented_at is null or r.revoked_at is not null or r.terminated_at is not null or r.superseded_at is not null) then return false;end if;
 if p_decision='declined' and (r.revoked_at is null or r.consented_at is not null or r.revoked_at>=r.expires_at) then return false;end if;
 if p_decision='revoked' and (r.revoked_at is null or r.consented_at is null) then return false;end if;
 if p_decision='closed' and r.terminated_at is null then return false;end if;
 if p_decision not in ('accepted','declined','revoked','closed') then return false;end if;
 select left(coalesce(nullif(display_name,''),'GO IRL'),120) into public_name from public.beauty_professional_profiles where id=r.profile_id;
 t:=case p_decision when 'accepted' then jsonb_build_object('ru','✅ '||public_name||': согласие на публикацию получено.','uk','✅ '||public_name||': згоду отримано.','cs','✅ '||public_name||': souhlas se zveřejněním potvrzen.','en','✅ '||public_name||': publication consent received.','pl','✅ '||public_name||': zgoda otrzymana.','sk','✅ '||public_name||': súhlas potvrdený.')
 when 'declined' then jsonb_build_object('ru','❌ '||public_name||': запрос на публикацию отклонён.','uk','❌ '||public_name||': запит відхилено.','cs','❌ '||public_name||': žádost zamítnuta.','en','❌ '||public_name||': request declined.','pl','❌ '||public_name||': prośba odrzucona.','sk','❌ '||public_name||': žiadosť zamietnutá.')
 when 'revoked' then jsonb_build_object('ru','⚠️ '||public_name||': согласие отозвано.','uk','⚠️ '||public_name||': згоду відкликано.','cs','⚠️ '||public_name||': souhlas odvolán.','en','⚠️ '||public_name||': consent withdrawn.','pl','⚠️ '||public_name||': zgoda cofnięta.','sk','⚠️ '||public_name||': súhlas odvolaný.')
 else jsonb_build_object('ru','⚠️ '||public_name||': согласие закрыто вследствие изменения кабинета.','uk','⚠️ '||public_name||': згоду закрито через зміну кабінету.','cs','⚠️ '||public_name||': souhlas ukončen změnou profilu.','en','⚠️ '||public_name||': consent ended due to profile change.','pl','⚠️ '||public_name||': zgoda zakończona zmianą profilu.','sk','⚠️ '||public_name||': súhlas ukončený zmenou profilu.') end;
 owner_t:=case p_decision when 'accepted' then jsonb_build_object('ru','✅ GO IRL: ваше согласие сохранено. Это не подтверждение публикации.','uk','✅ GO IRL: вашу згоду збережено. Це не підтвердження публікації.','cs','✅ GO IRL: váš souhlas uložen. Nejde o potvrzení zveřejnění.','en','✅ GO IRL: your consent is recorded. This is not a publication receipt.','pl','✅ GO IRL: Twoja zgoda została zapisana. To nie jest potwierdzenie publikacji.','sk','✅ GO IRL: váš súhlas uložený. Nejde o potvrdenie publikácie.') else t end;
 perform public.int009_social021_enqueue(r.id,r.created_by,'services.promotion_consent_decided','social021-consent:'||r.id::text||':'||p_decision||':requester','/admin',t);
 if r.owner_user_key is distinct from r.created_by then
 perform public.int009_social021_enqueue(r.id,r.owner_user_key,'services.promotion_consent_decided','social021-consent:'||r.id::text||':'||p_decision||':owner','/beauty/workspace',owner_t);
 end if;
 return true;
end;$$;
revoke all on function public.int009_social021_decision_receipts(uuid,text) from public,anon,authenticated,service_role;
-- Service operator can reconcile a missed historical genuine decision by exact ID, never fabricate one.
grant execute on function public.int009_social021_decision_receipts(uuid,text) to service_role;
create function public.int009_social021_decision_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.consent_version='meta-social-feed-only-lifetime-v1' then
 if old.consented_at is null and new.consented_at is not null then perform public.int009_social021_decision_receipts(new.id,'accepted');end if;
 if old.revoked_at is null and new.revoked_at is not null and public.go_irl_auth_user_key()=new.owner_user_key then perform public.int009_social021_decision_receipts(new.id,case when new.consented_at is null then 'declined' else 'revoked' end);end if;
 if old.terminated_at is null and new.terminated_at is not null then perform public.int009_social021_decision_receipts(new.id,'closed');end if;
 end if;
 return new;
end;$$;
revoke all on function public.int009_social021_decision_trigger() from public,anon,authenticated,service_role;
create trigger social021_decision after update of consented_at,revoked_at,terminated_at on public.int009_social_019_feed_consent_requests for each row execute function public.int009_social021_decision_trigger();

-- Surface terminal request-delivery problems to the original requester through the same outbox.
create function public.int009_social021_request_delivery_problem() returns trigger language plpgsql security definer set search_path='' as $$
declare r public.int009_social_019_feed_consent_requests%rowtype;
begin
 if new.kind<>'services.promotion_consent_requested' or new.status not in ('failed','cancelled') or new.next_attempt_at is not null or new.last_error_code is null or new.last_error_code='promotion_request_closed' or (old.status=new.status and old.last_error_code is not distinct from new.last_error_code) then return new; end if;
 select * into r from public.int009_social_019_feed_consent_requests where new.delivery_key='social020-consent:'||id::text and owner_user_key=new.user_key;
 if found and r.consented_at is null and r.revoked_at is null and r.terminated_at is null and r.superseded_at is null and r.created_by is distinct from r.owner_user_key then
 perform public.int009_social021_enqueue(r.id,r.created_by,'services.promotion_consent_decided','social021-consent:'||r.id::text||':route-unavailable:requester','/admin',jsonb_build_object('ru','⚠️ Запрос мастеру сохранён, но Telegram не доставлен.','uk','⚠️ Запит майстру збережено, але Telegram не доставив його.','cs','⚠️ Žádost uložena, ale Telegram ji nedoručil.','en','⚠️ The master request is saved, but Telegram delivery failed.','pl','⚠️ Prośba zapisana, lecz dostarczenie przez Telegram nie powiodło się.','sk','⚠️ Žiadosť uložená, ale Telegram ju nedoručil.'));
 end if;
 return new;
end;$$;
revoke all on function public.int009_social021_request_delivery_problem() from public,anon,authenticated,service_role;
create trigger social021_request_delivery_problem after update of status,last_error_code on public.event_notifications for each row execute function public.int009_social021_request_delivery_problem();

-- Status readback is metadata only; no provider identity, payload or message body.
create function public.int009_social021_delivery_status(p_id uuid,p_admin text) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 return coalesce((select jsonb_agg(jsonb_build_object('step',case when n.delivery_key='social020-consent:'||p_id::text then 'request:owner' else substring(n.delivery_key from length('social021-consent:'||p_id::text||':')+1) end,'status',n.status,'sentAt',n.sent_at,'receipt',n.provider_message_id is not null,'error',n.last_error_code) order by n.created_at,n.id) from public.event_notifications n where n.delivery_key='social020-consent:'||p_id::text or n.delivery_key like 'social021-consent:'||p_id::text||':%'),'[]'::jsonb);
end;$$;
revoke all on function public.int009_social021_delivery_status(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social021_delivery_status(uuid,text) to service_role;

-- Same outbox + finish/audit; exact private ready Telegram route, no other notification kind.
-- Expired in-flight leases have unknown provider outcome: quarantine, never blindly resend.
create function public.int009_social021_claim_notifications(p_limit integer default 20)
 returns table(id uuid,user_key text,activity_id uuid,kind text,payload jsonb,attempt_count smallint,provider text,provider_user_id text,recipient_last_inbound_at timestamptz,language_code text)
 language plpgsql security definer set search_path='' as $$
begin
 if p_limit is null or p_limit<1 or p_limit>20 then raise exception 'social021_invalid_limit';end if;
 if not public.int009_social021_fast_enabled() then return;end if;
 update public.event_notifications n set status='failed',next_attempt_at=null,leased_at=null,last_error_code='telegram_outcome_unknown',routing_outcome='needs_attention',updated_at=now()
 where n.kind in ('services.promotion_consent_requested','services.promotion_consent_decided') and n.status='sending' and n.leased_at<=now()-interval '5 minutes';
 update public.event_notifications n set status='cancelled',next_attempt_at=null,last_error_code='promotion_request_closed',updated_at=now()
 where n.kind='services.promotion_consent_requested' and n.status in ('scheduled','failed') and not exists(select 1 from public.int009_social_019_feed_consent_requests r where n.delivery_key='social020-consent:'||r.id::text and r.owner_user_key=n.user_key and r.consented_at is null and public.int009_social_019_is_current(r.id));
 update public.event_notifications n set status='cancelled',next_attempt_at=null,last_error_code='promotion_telegram_route_unavailable',routing_outcome='needs_attention',resolved_at=now(),updated_at=now()
 where n.kind in ('services.promotion_consent_requested','services.promotion_consent_decided') and (n.status='scheduled' or (n.status='failed' and n.next_attempt_at is not null)) and not public.int009_social021_telegram_ready(n.user_key);
 return query with due as (
 select n.id,cr.id route_id,i.provider_user_id,i.last_inbound_at,u.language_code
 from public.event_notifications n
 join public.communication_preferences cp on cp.user_key=n.user_key and cp.state='configured'
 join public.communication_routes cr on cr.id=cp.primary_route_id and cr.user_key=n.user_key and cr.channel='telegram' and cr.readiness='ready' and cr.consent_state='granted' and cr.health_state in ('unknown','healthy') and cr.capabilities @> array['outbound','notification']::text[]
 join public.user_provider_identities i on i.id=cr.provider_identity_id and i.user_key=n.user_key and i.provider='telegram' and i.status='active'
 join public.app_users u on u.user_key=n.user_key and u.status='active'
 where n.kind in ('services.promotion_consent_requested','services.promotion_consent_decided') and n.attempt_count<5
 and ((n.status='scheduled' and coalesce(n.next_attempt_at,n.created_at)<=now()) or (n.status='failed' and n.next_attempt_at is not null and n.next_attempt_at<=now()))
 order by coalesce(n.next_attempt_at,n.created_at),n.id for update of n skip locked limit p_limit
 ), claimed as (
 update public.event_notifications n set status='sending',attempt_count=n.attempt_count+1,leased_at=now(),provider='telegram',selected_route_id=due.route_id,routing_outcome='executable',resolved_at=now(),last_error_code=null,updated_at=now() from due where n.id=due.id
 returning n.*
 )
 select c.id,c.user_key,c.activity_id,c.kind,c.payload,c.attempt_count,c.provider,due.provider_user_id,due.last_inbound_at,due.language_code from claimed c join due on c.id=due.id;
end;$$;
revoke all on function public.int009_social021_claim_notifications(integer) from public,anon,authenticated,service_role;
grant execute on function public.int009_social021_claim_notifications(integer) to service_role;

-- Asynchronous wake only after the transaction commits. Durable queue survives wake failure.
create function public.int009_social021_wake() returns void language plpgsql security definer set search_path='' as $$
declare secret text;
begin
 if not public.int009_social021_fast_enabled() then return;end if;
 if not exists(select 1 from public.event_notifications n where n.kind in ('services.promotion_consent_requested','services.promotion_consent_decided') and ((n.status='scheduled' and coalesce(n.next_attempt_at,n.created_at)<=now()) or (n.status='failed' and n.next_attempt_at is not null and n.next_attempt_at<=now()) or (n.status='sending' and n.leased_at<=now()-interval '5 minutes'))) then return;end if;
 select v.decrypted_secret into strict secret from vault.decrypted_secrets v where v.name='go_irl_reminder_worker_secret' and length(v.decrypted_secret)>=32;
 perform net.http_post(url:='https://go-irl.fun/api/reminders/run?mode=promotion-consent-notify',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||secret),body:='{}'::jsonb,timeout_milliseconds:=45000);
exception when others then return;
end;$$;
revoke all on function public.int009_social021_wake() from public,anon,authenticated,service_role;
create function public.int009_social021_wake_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind in ('services.promotion_consent_requested','services.promotion_consent_decided') and new.status='scheduled' then perform public.int009_social021_wake();end if;
 return new;
end;$$;
revoke all on function public.int009_social021_wake_trigger() from public,anon,authenticated,service_role;
create trigger social021_wake after insert on public.event_notifications for each row execute function public.int009_social021_wake_trigger();

-- Administrator only: switch on after exact HEAD checks on both production routes.
create function public.int009_social021_configure(p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_enabled is null then raise exception 'social021_invalid_enable';end if;
 if p_enabled and (select count(*) from vault.decrypted_secrets v where v.name='go_irl_reminder_worker_secret' and length(v.decrypted_secret)>=32)<>1 then raise exception 'social021_worker_secret_missing';end if;
 perform cron.unschedule(j.jobid) from cron.job j where j.jobname='go-irl-promotion-notifications';
 update public.int009_social021_control set enabled=p_enabled where singleton;
 if p_enabled then perform cron.schedule('go-irl-promotion-notifications','* * * * *','select public.int009_social021_wake()');end if;
 return p_enabled;
end;$$;
revoke all on function public.int009_social021_configure(boolean) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
