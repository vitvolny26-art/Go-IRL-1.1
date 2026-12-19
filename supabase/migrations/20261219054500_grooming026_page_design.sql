begin;

alter table public.beauty_professional_profiles
  add column if not exists page_design jsonb not null default '{"template":"editorial","palette":"rose","blocks":["about","services","portfolio","location","hours","contacts"],"hiddenBlocks":[]}'::jsonb;

create or replace function public.get_my_beauty_profile_v4()
returns table (
  profile_id uuid, slug text, city_id text, display_name text, public_location text,
  contact text, exact_address text, publication_state text, description_i18n jsonb,
  instagram_url text, experience_i18n jsonb, specialization_i18n jsonb, hygiene_i18n jsonb,
  materials_i18n jsonb, spoken_languages_i18n jsonb, certificates_i18n jsonb,
  booking_notes_i18n jsonb, portfolio jsonb, services jsonb, page_design jsonb, updated_at timestamptz
)
language sql stable security invoker set search_path = pg_catalog, public
as $$
  select profile.id, profile.slug, profile.city_id, profile.display_name, profile.public_location,
    profile.contact, profile.exact_address, profile.publication_state, profile.description_i18n,
    profile.instagram_url, profile.experience_i18n, profile.specialization_i18n, profile.hygiene_i18n,
    profile.materials_i18n, profile.spoken_languages_i18n, profile.certificates_i18n,
    profile.booking_notes_i18n, profile.portfolio,
    coalesce((select jsonb_agg(jsonb_build_object(
      'id', service.client_key, 'database_id', service.id, 'name', service.service_name,
      'name_i18n', service.service_name_i18n, 'duration_minutes', service.duration_minutes,
      'price_czk', service.price_czk, 'buffer_minutes', service.buffer_minutes,
      'active', service.active, 'sort_order', service.sort_order
    ) order by service.sort_order, service.created_at)
      from public.beauty_professional_services service
      where service.profile_id = profile.id and service.archived = false), '[]'::jsonb),
    profile.page_design,
    greatest(profile.updated_at, coalesce((select max(service.updated_at)
      from public.beauty_professional_services service
      where service.profile_id = profile.id and service.archived = false), profile.updated_at))
  from public.beauty_professional_profiles profile
  where profile.owner_user_key = public.go_irl_auth_user_key()
    and public.go_irl_current_user_is_professional()
  limit 1;
$$;

create or replace function public.save_my_beauty_profile_v5(
  p_display_name text, p_public_location text, p_contact text, p_exact_address text,
  p_description_i18n jsonb, p_instagram_url text, p_experience_i18n jsonb,
  p_specialization_i18n jsonb, p_hygiene_i18n jsonb, p_materials_i18n jsonb,
  p_spoken_languages_i18n jsonb, p_certificates_i18n jsonb, p_booking_notes_i18n jsonb,
  p_portfolio jsonb, p_services jsonb, p_page_design jsonb, p_publication_state text,
  p_expected_updated_at timestamptz default null
)
returns table (status text, profile_id uuid, slug text, publication_state text, updated_at timestamptz)
language plpgsql security invoker set search_path = pg_catalog, public
as $$
declare v_result record; v_design jsonb;
begin
  select * into v_result from public.save_my_beauty_profile_v4(
    p_display_name,p_public_location,p_contact,p_exact_address,p_description_i18n,p_instagram_url,
    p_experience_i18n,p_specialization_i18n,p_hygiene_i18n,p_materials_i18n,
    p_spoken_languages_i18n,p_certificates_i18n,p_booking_notes_i18n,p_portfolio,p_services,
    p_publication_state,p_expected_updated_at
  );
  if v_result.status <> 'saved' then return query select v_result.status::text,v_result.profile_id::uuid,v_result.slug::text,v_result.publication_state::text,v_result.updated_at::timestamptz; return; end if;
  v_design := jsonb_build_object(
    'template', case when p_page_design->>'template' in ('editorial','spotlight','compact') then p_page_design->>'template' else 'editorial' end,
    'palette', case when p_page_design->>'palette' in ('rose','navy','sage','sand') then p_page_design->>'palette' else 'rose' end,
    'blocks', coalesce((select jsonb_agg(value) from jsonb_array_elements_text(coalesce(p_page_design->'blocks','[]'::jsonb)) value where value in ('about','services','portfolio','location','hours','contacts')), '["about","services","portfolio","location","hours","contacts"]'::jsonb),
    'hiddenBlocks', coalesce((select jsonb_agg(value) from jsonb_array_elements_text(coalesce(p_page_design->'hiddenBlocks','[]'::jsonb)) value where value in ('about','services','portfolio','location','hours','contacts')), '[]'::jsonb)
  );
  update public.beauty_professional_profiles set page_design=v_design, updated_at=clock_timestamp()
    where id=v_result.profile_id and owner_user_key=public.go_irl_auth_user_key();
  return query select 'saved'::text,p.id,p.slug,p.publication_state,p.updated_at from public.beauty_professional_profiles p where p.id=v_result.profile_id;
end;
$$;

revoke all on function public.get_my_beauty_profile_v4() from public, anon;
revoke all on function public.save_my_beauty_profile_v5(text,text,text,text,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,timestamptz) from public, anon;
grant execute on function public.get_my_beauty_profile_v4() to authenticated;
grant execute on function public.save_my_beauty_profile_v5(text,text,text,text,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,timestamptz) to authenticated;

commit;
