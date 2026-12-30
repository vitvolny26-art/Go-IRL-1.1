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
end
$$;
