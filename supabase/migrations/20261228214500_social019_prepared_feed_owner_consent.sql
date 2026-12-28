-- Separate, exact feed-only consent. Does not create campaigns or queue placements.
begin;
create table public.int009_social_019_feed_consent_requests (
 id uuid primary key,
 profile_id uuid not null references public.beauty_professional_profiles(id) on delete restrict,
 owner_user_key text not null,
 owner_evidence_id uuid not null,
 catalog_fingerprint text not null check(catalog_fingerprint ~ '^[a-f0-9]{64}$'),
 feed_sha256 text not null check(feed_sha256 ~ '^[a-f0-9]{64}$'),
 caption text not null check(length(caption) between 1 and 2200),
 consent_version text not null default 'meta-social-feed-only-exact-v1' check(consent_version='meta-social-feed-only-exact-v1'),
 caption_sha256 text not null check(caption_sha256 ~ '^[a-f0-9]{64}$'),
 created_by text not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 consented_at timestamptz,
 revoked_at timestamptz,
 check(expires_at=created_at+interval '7 days'),
 check(consented_at is null or consented_at between created_at and expires_at),
 check(revoked_at is null or revoked_at>=created_at)
);
alter table public.int009_social_019_feed_consent_requests enable row level security;
revoke all on public.int009_social_019_feed_consent_requests from public,anon,authenticated,service_role;
create unique index social019_one_open on public.int009_social_019_feed_consent_requests(profile_id) where revoked_at is null;

create function public.int009_social_019_catalog_fingerprint(p_id uuid) returns text
language sql stable security definer set search_path='' set timezone='UTC' as $$
 select encode(sha256(convert_to(jsonb_build_object('profile_updated',p.updated_at,'services',
   (select jsonb_agg(jsonb_build_array(a.id,a.specialization,a.service_name_i18n->>'cs',a.price_kind,a.price_czk,a.currency,a.duration_minutes,a.updated_at) order by a.id)
    from public.beauty_professional_services a where a.profile_id=p.id and a.active and not a.archived))::text,'UTF8')),'hex')
 from public.beauty_professional_profiles p where p.id=p_id
$$;
revoke all on function public.int009_social_019_catalog_fingerprint(uuid) from public,anon,authenticated,service_role;

create function public.int009_social_019_is_current(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.int009_social_019_feed_consent_requests r
 join public.beauty_professional_profiles p on p.id=r.profile_id
 where r.id=p_id and r.revoked_at is null and p.owner_user_key=r.owner_user_key
 and p.management_state='master_managed' and p.publication_state='published' and p.admin_disabled_at is null and p.admin_archived_at is null
 and p.city_id='olomouc' and public.int009_social_019_catalog_fingerprint(p.id)=r.catalog_fingerprint
 and public.int009_social_016_master_owner_evidence(p.id,r.owner_user_key)=r.owner_evidence_id
 and ((r.consented_at is null and r.expires_at>now()) or (r.consented_at is not null and r.consented_at+interval '14 days'>now())))
$$;
revoke all on function public.int009_social_019_is_current(uuid) from public,anon,authenticated,service_role;

create function public.int009_social_019_prepare(p_id uuid,p_profile_id uuid,p_owner text,p_hash text,p_caption text,p_admin text) returns uuid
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
 update public.int009_social_019_feed_consent_requests r set revoked_at=now() where r.profile_id=p.id and r.revoked_at is null and ((r.consented_at is null and r.expires_at<=now()) or (r.consented_at is not null and r.consented_at+interval '14 days'<=now()));
 if exists(select 1 from public.int009_social_019_feed_consent_requests r where r.profile_id=p.id and r.revoked_at is null) then raise exception 'social019_request_exists';end if;
 insert into public.int009_social_019_feed_consent_requests(id,profile_id,owner_user_key,owner_evidence_id,catalog_fingerprint,feed_sha256,caption,caption_sha256,created_by,expires_at) values(p_id,p.id,p.owner_user_key,evidence,public.int009_social_019_catalog_fingerprint(p.id),p_hash,p_caption,encode(sha256(convert_to(p_caption,'UTF8')),'hex'),p_admin,now()+interval '7 days');
 return p_id;
end;$$;
revoke all on function public.int009_social_019_prepare(uuid,uuid,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_019_prepare(uuid,uuid,text,text,text,text) to service_role;

create function public.go_irl_my_social019_feed_consent(p_slug text)
returns table(id uuid,feed_sha256 text,caption text,caption_sha256 text,expires_at timestamptz,consented_at timestamptz,revoked_at timestamptz,is_current boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or public.go_irl_auth_user_key() is null then raise exception 'social019_auth';end if;
 return query select r.id,r.feed_sha256,r.caption,r.caption_sha256,r.expires_at,r.consented_at,r.revoked_at,public.int009_social_019_is_current(r.id)
 from public.int009_social_019_feed_consent_requests r join public.beauty_professional_profiles p on p.id=r.profile_id
 where p.slug=p_slug and r.owner_user_key=p.owner_user_key and r.owner_user_key=public.go_irl_auth_user_key() order by r.created_at desc limit 1;
end;$$;
revoke all on function public.go_irl_my_social019_feed_consent(text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_my_social019_feed_consent(text) to authenticated;

create function public.go_irl_decide_social019_feed_consent(p_id uuid,p_feed_hash text,p_caption_hash text,p_decision text) returns boolean
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare actor text:=public.go_irl_auth_user_key();r public.int009_social_019_feed_consent_requests%rowtype;
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or actor is null then raise exception 'social019_auth';end if;
 select * into r from public.int009_social_019_feed_consent_requests where id=p_id and owner_user_key=actor for update;
 if not found or r.feed_sha256 is distinct from p_feed_hash or r.caption_sha256 is distinct from p_caption_hash then raise exception 'social019_request';end if;
 if p_decision='revoke' then
   update public.int009_social_019_feed_consent_requests set revoked_at=coalesce(revoked_at,now()) where id=r.id;return true;
 end if;
 if p_decision is distinct from 'accept' or not public.int009_social_019_is_current(r.id) then raise exception 'social019_stale';end if;
 if r.consented_at is null then update public.int009_social_019_feed_consent_requests set consented_at=now() where id=r.id;end if;
 return true;
end;$$;
revoke all on function public.go_irl_decide_social019_feed_consent(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_decide_social019_feed_consent(uuid,text,text,text) to authenticated;

create function public.go_irl_social019_can_read_asset(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge' and exists(
 select 1 from public.int009_social_019_feed_consent_requests r join public.beauty_professional_profiles p on p.id=r.profile_id
 where p_path='social-consent/'||r.id::text||'/'||r.feed_sha256||'.jpg' and r.owner_user_key=p.owner_user_key and r.owner_user_key=public.go_irl_auth_user_key() and public.int009_social_019_is_current(r.id))
$$;
revoke all on function public.go_irl_social019_can_read_asset(text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_social019_can_read_asset(text) to authenticated;
create policy social019_owner_exact_asset on storage.objects for select to authenticated using(bucket_id='activity-share-cards' and public.go_irl_social019_can_read_asset(name));

create function public.int009_social_019_admin_status(p_profile_id uuid,p_admin text) returns table(id uuid,feed_sha256 text,caption_sha256 text,expires_at timestamptz,consented_at timestamptz,revoked_at timestamptz,is_current boolean)
language plpgsql stable security definer set search_path='' as $$begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 return query select r.id,r.feed_sha256,r.caption_sha256,r.expires_at,r.consented_at,r.revoked_at,public.int009_social_019_is_current(r.id) from public.int009_social_019_feed_consent_requests r where r.profile_id=p_profile_id order by r.created_at desc limit 1;
end;$$;
revoke all on function public.int009_social_019_admin_status(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_019_admin_status(uuid,text) to service_role;
-- Handoff to a later moderator workflow: explicit owner evidence only, no campaign or publishing.
create function public.int009_social_019_verified_owner_consent(p_id uuid)
returns table(id uuid,profile_id uuid,owner_evidence_id uuid,catalog_fingerprint text,feed_sha256 text,caption text,caption_sha256 text,consented_at timestamptz,valid_until timestamptz)
language sql stable security definer set search_path='' as $$
 select r.id,r.profile_id,r.owner_evidence_id,r.catalog_fingerprint,r.feed_sha256,r.caption,r.caption_sha256,r.consented_at,r.consented_at+interval '14 days'
 from public.int009_social_019_feed_consent_requests r where r.id=p_id and r.consented_at is not null and public.int009_social_019_is_current(r.id)
$$;
revoke all on function public.int009_social_019_verified_owner_consent(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_019_verified_owner_consent(uuid) to service_role;
commit;
