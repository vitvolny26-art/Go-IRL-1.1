-- SOCIAL020: explicit lifetime prepared feed consent; no records are seeded.
begin;
alter table public.int009_social_019_feed_consent_requests drop constraint int009_social_019_feed_consent_requests_consent_version_check,
 add constraint social020_request_version check(consent_version in ('meta-social-feed-only-exact-v1','meta-social-feed-only-lifetime-v1')),
 add column superseded_at timestamptz, add column terminated_at timestamptz;
drop index public.social019_one_open;
create unique index social020_one_open on public.int009_social_019_feed_consent_requests(profile_id) where revoked_at is null and superseded_at is null and terminated_at is null;
-- Add one kind without replacing or weakening the existing notification category contract.
alter table public.event_notifications drop constraint event_notifications_kind_check;
alter table public.event_notifications add constraint event_notifications_kind_check check (kind in ('join_confirmed','join_pending','join_waitlisted','request_approved','request_rejected','event_changed','event_cancelled','social.favorited','social.favorite_organizer_event_created','services.booking_requested','services.booking_confirmed','services.booking_declined','services.booking_cancelled','services.booking_rescheduled','services.waitlist_slot_available','services.booking_reminder_24h','services.booking_reminder_3h','services.booking_visit_confirmation_24h','post_event.organizer_confirmation','post_event.participant_confirmation','activity.organizer_join_alert','activity.coach_interest','services.promotion_consent_requested'));
-- Keep historical 14-day consent immutable; neither migration nor a new request extends it.
create or replace function public.int009_social_019_is_current(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.int009_social_019_feed_consent_requests r
 join public.beauty_professional_profiles p on p.id=r.profile_id
 where r.id=p_id and r.revoked_at is null and r.superseded_at is null and r.terminated_at is null and p.owner_user_key=r.owner_user_key
 and p.management_state='master_managed' and p.publication_state='published' and p.admin_disabled_at is null and p.admin_archived_at is null
 and p.city_id='olomouc' and public.int009_social_019_catalog_fingerprint(p.id)=r.catalog_fingerprint
 and public.int009_social_016_master_owner_evidence(p.id,r.owner_user_key)=r.owner_evidence_id
 and ((r.consented_at is null and r.expires_at>now()) or (r.consented_at is not null and (r.consent_version='meta-social-feed-only-lifetime-v1' or r.consented_at+interval '14 days'>now()))))
$$;
create function public.int009_social_020_prepare(p_id uuid,p_profile_id uuid,p_owner text,p_hash text,p_caption text,p_admin text) returns uuid
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare p public.beauty_professional_profiles%rowtype; evidence uuid; profession text; canonical text;
begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 if p_id is null or p_hash is null or p_hash !~ '^[a-f0-9]{64}$' or p_caption is null or length(p_caption) not between 1 and 2200 then raise exception 'social019_invalid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text,8019));
 select * into p from public.beauty_professional_profiles where id=p_profile_id for share;
 if not found or p.owner_user_key is distinct from p_owner or p.management_state<>'master_managed' or p.publication_state<>'published' or p.admin_disabled_at is not null or p.admin_archived_at is not null or p.city_id<>'olomouc' or p.id in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46') then raise exception 'social019_owner_required'; end if;
 evidence:=public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key);
 if evidence is null then raise exception 'social019_owner_required'; end if;
 select min(s.specialization) into profession from public.beauty_professional_services s where s.profile_id=p.id and s.active and not s.archived and s.currency='CZK' and s.price_czk>0 having count(distinct s.specialization)=1;
 if profession is null or profession not in ('nails','barber','massage','hairdresser') then raise exception 'social019_service_required'; end if;
 canonical:='https://go-irl.fun/master/'||profession||'/'||p.slug||'/cs';
 if not exists(select 1 from regexp_split_to_table(p_caption,'[[:space:]]+') part where part=canonical) or (select count(*) from regexp_matches(p_caption,'https?://[^[:space:]]+','gi'))<>1 then raise exception 'social019_caption_link';end if;
 if not exists(select 1 from storage.objects where bucket_id='activity-share-cards' and name='social-consent/'||p_id::text||'/'||p_hash||'.jpg') then raise exception 'social019_asset_missing';end if;
 -- Already active accepted requests cannot silently be replaced. Expired requests may be retired.
 update public.int009_social_019_feed_consent_requests r set revoked_at=now() where r.profile_id=p.id and r.revoked_at is null and r.superseded_at is null and r.terminated_at is null and ((r.consented_at is null and r.expires_at<=now()) or (r.consented_at is not null and r.consent_version='meta-social-feed-only-exact-v1' and r.consented_at+interval '14 days'<=now()));
 -- A new lifetime request may supersede only an unqueued legacy exact request; its accepted terms remain historical.
 if exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=p.id and c.revoked_at is null and c.ends_at>now() and (c.consent_version='meta-social-4placements-v1' or public.int009_social_019_is_current(c.id))) then raise exception 'social020_active_campaign'; end if;
 update public.int009_social_019_feed_consent_requests r set terminated_at=now() where r.profile_id=p.id and r.revoked_at is null and r.superseded_at is null and r.terminated_at is null and r.consent_version='meta-social-feed-only-lifetime-v1' and not public.int009_social_019_is_current(r.id);
 update public.int009_social_019_feed_consent_requests r set superseded_at=now() where r.profile_id=p.id and r.revoked_at is null and r.superseded_at is null and r.terminated_at is null and r.consent_version='meta-social-feed-only-exact-v1';
 if exists(select 1 from public.int009_social_019_feed_consent_requests r where r.profile_id=p.id and r.revoked_at is null and r.superseded_at is null and r.terminated_at is null) then raise exception 'social019_request_exists';end if;
 insert into public.int009_social_019_feed_consent_requests(id,profile_id,owner_user_key,owner_evidence_id,catalog_fingerprint,feed_sha256,caption,caption_sha256,created_by,expires_at,consent_version) values(p_id,p.id,p.owner_user_key,evidence,public.int009_social_019_catalog_fingerprint(p.id),p_hash,p_caption,encode(sha256(convert_to(p_caption,'UTF8')),'hex'),p_admin,now()+interval '7 days','meta-social-feed-only-lifetime-v1');
 -- Reuse the canonical Telegram notification outbox, only for the already opted-in exact owner.
 if exists(select 1 from public.communication_routes cr join public.communication_preferences cp on cp.user_key=cr.user_key and cp.primary_route_id=cr.id and cp.state='configured' join public.user_provider_identities i on i.id=cr.provider_identity_id and i.user_key=cr.user_key and i.provider='telegram' and i.status='active' where cr.user_key=p.owner_user_key and cr.channel='telegram' and cr.readiness='ready' and cr.consent_state='granted' and cr.health_state in ('unknown','healthy') and cr.capabilities @> array['outbound','notification']::text[]) then
 insert into public.event_notifications(user_key,activity_id,kind,payload,provider,delivery_key) values(p.owner_user_key,null,'services.promotion_consent_requested',jsonb_build_object('profileId',p.id,'openPath','/beauty/workspace','title',jsonb_build_object('ru','Откройте Моя страница и подтвердите или отклоните готовую публикацию. Без ограничения срока, до отзыва или снятия кабинета.','uk','Відкрийте Моя сторінка та підтвердьте або відхиліть готову публікацію. До відкликання згоди або зняття кабінету.','cs','Otevřete Mojí stránku a potvrďte nebo odmítněte příspěvek. Do odvolání souhlasu nebo stažení profilu.','en','Open My page and approve or decline the prepared post. Until withdrawal or unpublishing.','pl','Otwórz Moją stronę i zatwierdź lub odrzuć post. Do cofnięcia zgody lub wycofania profilu.','sk','Otvorte Moju stránku a potvrďte alebo odmietnite príspevok. Do odvolania súhlasu alebo stiahnutia profilu.')), 'telegram','social020-consent:'||p_id::text) on conflict(delivery_key) do nothing;
 end if;
 return p_id;
end;$$;
revoke execute on function public.int009_social_019_prepare(uuid,uuid,text,text,text,text) from service_role;
revoke all on function public.int009_social_020_prepare(uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_020_prepare(uuid,uuid,text,text,text,text) to service_role;
create function public.go_irl_my_social020_feed_consent(p_slug text)
returns table(id uuid,feed_sha256 text,caption text,caption_sha256 text,expires_at timestamptz,consented_at timestamptz,revoked_at timestamptz,is_current boolean,consent_version text,superseded_at timestamptz,terminated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or public.go_irl_auth_user_key() is null then raise exception 'social019_auth';end if;
 return query select r.id,r.feed_sha256,r.caption,r.caption_sha256,r.expires_at,r.consented_at,r.revoked_at,public.int009_social_019_is_current(r.id),r.consent_version,r.superseded_at,r.terminated_at
 from public.int009_social_019_feed_consent_requests r join public.beauty_professional_profiles p on p.id=r.profile_id
 where p.slug=p_slug and r.owner_user_key=p.owner_user_key and r.owner_user_key=public.go_irl_auth_user_key() order by (r.revoked_at is null and r.superseded_at is null and r.terminated_at is null) desc,r.created_at desc,r.id desc limit 1;
end;$$;
revoke all on function public.go_irl_my_social020_feed_consent(text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_my_social020_feed_consent(text) to authenticated;
revoke execute on function public.go_irl_my_social019_feed_consent(text) from authenticated;
create function public.go_irl_decide_social020_feed_consent(p_id uuid,p_feed_hash text,p_caption_hash text,p_decision text,p_version text) returns boolean
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor text:=public.go_irl_auth_user_key();r public.int009_social_019_feed_consent_requests%rowtype;
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or actor is null then raise exception 'social019_auth';end if;
 select * into r from public.int009_social_019_feed_consent_requests where id=p_id and owner_user_key=actor for update;
 if not found or r.feed_sha256 is distinct from p_feed_hash or r.caption_sha256 is distinct from p_caption_hash or r.consent_version is distinct from p_version then raise exception 'social019_request';end if;
 if p_decision='revoke' then
   update public.int009_social_019_feed_consent_requests set revoked_at=coalesce(revoked_at,now()) where id=r.id;return true;
 end if;
 if p_decision is distinct from 'accept' or r.consent_version<>'meta-social-feed-only-lifetime-v1' or not public.int009_social_019_is_current(r.id) then raise exception 'social019_stale';end if;
 if r.consented_at is null then update public.int009_social_019_feed_consent_requests set consented_at=now() where id=r.id;end if;
 return true;
end;$$;
revoke all on function public.go_irl_decide_social020_feed_consent(uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_decide_social020_feed_consent(uuid,text,text,text,text) to authenticated;
revoke execute on function public.go_irl_decide_social019_feed_consent(uuid,text,text,text) from authenticated;
create function public.int009_social_020_admin_status(p_profile_id uuid,p_admin text) returns table(id uuid,feed_sha256 text,caption_sha256 text,expires_at timestamptz,consented_at timestamptz,revoked_at timestamptz,is_current boolean,consent_version text,superseded_at timestamptz,terminated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 return query select r.id,r.feed_sha256,r.caption_sha256,r.expires_at,r.consented_at,r.revoked_at,public.int009_social_019_is_current(r.id),r.consent_version,r.superseded_at,r.terminated_at from public.int009_social_019_feed_consent_requests r where r.profile_id=p_profile_id order by (r.revoked_at is null and r.superseded_at is null and r.terminated_at is null) desc,r.created_at desc,r.id desc limit 1;
end;$$;
revoke all on function public.int009_social_020_admin_status(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_020_admin_status(uuid,text) to service_role;
-- Closing the cabinet permanently ends this authorization even if it is reopened before the worker runs.
create function public.int009_social_020_terminate_on_profile() returns trigger language plpgsql security definer set search_path='' as $$begin
 if new.owner_user_key is distinct from old.owner_user_key or new.management_state is distinct from 'master_managed' or new.publication_state is distinct from 'published' or new.admin_disabled_at is not null or new.admin_archived_at is not null then
 update public.int009_social_019_feed_consent_requests set terminated_at=now() where profile_id=new.id and revoked_at is null and superseded_at is null and terminated_at is null and consent_version='meta-social-feed-only-lifetime-v1'; end if;
 return new;
end;$$;
revoke all on function public.int009_social_020_terminate_on_profile() from public,anon,authenticated,service_role;
create trigger social020_terminate_on_profile after update of owner_user_key,management_state,publication_state,admin_disabled_at,admin_archived_at on public.beauty_professional_profiles for each row execute function public.int009_social_020_terminate_on_profile();
-- Cancel an unsent notice when the master has already made a decision or its request was closed.
create function public.int009_social_020_close_notice() returns trigger language plpgsql security definer set search_path='' as $$begin
 if new.consented_at is not null or new.revoked_at is not null or new.superseded_at is not null or new.terminated_at is not null then
 update public.event_notifications set status='cancelled',updated_at=now() where delivery_key='social020-consent:'||new.id::text and status in ('scheduled','failed');end if;
 if new.revoked_at is not null or new.superseded_at is not null or new.terminated_at is not null then update public.int009_social_008_master_campaigns set revoked_at=coalesce(revoked_at,now()) where id=new.id and consent_version='meta-social-feed-only-lifetime-v1';end if;
 return new;
end;$$;
revoke all on function public.int009_social_020_close_notice() from public,anon,authenticated,service_role;
create trigger social020_close_notice after update of consented_at,revoked_at,superseded_at,terminated_at on public.int009_social_019_feed_consent_requests for each row execute function public.int009_social_020_close_notice();
-- Previous timed evidence remains bounded; no lifetime evidence can be mistaken for a finite grant.
create or replace function public.int009_social_019_verified_owner_consent(p_id uuid)
returns table(id uuid,profile_id uuid,owner_evidence_id uuid,catalog_fingerprint text,feed_sha256 text,caption text,caption_sha256 text,consented_at timestamptz,valid_until timestamptz)
language sql stable security definer set search_path='' as $$
 select r.id,r.profile_id,r.owner_evidence_id,r.catalog_fingerprint,r.feed_sha256,r.caption,r.caption_sha256,r.consented_at,r.consented_at+interval '14 days'
 from public.int009_social_019_feed_consent_requests r where r.id=p_id and r.consented_at is not null and r.consent_version='meta-social-feed-only-exact-v1' and public.int009_social_019_is_current(r.id)
$$;
create function public.int009_social_020_verified_owner_consent(p_id uuid)
returns table(id uuid,profile_id uuid,owner_evidence_id uuid,catalog_fingerprint text,feed_sha256 text,caption text,caption_sha256 text,consented_at timestamptz,valid_until timestamptz)
language sql stable security definer set search_path='' as $$
 select r.id,r.profile_id,r.owner_evidence_id,r.catalog_fingerprint,r.feed_sha256,r.caption,r.caption_sha256,r.consented_at,null::timestamptz
 from public.int009_social_019_feed_consent_requests r where r.id=p_id and r.consented_at is not null and r.consent_version='meta-social-feed-only-lifetime-v1' and public.int009_social_019_is_current(r.id)
$$;
revoke all on function public.int009_social_020_verified_owner_consent(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_020_verified_owner_consent(uuid) to service_role;
-- A finite timestamp is a compatibility sentinel for the existing relay only, never displayed as a campaign deadline.
alter table public.int009_social_008_master_campaigns drop constraint int009_social_008_master_campaigns_consent_version_check,drop constraint int009_social_008_master_campaigns_check,
 add constraint social020_campaign_version check(consent_version in ('meta-social-4placements-v1','meta-social-feed-only-lifetime-v1')),
 add constraint social020_campaign_period check((consent_version='meta-social-4placements-v1' and ends_at-starts_at between interval '1 day' and interval '30 days') or (consent_version='meta-social-feed-only-lifetime-v1' and ends_at='9999-12-31T00:00:00Z'::timestamptz and launch_media_kind is null));
-- Old four-placement creation is disabled for new master campaigns. Other category publication and existing records are untouched.
revoke insert on public.int009_social_008_master_campaigns from authenticated;
revoke insert(profile_id,service_id,accept_social_placements,starts_at,ends_at) on public.int009_social_008_master_campaigns from authenticated;
revoke execute on function public.go_irl_stage_master_social_launch(text,text,text,text,text,text,text,integer,integer,jsonb,boolean) from authenticated;
create table public.int009_social_020_campaign_bindings(campaign_id uuid primary key references public.int009_social_008_master_campaigns(id) on delete restrict, request_id uuid not null unique references public.int009_social_019_feed_consent_requests(id) on delete restrict, verification_id uuid not null unique, moderator_user_key text not null, verified_at timestamptz not null default now(),check(campaign_id=request_id));
alter table public.int009_social_020_campaign_bindings enable row level security;
revoke all on public.int009_social_020_campaign_bindings from public,anon,authenticated,service_role;
create function public.int009_social_020_enroll_lifetime(p_request_id uuid,p_feed_hash text,p_caption_hash text,p_admin text,p_media_rights_confirmed boolean) returns uuid
language plpgsql security definer set search_path='' set timezone='UTC' as $$declare r public.int009_social_019_feed_consent_requests%rowtype;service_id uuid;verification uuid:=gen_random_uuid();begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 if p_media_rights_confirmed is distinct from true then raise exception 'social020_rights_required';end if;
 select * into r from public.int009_social_019_feed_consent_requests where id=p_request_id for share;
 if not found or r.consent_version<>'meta-social-feed-only-lifetime-v1' or r.consented_at is null or not public.int009_social_019_is_current(r.id) or r.feed_sha256 is distinct from p_feed_hash or r.caption_sha256 is distinct from p_caption_hash then raise exception 'social020_exact_consent_required';end if;
 perform pg_advisory_xact_lock(hashtextextended(r.profile_id::text,8008));
 if exists(select 1 from public.int009_social_020_campaign_bindings b where b.request_id=r.id) then return r.id;end if;
 if exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=r.profile_id and c.revoked_at is null and c.ends_at>now()) then raise exception 'social020_active_campaign';end if;
 select s.id into service_id from public.beauty_professional_services s where s.profile_id=r.profile_id and s.active and not s.archived and s.currency='CZK' and s.price_czk>0 order by s.price_czk,s.id limit 1;
 if service_id is null or not public.int009_social_019_is_current(r.id) then raise exception 'social020_service_required';end if;
 insert into public.int009_social_008_master_campaigns(id,profile_id,service_id,consent_user_key,consented_at,consent_version,accept_social_placements,starts_at,ends_at,verified_at,verification_evidence_id,verified_real_local_profile) values(r.id,r.profile_id,service_id,r.owner_user_key,r.consented_at,'meta-social-feed-only-lifetime-v1',true,r.consented_at,'9999-12-31T00:00:00Z',now(),verification,true);
 insert into public.int009_social_020_campaign_bindings(campaign_id,request_id,verification_id,moderator_user_key) values(r.id,r.id,verification,p_admin);
 insert into public.int009_social_017_feed_rights(campaign_id,feed_sha256,verification_evidence_id) values(r.id,r.feed_sha256,verification);
 return r.id;
end;$$;
revoke all on function public.int009_social_020_enroll_lifetime(uuid,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_020_enroll_lifetime(uuid,text,text,text,boolean) to service_role;
create or replace function public.int009_social_017_manual_master_evidence(p_campaign_id uuid)
returns table(campaign_id uuid,profile_id uuid,service_id uuid,profession text,catalog_fingerprint text,feed_sha256 text)
language sql stable security definer set search_path='' set timezone='UTC' as $$
 select c.id,p.id,s.id,s.specialization,
 encode(sha256(convert_to(jsonb_build_object('profile_updated',p.updated_at,'services',
   (select jsonb_agg(jsonb_build_array(a.id,a.specialization,a.service_name_i18n->>'cs',a.price_kind,a.price_czk,a.currency,a.duration_minutes,a.updated_at) order by a.id)
    from public.beauty_professional_services a where a.profile_id=p.id and a.active and not a.archived)
 )::text,'UTF8')),'hex'),f.feed_sha256
 from public.int009_social_008_master_campaigns c
 join public.int009_social_017_feed_rights f on f.campaign_id=c.id
 join public.beauty_professional_profiles p on p.id=c.profile_id
 join public.beauty_professional_services s on s.id=c.service_id and s.profile_id=p.id
 where c.id=p_campaign_id and c.launch_media_kind is null
 and (c.consent_version='meta-social-4placements-v1' or (c.consent_version='meta-social-feed-only-lifetime-v1' and exists(
 select 1 from public.int009_social_020_campaign_bindings b join public.int009_social_019_feed_consent_requests r on r.id=b.request_id
 where b.campaign_id=c.id and b.verification_id=f.verification_evidence_id and b.verification_id=c.verification_evidence_id and r.profile_id=p.id and r.owner_user_key=c.consent_user_key and r.consented_at=c.consented_at and r.feed_sha256=f.feed_sha256 and r.catalog_fingerprint=public.int009_social_019_catalog_fingerprint(p.id) and public.int009_social_019_is_current(r.id))))
 and c.revoked_at is null and c.accept_social_placements and c.starts_at<=now() and c.ends_at>now()
 and f.revoked_at is null and f.verified_at>=c.consented_at and f.verified_at<=now()
 and c.verified_real_local_profile and c.verified_at>=c.consented_at and c.verified_at<=now() and c.verification_evidence_id is not null
 and p.management_state='master_managed' and p.publication_state='published' and p.city_id='olomouc' and p.owner_user_key=c.consent_user_key
 and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and length(btrim(p.public_location)) between 1 and 70 and p.slug ~ '^[a-z0-9][a-z0-9-]{1,119}$'
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and public.int009_social_016_master_owner_evidence(p.id,c.consent_user_key) is not null
 and s.specialization in ('nails','barber','massage','hairdresser') and s.active and not s.archived and s.currency='CZK' and s.price_czk>0
 and length(btrim(s.service_name_i18n->>'cs')) between 1 and 60
 and not exists(select 1 from public.int009_meta_pilot_placements old where old.event_id in (c.id,p.id) and old.status not in ('removed','expired_verified'))
$$;
create or replace function public.int009_social_017_prepared_feed_source(p_event_id uuid)
returns table(card jsonb) language sql stable security definer set search_path='' set timezone='UTC' as $$
 with cards as (
 select jsonb_build_object(
 'id',c.id,'kind','master','status','published','cityId','olomouc','city','Olomouc','category','services',
 'profileId',p.id,'sourceSlug',p.slug,'occurrenceId',s.id,'sourceUrl','https://go-irl.fun/master/'||e.profession||'/'||p.slug||'/cs',
 'sourceUpdatedAt',greatest(p.updated_at,s.updated_at,f.verified_at,c.consented_at),'startsAt',c.starts_at,'expiresAt',c.ends_at,
 'feedImage','https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/social-prepared/'||c.id::text||'/'||e.feed_sha256||'.jpg',
 'feedSha256',e.feed_sha256,'catalogFingerprint',e.catalog_fingerprint,
 'verificationEvidence',f.verification_evidence_id,'price',s.price_czk::text||' Kč','venue',p.public_location,'dateTime',case when c.consent_version='meta-social-feed-only-lifetime-v1' then 'do odvolání' else 'do '||to_char(c.ends_at at time zone 'Europe/Prague','DD.MM.YYYY HH24:MI') end,
 'locale','cs','translations',jsonb_build_object('cs',jsonb_build_object('title',p.display_name,'description',btrim(s.service_name_i18n->>'cs')),'ru',jsonb_build_object('title',p.display_name,'description',coalesce(nullif(btrim(s.service_name_i18n->>'ru'),''),btrim(s.service_name_i18n->>'cs')))),
 'legacyRetired',true) || case when c.consent_version='meta-social-feed-only-lifetime-v1' then jsonb_build_object('lifetime',true,'ownerCaptionSha256',(select r.caption_sha256 from public.int009_social_019_feed_consent_requests r where r.id=c.id)) else '{}'::jsonb end card
 from public.int009_social_017_manual_master_evidence(p_event_id) e
 join public.int009_social_008_master_campaigns c on c.id=e.campaign_id
 join public.int009_social_017_feed_rights f on f.campaign_id=c.id
 join public.beauty_professional_profiles p on p.id=e.profile_id
 join public.beauty_professional_services s on s.id=e.service_id
 )
 select cards.card||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(cards.card::text,'UTF8')),'hex')) from cards
$$;
-- Even direct bounded relay enqueue cannot use altered owner-approved caption or send Stories.
create function public.int009_social_020_guard_relay() returns trigger language plpgsql security definer set search_path='' as $$declare r public.int009_social_019_feed_consent_requests%rowtype;begin
 if not exists(select 1 from public.int009_social_008_master_campaigns c where c.id=new.event_id and c.consent_version='meta-social-feed-only-lifetime-v1') then return new; end if;
 select * into r from public.int009_social_019_feed_consent_requests where id=new.event_id;
 if not found or not public.int009_social_019_is_current(r.id) or new.approval_manifest->'preparedFeed' is distinct from 'true'::jsonb or new.approval_manifest->>'feedSha256' is distinct from r.feed_sha256 or encode(sha256(convert_to(coalesce(new.approval_manifest->>'caption',''),'UTF8')),'hex') is distinct from r.caption_sha256 or new.event_expires_at is distinct from '9999-12-31T00:00:00Z'::timestamptz or (new.placement like '%_story' and new.status<>'cancelled') then raise exception 'social020_relay_scope';end if;
 return new;
end;$$;
revoke all on function public.int009_social_020_guard_relay() from public,anon,authenticated,service_role;
create trigger social020_guard_relay before insert on public.int009_meta_social_relay for each row execute function public.int009_social_020_guard_relay();
commit;
