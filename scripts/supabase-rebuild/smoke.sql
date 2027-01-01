-- Checks that the rebuilt database is complete enough to trust.
do $$
declare
  v_activity uuid := gen_random_uuid();
  v_unprotected text;
begin
  select string_agg(c.oid::regclass::text, ', ') into v_unprotected
  from pg_class c
  where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace and not c.relrowsecurity;
  if v_unprotected is not null then
    raise exception 'public_tables_without_rls: %', v_unprotected;
  end if;

  if has_column_privilege('authenticated', 'public.app_users', 'status', 'update') then
    raise exception 'users_can_change_account_status';
  end if;

  if not has_function_privilege('service_role', 'public.master001_retained_feed_is_current(uuid, text)', 'execute') then
    raise exception 'master_reconcile_not_executable';
  end if;

  if has_table_privilege('anon', 'public.communication_routes', 'select')
    or has_table_privilege('anon', 'public.activity_external_telegram_chats', 'insert') then
    raise exception 'guests_have_unneeded_table_privileges';
  end if;

  if not has_function_privilege('anon', 'public.go_irl_report_client_error(text, text, text, text, text, text)', 'execute')
    or has_table_privilege('anon', 'public.client_error_reports', 'select')
    or has_function_privilege('authenticated', 'public.go_irl_operator_issues()', 'execute') then
    raise exception 'client_error_privileges_wrong';
  end if;
  for n in 1..3 loop
    perform public.go_irl_report_client_error('render',
      'TypeError: jan@example.com https://x.test/?t=1 3b172dd9-d5e2-4328-86a4-d4107a6359fc 420777123456', 'App:1:2', '/activities', 'web', 'abc1234');
  end loop;
  if (select array_agg(message || ' x' || occurrences) from public.client_error_reports)
    is distinct from array['TypeError: [email] [url] [id] [n] x3'] then
    raise exception 'client_error_not_cleaned: %', (select array_agg(message) from public.client_error_reports);
  end if;
  for n in 1..150 loop
    perform public.go_irl_report_client_error('error', 'flood ' || chr(65 + n % 26) || chr(65 + n / 26), '', '/', 'web', '');
  end loop;
  if (select count(*) from public.client_error_reports) <> 100 then
    raise exception 'client_error_flood_not_limited';
  end if;

  insert into net._http_response (status_code, content, timed_out)
  select 200, '{"metaSocialRelay":{"error":"relay_failed"}}', false from generate_series(1, 4);
  insert into net._http_response (status_code, content, timed_out) values (null, null, true);
  if (public.go_irl_operator_issues() - 'clientErrors') is distinct from
    '{"jobErrors":[{"code":"relay_failed","count":4}],"failedCalls":1,"cronFailures":[]}'::jsonb then
    raise exception 'operator_issues_wrong: %', public.go_irl_operator_issues() - 'clientErrors';
  end if;

  insert into public.app_users (auth_provider, provider_user_id, user_key)
  select 'google', 'smoke-' || n, 'user:smoke-' || n from generate_series(1, 3) n;
  insert into public.activities (
    id, category_id, activity_ru, activity_cs, title_ru, title_cs, description_ru, description_cs,
    event_date, event_time, address, price, capacity, organizer, organizer_key, visibility
  ) values (
    v_activity, 'social', 't', 't', 't', 't', 't', 't',
    current_date + 30, '18:00', 't', 0, 2, 't', 'user:smoke-1', 'private'
  );
  insert into public.activity_members (activity_id, user_key, display_name, status)
  select v_activity, 'user:smoke-' || n, 't', 'joined' from generate_series(1, 2) n;

  begin
    insert into public.activity_members (activity_id, user_key, display_name, status)
    values (v_activity, 'user:smoke-3', 't', 'joined');
    raise exception 'capacity_not_enforced';
  exception when others then
    if sqlerrm <> 'event_full' then raise; end if;
  end;

  insert into public.user_provider_identities (user_key, provider, provider_user_id, status)
  values ('user:smoke-1', 'telegram', '1001', 'active');
  update public.user_provider_identities set last_inbound_at = now() where provider_user_id = '1001';
  if (select row(readiness, consent_state, capabilities)::text from public.communication_routes
      where user_key = 'user:smoke-1' and channel = 'telegram') is distinct from '(candidate,unknown,{contact})' then
    raise exception 'telegram_route_wrong_after_sign_in';
  end if;
  begin
    update public.communication_routes set readiness = 'ready' where user_key = 'user:smoke-1' and channel = 'telegram';
    raise exception 'ready_route_without_permission_accepted';
  exception when check_violation then null;
  end;

  delete from public.event_notifications;
  insert into public.event_notifications (user_key, activity_id, kind, payload, delivery_key, created_at)
  values ('user:smoke-1', v_activity, 'event_changed', '{}', 'smoke-future', now() - interval '20 days'),
    ('user:smoke-1', null, 'event_cancelled', '{}', 'smoke-gone-old', now() - interval '4 days'),
    ('user:smoke-1', null, 'event_cancelled', '{}', 'smoke-gone-new', now());
  delete from public.event_reminders;
  insert into public.event_reminders (user_key, activity_id, provider, lead_minutes, event_starts_at, scheduled_for, delivery_key)
  values ('user:smoke-1', v_activity, 'telegram', 180, now() - interval '1 hour', now() - interval '4 hours', 'smoke-past'),
    ('user:smoke-1', v_activity, 'telegram', 60, now() + interval '1 hour', now(), 'smoke-next');
  if public.go_irl_cancel_stale_event_messages() <> 2 then
    raise exception 'stale_message_count_wrong';
  end if;
  if exists (select 1 from public.event_notifications where (delivery_key = 'smoke-gone-old') <> (status = 'cancelled'))
    or exists (select 1 from public.event_reminders where (delivery_key = 'smoke-past') <> (status = 'cancelled')) then
    raise exception 'stale_messages_wrong';
  end if;

  -- Invitation to allow reminders after joining from a group.
  delete from public.event_reminders;
  update public.activities set city_id = 'olomouc' where id = v_activity;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'off'
    or exists (select 1 from public.telegram_group_joins) then
    raise exception 'reminder_invite_not_off_by_default';
  end if;
  update public.telegram_reminder_settings set audience = 'testers', testers = array['user:smoke-1'];
  if public.go_irl_note_telegram_group_join('user:smoke-2', v_activity, -100, 7) <> 'off' then
    raise exception 'reminder_invite_shown_to_non_tester';
  end if;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'ask'
    or public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'ask' then
    raise exception 'reminder_invite_not_shown';
  end if;
  if (select asked_count from public.telegram_reminder_consents) <> 1 then
    raise exception 'repeated_press_counted';
  end if;
  update public.telegram_reminder_consents set asked_count = 3;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'quiet' then
    raise exception 'reminder_invite_never_stops';
  end if;

  -- A shared card has no known chat: each tap counts, no group reminder follows.
  delete from public.telegram_group_joins;
  update public.telegram_reminder_consents set asked_count = 2;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, null) <> 'ask'
    or public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, null) <> 'quiet' then
    raise exception 'shared_card_invite_wrong';
  end if;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'quiet'
    or not exists (select 1 from public.telegram_group_joins) then
    raise exception 'group_chat_not_added';
  end if;
  if (select chat_id from public.telegram_group_joins) is distinct from -100 then raise exception 'group_chat_not_saved'; end if;

  if exists (select 1 from public.go_irl_claim_group_event_reminders()) then raise exception 'group_reminder_too_early'; end if;
  update public.activities
  set event_date = ((now() + interval '2 hours') at time zone 'Europe/Prague')::date,
      event_time = ((now() + interval '2 hours') at time zone 'Europe/Prague')::time where id = v_activity;
  update public.telegram_reminder_consents set asked_count = 0;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'quiet' then
    raise exception 'late_reminder_promised';
  end if;
  update public.telegram_group_joins set joined_at = now() - interval '1 day';
  if (select count(*) from public.go_irl_claim_group_event_reminders()) <> 1 then raise exception 'group_reminder_missing'; end if;
  if exists (select 1 from public.go_irl_claim_group_event_reminders()) then raise exception 'group_reminder_repeated'; end if;

  update public.activities set event_date = current_date + 30 where id = v_activity;
  delete from public.event_reminders;
  insert into public.event_reminders (user_key, activity_id, provider, lead_minutes, event_starts_at, scheduled_for, delivery_key)
  values ('user:smoke-1', v_activity, 'telegram', 180, now() + interval '30 days', now() + interval '29 days', 'smoke-start');
  if public.go_irl_start_telegram_reminders('1001', v_activity) #>> '{event,willRemind}' is distinct from 'true' then
    raise exception 'reminder_start_without_event';
  end if;
  if not exists (select 1 from public.communication_routes where user_key = 'user:smoke-1' and channel = 'telegram'
      and readiness = 'ready' and capabilities @> array['outbound', 'notification']) then
    raise exception 'reminder_start_failed';
  end if;
  if public.go_irl_note_telegram_group_join('user:smoke-1', v_activity, -100, 7) <> 'on' then raise exception 'reminder_still_asked'; end if;
  if public.go_irl_start_telegram_reminders('999', v_activity) ->> 'result' <> 'unknown_user' then
    raise exception 'reminder_start_for_stranger';
  end if;

  if not public.go_irl_stop_telegram_reminders('1001') then raise exception 'reminder_stop_failed'; end if;
  insert into public.event_reminders (user_key, activity_id, provider, lead_minutes, event_starts_at, scheduled_for, delivery_key)
  values ('user:smoke-1', v_activity, 'telegram', 60, now() + interval '30 days', now() + interval '29 days', 'smoke-off');
  if exists (select 1 from public.event_reminders where user_key = 'user:smoke-1' and status = 'scheduled') then
    raise exception 'reminder_after_stop';
  end if;
end
$$;

-- CPBot private editor: migration must add qualified, disabled-by-default functions
-- but never open the existing writer, direct mutators, or public data.
do $$
begin
  if to_regprocedure('cpbot_live.editor_port(jsonb)') is null
     or to_regprocedure('cpbot_live.prepare_reviewed_and_stage(uuid,text,bigint)') is null then
    raise exception 'cpbot_private_editor_missing';
  end if;
  if not has_function_privilege('cpbot_live_writer','cpbot_live.editor_port(jsonb)','EXECUTE')
    or has_function_privilege('cpbot_live_writer','cpbot_live.editor_apply(uuid,integer,text,jsonb)','EXECUTE')
    or has_function_privilege('cpbot_live_writer','cpbot_live.reserve_private(jsonb)','EXECUTE')
    or has_function_privilege('cpbot_live_writer','cpbot_live.claim_private_delivery(jsonb)','EXECUTE')
    or has_function_privilege('cpbot_live_writer','cpbot_live.bind_private_delivery(jsonb)','EXECUTE')
    or has_function_privilege('anon','cpbot_live.editor_port(jsonb)','EXECUTE')
    or has_function_privilege('authenticated','cpbot_live.editor_port(jsonb)','EXECUTE')
    or has_function_privilege('service_role','cpbot_live.editor_port(jsonb)','EXECUTE') then
    raise exception 'cpbot_private_editor_acl_mismatch';
  end if;
  if exists(select 1 from pg_roles where rolname='cpbot_live_writer' and (rolcanlogin or rolsuper or rolbypassrls)) then
    raise exception 'cpbot_private_writer_opened';
  end if;
  if cpbot_live.editor_port('{}'::jsonb)->>'status' is distinct from 'HOLD_ROLE' then
    raise exception 'cpbot_private_editor_wrong_session_not_rejected';
  end if;
end $$;
