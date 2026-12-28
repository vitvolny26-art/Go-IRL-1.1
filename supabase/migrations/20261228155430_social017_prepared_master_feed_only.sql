-- SOCIAL017 FEED ONLY. Migration: prepared master feed intake.
-- Story assets are not uploaded or required. Two cancelled ledger placeholders
-- preserve the existing four-row invariant and prevent any Story provider POST.
begin;
-- Exact feed-only media-rights evidence; no client or private master data.
-- Verified moderator may register a single immutable SHA for a master-consented
-- campaign. No overwrites of hash or existing campaign/owner consent.
create table public.int009_social_017_feed_rights (
 campaign_id uuid primary key references public.int009_social_008_master_campaigns(id) on delete restrict,
 feed_sha256 text not null check(feed_sha256 ~ '^[a-f0-9]{64}$'),
 verification_evidence_id uuid not null,
 verified_at timestamptz not null default now(),
 revoked_at timestamptz,
 check(revoked_at is null or revoked_at>=verified_at)
);
alter table public.int009_social_017_feed_rights enable row level security;
revoke all on public.int009_social_017_feed_rights from public,anon,authenticated,service_role;
grant select on public.int009_social_017_feed_rights to service_role;
grant insert(campaign_id,feed_sha256,verification_evidence_id) on public.int009_social_017_feed_rights to service_role;
grant update(revoked_at) on public.int009_social_017_feed_rights to service_role;

create function public.int009_social_017_manual_master_evidence(p_campaign_id uuid)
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
revoke all on function public.int009_social_017_manual_master_evidence(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_017_manual_master_evidence(uuid) to service_role;

-- A new exact source, avoiding old four-placement media and legacy alias.
create function public.int009_social_017_prepared_feed_source(p_event_id uuid)
returns table(card jsonb) language sql stable security definer set search_path='' set timezone='UTC' as $$
 with cards as (
 select jsonb_build_object(
 'id',c.id,'kind','master','status','published','cityId','olomouc','city','Olomouc','category','services',
 'profileId',p.id,'sourceSlug',p.slug,'occurrenceId',s.id,'sourceUrl','https://go-irl.fun/master/'||e.profession||'/'||p.slug||'/cs',
 'sourceUpdatedAt',greatest(p.updated_at,s.updated_at,f.verified_at,c.consented_at),'startsAt',c.starts_at,'expiresAt',c.ends_at,
 'feedImage','https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/authenticated/activity-share-cards/social-prepared/'||c.id::text||'/'||e.feed_sha256||'.jpg',
 'feedSha256',e.feed_sha256,'catalogFingerprint',e.catalog_fingerprint,
 'verificationEvidence',f.verification_evidence_id,'price',s.price_czk::text||' Kč','venue',p.public_location,'dateTime','do '||to_char(c.ends_at at time zone 'Europe/Prague','DD.MM.YYYY HH24:MI'),
 'locale','cs','translations',jsonb_build_object('cs',jsonb_build_object('title',p.display_name,'description',btrim(s.service_name_i18n->>'cs')),'ru',jsonb_build_object('title',p.display_name,'description',coalesce(nullif(btrim(s.service_name_i18n->>'ru'),''),btrim(s.service_name_i18n->>'cs')))),
 'legacyRetired',true) card
 from public.int009_social_017_manual_master_evidence(p_event_id) e
 join public.int009_social_008_master_campaigns c on c.id=e.campaign_id
 join public.int009_social_017_feed_rights f on f.campaign_id=c.id
 join public.beauty_professional_profiles p on p.id=e.profile_id
 join public.beauty_professional_services s on s.id=e.service_id
 )
 select cards.card||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(cards.card::text,'UTF8')),'hex')) from cards
$$;
revoke all on function public.int009_social_017_prepared_feed_source(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_017_prepared_feed_source(uuid) to service_role;

create function public.int009_social_017_auto_masters()
returns table(card jsonb) language sql stable security invoker set search_path='' as $$
 select x.card from public.int009_social_008_masters(null) x
 join public.int009_social_008_master_campaigns c on c.id=(x.card->>'id')::uuid
 where c.launch_media_kind is not null
$$;
revoke all on function public.int009_social_017_auto_masters() from public,anon,authenticated,service_role;
grant execute on function public.int009_social_017_auto_masters() to service_role;

create function public.int009_enqueue_social_017_prepared_master(p_event_id uuid,p_revision text,p_expires_at timestamptz,p_manifest jsonb)
returns table(placement text,status text) language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare c jsonb; p_id uuid; s_id uuid; canonical text; evidence record;
begin
 if p_event_id is null or p_revision is null or p_revision !~ '^social-003-[a-z0-9-]{8,48}$' or
 p_expires_at is null or p_expires_at<=now()+interval '1 minute' or jsonb_typeof(p_manifest) is distinct from 'object' or
 p_manifest->>'sourceKind' is distinct from 'master' or p_manifest->'preparedFeed' is distinct from 'true'::jsonb or
 p_revision !~ '^social-003-prepared-[a-f0-9]{32}$' or p_manifest->>'locale' is distinct from 'cs' or
 coalesce(p_manifest->>'catalogFingerprint','') !~ '^[a-f0-9]{64}$' or
 p_manifest->>'storySha256' is distinct from '' or coalesce(p_manifest->>'reviewKey','') !~ '^s0review-[0-9]{1,20}$' or
 coalesce(p_manifest->>'locale','') not in ('ru','uk','cs','en','pl','sk') or
 coalesce(p_manifest->>'feedSha256','') !~ '^[a-f0-9]{64}$' or p_manifest->>'storySha256' is distinct from '' or
 coalesce(p_manifest->>'sourceFingerprint','') !~ '^[a-f0-9]{64}$' or
 length(coalesce(p_manifest->>'caption','')) not between 1 and 2200 or p_manifest->>'approvedAt' is null or
 (p_manifest->>'approvedAt')::timestamptz>now()+interval '1 minute' or (p_manifest->>'approvedAt')::timestamptz<=now()-interval '1 day'
 then raise exception 'social_017_invalid_approval'; end if;
 select x.profile_id,x.service_id into p_id,s_id from public.int009_social_008_master_campaigns x where x.id=p_event_id for share;
 if not found then raise exception 'social_008_master_campaign_missing'; end if;
 -- Serialize campaigns of the same master without additional lock infrastructure.
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,8008));
 perform 1 from public.beauty_professional_profiles p where p.id=p_id for share;
 perform 1 from public.beauty_professional_services s where s.id=s_id for share;
 select x.card into c from public.int009_social_017_prepared_feed_source(p_event_id) x;
 if c is null or c->>'sourceFingerprint' is distinct from p_manifest->>'sourceFingerprint' or
 c->>'sourceSlug' is distinct from p_manifest->>'sourceSlug' or c->>'occurrenceId' is distinct from p_manifest->>'occurrenceId' or
 (c->>'sourceUpdatedAt')::timestamptz is distinct from (p_manifest->>'sourceUpdatedAt')::timestamptz or
 (c->>'expiresAt')::timestamptz is distinct from p_expires_at
 then raise exception 'social_008_source_changed_or_expiry_mismatch'; end if;
 if c->>'legacyRetired' is distinct from 'true' then raise exception 'social_008_legacy_publication_active'; end if;
 select * into evidence from public.int009_social_017_manual_master_evidence(p_event_id);
 if not found or evidence.profile_id<>p_id or evidence.service_id<>s_id
  or evidence.profession is distinct from p_manifest->>'masterProfession'
  or evidence.catalog_fingerprint is distinct from p_manifest->>'catalogFingerprint' or evidence.feed_sha256 is distinct from p_manifest->>'feedSha256'
 then raise exception 'social_017_owner_consent_media_or_catalog_changed';end if;
 canonical:='https://go-irl.fun/master/'||evidence.profession||'/'||(c->>'sourceSlug')||'/cs';
 if not exists(select 1 from regexp_split_to_table(p_manifest->>'caption','[[:space:]]+') part where part=canonical)
 or (select count(*) from regexp_matches(p_manifest->>'caption','https?://[^[:space:]]+','gi'))<>1
 then raise exception 'social_008_canonical_link_required'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision and
 (r.approval_manifest is distinct from p_manifest or r.event_expires_at<>p_expires_at))
 then raise exception 'social_008_revision_conflict'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision<>p_revision)
 then raise exception 'social_017_campaign_already_has_revision';end if;
 if exists(select 1 from public.int009_meta_social_relay r join public.int009_social_008_master_campaigns mc on mc.id=r.event_id
 where mc.profile_id=p_id and (r.event_id<>p_event_id or r.revision<>p_revision)
 and r.status not in ('removed','expired_verified','cancelled'))
 then raise exception 'social_008_previous_campaign_active'; end if;
 insert into public.int009_meta_social_relay(event_id,revision,placement,event_expires_at,expires_at,approval_manifest,status)
 select p_event_id,p_revision,x,p_expires_at,p_expires_at,p_manifest,case when x in ('facebook_story','instagram_story') then 'cancelled' else 'queued' end
 from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x on conflict do nothing;
 return query select r.placement,r.status from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision order by r.placement;
end;$$;
revoke all on function public.int009_enqueue_social_017_prepared_master(uuid,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.int009_enqueue_social_017_prepared_master(uuid,text,timestamptz,jsonb) to service_role;

create or replace function public.int009_social_008_reconcile_master()
returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare changed integer;
begin
 with invalid as (
 select distinct r.event_id,r.revision
 from public.int009_meta_social_relay r
 where r.approval_manifest->>'sourceKind'='master' and r.approval_manifest->'preparedFeed' is distinct from 'true'::jsonb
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
-- Reconcile extra catalog changes and revoked verified owner evidence. Original
-- master reconciliation remains in place for legacy and auto campaigns.
create function public.int009_social_017_reconcile_prepared()
returns integer language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare changed integer;
begin
 with invalid as (
 select distinct r.event_id,r.revision
 from public.int009_meta_social_relay r
 where r.approval_manifest->>'sourceKind'='master' and r.approval_manifest->'preparedFeed'='true'::jsonb
 and (r.status in ('queued','uploaded') or (r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') and r.expires_at>now()))
 and not exists (select 1 from public.int009_social_017_prepared_feed_source(r.event_id) x where x.card->>'sourceFingerprint'=r.approval_manifest->>'sourceFingerprint' and x.card->>'catalogFingerprint'=r.approval_manifest->>'catalogFingerprint' and x.card->>'feedSha256'=r.approval_manifest->>'feedSha256')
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
revoke all on function public.int009_social_017_reconcile_prepared() from public,anon,authenticated,service_role;
grant execute on function public.int009_social_017_reconcile_prepared() to service_role;
commit;
