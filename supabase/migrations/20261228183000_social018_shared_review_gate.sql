-- SOCIAL018: two producers share the existing compact control row lock.
-- This migration does not enable compact or alter any existing relay rows.
create table public.int009_social018_legacy_slot (
 singleton boolean primary key default true check(singleton),
 event_id uuid,revision text,review_key text,claimed_at timestamptz,
 check ((event_id is null and revision is null and review_key is null and claimed_at is null)
 or (event_id is not null and revision is not null and revision ~ '^social-003-[a-z0-9-]{8,48}$'
 and revision !~ '^social-003-prepared-' and review_key is not null and review_key ~ '^s0review-[0-9]{1,20}$' and claimed_at is not null))
);
insert into public.int009_social018_legacy_slot(singleton) values(true);
alter table public.int009_social018_legacy_slot enable row level security;
revoke all on public.int009_social018_legacy_slot from public,anon,authenticated,service_role;
grant select on public.int009_social018_legacy_slot to service_role;
create table public.int009_social018_legacy_releases(event_id uuid not null,revision text not null,review_key text not null,released_at timestamptz not null default now(),primary key(event_id,revision,review_key));
alter table public.int009_social018_legacy_releases enable row level security;
revoke all on public.int009_social018_legacy_releases from public,anon,authenticated,service_role;
-- Both claims lock control first, so a new legacy and new compact review cannot
-- pass at the same time. Neither lock expires automatically after an uncertain send.
create function public.int009_social018_claim_shared(p_event uuid,p_revision text,p_key text,p_parent text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.int009_social018_control%rowtype;l public.int009_social018_legacy_slot%rowtype;
begin
 select * into c from public.int009_social018_control where singleton for update;
 if not found or not c.enabled then return false;end if;
 select * into l from public.int009_social018_legacy_slot where singleton for update;
 if not found or l.review_key is not null then return false;end if;
 return public.int009_social018_claim(p_event,p_revision,p_key,p_parent);
end;$$;
revoke all on function public.int009_social018_claim_shared(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.int009_social018_claim_shared(uuid,text,text,text) to service_role;
-- Refuse bypass of the shared lock; old compact backend will fail closed.
revoke execute on function public.int009_social018_claim(uuid,text,text,text) from service_role;

create function public.int009_social018_claim_legacy(p_event uuid,p_revision text,p_key text,p_parent text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.int009_social018_control%rowtype;l public.int009_social018_legacy_slot%rowtype;
begin
 if p_event is null or coalesce(p_revision,'') !~ '^social-003-[a-z0-9-]{8,48}$' or p_revision ~ '^social-003-prepared-' or coalesce(p_key,'') !~ '^s0review-[0-9]{1,20}$' or p_parent=p_key then return false;end if;
 select * into c from public.int009_social018_control where singleton for update;
 if not found or not c.enabled or c.review_key is not null then return false;end if;
 select * into l from public.int009_social018_legacy_slot where singleton for update;
 if not found or l.review_key=p_key then return false;end if;
 if exists(select 1 from public.int009_social018_legacy_releases where event_id=p_event and revision=p_revision and review_key=p_key) then return false;end if;
 if l.review_key is not null and (p_parent is distinct from l.review_key or p_event is distinct from l.event_id or p_revision=l.revision) then return false;end if;
 if l.review_key is null and p_parent is not null then return false;end if;
 update public.int009_social018_legacy_slot set event_id=p_event,revision=p_revision,review_key=p_key,claimed_at=now() where singleton;
 return true;
end;$$;
revoke all on function public.int009_social018_claim_legacy(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.int009_social018_claim_legacy(uuid,text,text,text) to service_role;

-- Legacy categories keep their original four required placements; cleanup
-- acknowledgement comes only from the authenticated, CAS-verified workflow.
create function public.int009_social018_release_legacy(p_event uuid,p_revision text,p_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.int009_social018_control%rowtype;l public.int009_social018_legacy_slot%rowtype;n int;pub int;
begin
 select * into c from public.int009_social018_control where singleton for update;
 if not found or not c.enabled then return false;end if;
 select * into l from public.int009_social018_legacy_slot where singleton for update;
 if not found then return false;end if;
 if exists(select 1 from public.int009_social018_legacy_releases where event_id=p_event and revision=p_revision and review_key=p_key) then return true;end if;
 if l.event_id is distinct from p_event or l.revision is distinct from p_revision or l.review_key is distinct from p_key then return false;end if;
 select count(distinct placement),count(*) filter(where placement in ('facebook_feed','instagram_feed','facebook_story','instagram_story') and status='published' and provider_id ~ '^\d{5,30}(_\d{5,30})?$') into n,pub
 from public.int009_meta_social_relay where event_id=p_event and revision=p_revision and approval_manifest->>'reviewKey'=p_key;
 if n<>4 or pub<>4 then return false;end if;
 insert into public.int009_social018_legacy_releases(event_id,revision,review_key) values(p_event,p_revision,p_key) on conflict do nothing;
 update public.int009_social018_legacy_slot set event_id=null,revision=null,review_key=null,claimed_at=null where singleton;
 return true;
end;$$;
revoke all on function public.int009_social018_release_legacy(uuid,text,text) from public,anon,authenticated;
grant execute on function public.int009_social018_release_legacy(uuid,text,text) to service_role;
