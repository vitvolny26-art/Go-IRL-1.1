-- Activ020: occupancy is independent of roster visibility.
begin;
create or replace function public.go_irl_activity_joined_counts(p_activity_ids uuid[])
returns table(activity_id uuid, joined_count integer)
language sql stable security definer
set search_path = ''
as $function$
  select a.id, count(m.user_key)::integer
  from public.activities a
  left join public.activity_members m on m.activity_id = a.id and m.status = 'joined'
  where a.id = any(p_activity_ids)
    and private.go_irl_can_read_activity(a.id, a.visibility, a.organizer_key)
  group by a.id;
$function$;
revoke all on function public.go_irl_activity_joined_counts(uuid[]) from public, anon, authenticated;
grant execute on function public.go_irl_activity_joined_counts(uuid[]) to anon, authenticated;
commit;
