-- MASTERS002A: production-safe technical booking gate.
-- No client name, contact, email, notes or card payload is accepted here.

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

create unique index if not exists masters002a_idempotency_key_idx
  on public.masters002_booking_dispatches (master_id, idempotency_key);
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
  p_key_version text default 'v1'
) returns table (booking_id uuid, booking_status text, starts_at timestamptz, ends_at timestamptz, updated_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_owner_key text;
  v_duration integer;
  v_buffer integer;
  v_ends_at timestamptz;
begin
  if auth.uid() is null then raise exception 'masters002a_auth_required' using errcode = '28000'; end if;
  select p.owner_user_key into v_owner_key from public.beauty_professional_profiles p where p.id::text = p_master_id;
  if v_owner_key is null or v_owner_key <> public.go_irl_auth_user_key() then raise exception 'masters002a_master_not_owned' using errcode = '42501'; end if;
  select s.duration_minutes, coalesce(s.buffer_minutes, 0) into v_duration, v_buffer
    from public.beauty_professional_services s
    where s.id = p_service_id and s.profile_id::text = p_master_id and s.active = true and coalesce(s.archived, false) = false;
  if v_duration is null or v_duration <= 0 then raise exception 'masters002a_service_unavailable' using errcode = '22023'; end if;
  if p_client_id is null or btrim(p_client_id) = '' or p_idempotency_key is null or btrim(p_idempotency_key) = '' then raise exception 'masters002a_technical_ids_required' using errcode = '22023'; end if;
  v_ends_at := p_starts_at + make_interval(mins => v_duration + v_buffer);
  perform pg_advisory_xact_lock(hashtextextended(p_master_id, 0), floor(extract(epoch from p_starts_at) / 60)::bigint);
  if exists (select 1 from public.masters002_booking_dispatches d where d.master_id = p_master_id and d.status in ('pending','confirmed') and d.starts_at < v_ends_at and d.ends_at > p_starts_at) then
    raise exception 'masters002a_slot_taken' using errcode = '23P01';
  end if;
  return query
    insert into public.masters002_booking_dispatches(client_id,master_id,service_id,starts_at,ends_at,status,key_version,idempotency_key)
    values (p_client_id,p_master_id,p_service_id,p_starts_at,v_ends_at,'pending',p_key_version,p_idempotency_key)
    on conflict (master_id, idempotency_key) do update set updated_at = public.masters002_booking_dispatches.updated_at
    returning booking_id, status, starts_at, ends_at, updated_at;
end;
$$;

revoke all on function public.go_irl_masters002_create_dispatch(text,text,uuid,timestamptz,text,text) from public, anon;
grant execute on function public.go_irl_masters002_create_dispatch(text,text,uuid,timestamptz,text,text) to authenticated;

comment on table public.masters002_booking_dispatches is 'MASTERS002A technical booking state only; never store client PII.';
