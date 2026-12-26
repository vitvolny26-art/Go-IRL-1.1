-- Dedicated public profile read: retain the currently published city's public projection.
-- No additional table privileges, no ownership/private columns in the result.
create function public.go_irl_get_public_master(p_slug text,p_profession text,p_language text)
returns setof jsonb
language sql stable security definer set search_path to 'pg_catalog','public'
as $$
  select to_jsonb(v) || jsonb_build_object('service_specialization',s.specialization,
      'public_link',case when s.specialization ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
                          then '/master/'||s.specialization||'/'||v.slug else v.public_link end)
  from public.beauty_professional_profiles p
  cross join lateral public.go_irl_list_public_beauty_professionals_v3(p.city_id,p_language) v
  join public.beauty_professional_services s on s.id=v.service_id and s.profile_id=v.profile_id
  where p.slug=p_slug and p.id=v.profile_id and p.publication_state='published'
    and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(p_slug) between 3 and 48
    and (p_profession is null or (p_profession=s.specialization and p_profession ~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    and s.active and not s.archived
  order by s.sort_order,s.id;
$$;
revoke all on function public.go_irl_get_public_master(text,text,text) from public;
grant execute on function public.go_irl_get_public_master(text,text,text) to anon,authenticated;
