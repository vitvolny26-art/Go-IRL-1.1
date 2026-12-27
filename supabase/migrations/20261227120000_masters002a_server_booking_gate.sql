-- MASTERS002A: production-safe technical booking gate.
-- Only technical identifiers and slot state are accepted here.

create table if not exists public.masters002_booking_dispatches (
  booking_id uuid primary key default gen_random_uuid(),
  client_id text not null check (btrim(client_id) <> ''),
  master_id text not null check (btrim(master_id) <> ''),
  service_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','confirmed','declined','cancelled','expired')),
  key_version text not null,
  idempotency_key text not null,
  reserved_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint masters002a_time_order check (ends_at > starts_at)
);

-- Evolve the prior additive migration rather than assuming a fresh table.
alter table public.masters002_booking_dispatches alter column booking_id set default gen_random_uuid();
alter table public.masters002_booking_dispatches alter column status set default 'pending';
alter table public.masters002_booking_dispatches drop constraint if exists masters002_booking_dispatches_idempotency_key_key;
drop index if exists public.masters002a_idempotency_key_idx;
create unique index if not exists masters002a_idempotency_key_idx
  on public.masters002_booking_dispatches (master_id, client_id, idempotency_key);
create index if not exists masters002a_slot_lookup_idx
  on public.masters002_booking_dispatches (master_id, starts_at, ends_at);

alter table public.masters002_booking_dispatches enable row level security;
revoke all on public.masters002_booking_dispatches from anon, authenticated;

create or replace function public.go_irl_masters002_create_dispatch(
  p_client_id text,
  p_master_id text,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_idempotency_key text,
  p_key_version text default 'masters002-v1'
) returns table (booking_id uuid, booking_status text, starts_at timestamptz, ends_at timestamptz, updated_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_caller text := public.go_irl_auth_user_key();
  v_slot record;
  v_existing public.masters002_booking_dispatches%rowtype;
  v_day date;
begin
  if auth.uid() is null or v_caller is null then raise exception 'masters002a_auth_required' using errcode = '28000'; end if;
  if p_client_id is distinct from v_caller then raise exception 'masters002a_client_mismatch' using errcode = '42501'; end if;
  if p_master_id is null or p_master_id !~ '^[0-9a-fA-F-]{36}$' or p_service_id is null or p_starts_at is null or
     p_idempotency_key is null or p_idempotency_key !~ '^beauty:[a-zA-Z0-9-]{8,80}$' or p_key_version is distinct from 'masters002-v1' then
    raise exception 'masters002a_invalid_technical_ids' using errcode = '22023';
  end if;
  -- One transaction lock for the entire master's calendar, including overlapping start times.
  perform pg_advisory_xact_lock(hashtextextended(p_master_id::uuid::text, 0));
  select d.* into v_existing from public.masters002_booking_dispatches d
    where d.master_id = p_master_id::uuid::text and d.client_id = v_caller and d.idempotency_key = p_idempotency_key;
  if found then
    if v_existing.service_id is distinct from p_service_id or v_existing.starts_at is distinct from p_starts_at then
      raise exception 'masters002a_idempotency_mismatch' using errcode = '22023';
    end if;
    return query select v_existing.booking_id,v_existing.status,v_existing.starts_at,v_existing.ends_at,v_existing.updated_at;
    return;
  end if;
  if p_starts_at <= now() then raise exception 'masters002a_slot_unavailable' using errcode = '22023'; end if;
  v_day := (p_starts_at at time zone 'Europe/Prague')::date;
  select a.* into v_slot from public.go_irl_list_public_beauty_availability(p_master_id::uuid,p_service_id,v_day,v_day) a
    where a.slot_start = p_starts_at;
  if not found then raise exception 'masters002a_slot_unavailable' using errcode = '22023'; end if;
  if exists (select 1 from public.masters002_booking_dispatches d where d.master_id = p_master_id::uuid::text and d.status in ('pending','confirmed') and d.starts_at < v_slot.reserved_until and coalesce(d.reserved_until,d.ends_at) > p_starts_at) then
    raise exception 'masters002a_slot_taken' using errcode = '23P01';
  end if;
  return query
    insert into public.masters002_booking_dispatches as d(client_id,master_id,service_id,starts_at,ends_at,reserved_until,status,key_version,idempotency_key)
    values (v_caller,p_master_id::uuid::text,p_service_id,p_starts_at,v_slot.service_end,v_slot.reserved_until,'pending',p_key_version,p_idempotency_key)
    returning d.booking_id,d.status,d.starts_at,d.ends_at,d.updated_at;
end;
$$;

revoke all on function public.go_irl_masters002_create_dispatch(text,text,uuid,timestamptz,text,text) from public, anon;
grant execute on function public.go_irl_masters002_create_dispatch(text,text,uuid,timestamptz,text,text) to authenticated;

comment on table public.masters002_booking_dispatches is 'MASTERS002A technical booking state only; never store client PII.';

create or replace function public.go_irl_masters002_list_availability(p_profile_id uuid,p_service_id uuid,p_from_date date,p_to_date date)
returns table(profile_id uuid,service_id uuid,slot_start timestamptz,service_end timestamptz,reserved_until timestamptz,timezone text,duration_minutes integer,buffer_minutes integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.* from public.go_irl_list_public_beauty_availability(p_profile_id,p_service_id,p_from_date,p_to_date) a
  where not exists (select 1 from public.masters002_booking_dispatches d where d.master_id=p_profile_id::text
    and d.status in ('pending','confirmed') and d.starts_at<a.reserved_until and coalesce(d.reserved_until,d.ends_at)>a.slot_start);
$$;
revoke all on function public.go_irl_masters002_list_availability(uuid,uuid,date,date) from public;
grant execute on function public.go_irl_masters002_list_availability(uuid,uuid,date,date) to anon,authenticated;
