-- Most people join from a card shared from the app. Telegram does not tell the
-- bot which chat such a card is in, so the chat stays empty and no group
-- reminder is possible; the invitation opens the bot instead.
alter table public.telegram_group_joins alter column chat_id drop not null;

create or replace function public.go_irl_note_telegram_group_join(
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
  if not v_new and p_chat_id is not null then
    update public.telegram_group_joins set chat_id = p_chat_id, thread_id = p_thread_id
    where user_key = p_user_key and activity_id = p_activity_id and chat_id is null;
  end if;

  if exists (select 1 from public.telegram_reminder_consents where user_key = p_user_key and reminders_off_at is not null) then
    return 'quiet';
  end if;
  if go_irl_private.telegram_can_write_to(p_user_key) then return 'on'; end if;

  insert into public.telegram_reminder_consents (user_key) values (p_user_key) on conflict do nothing;
  select asked_count into v_asked from public.telegram_reminder_consents where user_key = p_user_key for update;
  -- A shared card opens the bot at once, so every such tap counts.
  if (v_new or p_chat_id is null) and v_asked < 3 then
    update public.telegram_reminder_consents
    set asked_count = asked_count + 1, last_asked_at = now() where user_key = p_user_key;
    return 'ask';
  end if;
  -- Pressing the same post again repeats the last invitation instead of counting a new one.
  return case when not v_new and v_asked < 3 then 'ask' else 'quiet' end;
end;
$$;

create or replace function public.go_irl_claim_group_event_reminders(p_limit integer default 50)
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
    where joined.reminded_at is null and joined.chat_id is not null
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

-- The worker finishes, but sometimes needs more than ten seconds; the caller
-- gave up and the owner was told about a failure that did not happen.
do $$
declare
  v_job record;
begin
  if to_regclass('cron.job') is null then return; end if;
  for v_job in execute $q$
    select jobid, command from cron.job
    where jobname in ('go-irl-reminder-worker', 'go-irl-city-posters-maintenance')
      and command like '%timeout_milliseconds := 10000%'
  $q$ loop
    execute 'select cron.alter_job($1, command := $2)'
      using v_job.jobid, replace(v_job.command, 'timeout_milliseconds := 10000', 'timeout_milliseconds := 60000');
  end loop;
end;
$$;
