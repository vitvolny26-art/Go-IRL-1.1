-- People join from a city group without ever opening the bot, and Telegram does
-- not let a bot write first. After joining they are invited to allow reminders;
-- until then the reminder is shown in the group to them alone.

-- 'nobody' keeps the previous behaviour, 'testers' limits it to listed users.
create table public.telegram_reminder_settings (
  id boolean primary key default true check (id),
  audience text not null default 'nobody' check (audience in ('nobody', 'testers', 'everyone')),
  testers text[] not null default '{}'
);
insert into public.telegram_reminder_settings default values;

create table public.telegram_reminder_consents (
  user_key text primary key references public.app_users(user_key) on delete cascade,
  asked_count integer not null default 0,
  last_asked_at timestamptz,
  started_at timestamptz,
  reminders_off_at timestamptz
);

create table public.telegram_group_joins (
  user_key text not null references public.app_users(user_key) on delete cascade,
  activity_id uuid not null references public.activities(id) on delete cascade,
  chat_id bigint not null,
  thread_id bigint,
  joined_at timestamptz not null default now(),
  reminded_at timestamptz,
  primary key (user_key, activity_id)
);
create index telegram_group_joins_activity_idx on public.telegram_group_joins (activity_id) where reminded_at is null;

alter table public.telegram_reminder_settings enable row level security;
alter table public.telegram_reminder_consents enable row level security;
alter table public.telegram_group_joins enable row level security;
revoke all on table public.telegram_reminder_settings, public.telegram_reminder_consents, public.telegram_group_joins
  from public, anon, authenticated;
grant select, insert, update, delete on table public.telegram_reminder_settings, public.telegram_reminder_consents,
  public.telegram_group_joins to service_role;

create function go_irl_private.telegram_reminders_enabled_for(p_user_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select audience = 'everyone' or (audience = 'testers' and p_user_key = any(testers))
    from public.telegram_reminder_settings
  ), false);
$$;

create function go_irl_private.telegram_can_write_to(p_user_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.communication_routes
    where user_key = p_user_key and channel = 'telegram' and readiness = 'ready' and consent_state = 'granted'
      and health_state in ('unknown', 'healthy') and capabilities @> array['outbound', 'notification']::text[]
  );
$$;

-- What to show after a join: 'off' as before, 'on' reminders already work,
-- 'ask' the full invitation, 'quiet' only a small button after three invitations.
create function public.go_irl_note_telegram_group_join(
  p_user_key text, p_activity_id uuid, p_chat_id bigint, p_thread_id bigint default null
) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_new boolean;
  v_asked integer;
begin
  if not go_irl_private.telegram_reminders_enabled_for(p_user_key) then return 'off'; end if;

  -- Too late for a reminder: promise nothing, leave the small button for next time.
  if exists (
    select 1 from public.activities where id = p_activity_id
      and go_irl_private.postevent_activity_starts_at(event_date, event_time, city_id) <= now() + interval '3 hours'
  ) then
    return case when go_irl_private.telegram_can_write_to(p_user_key) then 'off' else 'quiet' end;
  end if;

  insert into public.telegram_group_joins (user_key, activity_id, chat_id, thread_id)
  values (p_user_key, p_activity_id, p_chat_id, p_thread_id)
  on conflict (user_key, activity_id) do nothing;
  v_new := found;

  if exists (select 1 from public.telegram_reminder_consents where user_key = p_user_key and reminders_off_at is not null) then
    return 'quiet';
  end if;
  if go_irl_private.telegram_can_write_to(p_user_key) then return 'on'; end if;

  insert into public.telegram_reminder_consents (user_key) values (p_user_key) on conflict do nothing;
  select asked_count into v_asked from public.telegram_reminder_consents where user_key = p_user_key for update;
  if v_new and v_asked < 3 then
    update public.telegram_reminder_consents
    set asked_count = asked_count + 1, last_asked_at = now() where user_key = p_user_key;
    return 'ask';
  end if;
  -- Pressing the same post again repeats the last invitation instead of counting a new one.
  return case when not v_new and v_asked < 3 then 'ask' else 'quiet' end;
end;
$$;

-- The person pressed Start in the bot after "remind me": this is the permission.
create function public.go_irl_start_telegram_reminders(p_telegram_user_id text, p_activity_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_key text;
  v_language text;
  v_identity_id uuid;
  v_route_id uuid;
  v_event jsonb;
begin
  select identity.id, identity.user_key, app_user.language_code into v_identity_id, v_user_key, v_language
  from public.user_provider_identities identity
  join public.app_users app_user on app_user.user_key = identity.user_key and app_user.status = 'active'
  where identity.provider = 'telegram' and identity.provider_user_id = p_telegram_user_id and identity.status = 'active';
  if not found then return jsonb_build_object('result', 'unknown_user'); end if;

  -- The trigger on this table creates a missing route.
  update public.user_provider_identities
  set consented_at = coalesce(consented_at, now()), last_inbound_at = now(), updated_at = now()
  where id = v_identity_id;
  select id into v_route_id from public.communication_routes where provider_identity_id = v_identity_id;
  if v_route_id is null then return jsonb_build_object('result', 'unknown_user'); end if;
  if not go_irl_private.telegram_can_write_to(v_user_key) then
    perform public.go_irl_update_communication_route(
      v_route_id, 'ready', array['contact', 'inbound', 'outbound', 'notification'], 'granted', 'healthy', 'verified');
  end if;
  perform public.go_irl_seed_notification_preference(v_user_key);

  insert into public.telegram_reminder_consents (user_key, started_at) values (v_user_key, now())
  on conflict (user_key) do update set started_at = now(), reminders_off_at = null;

  -- The answer in the bot already says this; do not send the backlog after it.
  update public.event_reminders
  set status = 'cancelled', next_attempt_at = null, leased_at = null,
      last_error_code = 'reminder_time_passed', updated_at = now()
  where user_key = v_user_key and provider = 'telegram' and status in ('scheduled', 'failed') and scheduled_for <= now();
  update public.event_notifications
  set status = 'cancelled', next_attempt_at = null, leased_at = null,
      last_error_code = 'event_message_expired', updated_at = now()
  where user_key = v_user_key and status = 'scheduled' and kind in ('join_confirmed', 'join_pending');

  select jsonb_build_object(
    'activityId', activity.id, 'titleRu', activity.title_ru, 'titleCs', activity.title_cs,
    'date', activity.event_date, 'time', to_char(activity.event_time, 'HH24:MI'),
    'willRemind', exists (
      select 1 from public.event_reminders reminder
      where reminder.user_key = v_user_key and reminder.activity_id = activity.id
        and reminder.provider = 'telegram' and reminder.status = 'scheduled'))
  into v_event
  from public.activities activity
  join public.activity_members member on member.activity_id = activity.id
    and member.user_key = v_user_key and member.status = 'joined'
  where activity.id = p_activity_id
    and go_irl_private.postevent_activity_starts_at(activity.event_date, activity.event_time, activity.city_id) > now();

  return jsonb_build_object('result', 'enabled', 'language', v_language, 'event', v_event);
end;
$$;

create function public.go_irl_stop_telegram_reminders(p_telegram_user_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_user_key text;
begin
  select user_key into v_user_key from public.user_provider_identities
  where provider = 'telegram' and provider_user_id = p_telegram_user_id and status = 'active';
  if not found then return false; end if;
  insert into public.telegram_reminder_consents (user_key, reminders_off_at) values (v_user_key, now())
  on conflict (user_key) do update set reminders_off_at = now();
  update public.event_reminders
  set status = 'cancelled', next_attempt_at = null, leased_at = null, last_error_code = 'reminders_turned_off', updated_at = now()
  where user_key = v_user_key and provider = 'telegram' and status in ('scheduled', 'failed');
  return true;
end;
$$;

-- Joining seeds a reminder for everybody; drop it for people who turned them off.
create function go_irl_private.skip_reminder_when_turned_off()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'telegram' and exists (
    select 1 from public.telegram_reminder_consents where user_key = new.user_key and reminders_off_at is not null
  ) then return null; end if;
  return new;
end;
$$;
create trigger telegram_reminders_turned_off before insert on public.event_reminders
for each row execute function go_irl_private.skip_reminder_when_turned_off();

-- Setting a reminder by hand in the app turns them on again.
create or replace function public.go_irl_replace_event_reminders(p_activity_id uuid, p_provider text, p_lead_minutes smallint[])
returns setof public.event_reminders language plpgsql security definer set search_path = '' as $$
declare
  v_user_key text := public.go_irl_auth_user_key();
  v_lead smallint;
begin
  if v_user_key is null then raise exception 'authentication_required'; end if;
  if p_provider not in ('telegram','whatsapp','instagram','messenger') then raise exception 'unsupported_reminder_provider'; end if;
  if p_lead_minutes is null or cardinality(p_lead_minutes) = 0 then raise exception 'reminder_lead_required'; end if;
  if exists (select 1 from unnest(p_lead_minutes) lead where lead not in (15,60,180,1440)) then raise exception 'unsupported_reminder_lead'; end if;

  if p_provider = 'telegram' then
    update public.telegram_reminder_consents set reminders_off_at = null where user_key = v_user_key;
  end if;
  delete from public.event_reminders
  where user_key = v_user_key and activity_id = p_activity_id;

  foreach v_lead in array (select array_agg(distinct lead order by lead) from unnest(p_lead_minutes) lead)
  loop
    return next public.go_irl_upsert_event_reminder(p_activity_id, p_provider, v_lead);
  end loop;
  return;
end;
$$;

-- Three hours before the start, for people the bot may not write to in private.
-- Each row is handed out once: a lost reminder is better than a repeated one.
create function public.go_irl_claim_group_event_reminders(p_limit integer default 50)
returns table (user_key text, telegram_user_id text, chat_id bigint, thread_id bigint, activity_id uuid,
  title_ru text, title_cs text, event_time text, address text, language_code text)
language sql volatile security definer set search_path = '' as $$
  with due as (
    select joined.user_key, joined.activity_id
    from public.telegram_group_joins joined
    join public.activities activity on activity.id = joined.activity_id
    join public.activity_members member on member.activity_id = joined.activity_id
      and member.user_key = joined.user_key and member.status = 'joined'
    cross join lateral (select go_irl_private.postevent_activity_starts_at(
      activity.event_date, activity.event_time, activity.city_id) as starts_at) start
    where joined.reminded_at is null
      and start.starts_at > now() and start.starts_at <= now() + interval '3 hours'
      and joined.joined_at < start.starts_at - interval '3 hours'
      and activity.series_occurrence_status is distinct from 'cancelled'
      and go_irl_private.telegram_reminders_enabled_for(joined.user_key)
      and not go_irl_private.telegram_can_write_to(joined.user_key)
      and not exists (select 1 from public.telegram_reminder_consents consent
        where consent.user_key = joined.user_key and consent.reminders_off_at is not null)
    order by start.starts_at
    for update of joined skip locked
    limit greatest(1, least(p_limit, 200))
  ), claimed as (
    update public.telegram_group_joins joined set reminded_at = now()
    from due where joined.user_key = due.user_key and joined.activity_id = due.activity_id
    returning joined.*
  )
  select claimed.user_key, identity.provider_user_id, claimed.chat_id, claimed.thread_id, claimed.activity_id,
    activity.title_ru, activity.title_cs, to_char(activity.event_time, 'HH24:MI'), activity.address, app_user.language_code
  from claimed
  join public.activities activity on activity.id = claimed.activity_id
  join public.app_users app_user on app_user.user_key = claimed.user_key and app_user.status = 'active'
  join public.user_provider_identities identity on identity.user_key = claimed.user_key
    and identity.provider = 'telegram' and identity.status = 'active';
$$;

revoke all on function public.go_irl_note_telegram_group_join(text, uuid, bigint, bigint),
  public.go_irl_start_telegram_reminders(text, uuid), public.go_irl_stop_telegram_reminders(text),
  public.go_irl_claim_group_event_reminders(integer),
  go_irl_private.telegram_reminders_enabled_for(text), go_irl_private.telegram_can_write_to(text),
  go_irl_private.skip_reminder_when_turned_off() from public, anon, authenticated;
grant execute on function public.go_irl_note_telegram_group_join(text, uuid, bigint, bigint),
  public.go_irl_start_telegram_reminders(text, uuid), public.go_irl_stop_telegram_reminders(text),
  public.go_irl_claim_group_event_reminders(integer) to service_role;
