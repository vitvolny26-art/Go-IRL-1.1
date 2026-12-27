-- Owner-only readback for resolving conflicting account-local editor drafts.
-- No changes to existing table grants, profile data, services, or schedules.
begin;
create function public.go_irl_get_my_beauty_workspace_schedule(p_profile_id uuid, p_expected_updated_at timestamptz)
returns table (confirmation_mode text, rules jsonb)
language plpgsql stable security definer
set search_path = pg_catalog, public
as $fn$
begin
  if not coalesce(public.go_irl_owns_beauty_profile(p_profile_id), false) then
    raise exception 'current professional profile ownership required' using errcode='42501';
  end if;
  return query
    select p.confirmation_mode, coalesce((
      select jsonb_agg(jsonb_build_object(
        'weekday', r.weekday, 'start_time', r.start_time, 'end_time', r.end_time,
        'timezone', r.timezone, 'slot_interval_minutes', r.slot_interval_minutes
      ) order by r.weekday,r.start_time,r.end_time)
      from public.beauty_availability_rules r where r.profile_id = p.id and r.active
    ),'[]'::jsonb)
    from public.beauty_professional_profiles p
    where p.id = p_profile_id and p.owner_user_key=public.go_irl_auth_user_key()
      and p.updated_at = p_expected_updated_at;
  if not found then
    raise exception 'beauty_profile_conflict' using errcode='40001';
  end if;
end;
$fn$;
revoke all on function public.go_irl_get_my_beauty_workspace_schedule(uuid,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_get_my_beauty_workspace_schedule(uuid,timestamptz) to authenticated;
commit;
