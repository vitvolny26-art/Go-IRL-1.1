-- SOCIAL016: explicit first-launch consent in the existing owner cabinet.
-- No campaigns are seeded. Ordinary GO IRL publication does not itself authorize ads.
alter table public.int009_social_008_master_campaigns
 add column launch_media_kind text check (launch_media_kind in ('photo','cover')),
 add column launch_source_key text,
 add column launch_photo_object_id uuid,
 add column launch_photo_object_updated_at timestamptz,
 add column launch_profile_updated_at timestamptz,
 add column launch_service_updated_at timestamptz,
 add constraint int009_master_launch_shape check (
 (launch_media_kind is null and launch_source_key is null and launch_photo_object_id is null and launch_photo_object_updated_at is null and launch_profile_updated_at is null and launch_service_updated_at is null) or
 (launch_media_kind is not null and launch_source_key is not null and launch_profile_updated_at is not null and launch_service_updated_at is not null and
 ((launch_media_kind='photo' and launch_photo_object_id is not null and launch_photo_object_updated_at is not null) or
 (launch_media_kind='cover' and launch_source_key in ('nails','barber') and launch_photo_object_id is null and launch_photo_object_updated_at is null)))
 );
-- New fields are deliberately not granted to authenticated direct INSERT/UPDATE.
-- Preserve legacy consent rows, but they can never be promoted by the automatic launcher.

create function public.int009_social_016_master_owner_evidence(p_profile_id uuid,p_user_key text)
returns uuid language sql stable security definer set search_path='' as $$
 select e.id from (
  select t.id,t.decided_at as proven_at from public.beauty_workspace_ownership_transfers t
   where t.profile_id=p_profile_id and t.candidate_user_key=p_user_key and t.state='approved'
  union all
  select c.id,c.claimed_at as proven_at from public.beauty_master_onboarding_claims c
   where c.claimed_profile_id=p_profile_id and c.claimed_by_user_key=p_user_key and c.claimed_at is not null and c.revoked_at is null
 ) e order by e.proven_at desc nulls last,e.id limit 1
$$;
revoke all on function public.int009_social_016_master_owner_evidence(uuid,text) from public,anon,authenticated,service_role;

-- Exact source-backed names for the current massage preset. Only fill missing
-- locales when the canonical Czech and Russian pair matches a known service.
-- No generated diagnosis, treatment promise, new service or changed price.
create function public.int009_social_016_master_service_names(p_names jsonb,p_specialization text)
returns jsonb language sql immutable security invoker set search_path='' as $$
 with presets(cs,ru,uk,en,pl,sk) as (values
 ('Sportovní masáž','Спортивный массаж','Спортивний масаж','Sports massage','Masaż sportowy','Športová masáž'),
 ('Regenerační masáž','Оздоровляющий массаж','Відновлювальний масаж','Restorative massage','Masaż regeneracyjny','Regeneračná masáž'),
 ('Regenerační masáž','Восстановительный массаж','Відновлювальний масаж','Restorative massage','Masaż regeneracyjny','Regeneračná masáž'),
 ('Relaxační masáž','Расслабляющий массаж','Розслаблювальний масаж','Relaxing massage','Masaż relaksacyjny','Relaxačná masáž'),
 ('Manuální terapie','Мануальная терапия','Мануальна терапія','Manual therapy','Terapia manualna','Manuálna terapia')
 ), exact as (
 select * from presets x where p_specialization='massage' and x.cs=btrim(p_names->>'cs') and x.ru=btrim(p_names->>'ru')
 )
 select coalesce((select jsonb_build_object(
 'ru',btrim(p_names->>'ru'),'cs',btrim(p_names->>'cs'),
 'uk',coalesce(nullif(btrim(p_names->>'uk'),''),x.uk),'en',coalesce(nullif(btrim(p_names->>'en'),''),x.en),
 'pl',coalesce(nullif(btrim(p_names->>'pl'),''),x.pl),'sk',coalesce(nullif(btrim(p_names->>'sk'),''),x.sk)) from exact x),p_names)
$$;
revoke all on function public.int009_social_016_master_service_names(jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_016_master_service_names(jsonb,text) to service_role;

-- Internal enrollment, reachable only after durable verified owner intent.
create function public.int009_social_016_enroll_master_launch(p_actor text,p_slug text,p_service_key text,p_media_kind text,p_photo_url text,p_expected_object_id uuid,p_expected_object_updated_at timestamptz,p_intent_consented_at timestamptz)
returns table(status text,campaign_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
 v_actor text:=p_actor; p public.beauty_professional_profiles%rowtype;
 s public.beauty_professional_services%rowtype; c public.int009_social_008_master_campaigns%rowtype;
 v_names jsonb; v_source text; v_object_id uuid; v_object_updated timestamptz; v_base constant text:='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/beauty-share-cards/';
begin
 if v_actor is null or p_intent_consented_at is null or p_intent_consented_at>now() or p_intent_consented_at<now()-interval '7 days' then raise exception 'master_launch_auth_required'; end if;
 if p_media_kind not in ('photo','cover') or
 p_slug is null or p_slug !~ '^[a-z0-9][a-z0-9-]{1,119}$' or p_service_key is null or p_service_key !~ '^[A-Za-z0-9._:-]{3,120}$'
 then raise exception 'master_launch_consent_required'; end if;
 select * into p from public.beauty_professional_profiles b where b.slug=p_slug and b.owner_user_key=v_actor for update;
 if not found then raise exception 'master_launch_profile_not_owned'; end if;
 if p.id in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46') or
 p.publication_state<>'published' or p.management_state<>'master_managed' or p.city_id<>'olomouc' or
 p.public_location !~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' or p.public_location ~* 'přerov|prerov' or
 length(btrim(p.public_location)) not between 1 and 70 or length(btrim(split_part(p.public_location,',',1))) not between 1 and 42 or
 public.int009_social_016_master_owner_evidence(p.id,v_actor) is null then raise exception 'master_launch_handoff_or_locality_required'; end if;
 select * into s from public.beauty_professional_services b where b.profile_id=p.id and b.client_key=p_service_key and b.active and not b.archived for share;
 if not found then raise exception 'master_launch_service_or_locales_incomplete'; end if;
 v_names:=public.int009_social_016_master_service_names(s.service_name_i18n,s.specialization);
 if s.currency<>'CZK' or s.price_czk<=0 or s.duration_minutes<=0 or
 (select count(*) from unnest(array['ru','uk','cs','en','pl','sk']) l where length(btrim(v_names->>l)) between 1 and 60 and length(btrim(p.display_name)||' · '||btrim(v_names->>l)) between 1 and 70 and (p.display_name||(v_names->>l)) !~ '[[:cntrl:]]')<>6
 then raise exception 'master_launch_service_or_locales_incomplete'; end if;
 if p_media_kind='photo' then
  if p_photo_url is null or left(p_photo_url,length(v_base))<>v_base or
   not exists(select 1 from jsonb_array_elements(coalesce(p.portfolio,'[]'::jsonb)) a where a->>'id'='beauty-professional-photo' and a->>'image_url'=p_photo_url)
  then raise exception 'master_launch_photo_missing'; end if;
  v_source:=substr(p_photo_url,length(v_base)+1);
  if v_source !~ '^[A-Za-z0-9:_-]+/beauty-portfolio/[a-fA-F0-9-]{36}\.jpg$' or
   split_part(v_source,'/',1)<>regexp_replace(v_actor,'[^a-zA-Z0-9:_-]','_','g') then raise exception 'master_launch_photo_not_owned'; end if;
  select o.id,o.updated_at into v_object_id,v_object_updated from storage.objects o where o.bucket_id='beauty-share-cards' and o.name=v_source and
   o.metadata->>'mimetype'='image/jpeg' and case when o.metadata->>'size' ~ '^[0-9]{1,9}$' then (o.metadata->>'size')::integer between 4 and 8388608 else false end;
  if not found or v_object_updated is null or v_object_id is distinct from p_expected_object_id or v_object_updated is distinct from p_expected_object_updated_at then raise exception 'master_launch_photo_missing'; end if;
 else
  -- Only the checked-in real share + portrait cover pairs are permitted.
  -- Massage has no approved portrait in the current repository; fail closed.
  if p_photo_url is not null or s.specialization not in ('nails','barber') then raise exception 'master_launch_cover_unavailable'; end if;
  v_source:=s.specialization;
 end if;
 -- Profile lock serializes repeats (no duplicate campaign on double click,
 -- timeout replay, same-profile parallel requests or a "save" after publish).
 select * into c from public.int009_social_008_master_campaigns b where b.profile_id=p.id and b.revoked_at is null and b.ends_at>now() order by b.consented_at desc,b.id limit 1;
 if found then
  if c.consent_user_key=v_actor and c.service_id=s.id and c.launch_media_kind=p_media_kind and c.launch_source_key=v_source and
   c.launch_profile_updated_at=p.updated_at and c.launch_service_updated_at=s.updated_at and
   c.launch_photo_object_id is not distinct from v_object_id and c.launch_photo_object_updated_at is not distinct from v_object_updated then
   return query select 'already_queued'::text,c.id,c.ends_at;return;
  end if;
  raise exception 'master_launch_revoke_previous';
 end if;
 insert into public.int009_social_008_master_campaigns(profile_id,service_id,consent_user_key,consented_at,accept_social_placements,starts_at,ends_at,launch_media_kind,launch_source_key,launch_photo_object_id,launch_photo_object_updated_at,launch_profile_updated_at,launch_service_updated_at)
 values(p.id,s.id,v_actor,p_intent_consented_at,true,now(),now()+interval '14 days',p_media_kind,v_source,v_object_id,v_object_updated,p.updated_at,s.updated_at)
 returning * into c;
 return query select 'queued'::text,c.id,c.ends_at;
end;$$;
revoke all on function public.int009_social_016_enroll_master_launch(text,text,text,text,text,uuid,timestamptz,timestamptz) from public,anon,authenticated,service_role;

-- Durable one-shot opt-in. It can be saved while the cabinet is still a draft;
-- the existing scheduled worker enrolls it only after persisted publication.
create table public.int009_social_016_master_launch_intents(
 id uuid primary key default gen_random_uuid(),
 profile_id uuid not null references public.beauty_professional_profiles(id) on delete cascade,
 consent_user_key text not null,
 consented_at timestamptz not null default now(),
 expires_at timestamptz not null,
 consent_version text not null default 'meta-social-launch-14d-v1' check(consent_version='meta-social-launch-14d-v1'),
 service_key text not null,media_kind text not null check(media_kind in ('photo','cover')),photo_url text,
 photo_object_id uuid,photo_object_updated_at timestamptz,
 expected_public_name text not null,expected_public_location text not null,expected_profession text not null,
 expected_price integer not null,expected_duration integer not null,expected_service_names jsonb not null,
 campaign_id uuid references public.int009_social_008_master_campaigns(id) on delete restrict,
 enrolled_at timestamptz,revoked_at timestamptz,
 check(expires_at>consented_at and expires_at<=consented_at+interval '7 days'),
 check((campaign_id is null)=(enrolled_at is null)),
 check((media_kind='photo' and photo_url is not null and photo_object_id is not null and photo_object_updated_at is not null) or (media_kind='cover' and photo_url is null and photo_object_id is null and photo_object_updated_at is null))
);
create unique index int009_master_launch_one_open_intent on public.int009_social_016_master_launch_intents(profile_id) where revoked_at is null;
alter table public.int009_social_016_master_launch_intents enable row level security;
revoke all on public.int009_social_016_master_launch_intents from public,anon,authenticated,service_role;
-- All access goes through narrowly scoped functions; no caller can insert an arbitrary actor.

create function public.go_irl_stage_master_social_launch(p_slug text,p_service_key text,p_media_kind text,p_photo_url text,p_public_name text,p_public_location text,p_profession text,p_price integer,p_duration integer,p_service_names jsonb,p_confirmed boolean)
returns table(status text,intent_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare v_actor text:=public.go_irl_auth_user_key();p public.beauty_professional_profiles%rowtype;
 q public.int009_social_016_master_launch_intents%rowtype;
 v_path text;v_object uuid;v_version timestamptz;v_names jsonb;
 v_base constant text:='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/beauty-share-cards/';
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or v_actor is null then raise exception 'master_launch_auth_required';end if;
 if p_confirmed is distinct from true or p_slug is null or p_slug !~ '^[a-z0-9][a-z0-9-]{1,119}$' or p_service_key is null or p_service_key !~ '^[A-Za-z0-9._:-]{3,120}$'
 or p_media_kind not in ('photo','cover') or p_profession not in ('nails','barber','massage') or
 p_public_name is null or length(btrim(p_public_name)) not between 1 and 60 or p_public_name ~ '[[:cntrl:]]' or
 p_public_location is null or length(btrim(p_public_location)) not between 1 and 70 or length(btrim(split_part(p_public_location,',',1))) not between 1 and 42 or
 p_public_location !~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' or p_public_location ~* 'přerov|prerov' or p_public_location ~ '[[:cntrl:]]' or
 p_price is null or p_price<=0 or p_duration is null or p_duration<=0 or jsonb_typeof(p_service_names) is distinct from 'object' then raise exception 'master_launch_consent_required';end if;
 if exists(select 1 from jsonb_each(p_service_names) e where e.key not in ('ru','uk','cs','en','pl','sk') or jsonb_typeof(e.value)<>'string' or length(e.value#>>'{}')>60 or (e.value#>>'{}') ~ '[[:cntrl:]]')
 or not exists(select 1 from jsonb_each_text(p_service_names) e where length(btrim(e.value))>0) then raise exception 'master_launch_service_or_locales_incomplete';end if;
 v_names:=public.int009_social_016_master_service_names(p_service_names,p_profession);
 if (select count(*) from unnest(array['ru','uk','cs','en','pl','sk']) l where length(btrim(v_names->>l)) between 1 and 60 and length(btrim(p_public_name)||' · '||btrim(v_names->>l))<=70)<>6 then raise exception 'master_launch_service_or_locales_incomplete';end if;
 select * into p from public.beauty_professional_profiles b where b.slug=p_slug and b.owner_user_key=v_actor for update;
 if not found or p.management_state<>'master_managed' or p.city_id<>'olomouc' or p.id in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 or public.int009_social_016_master_owner_evidence(p.id,v_actor) is null then raise exception 'master_launch_handoff_or_locality_required';end if;
 if p_media_kind='photo' then
  if p_photo_url is null or left(p_photo_url,length(v_base))<>v_base then raise exception 'master_launch_photo_missing';end if;
  v_path:=substr(p_photo_url,length(v_base)+1);
  if v_path !~ '^[A-Za-z0-9:_-]+/beauty-portfolio/[a-fA-F0-9-]{36}\.jpg$' or split_part(v_path,'/',1)<>regexp_replace(v_actor,'[^a-zA-Z0-9:_-]','_','g') then raise exception 'master_launch_photo_not_owned';end if;
  select o.id,o.updated_at into v_object,v_version from storage.objects o where o.bucket_id='beauty-share-cards' and o.name=v_path and o.metadata->>'mimetype'='image/jpeg' and case when o.metadata->>'size' ~ '^[0-9]{1,9}$' then (o.metadata->>'size')::integer between 4 and 8388608 else false end;
  if not found or v_version is null then raise exception 'master_launch_photo_missing';end if;
 elsif p_photo_url is not null or p_profession not in ('nails','barber') then raise exception 'master_launch_cover_unavailable';
 end if;
 select * into q from public.int009_social_016_master_launch_intents i where i.profile_id=p.id and i.revoked_at is null;
 if found then
  if q.campaign_id is null and q.expires_at<=now() then
   update public.int009_social_016_master_launch_intents i set revoked_at=now() where i.id=q.id;
  elsif q.consent_user_key=v_actor and q.service_key=p_service_key and q.media_kind=p_media_kind and q.photo_url is not distinct from p_photo_url and q.photo_object_id is not distinct from v_object and q.photo_object_updated_at is not distinct from v_version and q.expected_public_name=p_public_name and q.expected_public_location=p_public_location and q.expected_profession=p_profession and q.expected_price=p_price and q.expected_duration=p_duration and q.expected_service_names=p_service_names then
   return query select 'already_staged'::text,q.id,q.expires_at;return;
  else raise exception 'master_launch_revoke_previous';end if;
 end if;
 insert into public.int009_social_016_master_launch_intents(profile_id,consent_user_key,expires_at,service_key,media_kind,photo_url,photo_object_id,photo_object_updated_at,expected_public_name,expected_public_location,expected_profession,expected_price,expected_duration,expected_service_names)
 values(p.id,v_actor,now()+interval '7 days',p_service_key,p_media_kind,p_photo_url,v_object,v_version,p_public_name,p_public_location,p_profession,p_price,p_duration,p_service_names)
 returning * into q;
 return query select 'staged'::text,q.id,q.expires_at;
end;$$;
revoke all on function public.go_irl_stage_master_social_launch(text,text,text,text,text,text,text,integer,integer,jsonb,boolean) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_stage_master_social_launch(text,text,text,text,text,text,text,integer,integer,jsonb,boolean) to authenticated;

create function public.go_irl_my_master_social_launch(p_slug text)
returns table(intent_id uuid,campaign_id uuid,expires_at timestamptz,verified boolean)
language sql stable security definer set search_path='' as $$
 select i.id,i.campaign_id,coalesce(c.ends_at,i.expires_at),coalesce(c.verified_at is not null,false)
 from public.int009_social_016_master_launch_intents i
 join public.beauty_professional_profiles p on p.id=i.profile_id
 left join public.int009_social_008_master_campaigns c on c.id=i.campaign_id
 where auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge' and i.consent_user_key=public.go_irl_auth_user_key()
 and p.owner_user_key=i.consent_user_key and p.slug=p_slug and i.revoked_at is null
 and ((i.campaign_id is null and i.expires_at>now()) or (i.campaign_id is not null and c.revoked_at is null))
 order by i.consented_at desc,i.id limit 1
$$;
revoke all on function public.go_irl_my_master_social_launch(text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_my_master_social_launch(text) to authenticated;

create function public.go_irl_revoke_master_social_launch(p_intent_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_campaign uuid;
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or public.go_irl_auth_user_key() is null then raise exception 'master_launch_auth_required';end if;
 update public.int009_social_016_master_launch_intents i set revoked_at=now() where i.id=p_intent_id and i.consent_user_key=public.go_irl_auth_user_key() and i.revoked_at is null returning i.campaign_id into v_campaign;
 if not found then return false;end if;
 if v_campaign is not null then update public.int009_social_008_master_campaigns c set revoked_at=now() where c.id=v_campaign and c.consent_user_key=public.go_irl_auth_user_key() and c.revoked_at is null;end if;
 return true;
end;$$;
revoke all on function public.go_irl_revoke_master_social_launch(uuid) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_revoke_master_social_launch(uuid) to authenticated;

-- Existing cron reconciles the durable intent after the actual source transaction
-- committed. The browser does not call n8n, nor need to remain open.
create function public.int009_social_016_enroll_published_master_launch()
returns boolean language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare q public.int009_social_016_master_launch_intents%rowtype;v_slug text;v_campaign uuid;
begin
 select i.* into q from public.int009_social_016_master_launch_intents i
 join public.beauty_professional_profiles p on p.id=i.profile_id and p.owner_user_key=i.consent_user_key
 join public.beauty_professional_services s on s.profile_id=p.id and s.client_key=i.service_key
 where i.revoked_at is null and i.campaign_id is null and i.expires_at>now()
 and p.management_state='master_managed' and p.publication_state='published' and p.city_id='olomouc'
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and public.int009_social_016_master_owner_evidence(p.id,i.consent_user_key) is not null
 and p.display_name=i.expected_public_name and p.public_location=i.expected_public_location
 and s.active and not s.archived and s.currency='CZK' and s.specialization=i.expected_profession and s.duration_minutes=i.expected_duration and s.price_czk=i.expected_price
 and not exists(select 1 from jsonb_each_text(i.expected_service_names) n where length(btrim(n.value))>0 and btrim(s.service_name_i18n->>n.key) is distinct from btrim(n.value))
 and (select count(*) from unnest(array['ru','uk','cs','en','pl','sk']) l where length(btrim(public.int009_social_016_master_service_names(s.service_name_i18n,s.specialization)->>l)) between 1 and 60
 and length(btrim(p.display_name)||' · '||btrim(public.int009_social_016_master_service_names(s.service_name_i18n,s.specialization)->>l))<=70)=6
 and ((i.media_kind='photo' and exists(select 1 from storage.objects o where o.id=i.photo_object_id and o.bucket_id='beauty-share-cards' and o.updated_at=i.photo_object_updated_at and o.metadata->>'mimetype'='image/jpeg')
 and exists(select 1 from jsonb_array_elements(coalesce(p.portfolio,'[]'::jsonb)) a where a->>'id'='beauty-professional-photo' and a->>'image_url'=i.photo_url)) or (i.media_kind='cover' and i.expected_profession in ('nails','barber')))
 and not exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=p.id and c.revoked_at is null and c.ends_at>now())
 order by i.consented_at,i.id for update of p,i skip locked limit 1;
 if not found then return false;end if;
 select p.slug into v_slug from public.beauty_professional_profiles p where p.id=q.profile_id for update;
 perform 1 from public.beauty_professional_services s where s.profile_id=q.profile_id and s.client_key=q.service_key for share;
 -- Recheck exact persisted facts under lock to avoid enrolling a stale consent.
 if not exists(select 1 from public.beauty_professional_profiles p join public.beauty_professional_services s on s.profile_id=p.id where p.id=q.profile_id and p.owner_user_key=q.consent_user_key and p.publication_state='published' and p.display_name=q.expected_public_name and p.public_location=q.expected_public_location and s.client_key=q.service_key and s.specialization=q.expected_profession and s.duration_minutes=q.expected_duration and s.price_czk=q.expected_price and not exists(select 1 from jsonb_each_text(q.expected_service_names) n where length(btrim(n.value))>0 and btrim(s.service_name_i18n->>n.key) is distinct from btrim(n.value))) then return false;end if;
 select a.campaign_id into v_campaign from public.int009_social_016_enroll_master_launch(q.consent_user_key,v_slug,q.service_key,q.media_kind,q.photo_url,q.photo_object_id,q.photo_object_updated_at,q.consented_at) a;
 if v_campaign is null then return false;end if;
 update public.int009_social_016_master_launch_intents i set campaign_id=v_campaign,enrolled_at=now() where i.id=q.id and i.revoked_at is null and i.campaign_id is null;
 return found;
end;$$;
revoke all on function public.int009_social_016_enroll_published_master_launch() from public,anon,authenticated,service_role;
grant execute on function public.int009_social_016_enroll_published_master_launch() to service_role;

-- Private verifier projection. Only service role can select a pending candidate;
-- the internal helper cannot be called from any app role.
create function public.int009_social_016_master_launch_candidate(p_campaign_id uuid default null)
returns table(candidate jsonb) language sql stable security definer set search_path='' set timezone='UTC' as $$
 with pending as (
 select c.id,c.launch_media_kind,c.launch_source_key,c.launch_photo_object_id,c.launch_photo_object_updated_at,
 c.launch_profile_updated_at,c.launch_service_updated_at,c.consented_at,c.ends_at,
 public.int009_social_016_master_owner_evidence(p.id,c.consent_user_key) as evidence_id
 from public.int009_social_008_master_campaigns c
 join public.beauty_professional_profiles p on p.id=c.profile_id and p.owner_user_key=c.consent_user_key
 join public.beauty_professional_services s on s.id=c.service_id and s.profile_id=p.id
 where c.launch_media_kind is not null and c.revoked_at is null and c.verified_at is null and c.accept_social_placements and c.starts_at<=now() and c.ends_at>=now()+interval '24 hours 5 minutes'
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and p.publication_state='published' and p.management_state='master_managed' and p.city_id='olomouc'
 and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and p.updated_at=c.launch_profile_updated_at and s.updated_at=c.launch_service_updated_at and s.active and not s.archived
 and ((c.launch_media_kind='cover' and c.launch_source_key=s.specialization and c.launch_source_key in ('nails','barber')) or
 (c.launch_media_kind='photo' and exists(select 1 from storage.objects o where o.id=c.launch_photo_object_id and o.bucket_id='beauty-share-cards' and o.name=c.launch_source_key and o.updated_at=c.launch_photo_object_updated_at and o.metadata->>'mimetype'='image/jpeg')
 and exists(select 1 from jsonb_array_elements(coalesce(p.portfolio,'[]'::jsonb)) a where a->>'id'='beauty-professional-photo' and a->>'image_url'='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/beauty-share-cards/'||c.launch_source_key)))
 and (p_campaign_id is null or c.id=p_campaign_id)
 ), cards as (
 select id,consented_at,jsonb_build_object('id',id,'mediaKind',launch_media_kind,'sourceKey',launch_source_key,
 'photoObjectId',launch_photo_object_id,'photoObjectUpdatedAt',launch_photo_object_updated_at,
 'profileUpdatedAt',launch_profile_updated_at,'serviceUpdatedAt',launch_service_updated_at,'evidenceId',evidence_id,'expiresAt',ends_at) c
 from pending where evidence_id is not null)
 select c||jsonb_build_object('fingerprint',encode(sha256(convert_to(c::text,'UTF8')),'hex')) from cards order by consented_at,id limit 1
$$;
revoke all on function public.int009_social_016_master_launch_candidate(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_016_master_launch_candidate(uuid) to service_role;

create function public.int009_social_016_complete_master_launch(p_campaign_id uuid,p_fingerprint text)
returns boolean language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare v jsonb; changed integer;
begin
 if p_campaign_id is null or p_fingerprint is null or p_fingerprint !~ '^[a-f0-9]{64}$' then return false;end if;
 -- Lock source and consent rows before final CAS. No Meta API or public post here.
 perform 1 from public.int009_social_008_master_campaigns c where c.id=p_campaign_id for update;
 if not found then return false; end if;
 perform 1 from public.beauty_professional_profiles p where p.id=(select c.profile_id from public.int009_social_008_master_campaigns c where c.id=p_campaign_id) for share;
 perform 1 from public.beauty_professional_services s where s.id=(select c.service_id from public.int009_social_008_master_campaigns c where c.id=p_campaign_id) for share;
 select a.candidate into v from public.int009_social_016_master_launch_candidate(p_campaign_id) a;
 if v is null or v->>'fingerprint' is distinct from p_fingerprint then return false;end if;
 -- Only existing immutable campaign source objects of exact approved format.
 if (select count(*) from storage.objects o where o.bucket_id='city-posters-media' and o.name in (
 'masters/olomouc/'||p_campaign_id::text||'-4x3.jpg','masters/olomouc/'||p_campaign_id::text||'-9x16.jpg')
 and o.metadata->>'mimetype'='image/jpeg')<>2 then return false; end if;
 update public.int009_social_008_master_campaigns c set verified_at=now(),verification_evidence_id=(v->>'evidenceId')::uuid,
 verified_real_local_profile=true,verified_media_rights=true,
 feed_source_url='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/masters/olomouc/'||p_campaign_id::text||'-4x3.jpg',
 story_source_url='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/masters/olomouc/'||p_campaign_id::text||'-9x16.jpg'
 where c.id=p_campaign_id and c.revoked_at is null and c.verified_at is null;
 get diagnostics changed=row_count;return changed=1;
end;$$;
revoke all on function public.int009_social_016_complete_master_launch(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_016_complete_master_launch(uuid,text) to service_role;

-- Check an already consented source object without widening any storage.objects grant.
create function public.int009_social_016_photo_source_current(p_campaign_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.int009_social_008_master_campaigns c join storage.objects o on o.id=c.launch_photo_object_id
 where c.id=p_campaign_id and c.launch_media_kind='photo' and o.bucket_id='beauty-share-cards' and o.name=c.launch_source_key and o.updated_at=c.launch_photo_object_updated_at)
$$;
revoke all on function public.int009_social_016_photo_source_current(uuid) from public,anon,authenticated,service_role;
grant execute on function public.int009_social_016_photo_source_current(uuid) to service_role;

-- Preserve exact old manual campaign semantics; use only established preset localization for auto-launched rows.
create or replace function public.int009_social_008_masters(p_event_id uuid default null)
returns table(card jsonb) language sql stable security invoker set search_path='' set timezone='UTC' as $$
 with eligible as (
 select c.id,c.profile_id,c.service_id,p.slug,p.public_location,p.display_name,s.price_czk,s.duration_minutes,
 c.starts_at,c.ends_at,c.consented_at,c.verified_at,c.feed_source_url,c.story_source_url,c.verification_evidence_id,
 greatest(p.updated_at,s.updated_at,c.verified_at,c.consented_at) as updated_at,t.translations
 from public.int009_social_008_master_campaigns c
 join public.beauty_professional_profiles p on p.id=c.profile_id
 join public.beauty_professional_services s on s.id=c.service_id and s.profile_id=p.id
 cross join lateral (select case when c.launch_media_kind is not null then public.int009_social_016_master_service_names(s.service_name_i18n,s.specialization) else s.service_name_i18n end as names) tr
 join lateral (
 select jsonb_object_agg(l,jsonb_build_object(
  'title',p.display_name||' · '||btrim(tr.names->>l),
  'description',btrim(tr.names->>l)||' · '||s.duration_minutes::text||' min · '||s.price_czk::text||' Kč')) as translations
 from unnest(array['ru','uk','cs','en','pl','sk']) l
 where length(btrim(tr.names->>l)) between 1 and 60
 and length(btrim(p.display_name)||' · '||btrim(tr.names->>l)) between 1 and 70
 and (p.display_name||(tr.names->>l)) !~ '[[:cntrl:]]'
 having count(*)=6
 ) t on true
 where c.revoked_at is null and c.accept_social_placements and c.starts_at<=now() and c.ends_at>now()
 and (p_event_id is not null or c.ends_at>=now()+interval '24 hours 5 minutes')
 and c.verified_real_local_profile and c.verified_media_rights and c.verified_at>=c.consented_at and c.verified_at<=now()
 and c.verification_evidence_id is not null and p.owner_user_key=c.consent_user_key
 and (c.launch_media_kind is null or (p.updated_at=c.launch_profile_updated_at and s.updated_at=c.launch_service_updated_at
  and (c.launch_media_kind='cover' or public.int009_social_016_photo_source_current(c.id))))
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
