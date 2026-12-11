-- Draft only. Installs an explicit carry operation, without invoking it.
begin;
create table public.cinema_sr_carried_cards (
  current_catalog_id uuid primary key references public.cinema_catalog_movies(id),
  original_catalog_id uuid not null references public.cinema_catalog_movies(id),
  event_id uuid not null references public.city_posters_events(id),
  telegram_chat_id bigint not null,
  telegram_message_id bigint not null check (telegram_message_id > 0),
  linked_at timestamptz not null default clock_timestamp(),
  check (current_catalog_id <> original_catalog_id)
);
alter table public.cinema_sr_carried_cards enable row level security;
revoke all on public.cinema_sr_carried_cards from public,anon,authenticated;
grant select,insert on public.cinema_sr_carried_cards to service_role;

create function public.cinema_sr_carry_confirmed_card(
  p_current uuid,p_original uuid,p_event uuid,p_expected_updated_at timestamptz,
  p_source_run text,p_approved_by text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  cur public.cinema_catalog_movies%rowtype;
  old public.cinema_catalog_movies%rowtype;
  prior public.cinema_sr_carried_cards%rowtype;
  today date := (clock_timestamp() at time zone 'Europe/Prague')::date;
  original_last date;
  current_last date;
  matched_receipts int;
  chat bigint;
  message bigint;
begin
  if p_current is null or p_original is null or p_current=p_original or p_event is null
    or p_expected_updated_at is null or nullif(btrim(p_source_run),'') is null
    or nullif(btrim(p_approved_by),'') is null
  then raise exception 'sr_carry_invalid_request'; end if;
  select * into cur from public.cinema_catalog_movies where id=p_current for update;
  if not found then raise exception 'sr_carry_unknown_current'; end if;
  select * into old from public.cinema_catalog_movies where id=p_original for share;
  if not found or cur.city_id <> 'olomouc' or old.city_id <> cur.city_id
    or old.selection_week_start >= cur.selection_week_start or cur.imdb_id is null or old.imdb_id is distinct from cur.imdb_id
    or old.publication_state <> 'published' or old.published_at is null or old.published_event_id is distinct from p_event
    or exists(select 1 from public.cinema_sr_carried_cards link where link.current_catalog_id=p_original)
    or cur.readiness @> jsonb_build_object('ready',true,'source_identity_verified',true,
      'source_snapshot_run_id',p_source_run,'verified_source_run_id',p_source_run) is not true
  then raise exception 'sr_carry_identity_unverified'; end if;
  select * into prior from public.cinema_sr_carried_cards where current_catalog_id=p_current;
  if found then
    if prior.original_catalog_id=p_original and prior.event_id=p_event and cur.published_event_id=p_event
      and cur.approved_by=p_approved_by and cur.publication_state='published'
    then return false; end if;
    raise exception 'sr_carry_conflicting_replay';
  end if;
  if today not between cur.selection_week_start and cur.selection_week_end
    or cur.updated_at is distinct from p_expected_updated_at
    or cur.publication_state <> 'approved' or cur.approved_at is null or cur.approved_by is distinct from p_approved_by
    or cur.published_at is not null or cur.published_event_id is not null
    or exists(select 1 from public.cinema_sr_publication_attempts a where a.catalog_movie_id=p_current)
    or exists(select 1 from public.cinema_catalog_movies newer where newer.city_id=cur.city_id
      and newer.selection_week_start>cur.selection_week_start and newer.selection_week_start<=today
      and newer.readiness @> '{"ready":true,"source_identity_verified":true}'::jsonb
      group by newer.selection_week_start having count(distinct newer.rank)=10)
  then raise exception 'sr_carry_current_not_eligible'; end if;
  perform 1 from public.city_posters_events e where e.id=p_event and e.city_id=cur.city_id
    and e.status='published' and e.published_at is not null for share;
  if not found then raise exception 'sr_carry_site_receipt_missing'; end if;
  perform 1 from public.city_posters_telegram_publications t where t.event_id=p_event and t.city_id=cur.city_id
    and t.telegram_message_id>0 and t.published_at is not null and t.deleted_at is null for share;
  select count(*),min(t.telegram_chat_id),min(t.telegram_message_id)
  into matched_receipts,chat,message from public.city_posters_telegram_publications t
  where t.event_id=p_event and t.city_id=cur.city_id and t.telegram_message_id>0 and t.published_at is not null and t.deleted_at is null;
  if matched_receipts <> 1 or chat is null or chat=0 then raise exception 'sr_carry_telegram_receipt_missing_or_ambiguous'; end if;
  select max((starts_at at time zone venue_timezone)::date) into original_last
    from public.cinema_catalog_screenings where catalog_movie_id=p_original;
  select max((starts_at at time zone venue_timezone)::date) into current_last
    from public.cinema_catalog_screenings where catalog_movie_id=p_current;
  if original_last is null or current_last is null or current_last<original_last
  then raise exception 'sr_carry_screening_date_regression'; end if;
  insert into public.cinema_sr_carried_cards(current_catalog_id,original_catalog_id,event_id,telegram_chat_id,telegram_message_id)
  values(p_current,p_original,p_event,chat,message);
  update public.cinema_catalog_movies set publication_state='published',published_event_id=p_event,
    published_at=old.published_at,updated_at=clock_timestamp()
  where id=p_current;
  return true;
end $$;
revoke all on function public.cinema_sr_carry_confirmed_card(uuid,uuid,uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.cinema_sr_carry_confirmed_card(uuid,uuid,uuid,timestamptz,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.city_posters_cinema_catalog(p_city_id text, p_language text, p_limit integer DEFAULT 800)
 RETURNS TABLE(screening_id uuid, movie_id uuid, cinema_id uuid, cinema_name text, cinema_address text, venue_timezone text, movie_title text, original_title text, release_year integer, duration_minutes integer, genres jsonb, age_rating text, imdb_rating numeric, poster_url text, description text, director text, lead_actors jsonb, starts_at timestamp with time zone, ends_at timestamp with time zone, local_date date, local_time text, audio_language text, subtitle_languages jsonb, version_type text, format text, auditorium text, screening_tags jsonb, ticket_url text, source_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  with requested_language as (
    select case lower(btrim(coalesce(p_language, 'en')))
      when 'ru' then 'ru'
      when 'uk' then 'uk'
      when 'cs' then 'cs'
      when 'en' then 'en'
      when 'pl' then 'pl'
      when 'sk' then 'sk'
      else 'en'
    end as language
  ),
  latest_selection as (
    select max(x.selection_week_start) as week_start
    from (
      select m.selection_week_start
      from public.cinema_catalog_movies m
      where m.city_id=nullif(btrim(p_city_id),'')
        and coalesce((m.readiness ->> 'ready')::boolean,false)
        and m.publication_state='published'
      group by m.selection_week_start
      having nullif(btrim(p_city_id),'') <> 'olomouc'
         or (count(distinct m.rank)=10 and count(distinct m.published_event_id)=10)
    ) x
  )
  select
    s.id as screening_id,
    coalesce(original.id,m.id) as movie_id,
    md5(m.city_id || ':' || s.cinema_key)::uuid as cinema_id,
    s.cinema_name,
    s.cinema_address,
    s.venue_timezone,
    coalesce(nullif(btrim((case when original.id is null then m.translations else original.translations end) -> lang.language ->> 'title'), ''), (case when original.id is null then m.canonical_title else original.canonical_title end)) as movie_title,
    (case when original.id is null then m.original_title else original.original_title end),
    (case when original.id is null then m.release_year else original.release_year end),
    (case when original.id is null then m.duration_minutes else original.duration_minutes end),
    case when jsonb_typeof((case when original.id is null then m.translations else original.translations end) -> lang.language -> 'genres') = 'array'
      then (case when original.id is null then m.translations else original.translations end) -> lang.language -> 'genres'
      else '[]'::jsonb end as genres,
    (case when original.id is null then m.age_rating else original.age_rating end),
    (case when original.id is null then m.imdb_rating else original.imdb_rating end),
    (case when original.id is null then m.poster_url else original.poster_url end),
    coalesce(nullif(btrim((case when original.id is null then m.translations else original.translations end) -> lang.language ->> 'description'), ''), (case when original.id is null then m.description else original.description end)) as description,
    nullif(btrim((case when original.id is null then m.translations else original.translations end) -> lang.language ->> 'director'), '') as director,
    case when jsonb_typeof((case when original.id is null then m.translations else original.translations end) -> lang.language -> 'lead_actors') = 'array'
      then (case when original.id is null then m.translations else original.translations end) -> lang.language -> 'lead_actors'
      else '[]'::jsonb end as lead_actors,
    s.starts_at,
    s.ends_at,
    (s.starts_at at time zone s.venue_timezone)::date as local_date,
    to_char(s.starts_at at time zone s.venue_timezone, 'HH24:MI') as local_time,
    s.audio_language,
    s.subtitle_languages,
    s.version_type,
    s.format,
    s.auditorium,
    s.screening_tags,
    s.ticket_url,
    s.source_url
  from public.cinema_catalog_movies m
  left join public.cinema_sr_carried_cards linked on linked.current_catalog_id=m.id and linked.event_id=m.published_event_id
  left join public.cinema_catalog_movies original on original.id=linked.original_catalog_id
  cross join requested_language lang
  join latest_selection l on l.week_start = m.selection_week_start
  join public.cinema_catalog_screenings s on s.catalog_movie_id = m.id
  where m.city_id = nullif(btrim(p_city_id), '')
    and coalesce((m.readiness ->> 'ready')::boolean, false)
    and m.publication_state = 'published'
    and s.starts_at >= now() - interval '30 minutes'
  order by s.starts_at asc, m.rank asc
  limit greatest(1, least(coalesce(p_limit, 800), 800));
$function$;

CREATE OR REPLACE FUNCTION public.city_posters_cinema_screening_periods(p_city_id text)
 RETURNS TABLE(movie_id uuid, first_screening_date date, last_screening_date date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  with published as (
    select m.id, m.selection_week_start, m.published_event_id
    from public.cinema_catalog_movies m
    where m.city_id = nullif(btrim(p_city_id), '')
      and coalesce((m.readiness ->> 'ready')::boolean, false)
      and m.publication_state = 'published'
  ),
  latest_selection as (
    select max(x.selection_week_start) as week_start
    from (
      select m.selection_week_start
      from public.cinema_catalog_movies m
      where m.city_id=nullif(btrim(p_city_id),'')
        and coalesce((m.readiness ->> 'ready')::boolean,false)
        and m.publication_state='published'
      group by m.selection_week_start
      having nullif(btrim(p_city_id),'') <> 'olomouc'
         or (count(distinct m.rank)=10 and count(distinct m.published_event_id)=10)
    ) x
  )
  select
    coalesce(linked.original_catalog_id,p.id),
    coalesce((select min((historic.starts_at at time zone historic.venue_timezone)::date)
        from public.cinema_catalog_screenings historic where historic.catalog_movie_id=linked.original_catalog_id),
      min((s.starts_at at time zone s.venue_timezone)::date)),
    max((s.starts_at at time zone s.venue_timezone)::date)
  from published p
  join latest_selection l on l.week_start = p.selection_week_start
  join public.cinema_catalog_screenings s on s.catalog_movie_id = p.id
  left join public.cinema_sr_carried_cards linked on linked.current_catalog_id=p.id and linked.event_id=p.published_event_id
  group by p.id,linked.original_catalog_id;
$function$;

-- A carried card can advance the sequence only with its original verified receipts.
create function public.cinema_sr_has_exact_publication_receipt(p_catalog_id uuid,p_run text)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(
    select 1 from public.cinema_catalog_movies m
    where m.id=p_catalog_id and m.publication_state='published' and m.published_at is not null
      and m.readiness @> jsonb_build_object('source_snapshot_run_id',p_run,'verified_source_run_id',p_run)
      and (
        exists(select 1 from public.cinema_sr_publication_attempts j where j.catalog_movie_id=m.id
          and j.rank=m.rank and j.status='succeeded' and j.source_run_id=p_run
          and j.week_key=m.selection_week_start::text||'..'||m.selection_week_end::text
          and j.catalog_event_id=m.published_event_id and j.telegram_chat_id<>0
          and j.telegram_message_id>0 and nullif(btrim(j.independent_receipt),'') is not null)
        or exists(select 1 from public.cinema_sr_carried_cards link
          join public.cinema_catalog_movies original on original.id=link.original_catalog_id
          join public.city_posters_events e on e.id=link.event_id and e.city_id=m.city_id
            and e.status='published' and e.published_at is not null
          join public.city_posters_telegram_publications t on t.event_id=e.id and t.city_id=m.city_id
            and t.telegram_chat_id=link.telegram_chat_id and t.telegram_message_id=link.telegram_message_id
            and t.published_at is not null and t.deleted_at is null
          where link.current_catalog_id=m.id and link.event_id=m.published_event_id
            and original.published_event_id=e.id and original.publication_state='published')
      )
  );
$$;
revoke all on function public.cinema_sr_has_exact_publication_receipt(uuid,text) from public,anon,authenticated;
grant execute on function public.cinema_sr_has_exact_publication_receipt(uuid,text) to service_role;

create or replace function public.cinema_sr_create_owner_approval_intent(
  p_week_start date, p_week_end date, p_source_run_id text, p_scope text,
  p_owner_id bigint, p_chat_id bigint, p_manifest jsonb
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_today date := (clock_timestamp() at time zone 'Europe/Prague')::date;
  v_first integer;
  v_last integer;
  v_matches integer;
  v_id uuid;
begin
  if p_week_start is null or p_week_end is distinct from p_week_start + 13
    or extract(isodow from p_week_start) <> 4
    or p_scope is null or p_scope not in ('top7','8','9','10')
    or not public.cinema_sr_scope_in_current_cycle(v_today,p_week_start,p_week_end,p_scope)
    or exists (
    select 1 from public.cinema_catalog_movies newer
    where newer.city_id='olomouc' and newer.selection_week_start > p_week_start
      and newer.selection_week_start <= v_today
      and newer.readiness @> '{"ready":true,"source_identity_verified":true}'::jsonb
    group by newer.selection_week_start having count(distinct newer.rank)=10
  )
    or p_owner_id is null or p_owner_id <= 0 or p_chat_id is distinct from p_owner_id
    or p_source_run_id is null or p_source_run_id !~ '^kino-weekly-olomouc-[0-9T:.Z+-]+$'
    or jsonb_typeof(p_manifest) is distinct from 'array'
  then raise exception 'sr_intent_invalid_request'; end if;

  v_first := case when p_scope = 'top7' then 1 else p_scope::integer end;
  v_last := case when p_scope = 'top7' then 7 else p_scope::integer end;

  if jsonb_array_length(p_manifest) <> v_last - v_first + 1
  then raise exception 'sr_intent_incomplete_manifest'; end if;

  -- Unique rank and movie id on the real cohort, plus the expected revision.
  select count(distinct m.rank) into v_matches
  from jsonb_to_recordset(p_manifest) x(id uuid, rank integer, updated_at timestamptz)
  join public.cinema_catalog_movies m on m.id = x.id and m.rank = x.rank and m.updated_at = x.updated_at
  where m.city_id = 'olomouc' and m.selection_week_start = p_week_start
    and m.selection_week_end = p_week_end and m.rank between v_first and v_last
    and m.publication_state = 'ready' and m.approved_by is null and m.approved_at is null
    and m.published_event_id is null and m.published_at is null
    and m.readiness @> jsonb_build_object('ready',true,'identity_review_required',false,
      'source_identity_verified',true,'source_snapshot_run_id',p_source_run_id,'verified_source_run_id',p_source_run_id);
  if v_matches <> v_last - v_first + 1 then raise exception 'sr_intent_stale_manifest'; end if;

  if v_first > 1 and v_first - 1 <> (
    select count(*) from public.cinema_catalog_movies m
    where m.city_id = 'olomouc' and m.selection_week_start = p_week_start
      and m.selection_week_end = p_week_end and m.rank between 1 and v_first-1
      and m.publication_state = 'published' and m.published_at is not null
      and public.cinema_sr_has_exact_publication_receipt(m.id,p_source_run_id)
  ) then raise exception 'sr_intent_previous_publication_not_verified'; end if;

  -- There is at most one issue/dispatch opportunity for a scope. A lost send must
  -- be reconciled, not retried blindly, so a duplicate returns NULL.
  insert into public.cinema_sr_owner_approval_intents
    (city_id,week_start,week_end,source_run_id,scope,owner_id,chat_id,manifest,expires_at)
  values ('olomouc',p_week_start,p_week_end,p_source_run_id,p_scope,p_owner_id,p_chat_id,p_manifest,
    least(greatest(clock_timestamp()+interval '24 hours', (p_week_start+1)::timestamp at time zone 'Europe/Prague'), (p_week_end+1)::timestamp at time zone 'Europe/Prague'))
  on conflict (city_id,week_start,source_run_id,scope) do nothing
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.cinema_sr_claim_owner_approval_intent(
  p_intent_id uuid,p_owner_id bigint,p_chat_id bigint,p_telegram_message_id bigint
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_intent public.cinema_sr_owner_approval_intents%rowtype;
  v_now timestamptz;
  v_first integer;
  v_last integer;
  v_cohort_count integer;
  v_earlier integer;
  v_people jsonb;
begin
  select * into v_intent from public.cinema_sr_owner_approval_intents
  where id = p_intent_id for update;
  if not found then raise exception 'sr_intent_unknown'; end if;
  v_now := clock_timestamp();
  if p_owner_id is distinct from v_intent.owner_id or p_chat_id is distinct from v_intent.chat_id
    or v_intent.telegram_message_id is null or p_telegram_message_id is distinct from v_intent.telegram_message_id
  then raise exception 'sr_intent_wrong_message'; end if;
  if v_intent.consumed_at is not null then raise exception 'sr_intent_already_consumed'; end if;
  if v_now >= v_intent.expires_at or (v_now at time zone 'Europe/Prague')::date < v_intent.week_start
    or not public.cinema_sr_scope_in_current_cycle((v_now at time zone 'Europe/Prague')::date,v_intent.week_start,v_intent.week_end,v_intent.scope)
    or exists (
    select 1 from public.cinema_catalog_movies newer
    where newer.city_id=v_intent.city_id and newer.selection_week_start > v_intent.week_start
      and newer.selection_week_start <= (v_now at time zone 'Europe/Prague')::date
      and newer.readiness @> '{"ready":true,"source_identity_verified":true}'::jsonb
    group by newer.selection_week_start having count(distinct newer.rank)=10
  )
  then raise exception 'sr_intent_outside_current_cycle'; end if;
  v_first := case when v_intent.scope = 'top7' then 1 else v_intent.scope::integer end;
  v_last := case when v_intent.scope = 'top7' then 7 else v_intent.scope::integer end;

  -- Every callback locks the same cohort in rank order (even one-film scopes).
  perform m.id from public.cinema_catalog_movies m
  where m.city_id = v_intent.city_id and m.selection_week_start = v_intent.week_start
    and m.selection_week_end = v_intent.week_end
  order by m.rank for update;
  get diagnostics v_cohort_count = row_count;
  if v_cohort_count <> 10 then raise exception 'sr_intent_cohort_changed'; end if;

  if v_first > 1 then
    select count(*) into v_earlier
    from public.cinema_catalog_movies m
    where m.city_id = v_intent.city_id and m.selection_week_start = v_intent.week_start
      and m.selection_week_end = v_intent.week_end and m.rank between 1 and v_first-1
      and m.publication_state = 'published' and m.published_at is not null
      and public.cinema_sr_has_exact_publication_receipt(m.id,v_intent.source_run_id);
    if v_earlier <> v_first - 1 then raise exception 'sr_intent_previous_publication_not_verified'; end if;
  end if;

  -- Any missing/changed row rolls the entire statement and intent back.
  with approved as (
    update public.cinema_catalog_movies m
    set publication_state = 'approved',approved_by = 'telegram:' || v_intent.owner_id::text,approved_at = v_now
    from jsonb_to_recordset(v_intent.manifest) x(id uuid,rank integer,updated_at timestamptz)
    where m.id = x.id and m.rank = x.rank and m.updated_at = x.updated_at
      and m.city_id = v_intent.city_id and m.selection_week_start = v_intent.week_start
      and m.selection_week_end = v_intent.week_end and m.rank between v_first and v_last
      and m.publication_state = 'ready' and m.approved_by is null and m.approved_at is null
      and m.published_event_id is null and m.published_at is null
      and m.readiness @> jsonb_build_object('ready',true,'identity_review_required',false,
        'source_identity_verified',true,'source_snapshot_run_id',v_intent.source_run_id,'verified_source_run_id',v_intent.source_run_id)
    returning m.id,m.rank,m.imdb_id,m.updated_at,m.approved_by,m.approved_at
  ) select jsonb_agg(to_jsonb(a) order by a.rank) into v_people from approved a;
  if coalesce(jsonb_array_length(v_people),0) <> v_last-v_first+1
    then raise exception 'sr_intent_stale_manifest'; end if;

  update public.cinema_sr_owner_approval_intents set consumed_at = v_now where id = v_intent.id;
  return jsonb_build_object('intent_id',v_intent.id,'scope',v_intent.scope,'source_run_id',v_intent.source_run_id,
    'week',v_intent.week_start::text || '..' || v_intent.week_end::text,'people',v_people);
end $$;
commit;
