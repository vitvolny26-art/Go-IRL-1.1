-- 1. Enforce activity capacity in the database for every write path.
-- 2. Let users change only their own language in app_users, so a blocked account
--    cannot reactivate itself. Service-role writes are unaffected.
-- Existing members of already overbooked activities are kept.
begin;

create or replace function public.go_irl_enforce_activity_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_capacity integer;
  v_joined integer;
begin
  -- Lock the activity so that concurrent joins are counted one after another.
  select activity.capacity into v_capacity
  from public.activities activity
  where activity.id = new.activity_id
  for update;

  -- A missing activity is reported by the foreign key.
  if not found then
    return new;
  end if;

  -- An upsert of someone who already holds a place does not take another one.
  if exists (
    select 1 from public.activity_members member
    where member.activity_id = new.activity_id
      and member.user_key = new.user_key
      and member.status = 'joined'
  ) then
    return new;
  end if;

  select count(*)::integer into v_joined
  from public.activity_members member
  where member.activity_id = new.activity_id
    and member.status = 'joined';

  if v_joined >= v_capacity then
    raise exception 'event_full' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.go_irl_enforce_activity_capacity() from public, anon, authenticated;

drop trigger if exists activity_members_enforce_capacity on public.activity_members;
create trigger activity_members_enforce_capacity
before insert or update of status, activity_id on public.activity_members
for each row
when (new.status = 'joined')
execute function public.go_irl_enforce_activity_capacity();

revoke update on public.app_users from anon, authenticated;
grant update (language_code) on public.app_users to authenticated;

notify pgrst, 'reload schema';

commit;
