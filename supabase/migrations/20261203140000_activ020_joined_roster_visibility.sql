begin;
create or replace function private.go_irl_can_read_activity_member(p_activity_id uuid, p_member_user_key text)
returns boolean language sql stable security definer set search_path = ''
as $function$
  select
    private.go_irl_request_can_moderate()
    or p_member_user_key = public.go_irl_request_user_key()
    or exists (
      select 1 from public.activities activity
      where activity.id = p_activity_id
        and (activity.organizer_key = public.go_irl_request_user_key() or activity.visibility = 'public')
    )
    or (
      exists (
        select 1 from public.activity_members viewer
        where viewer.activity_id = p_activity_id
          and viewer.user_key = public.go_irl_request_user_key()
          and viewer.status = 'joined'
      )
      and exists (
        select 1 from public.activity_members target
        where target.activity_id = p_activity_id
          and target.user_key = p_member_user_key
          and target.status = 'joined'
      )
    );
$function$;
commit;
