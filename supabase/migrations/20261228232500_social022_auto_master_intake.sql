-- Automatic master publication intake, installed disabled. No existing profile is backfilled.
begin;
create table public.int009_social022_control(singleton boolean primary key default true check(singleton),enabled boolean not null default false,admin_user_key text);
insert into public.int009_social022_control(singleton) values(true);
alter table public.int009_social022_control enable row level security;
revoke all on public.int009_social022_control from public,anon,authenticated,service_role;
create table public.int009_social022_jobs(
 id uuid primary key default gen_random_uuid(),profile_id uuid not null references public.beauty_professional_profiles(id),owner_user_key text not null,
 state text not null default 'waiting_card' check(state in ('waiting_card','preparing','awaiting_owner','ready_review','dispatching','review_pending','moderating','approved','done','needs_review','cancelled')),
 source_key text,preview_revision text,preview_key text,approval jsonb,preview_receipt jsonb,actual_revision text,actual_key text,actual_manifest jsonb,
 error_code text,waiting_notified_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create unique index social022_one_open on public.int009_social022_jobs(profile_id) where state not in ('done','cancelled');
create index social022_pending_job on public.int009_social022_jobs(state,created_at) where state in ('waiting_card','ready_review');
alter table public.int009_social022_jobs enable row level security;
revoke all on public.int009_social022_jobs from public,anon,authenticated,service_role;
grant select on public.int009_social022_jobs to service_role;
create function public.int009_social022_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.int009_social022_control where singleton),false)
$$;
revoke all on function public.int009_social022_enabled() from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_enabled() to service_role;

-- Only the city with a verified current FB/IG destination; all supported professions. Never route other cities to Olomouc.
create function public.int009_social022_candidate(p_job uuid) returns jsonb language sql stable security definer set search_path='' set timezone='UTC' as $$
 with card as (
 select jsonb_build_object('jobId',j.id,'profileId',p.id,'owner',p.owner_user_key,'slug',p.slug,'name',p.display_name,'location',p.public_location,'profession',s.profession,
 'services',s.services,'sourceKey',encode(sha256(convert_to(jsonb_build_array(public.int009_social_019_catalog_fingerprint(p.id),c.updated_at,c.source_fingerprint,o.id,o.updated_at)::text,'UTF8')),'hex'),
 'artworkPath',regexp_replace(c.generated_object_path,'/telegram/(ru|uk|cs|en|pl|sk)\.jpg$','/telegram/cs.jpg')) value
 from public.int009_social022_jobs j join public.beauty_professional_profiles p on p.id=j.profile_id
 join public.beauty_share_cards c on c.profile_id=p.id and c.status='ready'
 join lateral (select min(a.specialization) profession,jsonb_agg(jsonb_build_object('name',btrim(a.service_name_i18n->>'cs'),'price',a.price_czk,'priceKind',a.price_kind) order by a.price_czk,a.id) services,max(a.updated_at) latest
 from public.beauty_professional_services a where a.profile_id=p.id and a.active and not a.archived
 having count(*) between 1 and 12 and count(distinct a.specialization)=1 and bool_and(coalesce(a.price_czk>0 and a.currency='CZK' and length(btrim(a.service_name_i18n->>'cs')) between 1 and 60 and a.price_kind in ('fixed','from'),false))) s on true
 join storage.objects o on o.bucket_id='beauty-share-cards' and o.name=regexp_replace(c.generated_object_path,'/telegram/(ru|uk|cs|en|pl|sk)\.jpg$','/telegram/cs.jpg')
 where j.id=p_job and j.owner_user_key=p.owner_user_key and p.publication_state='published' and p.management_state='master_managed' and p.admin_disabled_at is null and p.admin_archived_at is null
 and p.city_id='olomouc' and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and p.slug ~ '^[a-z0-9][a-z0-9-]{1,119}$' and length(btrim(p.display_name)) between 1 and 60 and length(btrim(p.public_location)) between 1 and 70
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key) is not null
 and s.profession in ('nails','barber','massage','hairdresser')
 and c.source_fingerprint ~ '^[a-z0-9_-]{1,80}$' and c.generated_at is not null and c.updated_at>=greatest(p.updated_at,s.latest)
 and c.generated_object_path ~ '/telegram/(ru|uk|cs|en|pl|sk)\.jpg$'
 and left(c.generated_object_path,length(p.owner_user_key||'/beauty-share-card/generated/'||c.source_fingerprint||'/telegram/'))=p.owner_user_key||'/beauty-share-card/generated/'||c.source_fingerprint||'/telegram/'
 and o.metadata->>'mimetype'='image/jpeg'
 and not exists(select 1 from unnest(c.service_ids) as selected(service_id) where not exists(select 1 from public.beauty_professional_services a where (a.id::text=selected.service_id::text or a.client_key=selected.service_id::text) and a.profile_id=p.id and a.active and not a.archived))
 ) select value from card
$$;
revoke all on function public.int009_social022_candidate(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_candidate(uuid) to service_role;

create function public.int009_social022_wake() returns void language plpgsql security definer set search_path='' as $$
declare secret text;
begin
 if not public.int009_social022_enabled() then return;end if;
 if not exists(select 1 from public.int009_social022_jobs j where ((j.state in ('preparing','dispatching') or (j.state='review_pending' and j.preview_receipt is null and j.error_code is null)) and j.updated_at<now()-interval '5 minutes') or (j.state='waiting_card' and (public.int009_social022_candidate(j.id) is not null or (j.waiting_notified_at is null and j.created_at<now()-interval '5 minutes'))) or (j.state='ready_review' and public.int009_social_019_is_current(j.id) and not exists(select 1 from public.int009_social022_jobs d where d.state='dispatching') and exists(select 1 from public.int009_social018_control c cross join public.int009_social018_legacy_slot l where c.enabled and c.event_id is null and l.event_id is null))) then return;end if;
 select v.decrypted_secret into strict secret from vault.decrypted_secrets v where v.name='go_irl_reminder_worker_secret' and length(v.decrypted_secret)>=32;
 perform net.http_post(url:='https://go-irl.fun/api/reminders/run?mode=meta-master-auto-intake',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||secret),body:='{}'::jsonb,timeout_milliseconds:=45000);
exception when others then return;
end;$$;
revoke all on function public.int009_social022_wake() from public,anon,authenticated,service_role;

create function public.int009_social022_queue_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.owner_user_key is distinct from new.owner_user_key then
 update public.int009_social022_jobs set state='cancelled',updated_at=now() where profile_id=new.id and owner_user_key is distinct from new.owner_user_key and state in ('waiting_card','preparing','awaiting_owner','ready_review');end if;
 if new.publication_state='published' and new.management_state='master_managed' and new.admin_disabled_at is null and new.admin_archived_at is null and new.city_id='olomouc' and new.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46') then
 if tg_op='INSERT' or old.publication_state is distinct from new.publication_state or old.management_state is distinct from new.management_state or old.owner_user_key is distinct from new.owner_user_key then
 if not exists(select 1 from public.int009_social_019_feed_consent_requests r where r.profile_id=new.id and public.int009_social_019_is_current(r.id)) and not exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=new.id and c.revoked_at is null and c.ends_at>now()) then
 insert into public.int009_social022_jobs(profile_id,owner_user_key) values(new.id,new.owner_user_key) on conflict do nothing;
 perform public.int009_social022_wake();
 end if;end if;
 else
 update public.int009_social022_jobs set state='cancelled',updated_at=now() where profile_id=new.id and state in ('waiting_card','preparing','awaiting_owner','ready_review');
 end if;
 return new;
end;$$;
revoke all on function public.int009_social022_queue_profile() from public,anon,authenticated,service_role;
create trigger social022_queue_profile after insert or update of publication_state,management_state,owner_user_key,admin_disabled_at,admin_archived_at on public.beauty_professional_profiles for each row execute function public.int009_social022_queue_profile();
create function public.int009_social022_card_ready() returns trigger language plpgsql security definer set search_path='' as $$
begin if new.status='ready' and exists(select 1 from public.int009_social022_jobs j where j.profile_id=new.profile_id and j.state='waiting_card') then perform public.int009_social022_wake();end if;return new;end;$$;
revoke all on function public.int009_social022_card_ready() from public,anon,authenticated,service_role;
create trigger social022_card_ready after insert or update on public.beauty_share_cards for each row execute function public.int009_social022_card_ready();

create function public.int009_social022_claim_job() returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;c jsonb;a text;
begin
 if not public.int009_social022_enabled() then return null;end if;
 for j in select * from public.int009_social022_jobs q where (q.state in ('preparing','dispatching') or (q.state='review_pending' and q.preview_receipt is null and q.error_code is null)) and q.updated_at<now()-interval '5 minutes' order by q.updated_at limit 5 for update skip locked loop
 perform public.int009_social022_fail_job(j.id,'social022_ambiguous_dispatch');
 end loop;
 select * into j from public.int009_social022_jobs q where q.state='waiting_card' and public.int009_social022_candidate(q.id) is not null order by q.created_at,q.id limit 1 for update skip locked;
 if found then c:=public.int009_social022_candidate(j.id);update public.int009_social022_jobs set state='preparing',source_key=c->>'sourceKey',updated_at=now() where id=j.id;return c||jsonb_build_object('mode','prepare');end if;
 -- A missing or stale card never silently disappears. Wait five minutes for the normal save, then notify once.
 select * into j from public.int009_social022_jobs q where q.state='waiting_card' and q.waiting_notified_at is null and q.created_at<now()-interval '5 minutes' order by q.created_at,q.id limit 1 for update skip locked;
 if found then
 select admin_user_key into a from public.int009_social022_control where singleton and enabled;
 perform public.int009_social021_enqueue(j.id,j.owner_user_key,'services.promotion_consent_decided','social022-waiting:'||j.id::text||':owner','/beauty/workspace',jsonb_build_object('ru','Для продвижения сохраните актуальную визитку мастера в кабинете.','uk','Для просування збережіть актуальну візитку майстра.','cs','Pro propagaci uložte aktuální vizitku v kabinetu.','en','Save your current business card in the workspace to continue promotion.','pl','Zapisz aktualną wizytówkę, aby kontynuować promocję.','sk','Uložte aktuálnu vizitku v kabinete pre propagáciu.'));
 if a is not null and a is distinct from j.owner_user_key then perform public.int009_social021_enqueue(j.id,a,'services.promotion_consent_decided','social022-waiting:'||j.id::text||':requester','/admin',jsonb_build_object('ru','Новый кабинет опубликован. Продвижение ожидает актуальную визитку мастера.','uk','Новий кабінет опубліковано. Просування очікує актуальну візитку.','cs','Nový profil zveřejněn. Propagace čeká na aktuální vizitku.','en','New profile published. Promotion awaits an up-to-date business card.','pl','Nowy profil opublikowany. Promocja czeka na aktualną wizytówkę.','sk','Nový profil zverejnený. Propagácia čaká na aktuálnu vizitku.'));end if;
 update public.int009_social022_jobs set waiting_notified_at=now(),updated_at=now() where id=j.id;
 return null;
 end if;
 perform 1 from public.int009_social018_control control where singleton for update;
 if exists(select 1 from public.int009_social022_jobs q where q.state='dispatching') or not exists(select 1 from public.int009_social018_control control cross join public.int009_social018_legacy_slot l where control.enabled and control.event_id is null and l.event_id is null) then return null;end if;
 select * into j from public.int009_social022_jobs q where q.state='ready_review' and public.int009_social_019_is_current(q.id) order by q.created_at,q.id limit 1 for update skip locked;
 if not found then return null;end if;
 update public.int009_social022_jobs set state='dispatching',updated_at=now() where id=j.id;
 return jsonb_build_object('mode','review','jobId',j.id);
end;$$;
revoke all on function public.int009_social022_claim_job() from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_claim_job() to service_role;
create function public.int009_social022_finish_prepare(p_id uuid,p_source_key text,p_hash text,p_caption text) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;a text;c jsonb;
begin
 select * into j from public.int009_social022_jobs where id=p_id for update;
 select admin_user_key into a from public.int009_social022_control where singleton and enabled;
 if a is null or j.id is null or j.state<>'preparing' or j.source_key is distinct from p_source_key then return false;end if;
 perform 1 from public.beauty_professional_profiles where id=j.profile_id for share;
 perform 1 from public.beauty_professional_services where profile_id=j.profile_id for share;
 perform 1 from public.beauty_share_cards where profile_id=j.profile_id for share;
 c:=public.int009_social022_candidate(p_id);if c is null or c->>'sourceKey' is distinct from p_source_key then raise exception 'social022_card_changed';end if;
 if public.int009_social_020_prepare(p_id,j.profile_id,j.owner_user_key,p_hash,p_caption,a) is distinct from p_id then raise exception 'social022_prepare_failed';end if;
 update public.int009_social022_jobs set state='awaiting_owner',updated_at=now() where id=p_id;perform public.int009_social022_wake();return true;
end;$$;
revoke all on function public.int009_social022_finish_prepare(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_finish_prepare(uuid,text,text,text) to service_role;
create function public.int009_social022_consent_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.consented_at is null and new.consented_at is not null then update public.int009_social022_jobs set state='ready_review',updated_at=now() where id=new.id and state='awaiting_owner';perform public.int009_social022_wake();end if;
 if new.revoked_at is not null or new.terminated_at is not null or new.superseded_at is not null then update public.int009_social022_jobs set state=case when state in ('waiting_card','preparing','awaiting_owner','ready_review') then 'cancelled' else 'needs_review' end,error_code='consent_closed',updated_at=now() where id=new.id and state not in ('done','cancelled');end if;
 return new;
end;$$;
revoke all on function public.int009_social022_consent_event() from public,anon,authenticated,service_role;
create trigger social022_consent_event after update of consented_at,revoked_at,terminated_at,superseded_at on public.int009_social_019_feed_consent_requests for each row execute function public.int009_social022_consent_event();

-- A private draft based on actual owner consent. No enrollment or verification evidence at this point.
create function public.int009_social022_review_source(p_id uuid) returns jsonb language sql stable security definer set search_path='' set timezone='UTC' as $$
 with src as (
 select jsonb_build_object('id',r.id,'kind','master','status','published','cityId','olomouc','city','Olomouc','category','services','profileId',p.id,'sourceSlug',p.slug,'occurrenceId',s.id,'sourceUrl','https://go-irl.fun/master/'||s.specialization||'/'||p.slug||'/cs','masterProfession',s.specialization,
 'sourceUpdatedAt',greatest(p.updated_at,s.updated_at,r.consented_at),'startsAt',r.consented_at,'expiresAt','9999-12-31T00:00:00Z','feedImage','https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/social-prepared/'||r.id::text||'/'||r.feed_sha256||'.jpg',
 'feedSha256',r.feed_sha256,'caption',r.caption,'ownerCaptionSha256',r.caption_sha256,'catalogFingerprint',r.catalog_fingerprint,'price',s.price_czk::text||' Kč','venue',p.public_location,'dateTime','do odvolání','locale','cs','lifetime',true,'legacyRetired',true,'preparedFeed',true,'autoReview',true,'publicationAllowed',false,'translations',jsonb_build_object('cs',jsonb_build_object('title',p.display_name,'description',btrim(s.service_name_i18n->>'cs')))) card
 from public.int009_social022_jobs j join public.int009_social_019_feed_consent_requests r on r.id=j.id join public.beauty_professional_profiles p on p.id=r.profile_id
 join lateral(select a.* from public.beauty_professional_services a where a.profile_id=p.id and a.active and not a.archived and a.currency='CZK' and a.price_czk>0 order by a.price_czk,a.id limit 1) s on true
 where j.id=p_id and j.state in ('dispatching','review_pending','moderating','approved') and r.consented_at is not null and public.int009_social_019_is_current(r.id) and r.consent_version='meta-social-feed-only-lifetime-v1')
 select card||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(card::text,'UTF8')),'hex')) from src
$$;
revoke all on function public.int009_social022_review_source(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_review_source(uuid) to service_role;
create function public.int009_social022_claim_review(p_id uuid,p_revision text,p_key text) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;
begin select * into j from public.int009_social022_jobs where id=p_id for update;
 if not public.int009_social022_enabled() or j.state<>'dispatching' or public.int009_social022_review_source(p_id) is null then return false;end if;
 if not public.int009_social018_claim_shared(p_id,p_revision,p_key,null) then return false;end if;
 update public.int009_social022_jobs set state='review_pending',preview_revision=p_revision,preview_key=p_key,updated_at=now() where id=p_id;return true;
end;$$;
revoke all on function public.int009_social022_claim_review(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_claim_review(uuid,text,text) to service_role;
-- Durable Telegram delivery receipt. Only the authenticated worker may attest bot readback.
create function public.int009_social022_preview_receipt(p_id uuid,p_revision text,p_key text,p_preview text,p_decision text) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;r jsonb;
begin
 select * into j from public.int009_social022_jobs where id=p_id for update;
 if j.preview_revision is distinct from p_revision or j.preview_key is distinct from p_key or coalesce(p_preview,'') !~ '^[0-9]{1,12}$' or coalesce(p_decision,'') !~ '^[0-9]{1,12}$' or p_preview::bigint>=p_decision::bigint then return false;end if;
 r:=jsonb_build_object('previewId',p_preview,'decisionId',p_decision);
 if j.preview_receipt is not null then return j.preview_receipt=r;end if;
 if j.state<>'review_pending' or not public.int009_social022_enabled() or not exists(select 1 from public.int009_social018_control c where c.event_id=p_id and c.review_key=p_key and c.revision=p_revision) then return false;end if;
 update public.int009_social022_jobs set preview_receipt=r,updated_at=now() where id=p_id;return true;
end;$$;
revoke all on function public.int009_social022_preview_receipt(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_preview_receipt(uuid,text,text,text,text) to service_role;
-- The only enrollment path for automated drafts: an actual verified private Telegram moderator callback.
create function public.int009_social022_moderate(p_id uuid,p_revision text,p_key text,p_hash text,p_caption_hash text,p_approval jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;a text;
begin select * into j from public.int009_social022_jobs where id=p_id for update;
 select admin_user_key into a from public.int009_social022_control where singleton and enabled;
 if a is null or j.preview_revision is distinct from p_revision or j.preview_key is distinct from p_key or j.state not in ('review_pending','moderating','approved') or j.preview_receipt->>'decisionId' is distinct from p_approval->>'messageId' or p_approval->>'actor' is distinct from a or p_approval->>'action' is distinct from 'publish_and_confirm_rights' or coalesce(p_approval->>'callbackId','') !~ '^[A-Za-z0-9_-]{1,100}$' or coalesce(p_approval->>'messageId','') !~ '^[0-9]{1,15}$' then return false;end if;
 if j.approval is not null then return j.approval=p_approval and public.int009_social_019_is_current(p_id);end if;
 if not public.int009_social_019_is_current(p_id) or not exists(select 1 from public.int009_social018_control c where c.event_id=p_id and c.review_key=p_key and c.revision=p_revision) then return false;end if;
 if public.int009_social_020_enroll_lifetime(p_id,p_hash,p_caption_hash,a,true) is distinct from p_id then return false;end if;
 update public.int009_social022_jobs set state='moderating',approval=p_approval,updated_at=now() where id=p_id;return true;
end;$$;
revoke all on function public.int009_social022_moderate(uuid,text,text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_moderate(uuid,text,text,text,text,jsonb) to service_role;
-- Actual source depends on real verification timestamp; move exact shared slot and persist mapping atomically.
create function public.int009_social022_bind_actual(p_id uuid,p_revision text,p_key text,p_manifest jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;
begin select * into j from public.int009_social022_jobs where id=p_id for update;
 if j.state='approved' then return j.actual_revision=p_revision and j.actual_key=p_key and j.actual_manifest=p_manifest;end if;
 if j.state<>'moderating' or j.approval is null or not public.int009_social022_enabled() or not public.int009_social_019_is_current(p_id) or p_manifest->>'reviewKey' is distinct from p_key then return false;end if;
 if not public.int009_social018_claim_shared(p_id,p_revision,p_key,j.preview_key) then return false;end if;
 update public.int009_social022_jobs set state='approved',actual_revision=p_revision,actual_key=p_key,actual_manifest=p_manifest,updated_at=now() where id=p_id;return true;
end;$$;
revoke all on function public.int009_social022_bind_actual(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_bind_actual(uuid,text,text,jsonb) to service_role;
create function public.int009_social022_fail_job(p_id uuid,p_error text) returns void language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;a text;
begin
 update public.int009_social022_jobs q set state=case when q.state='dispatching' and q.preview_revision is null and exists(select 1 from public.int009_social018_control c cross join public.int009_social018_legacy_slot l where (c.event_id is not null and c.event_id<>p_id) or (l.event_id is not null and l.event_id<>p_id)) then 'ready_review' else 'needs_review' end,error_code=left(p_error,80),updated_at=now() where id=p_id and state in ('preparing','dispatching');
 -- A reserved slot without a receipt is ambiguous; retain the slot, never resend or publish automatically.
 update public.int009_social022_jobs set error_code='preview_receipt_missing',updated_at=now() where id=p_id and state='review_pending' and preview_receipt is null;
 select * into j from public.int009_social022_jobs where id=p_id;
 select admin_user_key into a from public.int009_social022_control where singleton and enabled;
 if a is not null and (j.state='needs_review' or (j.state='review_pending' and j.preview_receipt is null)) then
 perform public.int009_social021_enqueue(j.id,a,'services.promotion_consent_decided','social022-attention:'||j.id::text, '/admin',jsonb_build_object('ru','Продвижение мастера требует проверки. Повторные публикации или сообщения не отправлялись.','uk','Просування майстра потребує перевірки. Повторні публікації чи повідомлення не надсилалися.','cs','Propagace vyžaduje kontrolu. Opakované příspěvky ani zprávy nebyly odeslány.','en','Master promotion requires review. No repeat posts or messages were sent.','pl','Promocja wymaga sprawdzenia. Nie wysłano ponownych postów ani wiadomości.','sk','Propagácia vyžaduje kontrolu. Opakované príspevky ani správy neboli odoslané.'));
 end if;
end;$$;
revoke all on function public.int009_social022_fail_job(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_fail_job(uuid,text) to service_role;
create function public.int009_social022_done(p_id uuid,p_revision text,p_key text) returns boolean language plpgsql security definer set search_path='' as $$
begin update public.int009_social022_jobs set state='done',updated_at=now() where id=p_id and state='approved' and actual_revision=p_revision and actual_key=p_key and exists(select 1 from public.int009_social018_releases r where r.event_id=p_id and r.revision=p_revision and r.review_key=p_key);
 if found then perform public.int009_social022_wake();return true;end if;
 return exists(select 1 from public.int009_social022_jobs j where j.id=p_id and j.state='done' and j.actual_revision=p_revision and j.actual_key=p_key);
end;$$;
revoke all on function public.int009_social022_done(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_done(uuid,text,text) to service_role;
create function public.int009_social022_reject(p_id uuid,p_revision text,p_key text,p_approval jsonb) returns boolean language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;a text;c public.int009_social018_control%rowtype;
begin
 select * into j from public.int009_social022_jobs where id=p_id for update;
 select admin_user_key into a from public.int009_social022_control where singleton and enabled;
 if a is null or j.preview_revision is distinct from p_revision or j.preview_key is distinct from p_key or j.preview_receipt->>'decisionId' is distinct from p_approval->>'messageId' or p_approval->>'actor' is distinct from a or p_approval->>'action' is distinct from 'edit_requested' or coalesce(p_approval->>'callbackId','') !~ '^[A-Za-z0-9_-]{1,100}$' or coalesce(p_approval->>'messageId','') !~ '^[0-9]{1,15}$' then return false;end if;
 if j.state='needs_review' and j.error_code='moderator_edit_requested' and j.approval=p_approval then return true;end if;
 if not (j.state='review_pending' or (j.state='needs_review' and j.error_code='consent_closed')) or j.approval is not null or exists(select 1 from public.int009_social_008_master_campaigns where id=p_id) or exists(select 1 from public.int009_meta_social_relay where event_id=p_id) then return false;end if;
 select * into c from public.int009_social018_control where singleton for update;
 if c.event_id is distinct from p_id or c.revision is distinct from p_revision or c.review_key is distinct from p_key then return false;end if;
 insert into public.int009_social018_releases(event_id,revision,review_key) values(p_id,p_revision,p_key) on conflict do nothing;
 update public.int009_social018_control set event_id=null,revision=null,review_key=null,claimed_at=null where singleton;
 update public.int009_social022_jobs set state='needs_review',error_code='moderator_edit_requested',approval=p_approval,updated_at=now() where id=p_id;
 perform public.int009_social022_wake();return true;
end;$$;
revoke all on function public.int009_social022_reject(uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.int009_social022_reject(uuid,text,text,jsonb) to service_role;
-- Explicit activation only; reuse the already verified 5-minute fallback, no new Cron job.
create function public.int009_social022_configure(p_enabled boolean,p_admin text) returns boolean language plpgsql security definer set search_path='' as $$
declare j bigint;
begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 if p_admin is distinct from 'telegram:509799028' or p_enabled is null then raise exception 'social022_moderator_required';end if;
 select jobid into strict j from cron.job where jobname='go-irl-promotion-notifications' and active and command in ('select public.int009_social021_wake()','select public.int009_social021_wake();select public.int009_social022_wake()');
 update public.int009_social022_control set enabled=p_enabled,admin_user_key=p_admin where singleton;
 perform cron.alter_job(job_id:=j,schedule:='*/5 * * * *',command:=case when p_enabled then 'select public.int009_social021_wake();select public.int009_social022_wake()' else 'select public.int009_social021_wake()' end);
 return p_enabled;
end;$$;
revoke all on function public.int009_social022_configure(boolean,text) from public,anon,authenticated,service_role;
notify pgrst,'reload schema';
commit;
