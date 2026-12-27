-- MASTERS002-A: technical-only booking dispatch.
-- Technical fields only; private card content is out of scope.
-- This migration is additive; legacy Beauty booking data is not deleted here.

create table if not exists public.masters002_booking_dispatches (
  booking_id uuid primary key,
  client_id text not null,
  master_id text not null,
  service_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null check (status in ('pending','confirmed','declined','cancelled','expired')),
  key_version text not null,
  idempotency_key text not null unique,
  reserved_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint masters002_booking_dispatches_time_check check (ends_at > starts_at)
);

alter table public.masters002_booking_dispatches enable row level security;

create index if not exists masters002_booking_dispatches_master_slot_idx
  on public.masters002_booking_dispatches (master_id, starts_at, ends_at);

create or replace function public.go_irl_masters002_create_dispatch(
  p_booking_id uuid,
  p_client_id text,
  p_master_id text,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_key_version text,
  p_idempotency_key text,
  p_reserved_until timestamptz default null
) returns table (booking_id uuid, booking_status text, starts_at timestamptz, ends_at timestamptz, updated_at timestamptz)
language plpgsql security invoker set search_path = public
as $$
begin
  if p_client_id is null or btrim(p_client_id) = '' or p_master_id is null or btrim(p_master_id) = '' then
    raise exception 'masters002_technical_ids_required' using errcode = '22023';
  end if;
  return query
  insert into public.masters002_booking_dispatches (booking_id, client_id, master_id, service_id, starts_at, ends_at, status, key_version, idempotency_key, reserved_until)
  values (p_booking_id, p_client_id, p_master_id, p_service_id, p_starts_at, p_ends_at, 'pending', p_key_version, p_idempotency_key, p_reserved_until)
  on conflict (idempotency_key) do update set updated_at = public.masters002_booking_dispatches.updated_at
  returning masters002_booking_dispatches.booking_id, masters002_booking_dispatches.status, masters002_booking_dispatches.starts_at, masters002_booking_dispatches.ends_at, masters002_booking_dispatches.updated_at;
end;
$$;

revoke all on public.masters002_booking_dispatches from anon, authenticated;
revoke all on function public.go_irl_masters002_create_dispatch(uuid,text,text,uuid,timestamptz,timestamptz,text,text,timestamptz) from public, anon, authenticated;

comment on table public.masters002_booking_dispatches is 'MASTERS002 technical booking state only; never add client PII or card content.';
