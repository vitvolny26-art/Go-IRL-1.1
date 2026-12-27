-- MASTERS002A: owner-only technical dispatch read and lifecycle transitions.

drop function if exists public.go_irl_masters002_list_dispatches();
create function public.go_irl_masters002_list_dispatches()
returns table (booking_id uuid, client_id text, master_id text, service_id uuid, starts_at timestamptz, ends_at timestamptz, status text, key_version text, updated_at timestamptz)
language sql security definer set search_path = public, pg_temp
as $$
  select d.booking_id, d.client_id, d.master_id, d.service_id, d.starts_at, d.ends_at, d.status, d.key_version, d.updated_at
  from public.masters002_booking_dispatches d
  join public.beauty_professional_profiles p on p.id::text = d.master_id
  where auth.uid() is not null and p.owner_user_key = public.go_irl_auth_user_key()
  order by d.starts_at asc;
$$;

create or replace function public.go_irl_masters002_transition_dispatch(
  p_booking_id uuid,
  p_status text
) returns table (booking_id uuid, booking_status text, updated_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_updated public.masters002_booking_dispatches%rowtype;
begin
  if auth.uid() is null or public.go_irl_auth_user_key() is null then raise exception 'masters002a_auth_required' using errcode = '28000'; end if;
  if p_status is null or p_status not in ('confirmed', 'declined', 'cancelled') then
    raise exception 'masters002a_invalid_transition' using errcode = '22023';
  end if;
  update public.masters002_booking_dispatches d
     set status = p_status, updated_at = now()
    from public.beauty_professional_profiles p
   where d.booking_id = p_booking_id
     and p.id::text = d.master_id
     and p.owner_user_key = public.go_irl_auth_user_key()
     and d.status = 'pending'
  returning d.* into v_updated;
  if v_updated.booking_id is null then raise exception 'masters002a_dispatch_not_owned_or_not_pending' using errcode = '42501'; end if;
  return query select v_updated.booking_id, v_updated.status, v_updated.updated_at;
end;
$$;

revoke all on function public.go_irl_masters002_list_dispatches() from public, anon;
revoke all on function public.go_irl_masters002_transition_dispatch(uuid,text) from public, anon;
grant execute on function public.go_irl_masters002_list_dispatches() to authenticated;
grant execute on function public.go_irl_masters002_transition_dispatch(uuid,text) to authenticated;
