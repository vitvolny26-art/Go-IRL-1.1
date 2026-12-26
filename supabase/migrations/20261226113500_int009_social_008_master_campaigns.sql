-- SOCIAL008 master campaigns: an empty consent registry, exact source projection
-- and CAS enqueue using existing four-placement relay. No public rows seeded.
create table public.int009_social_008_master_campaigns (
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.beauty_professional_profiles(id) on delete restrict,
 service_id uuid not null references public.beauty_professional_services(id) on delete restrict,
 consent_user_key text not null default public.go_irl_auth_user_key(),
 consented_at timestamptz not null default now(),
 consent_version text not null default 'meta-social-4placements-v1' check (consent_version='meta-social-4placements-v1'),
 accept_social_placements boolean not null check (accept_social_placements),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 revoked_at timestamptz,
 verified_at timestamptz,
 verification_evidence_id uuid,
 -- moderator verifies real independent master, Olomouc, owner-authorized
 -- original photo and both immutable source crops; no automatic promotion.
 verified_real_local_profile boolean not null default false,
 verified_media_rights boolean not null default false,
 feed_source_url text,
 story_source_url text,
 check (ends_at-starts_at between interval '1 day' and interval '30 days'),
 check (starts_at>=consented_at and starts_at<=consented_at+interval '7 days'),
 check (revoked_at is null or revoked_at>=consented_at),
 check (not verified_real_local_profile or (verified_at is not null and verification_evidence_id is not null)),
 check (not verified_media_rights or (verified_at is not null and verification_evidence_id is not null and feed_source_url is not null and story_source_url is not null))
);
create index int009_master_campaign_owner_idx on public.int009_social_008_master_campaigns(profile_id,consent_user_key);
create index int009_master_campaign_active_idx on public.int009_social_008_master_campaigns(ends_at,id) where revoked_at is null and verified_real_local_profile and verified_media_rights;
alter table public.int009_social_008_master_campaigns enable row level security;
revoke all on public.int009_social_008_master_campaigns from public,anon,authenticated,service_role;
-- Only the authenticated owner may create consent; privileged verifier cannot
-- insert or amend consent, dates or profile/service linkage through this grant.
grant select(id,profile_id,service_id,consent_version,accept_social_placements,consented_at,starts_at,ends_at,revoked_at,verified_at,verified_real_local_profile,verified_media_rights) on public.int009_social_008_master_campaigns to authenticated;
grant insert(profile_id,service_id,accept_social_placements,starts_at,ends_at) on public.int009_social_008_master_campaigns to authenticated;
grant update(revoked_at) on public.int009_social_008_master_campaigns to authenticated;
grant select on public.int009_social_008_master_campaigns to service_role;
grant update(verified_at,verification_evidence_id,verified_real_local_profile,verified_media_rights,feed_source_url,story_source_url) on public.int009_social_008_master_campaigns to service_role;
create policy int009_master_consent_read on public.int009_social_008_master_campaigns for select to authenticated
 using (consent_user_key=(select public.go_irl_auth_user_key()) and (select public.go_irl_auth_user_key()) is not null);
create policy int009_master_consent_insert on public.int009_social_008_master_campaigns for insert to authenticated
 with check (consent_user_key=(select public.go_irl_auth_user_key()) and (select public.go_irl_auth_user_key()) is not null
 and accept_social_placements and revoked_at is null and verified_at is null and not verified_real_local_profile and not verified_media_rights
 and profile_id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and exists (select 1 from public.beauty_professional_profiles p
 join public.beauty_professional_services s on s.profile_id=p.id
 where p.id=int009_social_008_master_campaigns.profile_id and s.id=int009_social_008_master_campaigns.service_id and p.owner_user_key=(select public.go_irl_auth_user_key())
 and p.publication_state='published' and p.management_state='master_managed' and p.city_id='olomouc'
 and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and s.active and not s.archived));
create policy int009_master_consent_revoke on public.int009_social_008_master_campaigns for update to authenticated
 using (consent_user_key=(select public.go_irl_auth_user_key()) and (select public.go_irl_auth_user_key()) is not null and revoked_at is null)
 with check (consent_user_key=(select public.go_irl_auth_user_key()) and revoked_at is not null and revoked_at<=now());

create function public.int009_social_008_masters(p_event_id uuid default null)
returns table(card jsonb) language sql stable security invoker set search_path='' set timezone='UTC' as $$
 with eligible as (
 select c.id,c.profile_id,c.service_id,p.slug,p.public_location,p.display_name,s.price_czk,s.duration_minutes,
 c.starts_at,c.ends_at,c.consented_at,c.verified_at,c.feed_source_url,c.story_source_url,c.verification_evidence_id,
 greatest(p.updated_at,s.updated_at,c.verified_at,c.consented_at) as updated_at,t.translations
 from public.int009_social_008_master_campaigns c
 join public.beauty_professional_profiles p on p.id=c.profile_id
 join public.beauty_professional_services s on s.id=c.service_id and s.profile_id=p.id
 join lateral (
 select jsonb_object_agg(l,jsonb_build_object(
  'title',p.display_name||' · '||btrim(s.service_name_i18n->>l),
  'description',btrim(s.service_name_i18n->>l)||' · '||s.duration_minutes::text||' min · '||s.price_czk::text||' Kč')) as translations
 from unnest(array['ru','uk','cs','en','pl','sk']) l
 where length(btrim(s.service_name_i18n->>l)) between 1 and 60
 and length(btrim(p.display_name)||' · '||btrim(s.service_name_i18n->>l)) between 1 and 70
 and (p.display_name||(s.service_name_i18n->>l)) !~ '[[:cntrl:]]'
 having count(*)=6
 ) t on true
 where c.revoked_at is null and c.accept_social_placements and c.starts_at<=now() and c.ends_at>now()
 and (p_event_id is not null or c.ends_at>=now()+interval '24 hours 5 minutes')
 and c.verified_real_local_profile and c.verified_media_rights and c.verified_at>=c.consented_at and c.verified_at<=now()
 and c.verification_evidence_id is not null and p.owner_user_key=c.consent_user_key
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and p.management_state='master_managed' and p.publication_state='published' and p.city_id='olomouc'
 and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and length(btrim(p.public_location)) between 1 and 70 and length(btrim(split_part(p.public_location, ',', 1))) between 1 and 42 and p.public_location !~ '[[:cntrl:]]'
 and p.slug ~ '^[a-z0-9][a-z0-9-]{1,119}$' and s.active and not s.archived
 and s.currency='CZK' and s.price_czk>0 and s.duration_minutes>0
 and c.feed_source_url='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/masters/olomouc/'||c.id::text||'-4x3.jpg'
 and c.story_source_url='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/masters/olomouc/'||c.id::text||'-9x16.jpg'
 and (p_event_id is null or c.id=p_event_id)
 ), cards as (
 select id,profile_id,jsonb_build_object(
 'id',id,'kind','master','status','published','cityId','olomouc','city','Olomouc','category','services',
 'profileId',profile_id,'sourceSlug',slug,'occurrenceId',service_id,
 'sourceUrl','https://go-irl.fun/beauty/'||slug,
 'sourceUpdatedAt',updated_at,'startsAt',starts_at,'expiresAt',ends_at,
 'feedImage',feed_source_url,'storyImage',story_source_url,
 'price',price_czk::text||' Kč','venue',public_location,
 'dateTime','do '||to_char(ends_at at time zone 'Europe/Prague','DD.MM.YYYY HH24:MI'),
 'locale','cs','translations',translations) card from eligible
 )
 select cards.card||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(cards.card::text,'UTF8')),'hex'),'legacyRetired',not exists(select 1 from public.int009_meta_pilot_placements p where p.event_id in (cards.id,cards.profile_id) and p.status not in ('removed','expired_verified')))
 from cards order by (cards.card->>'expiresAt')::timestamptz,id
$$;
revoke all on function public.int009_social_008_masters(uuid) from public,anon,authenticated;
grant execute on function public.int009_social_008_masters(uuid) to service_role;

create function public.int009_enqueue_social_008_master(p_event_id uuid,p_revision text,p_expires_at timestamptz,p_manifest jsonb)
returns table(placement text,status text) language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare c jsonb; p_id uuid; s_id uuid; canonical text;
begin
 if p_event_id is null or p_revision is null or p_revision !~ '^social-003-[a-z0-9-]{8,48}$' or
 p_expires_at is null or p_expires_at<now()+interval '24 hours 5 minutes' or jsonb_typeof(p_manifest) is distinct from 'object' or
 p_manifest->>'sourceKind' is distinct from 'master' or coalesce(p_manifest->>'reviewKey','') !~ '^s0review-[0-9]{1,20}$' or
 coalesce(p_manifest->>'locale','') not in ('ru','uk','cs','en','pl','sk') or
 coalesce(p_manifest->>'feedSha256','') !~ '^[a-f0-9]{64}$' or coalesce(p_manifest->>'storySha256','') !~ '^[a-f0-9]{64}$' or
 coalesce(p_manifest->>'sourceFingerprint','') !~ '^[a-f0-9]{64}$' or
 length(coalesce(p_manifest->>'caption','')) not between 1 and 2200 or p_manifest->>'approvedAt' is null or
 (p_manifest->>'approvedAt')::timestamptz>now()+interval '1 minute' or (p_manifest->>'approvedAt')::timestamptz<=now()-interval '1 day'
 then raise exception 'social_008_invalid_approval'; end if;
 select x.profile_id,x.service_id into p_id,s_id from public.int009_social_008_master_campaigns x where x.id=p_event_id for share;
 if not found then raise exception 'social_008_master_campaign_missing'; end if;
 -- Serialize campaigns of the same master without additional lock infrastructure.
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,8008));
 perform 1 from public.beauty_professional_profiles p where p.id=p_id for share;
 perform 1 from public.beauty_professional_services s where s.id=s_id for share;
 select x.card into c from public.int009_social_008_masters(p_event_id) x;
 if c is null or c->>'sourceFingerprint' is distinct from p_manifest->>'sourceFingerprint' or
 c->>'sourceSlug' is distinct from p_manifest->>'sourceSlug' or c->>'occurrenceId' is distinct from p_manifest->>'occurrenceId' or
 (c->>'sourceUpdatedAt')::timestamptz is distinct from (p_manifest->>'sourceUpdatedAt')::timestamptz or
 (c->>'expiresAt')::timestamptz is distinct from p_expires_at
 then raise exception 'social_008_source_changed_or_expiry_mismatch'; end if;
 if c->>'legacyRetired' is distinct from 'true' then raise exception 'social_008_legacy_publication_active'; end if;
 canonical:=c->>'sourceUrl';
 if not exists(select 1 from regexp_split_to_table(p_manifest->>'caption','[[:space:]]+') part where part=canonical)
 then raise exception 'social_008_canonical_link_required'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision and
 (r.approval_manifest is distinct from p_manifest or r.event_expires_at<>p_expires_at))
 then raise exception 'social_008_revision_conflict'; end if;
 if exists(select 1 from public.int009_meta_social_relay r join public.int009_social_008_master_campaigns mc on mc.id=r.event_id
 where mc.profile_id=p_id and (r.event_id<>p_event_id or r.revision<>p_revision)
 and r.status not in ('removed','expired_verified','cancelled'))
 then raise exception 'social_008_previous_campaign_active'; end if;
 insert into public.int009_meta_social_relay(event_id,revision,placement,event_expires_at,expires_at,approval_manifest)
 select p_event_id,p_revision,x,p_expires_at,p_expires_at,p_manifest
 from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x on conflict do nothing;
 return query select r.placement,r.status from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision order by r.placement;
end;$$;
revoke all on function public.int009_enqueue_social_008_master(uuid,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.int009_enqueue_social_008_master(uuid,text,timestamptz,jsonb) to service_role;

-- Existing cron calls this before normal expiry. Revoke/unpublish/price/photo
-- changes cancel untouched placements, make verified feed receipts due now.
-- In-flight claims are never overwritten. An existing story remains subject to
-- verified natural expiry; do not claim an undocumented early-delete operation.
create function public.int009_social_008_reconcile_master()
returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare changed integer;
begin
 with invalid as (
 select distinct r.event_id,r.revision
 from public.int009_meta_social_relay r
 where r.approval_manifest->>'sourceKind'='master'
 and (r.status in ('queued','uploaded') or (r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') and r.expires_at>now()))
 and not exists (select 1 from public.int009_social_008_masters(r.event_id) x
 where x.card->>'sourceFingerprint'=r.approval_manifest->>'sourceFingerprint' and (x.card->>'expiresAt')::timestamptz=r.event_expires_at)
 )
 update public.int009_meta_social_relay r set
 status=case when r.status in ('queued','uploaded') and r.provider_id is null then 'cancelled' else r.status end,
 expires_at=case when r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') then least(r.expires_at,now()) else r.expires_at end,
 updated_at=now()
 from invalid i where r.event_id=i.event_id and r.revision=i.revision and (
 (r.status in ('queued','uploaded') and r.provider_id is null) or
 (r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') and r.expires_at>now()));
 get diagnostics changed=row_count;
 return changed;
end;$$;
revoke all on function public.int009_social_008_reconcile_master() from public,anon,authenticated;
grant execute on function public.int009_social_008_reconcile_master() to service_role;

