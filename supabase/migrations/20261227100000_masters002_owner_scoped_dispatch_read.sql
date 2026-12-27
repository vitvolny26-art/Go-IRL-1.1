-- MASTERS002-A: owner-scoped technical dispatch read.
create or replace function public.go_irl_masters002_list_dispatches(p_master_id text)
returns table (
  booking_id uuid,
  client_id text,
  master_id text,
  service_id uuid,
  starts_at_utc timestamptz,
  ends_at_utc timestamptz,
  status text,
  updated_at_utc timestamptz
)
language sql
security definer
set search_path = public
as $$
  select d.booking_id, d.client_id, d.master_id, d.service_id,
         d.starts_at, d.ends_at, d.status, d.updated_at
  from public.masters002_booking_dispatches d
  join public.beauty_professional_profiles p on p.id::text = d.master_id
  where d.master_id = p_master_id
    and p.owner_user_key = public.go_irl_auth_user_key()
  order by d.starts_at asc;
$$;

revoke all on function public.go_irl_masters002_list_dispatches(text) from public, anon;
grant execute on function public.go_irl_masters002_list_dispatches(text) to authenticated;
