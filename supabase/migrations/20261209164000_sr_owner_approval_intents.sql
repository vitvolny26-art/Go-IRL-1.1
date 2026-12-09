-- Does not approve any film on install. Only the n8n service role can use the RPCs.
create table public.cinema_sr_owner_approval_intents (
  id uuid primary key default gen_random_uuid(),
  city_id text not null check (city_id = 'olomouc'),
  week_start date not null,
  week_end date not null check (week_end = week_start + 13),
  source_run_id text not null,
  scope text not null check (scope in ('top7','8','9','10')),
  owner_id bigint not null check (owner_id > 0),
  chat_id bigint not null check (chat_id = owner_id),
  telegram_message_id bigint check (telegram_message_id > 0),
  manifest jsonb not null check (jsonb_typeof(manifest) = 'array'),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  unique (city_id, week_start, source_run_id, scope)
);
alter table public.cinema_sr_owner_approval_intents enable row level security;
revoke all on public.cinema_sr_owner_approval_intents from public, anon, authenticated;
grant select, insert, update on public.cinema_sr_owner_approval_intents to service_role;

create function public.cinema_sr_create_owner_approval_intent(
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
    or v_today not between p_week_start - 1 and p_week_start
    or (v_today <> p_week_start and p_scope <> 'top7')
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
    join public.cinema_sr_publication_attempts j on j.catalog_movie_id = m.id and j.rank = m.rank
      and j.status = 'succeeded' and j.source_run_id = p_source_run_id
      and j.week_key = p_week_start::text || '..' || p_week_end::text
      and j.catalog_event_id = m.published_event_id and coalesce(j.telegram_chat_id,0) <> 0
      and j.telegram_message_id > 0 and nullif(btrim(j.independent_receipt),'') is not null
    where m.city_id = 'olomouc' and m.selection_week_start = p_week_start
      and m.selection_week_end = p_week_end and m.rank between 1 and v_first-1
      and m.publication_state = 'published' and m.published_at is not null
  ) then raise exception 'sr_intent_previous_publication_not_verified'; end if;

  -- There is at most one issue/dispatch opportunity for a scope. A lost send must
  -- be reconciled, not retried blindly, so a duplicate returns NULL.
  insert into public.cinema_sr_owner_approval_intents
    (city_id,week_start,week_end,source_run_id,scope,owner_id,chat_id,manifest,expires_at)
  values ('olomouc',p_week_start,p_week_end,p_source_run_id,p_scope,p_owner_id,p_chat_id,p_manifest,
    ((p_week_start + 1)::timestamp at time zone 'Europe/Prague'))
  on conflict (city_id,week_start,source_run_id,scope) do nothing
  returning id into v_id;
  return v_id;
end $$;

create function public.cinema_sr_bind_owner_approval_message(
  p_intent_id uuid,p_chat_id bigint,p_telegram_message_id bigint
) returns boolean language sql security invoker set search_path = '' as $$
  with bound as (
    update public.cinema_sr_owner_approval_intents
    set telegram_message_id = p_telegram_message_id
    where id = p_intent_id and chat_id = p_chat_id and p_telegram_message_id > 0
      and (telegram_message_id is null or telegram_message_id = p_telegram_message_id)
      and consumed_at is null and expires_at > clock_timestamp()
    returning id
  ) select exists(select 1 from bound);
$$;

create function public.cinema_sr_claim_owner_approval_intent(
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
  if v_now >= v_intent.expires_at or (v_now at time zone 'Europe/Prague')::date <> v_intent.week_start
  then raise exception 'sr_intent_outside_publication_day'; end if;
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
    join public.cinema_sr_publication_attempts j on j.catalog_movie_id = m.id and j.rank = m.rank
      and j.status = 'succeeded' and j.source_run_id = v_intent.source_run_id
      and j.week_key = v_intent.week_start::text || '..' || v_intent.week_end::text
      and j.catalog_event_id = m.published_event_id and coalesce(j.telegram_chat_id,0) <> 0
      and j.telegram_message_id > 0 and nullif(btrim(j.independent_receipt),'') is not null
    where m.city_id = v_intent.city_id and m.selection_week_start = v_intent.week_start
      and m.selection_week_end = v_intent.week_end and m.rank between 1 and v_first-1
      and m.publication_state = 'published' and m.published_at is not null;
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

revoke all on function public.cinema_sr_create_owner_approval_intent(date,date,text,text,bigint,bigint,jsonb) from public,anon,authenticated;
revoke all on function public.cinema_sr_bind_owner_approval_message(uuid,bigint,bigint) from public,anon,authenticated;
revoke all on function public.cinema_sr_claim_owner_approval_intent(uuid,bigint,bigint,bigint) from public,anon,authenticated;
grant execute on function public.cinema_sr_create_owner_approval_intent(date,date,text,text,bigint,bigint,jsonb) to service_role;
grant execute on function public.cinema_sr_bind_owner_approval_message(uuid,bigint,bigint) to service_role;
grant execute on function public.cinema_sr_claim_owner_approval_intent(uuid,bigint,bigint,bigint) to service_role;
