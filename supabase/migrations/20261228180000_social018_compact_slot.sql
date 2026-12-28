-- SOCIAL018: isolated single-slot journal. Default disabled; no public access.
create table public.int009_social018_control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 event_id uuid, revision text, review_key text, claimed_at timestamptz,
 check ((event_id is null and revision is null and review_key is null and claimed_at is null) or
        (event_id is not null and revision is not null and review_key is not null and revision ~ '^social-003-prepared-[a-f0-9]{32}$' and review_key ~ '^s0review-[0-9]{1,20}$' and claimed_at is not null))
);
insert into public.int009_social018_control(singleton) values(true);
alter table public.int009_social018_control enable row level security;
revoke all on public.int009_social018_control from public,anon,authenticated,service_role;
grant select on public.int009_social018_control to service_role;
-- Owner-only maintenance controls enabled; worker can claim/release exact keys via RPC.
create function public.int009_social018_claim(p_event uuid,p_revision text,p_key text,p_parent text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.int009_social018_control%rowtype;
begin
 if p_event is null or coalesce(p_revision,'') !~ '^social-003-prepared-[a-f0-9]{32}$' or coalesce(p_key,'') !~ '^s0review-[0-9]{1,20}$' or p_parent=p_key then return false; end if;
 select * into c from public.int009_social018_control where singleton for update;
 if not c.enabled or c.review_key=p_key then return false; end if;
 if exists(select 1 from public.int009_social018_releases where event_id=p_event and revision=p_revision and review_key=p_key) then return false;end if;
 if c.review_key is not null and (p_parent is distinct from c.review_key or p_event is distinct from c.event_id) then return false; end if;
 if c.review_key is null and p_parent is not null then return false; end if;
 update public.int009_social018_control set event_id=p_event,revision=p_revision,review_key=p_key,claimed_at=now() where singleton;
 return true;
end;$$;
revoke all on function public.int009_social018_claim(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.int009_social018_claim(uuid,text,text,text) to service_role;
create table public.int009_social018_releases (event_id uuid not null,revision text not null,review_key text not null,released_at timestamptz not null default now(),primary key(event_id,revision,review_key));
alter table public.int009_social018_releases enable row level security;
revoke all on public.int009_social018_releases from public,anon,authenticated,service_role;
-- Release only a terminal 2/2 feed pair, after the trusted n8n worker verified cleanup.
create function public.int009_social018_release(p_event uuid,p_revision text,p_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.int009_social018_control%rowtype; n int; feeds int; stories int;
begin
 select * into c from public.int009_social018_control where singleton for update;
 if not c.enabled then return false;end if;
 if exists(select 1 from public.int009_social018_releases where event_id=p_event and revision=p_revision and review_key=p_key) then return true;end if; -- replay cannot release another slot
 if c.event_id is distinct from p_event or c.revision is distinct from p_revision or c.review_key is distinct from p_key then return false;end if;
 select count(distinct placement),count(*) filter(where placement in ('facebook_feed','instagram_feed') and status='published' and provider_id ~ '^\d{5,30}(_\d{5,30})?$'),count(*) filter(where placement in ('facebook_story','instagram_story') and status='cancelled' and provider_id is null) into n,feeds,stories
 from public.int009_meta_social_relay where event_id=p_event and revision=p_revision and approval_manifest->>'reviewKey'=p_key;
 if n<>4 or feeds<>2 or stories<>2 then return false;end if;
 insert into public.int009_social018_releases(event_id,revision,review_key) values(p_event,p_revision,p_key) on conflict do nothing;
 update public.int009_social018_control set event_id=null,revision=null,review_key=null,claimed_at=null where singleton;
 return true;
end;$$;
revoke all on function public.int009_social018_release(uuid,text,text) from public,anon,authenticated;
grant execute on function public.int009_social018_release(uuid,text,text) to service_role;
-- Ambiguous Telegram send: NEVER auto-clear. Operator must reconcile exact bot-owned
-- messages and absence of relay rows before a separately approved exact SQL reset.
