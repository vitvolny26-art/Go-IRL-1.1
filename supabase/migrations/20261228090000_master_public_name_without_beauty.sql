-- Preserve each former public name for its original profile. No profile rename occurs on migration.
alter table public.beauty_professional_profiles drop constraint if exists beauty_professional_profiles_slug_check;
alter table public.beauty_professional_profiles add constraint beauty_professional_profiles_slug_check
  check (char_length(slug) between 3 and 48 and slug = lower(slug) and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

create table if not exists public.master_public_slug_registry (
  slug text primary key check (char_length(slug) between 3 and 48 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  profile_id uuid not null references public.beauty_professional_profiles(id) on delete cascade
);
alter table public.master_public_slug_registry enable row level security;
revoke all on table public.master_public_slug_registry from public, anon, authenticated;
insert into public.master_public_slug_registry(slug, profile_id)
select slug, id from public.beauty_professional_profiles
on conflict (slug) do nothing;

-- Regardless of the caller or write path, a former public name is reserved.
-- AFTER trigger allows new profile inserts to satisfy their foreign key.
create or replace function public.reserve_master_public_slug()
returns trigger language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.master_public_slug_registry(slug, profile_id)
  values(new.slug, new.id)
  on conflict (slug) do update set profile_id=excluded.profile_id
    where public.master_public_slug_registry.profile_id=excluded.profile_id;
  if not found then
    raise exception 'master public name is reserved' using errcode='23505';
  end if;
  return new;
end;
$$;
revoke all on function public.reserve_master_public_slug() from public, anon, authenticated;
drop trigger if exists master_public_slug_registry_reserve on public.beauty_professional_profiles;
create trigger master_public_slug_registry_reserve
after insert or update of slug on public.beauty_professional_profiles
for each row execute function public.reserve_master_public_slug();

create or replace function public.update_my_beauty_slug(p_slug text)
returns table (
  status text,
  public_slug text,
  updated_at timestamptz
)
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_updated_at timestamptz;
begin
  if public.go_irl_auth_user_key() is null or not public.go_irl_current_user_is_professional() then
    raise exception 'current professional role required' using errcode = '42501';
  end if;

  if char_length(v_slug) not between 3 and 48
    or v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or v_slug in ('workspace','claim') then
    return query select 'invalid_slug'::text, v_slug, null::timestamptz;
    return;
  end if;

  begin
    update public.beauty_professional_profiles profile
    set slug = v_slug
    where profile.owner_user_key = public.go_irl_auth_user_key()
    returning profile.updated_at into v_updated_at;
  exception when unique_violation then
    return query select 'slug_taken'::text, v_slug, null::timestamptz;
    return;
  end;

  if not found then
    return query select 'profile_missing'::text, v_slug, null::timestamptz;
    return;
  end if;

  return query select 'saved'::text, v_slug, v_updated_at;
end;
$$;

revoke all on function public.update_my_beauty_slug(text) from public;
revoke all on function public.update_my_beauty_slug(text) from anon;
grant execute on function public.update_my_beauty_slug(text) to authenticated;

notify pgrst, 'reload schema';

CREATE OR REPLACE FUNCTION public.go_irl_get_public_master_v2(p_slug text, p_profession text, p_language text)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select to_jsonb(v) || jsonb_build_object('service_specialization',s.specialization,'requested_slug',p_slug,
      'public_link',case when s.specialization ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
                          then '/master/'||s.specialization||'/'||v.slug else v.public_link end)
  from public.beauty_professional_profiles p
  cross join lateral public.go_irl_list_public_beauty_professionals_v4(p.city_id,p_language) v
  join public.beauty_professional_services s on s.id=v.service_id and s.profile_id=v.profile_id
  where exists (select 1 from public.master_public_slug_registry r where r.slug=p_slug and r.profile_id=p.id) and p.id=v.profile_id and p.publication_state='published'
    and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(p_slug) between 3 and 48
    and (p_profession is null or (p_profession=s.specialization and p_profession ~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    and s.active and not s.archived
  order by s.sort_order,s.id;
$function$
;
revoke all on function public.go_irl_get_public_master_v2(text,text,text) from public;
grant execute on function public.go_irl_get_public_master_v2(text,text,text) to anon,authenticated,service_role;
