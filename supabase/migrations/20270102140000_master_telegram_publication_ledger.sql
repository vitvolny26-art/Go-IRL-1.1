-- MASTERS001 Telegram-only consent, durable dispatch/DEL000 receipt. Disabled by default.
-- No Meta campaign mutations, no historical backfill, no new scheduler.
create table public.master_telegram_control(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
insert into public.master_telegram_control(singleton) values(true);
alter table public.master_telegram_control enable row level security;
revoke all on public.master_telegram_control from public,anon,authenticated,service_role;

create table public.master_telegram_publications(
 id uuid primary key default gen_random_uuid(), profile_id uuid not null,
 owner_evidence_id uuid not null, source_revision text not null check(source_revision ~ '^[0-9a-f]{64}$'),
 city_id text not null, chat_id bigint not null check(chat_id < 0), topic_id bigint not null check(topic_id > 0),
 bot_id bigint not null check(bot_id > 0), card_sha256 text not null check(card_sha256 ~ '^[0-9a-f]{64}$'),
 caption text not null check(length(caption) between 1 and 1024),
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 owner_approved_at timestamptz, admin_approved_at timestamptz, revoked_at timestamptz,
 state text not null default 'pending' check(state in ('pending','ready','claimed','unknown','published','remove_claimed','needs_review','removed','revoked')),
 claim_token uuid, message_id bigint check(message_id>0), version bigint not null default 1,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check (state not in ('published','remove_claimed','removed') or message_id is not null),
 check (state not in ('claimed','remove_claimed') or claim_token is not null));
-- Retain durable evidence after profile hard delete. Unknown never permits a new placement.
create unique index master_tg_one_open on public.master_telegram_publications(profile_id) where state not in ('removed','revoked');
create unique index master_tg_receipt on public.master_telegram_publications(chat_id,message_id) where message_id is not null;
alter table public.master_telegram_publications enable row level security;
revoke all on public.master_telegram_publications from public,anon,authenticated,service_role;

create function public.master_tg_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.master_telegram_control where singleton),false)
$$;

-- Reuse the canonical master owner evidence and existing catalog-card exact source contract.
create function public.master_tg_source(p_profile uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('profileId',p.id,'cityId',p.city_id,'slug',p.slug,'profession',s.profession,
 'ownerEvidence',public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key),
 'assetPath',o.name,'sourceRevision',encode(sha256(convert_to(jsonb_build_array(public.int009_social_019_catalog_fingerprint(p.id),c.updated_at,c.source_fingerprint,o.id,o.updated_at)::text,'UTF8')),'hex'))
 from public.beauty_professional_profiles p
 join public.beauty_share_cards c on c.profile_id=p.id and c.status='ready'
 join lateral (select min(a.specialization) profession,max(a.updated_at) latest from public.beauty_professional_services a
 where a.profile_id=p.id and a.active and not a.archived having count(*) between 1 and 12 and count(distinct a.specialization)=1) s on true
 join storage.objects o on o.bucket_id='beauty-share-cards' and o.name=regexp_replace(c.generated_object_path,'/telegram/(ru|uk|cs|en|pl|sk)\.jpg$','/telegram/cs.jpg')
 where p.id=p_profile and p.publication_state='published' and p.management_state='master_managed'
 and p.admin_disabled_at is null and p.admin_archived_at is null and p.city_id='olomouc'
 and p.slug ~ '^[a-z0-9][a-z0-9-]{1,119}$' and s.profession in ('nails','barber','massage','hairdresser')
 and public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key) is not null
 and c.source_fingerprint ~ '^[a-z0-9_-]{1,80}$' and c.generated_at is not null and c.updated_at>=greatest(p.updated_at,s.latest)
 and c.generated_object_path ~ '/telegram/(ru|uk|cs|en|pl|sk)\.jpg$'
 and left(c.generated_object_path,length(p.owner_user_key||'/beauty-share-card/generated/'||c.source_fingerprint||'/telegram/'))=p.owner_user_key||'/beauty-share-card/generated/'||c.source_fingerprint||'/telegram/'
 and o.metadata->>'mimetype'='image/jpeg'
 and not exists(select 1 from unnest(c.service_ids) as selected(service_id) where not exists(select 1 from public.beauty_professional_services a where (a.id::text=selected.service_id::text or a.client_key=selected.service_id::text) and a.profile_id=p.id and a.active and not a.archived))
$$;
create function public.master_tg_current(r public.master_telegram_publications) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((s->>'ownerEvidence')=r.owner_evidence_id::text and (s->>'sourceRevision')=r.source_revision and (s->>'cityId')=r.city_id,false)
 from (select public.master_tg_source(r.profile_id) s) q
$$;
create function public.master_tg_prepare(p_profile uuid,p_source text,p_card text,p_caption text,p_chat bigint,p_topic bigint,p_bot bigint,p_admin text) returns uuid
 language plpgsql security definer set search_path='' as $$
 declare s jsonb; k uuid; f text; link text;
 begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 if not public.master_tg_enabled() then raise exception 'master_tg_disabled';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_profile::text,9028));
 s:=public.master_tg_source(p_profile);
 if s is null or s->>'sourceRevision' is distinct from p_source or p_card !~ '^[0-9a-f]{64}$' or p_card is null or p_caption is null or length(p_caption) not between 1 and 1024
 or p_chat is null or p_chat>=0 or p_topic is null or p_topic<=0 or p_bot is null or p_bot<=0 then raise exception 'master_tg_source';end if;
 link:='https://go-irl.fun/master/'||(s->>'profession')||'/'||(s->>'slug')||'/cs';
 if not exists(select 1 from regexp_split_to_table(p_caption,'[[:space:]]+') x where x=link) or (select count(*) from regexp_matches(p_caption,'https?://[^[:space:]]+','gi'))<>1 then raise exception 'master_tg_link';end if;
 f:=encode(sha256(convert_to(jsonb_build_array('master-telegram-v2',p_profile,s->>'cityId',p_chat,p_topic,p_bot,p_source,p_card,p_caption)::text,'UTF8')),'hex');
 insert into public.master_telegram_publications(profile_id,owner_evidence_id,source_revision,city_id,chat_id,topic_id,bot_id,card_sha256,caption,fingerprint)
 values(p_profile,(s->>'ownerEvidence')::uuid,p_source,s->>'cityId',p_chat,p_topic,p_bot,p_card,p_caption,f) returning id into k;
 return k;
 end;$$;
-- Explicit authenticated master acceptance; existing Meta-only consent never authorizes this.
create function public.go_irl_my_master_tg(p_slug text) returns jsonb language sql stable security definer set search_path='' as $$
 select (to_jsonb(r)-'claim_token'-'owner_evidence_id')||jsonb_build_object('asset_path',public.master_tg_source(r.profile_id)->>'assetPath','is_current',public.master_tg_current(r)) from public.master_telegram_publications r join public.beauty_professional_profiles p on p.id=r.profile_id
 where p.slug=p_slug and auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge' and public.go_irl_auth_user_key()=p.owner_user_key
 order by r.created_at desc limit 1
$$;
create function public.go_irl_decide_master_tg(p_id uuid,p_fingerprint text,p_decision text) returns boolean language plpgsql security definer set search_path='' as $$
 declare r public.master_telegram_publications%rowtype;
 begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or public.go_irl_auth_user_key() is null then raise exception 'master_tg_auth';end if;
 select * into r from public.master_telegram_publications where id=p_id for update;
 if not found or r.fingerprint is distinct from p_fingerprint or not exists(select 1 from public.beauty_professional_profiles p where p.id=r.profile_id and p.owner_user_key=public.go_irl_auth_user_key()) then raise exception 'master_tg_scope';end if;
 if p_decision='revoke' then
 update public.master_telegram_publications set revoked_at=coalesce(revoked_at,now()),state=case when state in ('pending','ready') then 'revoked' else state end,updated_at=now(),version=version+1 where id=p_id;return true;end if;
 if p_decision is distinct from 'accept' or r.state not in ('pending','ready') or r.revoked_at is not null or not public.master_tg_current(r) then raise exception 'master_tg_stale';end if;
 update public.master_telegram_publications set owner_approved_at=coalesce(owner_approved_at,now()),state=case when admin_approved_at is not null then 'ready' else 'pending' end,version=version+1,updated_at=now() where id=p_id;return true;
 end;$$;
-- Moderator explicitly confirms rights for this exact Telegram revision, separately from master acceptance.
create function public.master_tg_moderate(p_id uuid,p_fingerprint text,p_admin text,p_rights boolean) returns boolean language plpgsql security definer set search_path='' as $$
 declare r public.master_telegram_publications%rowtype;
 begin perform public.go_irl_beauty_assert_superadmin(p_admin);
 select * into r from public.master_telegram_publications where id=p_id for update;
 if not found or r.fingerprint is distinct from p_fingerprint or p_rights is distinct from true or r.state not in ('pending','ready') or r.revoked_at is not null or not public.master_tg_current(r) then return false;end if;
 update public.master_telegram_publications set admin_approved_at=coalesce(admin_approved_at,now()),state=case when owner_approved_at is not null then 'ready' else 'pending' end,version=version+1,updated_at=now() where id=p_id;return true;
 end;$$;
create function public.master_tg_load(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(r)||jsonb_build_object('source',public.master_tg_source(r.profile_id))
 from public.master_telegram_publications r where r.id=p_id
$$;
create function public.master_tg_ready() returns uuid language sql stable security definer set search_path='' as $$
 select id from public.master_telegram_publications r where public.master_tg_enabled() and state='ready' and owner_approved_at is not null and admin_approved_at is not null and revoked_at is null and public.master_tg_current(r) order by updated_at,id limit 1
$$;
create function public.master_tg_claim(p_id uuid,p_fingerprint text) returns uuid language plpgsql security definer set search_path='' as $$
 declare k uuid;
 begin if not public.master_tg_enabled() then return null;end if;
 update public.master_telegram_publications r set state='claimed',claim_token=gen_random_uuid(),version=version+1,updated_at=now()
 where id=p_id and fingerprint=p_fingerprint and state='ready' and revoked_at is null and owner_approved_at is not null and admin_approved_at is not null and public.master_tg_current(r)
 returning claim_token into k;return k;end;$$;
create function public.master_tg_claim_current(p_id uuid,p_fingerprint text,p_token uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.master_tg_enabled() and exists(select 1 from public.master_telegram_publications r where id=p_id and fingerprint=p_fingerprint and claim_token=p_token and state='claimed' and revoked_at is null and public.master_tg_current(r))
$$;
-- Store a known provider receipt even if the owner revoked during the send; DEL000 can then remove it.
create function public.master_tg_finish(p_id uuid,p_fingerprint text,p_token uuid,p_chat bigint,p_topic bigint,p_bot bigint,p_message bigint,p_outcome text) returns boolean language plpgsql security definer set search_path='' as $$
 begin
 if p_outcome not in ('published','unknown','cancelled') or p_outcome is null or (p_outcome='published' and (p_message is null or p_message<=0)) or (p_outcome<>'published' and p_message is not null) then return false;end if;
 update public.master_telegram_publications set state=case when p_outcome='cancelled' then 'revoked' else p_outcome end,
 message_id=p_message,claim_token=null,version=version+1,updated_at=now()
 where id=p_id and fingerprint=p_fingerprint and claim_token=p_token and state='claimed' and chat_id=p_chat and topic_id=p_topic and bot_id=p_bot;
 return found;end;$$;
create function public.master_tg_removal_due(r public.master_telegram_publications) returns boolean language sql stable security definer set search_path='' as $$
 select r.revoked_at is not null or not exists(select 1 from public.beauty_professional_profiles p where p.id=r.profile_id and p.publication_state='published' and p.management_state='master_managed' and p.admin_disabled_at is null and p.admin_archived_at is null and p.city_id=r.city_id and public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key)=r.owner_evidence_id)
$$;
create function public.master_tg_del_queue(p_limit integer) returns setof public.master_telegram_publications language sql stable security definer set search_path='' as $$
 select r.* from public.master_telegram_publications r where public.master_tg_enabled() and r.state='published' and public.master_tg_removal_due(r) order by r.updated_at,r.id limit greatest(1,least(p_limit,25))
$$;
create function public.master_tg_del_claim(p_id uuid,p_fingerprint text,p_version bigint,p_chat bigint,p_topic bigint,p_bot bigint,p_message bigint) returns uuid language plpgsql security definer set search_path='' as $$
 declare k uuid;begin if not public.master_tg_enabled() then return null;end if;
 update public.master_telegram_publications r set state='remove_claimed',claim_token=gen_random_uuid(),updated_at=now(),version=version+1
 where id=p_id and fingerprint=p_fingerprint and version=p_version and state='published' and chat_id=p_chat and topic_id=p_topic and bot_id=p_bot and message_id=p_message and public.master_tg_removal_due(r) returning claim_token into k;return k;end;$$;
create function public.master_tg_del_finish(p_id uuid,p_fingerprint text,p_token uuid,p_chat bigint,p_topic bigint,p_bot bigint,p_message bigint,p_evidence text) returns boolean language plpgsql security definer set search_path='' as $$
 begin if p_evidence not in ('confirmed_deleted','needs_review') or p_evidence is null then return false;end if;
 update public.master_telegram_publications set state=case when p_evidence='confirmed_deleted' then 'removed' else 'needs_review' end,claim_token=null,updated_at=now(),version=version+1
 where id=p_id and fingerprint=p_fingerprint and claim_token=p_token and state='remove_claimed' and chat_id=p_chat and topic_id=p_topic and bot_id=p_bot and message_id=p_message;
 return found;end;$$;
-- Only exact scoped RPCs, no client table read/write and no provider credentials.
do $$ declare f record; begin
 for f in select p.oid::regprocedure sig,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'master_tg_%' or p.proname in ('go_irl_my_master_tg','go_irl_decide_master_tg')) loop
 execute format('revoke all on function %s from public,anon,authenticated,service_role',f.sig);
 if f.proname in ('go_irl_my_master_tg','go_irl_decide_master_tg') then execute format('grant execute on function %s to authenticated',f.sig);
 elsif f.proname not in ('master_tg_current','master_tg_removal_due') then execute format('grant execute on function %s to service_role',f.sig);end if;
 end loop;end;$$;
