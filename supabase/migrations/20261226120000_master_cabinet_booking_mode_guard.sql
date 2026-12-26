begin;

alter table public.beauty_professional_profiles
  drop constraint if exists beauty_professional_profiles_confirmation_mode_check;

alter table public.beauty_professional_profiles
  add constraint beauty_professional_profiles_confirmation_mode_check
  check (confirmation_mode in ('call_only', 'manual', 'automatic'));

create or replace function public.go_irl_guard_beauty_confirmation_mode()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.confirmation_mode = 'automatic'
    and not exists (
      select 1
      from public.beauty_google_calendar_connections connection
      where connection.profile_id = new.id
        and connection.refresh_token_ciphertext is not null
        and coalesce(connection.last_error_code, '') = ''
    ) then
    raise exception 'verified Google Calendar is required for automatic booking'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists beauty_confirmation_mode_calendar_guard
on public.beauty_professional_profiles;

create trigger beauty_confirmation_mode_calendar_guard
before insert or update of confirmation_mode
on public.beauty_professional_profiles
for each row
execute function public.go_irl_guard_beauty_confirmation_mode();

revoke all on function public.go_irl_guard_beauty_confirmation_mode() from public;

commit;
