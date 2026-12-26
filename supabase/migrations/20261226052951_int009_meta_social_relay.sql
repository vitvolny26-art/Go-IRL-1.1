-- Pilot only: one owner-approved Social 002 replacement, preserving old receipts.
create table public.int009_meta_social_relay (
 event_id uuid not null check (event_id='7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid),
 revision text not null check (revision='social-002-approved-20261226'),
 placement text not null check (placement in ('facebook_feed','instagram_feed','facebook_story','instagram_story')),
 status text not null default 'queued' check (status in ('queued','claimed','uploaded','published_pending_verification','published','needs_review','removing','removed','expired_verified','cancelled')),
 event_expires_at timestamptz not null check (event_expires_at='2026-12-27T17:00:00Z'::timestamptz),
 expires_at timestamptz not null,
 upload_id text, provider_id text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), published_at timestamptz, removed_at timestamptz,
 primary key(event_id,revision,placement),
 check (status not in ('published_pending_verification','published','removing','removed','expired_verified') or (provider_id is not null and published_at is not null)),
 check (status not in ('removed','expired_verified') or removed_at is not null)
);
create unique index int009_meta_relay_provider_unique on public.int009_meta_social_relay(placement,provider_id) where provider_id is not null;
create index int009_meta_relay_due on public.int009_meta_social_relay(expires_at) where status in ('published','published_pending_verification');
alter table public.int009_meta_social_relay enable row level security;
revoke all on public.int009_meta_social_relay from public,anon,authenticated;
grant select,insert,update on public.int009_meta_social_relay to service_role;
-- This RPC can enqueue only the specifically authorized replacement. Service-role only;
-- no new public webhook or privilege grant. The worker independently verifies canonical data and asset digests.
create function public.int009_enqueue_social_002_volleyball(p_event_id uuid,p_revision text)
returns table(placement text,status text) language plpgsql security invoker set search_path='' as $$
begin
 if p_event_id is distinct from '7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid or p_revision is distinct from 'social-002-approved-20261226' or now()>='2026-12-27T17:00:00Z'::timestamptz then raise exception 'relay_pilot_not_approved_or_expired'; end if;
 if not exists(select 1 from public.activities a where a.id=p_event_id and a.city_id='olomouc' and a.category_id='sport' and a.visibility='public' and a.event_date='2026-12-27'::date and a.event_time='18:00:00'::time and a.price=150) then raise exception 'relay_pilot_source_changed'; end if;
 insert into public.int009_meta_social_relay(event_id,revision,placement,event_expires_at,expires_at)
 select p_event_id,p_revision,x,'2026-12-27T17:00:00Z','2026-12-27T17:00:00Z' from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x
 on conflict do nothing;
 return query select r.placement,r.status from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision;
end;$$;
revoke all on function public.int009_enqueue_social_002_volleyball(uuid,text) from public,anon,authenticated;
grant execute on function public.int009_enqueue_social_002_volleyball(uuid,text) to service_role;
