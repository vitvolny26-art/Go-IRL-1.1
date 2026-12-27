-- MASTERS000C: resolve a canonical owner only from trusted JWT or confirmed provider linkage.
-- The provider fallback requires an active, consented identity and never matches by display name.
begin;

create or replace function public.go_irl_auth_user_key()
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    nullif(auth.jwt() ->> 'go_irl_user_key', ''),
    nullif(auth.jwt() -> 'app_metadata' ->> 'go_irl_user_key', ''),
    (
      select identity.user_key
      from public.user_provider_identities identity
      where identity.status = 'active'
        and identity.consented_at is not null
        and identity.provider_email is not null
        and lower(identity.provider_email) = lower(nullif(auth.jwt() ->> 'email', ''))
      order by identity.updated_at desc
      limit 1
    )
  );
$$;

-- Preserve the record, but remove the stale Nails service from Viktor's active catalogue.
update public.beauty_professional_services
set archived = true, active = false, updated_at = now()
where profile_id = '7a1f05cc-7f4a-4f3e-838b-0715d64de9c5'
  and lower(service_name) = 'gel manicure'
  and archived = false;

commit;
