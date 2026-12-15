-- Manual TEST-only change; not a Supabase migration. Do not execute on main/PROD.
-- Verify project ref fgajrdwtpvmhgnxhwjqs in the tool/dashboard before executing.
begin;
do $$
begin
  if current_database() <> 'postgres'
     or to_regclass('public.oauth_dev_accounts') is null
     or not exists (select from pg_catalog.pg_roles where rolname = 'int004_oauth_login')
  then raise exception 'Missing isolated INT004 TEST prerequisites'; end if;
end $$;

create schema int004_google_dev;
revoke all on schema int004_google_dev from public, anon, authenticated;
grant usage on schema int004_google_dev to int004_oauth_login;

-- An invoker view would require granting bulk access to the identity table.
-- The private function exposes only a lookup by an exact Google subject, read-only.
create function int004_google_dev.lookup_account(p_subject text)
returns table (id text, user_key text)
language sql stable security definer
set search_path = ''
as $$
  select distinct a.id::text, a.user_key
  from public.user_provider_identities i
  join public.app_users u on u.user_key = i.user_key and u.status = 'active'
  join public.oauth_dev_accounts a on a.user_key = u.user_key and a.id = u.id
  where p_subject ~ '^[0-9]{1,64}$'
    and i.provider = 'google' and i.status = 'active'
    and i.provider_user_id = p_subject
  limit 2
$$;
revoke all on function int004_google_dev.lookup_account(text) from public, anon, authenticated;
grant execute on function int004_google_dev.lookup_account(text) to int004_oauth_login;
commit;
