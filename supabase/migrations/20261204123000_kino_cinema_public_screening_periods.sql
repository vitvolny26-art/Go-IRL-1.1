begin;

-- Date bounds are independent of the upcoming-show projection and its row limit.
create function public.city_posters_cinema_screening_periods(p_city_id text)
returns table (movie_id uuid, first_screening_date date, last_screening_date date)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  with published as (
    select m.id, m.selection_week_start
    from public.cinema_catalog_movies m
    where m.city_id = nullif(btrim(p_city_id), '')
      and coalesce((m.readiness ->> 'ready')::boolean, false)
      and m.publication_state = 'published'
  ),
  latest_selection as (
    select max(p.selection_week_start) as week_start from published p
  )
  select
    p.id,
    min((s.starts_at at time zone s.venue_timezone)::date),
    max((s.starts_at at time zone s.venue_timezone)::date)
  from published p
  join latest_selection l on l.week_start = p.selection_week_start
  join public.cinema_catalog_screenings s on s.catalog_movie_id = p.id
  group by p.id;
$$;

revoke all on function public.city_posters_cinema_screening_periods(text) from public;
grant execute on function public.city_posters_cinema_screening_periods(text) to anon, authenticated, service_role;

comment on function public.city_posters_cinema_screening_periods(text) is
  'Guest-safe local screening date bounds for ready, owner-published movies of the latest published selection; no history or ticket details exposed.';

notify pgrst, 'reload schema';
commit;
