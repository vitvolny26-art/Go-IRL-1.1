-- MASTERS000D: starting-price service requests and immutable quoted confirmation.
-- Exact deployed RPC fingerprints; additive booking columns; no existing row rewrite.
begin;
do $fingerprints$
declare item record;
begin
  for item in select * from (values
    ('public.go_irl_create_beauty_booking(uuid,uuid,timestamp with time zone,text,text,text)', '9f1a808b6b0311fe34c3c6c69e575202'),
    ('public.go_irl_create_beauty_booking_v2(uuid,uuid,timestamp with time zone,text,text,text,text,text,text,text)', '3dc6062dd16e3fda4c77c38c9ec51d1e'),
    ('public.go_irl_get_public_master(text,text,text)', '63bb053b725a0a3de65be0409ce81f34'),
    ('public.go_irl_guard_beauty_draft_price_profile()', 'e45fb4b468f8b982f77c39ea446c92ee'),
    ('public.go_irl_guard_beauty_draft_price_service()', '621c766d2e902050a735879fbe5e37b7'),
    ('public.go_irl_list_my_beauty_bookings(integer)', '384aaf6779f629fbd45e46fd4b76bd4f'),
    ('public.go_irl_list_my_beauty_professional_bookings(uuid,integer)', '7ffb49eb94b55436ef6cf230152c315f'),
    ('public.go_irl_list_public_beauty_professionals(text)', '16a7cc995b6fa3e46c91e70bcc4bd2fc'),
    ('public.go_irl_list_public_beauty_professionals_v2(text,text)', '6fc7de6431ef8d98324ff4990f733c9f'),
    ('public.go_irl_list_public_beauty_professionals_v3(text,text)', 'a0c28dd668c9db8aa67687cce12580c3'),
    ('public.go_irl_queue_beauty_booking_notification()', '01e28d277bb412fff2fd70db064ff069'),
    ('public.go_irl_set_my_beauty_confirmation_mode(text)', 'f08e6ed9f723fc3eaa207ea54ce0e7b0'),
    ('public.go_irl_transition_beauty_booking(uuid,text,timestamp with time zone,text)', 'e574bd4f4be4ba75dc9b71da96ef5383'),
    ('public.int009_social_008_masters(uuid)', '05c606d4584f2f8676f554dc6d717c29')
  ) as expected(signature, fingerprint) loop
    if md5(pg_get_functiondef(to_regprocedure(item.signature))) is distinct from item.fingerprint then
      raise exception 'Unexpected starting-price baseline: %', item.signature;
    end if;
  end loop;
end $fingerprints$;
alter table public.beauty_bookings
  add column price_kind_snapshot text check (price_kind_snapshot in ('fixed','from')),
  add column starting_price_czk_snapshot integer check (starting_price_czk_snapshot between 1 and 100000),
  add column final_price_czk_snapshot integer check (final_price_czk_snapshot between 1 and 100000),
  add constraint beauty_bookings_quote_snapshot_check check (
    (price_kind_snapshot is distinct from 'from' and starting_price_czk_snapshot is null and final_price_czk_snapshot is null)
    or (price_kind_snapshot is not distinct from 'from' and starting_price_czk_snapshot is not null
      and ((final_price_czk_snapshot is null and status not in ('confirmed','completed','no_show') and price_czk_snapshot=starting_price_czk_snapshot)
         or (final_price_czk_snapshot is not null and final_price_czk_snapshot>=starting_price_czk_snapshot and price_czk_snapshot=final_price_czk_snapshot and confirmed_at is not null and status in ('confirmed','completed','no_show','cancelled'))))
  );

create or replace function public.go_irl_guard_beauty_draft_price_profile() returns trigger language plpgsql security definer set search_path to 'pg_catalog','public' as $fn$
begin
  if new.publication_state='published' and new.confirmation_mode<>'manual'
    and exists(select 1 from public.beauty_professional_services s where s.profile_id=new.id and s.active and not s.archived and s.price_kind='from') then
    raise exception 'beauty_starting_price_manual_confirmation_required' using errcode='22023';
  end if;
  return new;
end $fn$;
drop trigger beauty_draft_price_profile_guard on public.beauty_professional_profiles;
create trigger beauty_draft_price_profile_guard before insert or update of publication_state,confirmation_mode on public.beauty_professional_profiles for each row execute function public.go_irl_guard_beauty_draft_price_profile();

create or replace function public.go_irl_guard_beauty_draft_price_service() returns trigger language plpgsql security definer set search_path to 'pg_catalog','public' as $fn$
declare v_profile record;
begin
  if new.price_kind='from' and new.active and not new.archived then
    if new.price_czk<=0 then raise exception 'beauty_starting_price_positive_required' using errcode='22023'; end if;
    select p.publication_state,p.confirmation_mode into v_profile from public.beauty_professional_profiles p where p.id=new.profile_id for share;
    if v_profile.publication_state='published' and v_profile.confirmation_mode<>'manual' then
      raise exception 'beauty_starting_price_manual_confirmation_required' using errcode='22023';
    end if;
  end if;
  return new;
end $fn$;
drop trigger beauty_draft_price_service_guard on public.beauty_professional_services;
create trigger beauty_draft_price_service_guard before insert or update of price_kind,price_czk,active,archived,profile_id on public.beauty_professional_services for each row execute function public.go_irl_guard_beauty_draft_price_service();

create function public.go_irl_guard_beauty_booking_quote() returns trigger language plpgsql security definer set search_path to 'pg_catalog','public' as $fn$
declare v_kind text; v_price integer; v_mode text;
begin
  if tg_op='INSERT' then
    select s.price_kind,s.price_czk,p.confirmation_mode into strict v_kind,v_price,v_mode
      from public.beauty_professional_services s join public.beauty_professional_profiles p on p.id=s.profile_id
      where s.id=new.service_id and p.id=new.profile_id for share of p,s;
    if v_kind='from' then
      if v_mode<>'manual' or new.status<>'pending' or new.price_kind_snapshot is distinct from 'from'
        or new.starting_price_czk_snapshot is distinct from v_price or new.price_czk_snapshot is distinct from v_price
        or new.final_price_czk_snapshot is not null then
        raise exception 'beauty_starting_price_request_required' using errcode='22023';
      end if;
    elsif new.price_kind_snapshot='from' then raise exception 'beauty_price_kind_mismatch' using errcode='22023';
    end if;
  else
    if new.price_kind_snapshot is distinct from old.price_kind_snapshot or new.starting_price_czk_snapshot is distinct from old.starting_price_czk_snapshot then
      raise exception 'beauty_booking_price_snapshot_immutable' using errcode='22023';
    end if;
    if old.price_kind_snapshot='from' then
      if new.profile_id is distinct from old.profile_id or new.service_id is distinct from old.service_id or new.client_user_key is distinct from old.client_user_key then
        raise exception 'beauty_booking_price_snapshot_immutable' using errcode='22023';
      end if;
      if old.final_price_czk_snapshot is not null then
        if new.final_price_czk_snapshot is distinct from old.final_price_czk_snapshot or new.price_czk_snapshot is distinct from old.price_czk_snapshot then
          raise exception 'beauty_booking_final_price_immutable' using errcode='22023';
        end if;
      elsif new.status='confirmed' then
        if old.status<>'pending' or new.final_price_czk_snapshot is null or new.final_price_czk_snapshot<old.starting_price_czk_snapshot
          or new.final_price_czk_snapshot>100000 or new.price_czk_snapshot is distinct from new.final_price_czk_snapshot or new.confirmed_at is null then
          raise exception 'beauty_booking_final_price_required' using errcode='22023';
        end if;
      elsif new.final_price_czk_snapshot is distinct from old.final_price_czk_snapshot or new.price_czk_snapshot is distinct from old.price_czk_snapshot then
        raise exception 'beauty_booking_final_price_immutable' using errcode='22023';
      end if;
    elsif new.final_price_czk_snapshot is not null then
      raise exception 'beauty_booking_final_price_not_applicable' using errcode='22023';
    end if;
  end if;
  return new;
end $fn$;
revoke all on function public.go_irl_guard_beauty_booking_quote() from public,anon,authenticated;
grant execute on function public.go_irl_guard_beauty_booking_quote() to service_role;
create trigger beauty_booking_quote_guard before insert or update on public.beauty_bookings for each row execute function public.go_irl_guard_beauty_booking_quote();

CREATE OR REPLACE FUNCTION public.go_irl_create_beauty_booking_priced_impl(p_profile_id uuid, p_service_id uuid, p_starts_at timestamp with time zone, p_client_name text, p_client_contact text, p_idempotency_key text, p_expected_price_kind text, p_expected_price_czk integer)
 RETURNS TABLE(result text, booking_id uuid, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_user_key text := public.go_irl_auth_user_key();
  v_client_name text := btrim(coalesce(p_client_name, ''));
  v_client_contact text := btrim(coalesce(p_client_contact, ''));
  v_idempotency_key text := btrim(coalesce(p_idempotency_key, ''));
  v_profile record;
  v_existing public.beauty_bookings%rowtype;
  v_booking public.beauty_bookings%rowtype;
  v_service_ends_at timestamptz;
  v_reserved_until timestamptz;
  v_local_start timestamp without time zone;
  v_local_reserved timestamp without time zone;
  v_allowed boolean;
  v_initial_status text;
begin
  if v_user_key is null then raise exception 'trusted authenticated user required' using errcode = '42501'; end if;
  if not exists (select 1 from public.app_users app_user where app_user.user_key = v_user_key and app_user.status = 'active') then raise exception 'active GO IRL user required' using errcode = '42501'; end if;
  if p_profile_id is null or p_service_id is null or p_starts_at is null then raise exception 'profile, service and start time are required' using errcode = '22023'; end if;
  if char_length(v_client_name) not between 1 and 120 or char_length(v_client_contact) not between 1 and 200 then raise exception 'valid client name and contact are required' using errcode = '22023'; end if;
  if char_length(v_idempotency_key) not between 16 and 160 or v_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then raise exception 'invalid Beauty booking idempotency key' using errcode = '22023'; end if;

  select * into v_existing from public.beauty_bookings booking where booking.client_user_key = v_user_key and booking.idempotency_key = v_idempotency_key;
  if found then
    if v_existing.price_kind_snapshot='from' and p_expected_price_kind is distinct from 'from' then
      return query select 'service_unavailable'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return;
    end if;
    if v_existing.profile_id <> p_profile_id or v_existing.service_id <> p_service_id or v_existing.starts_at <> p_starts_at then raise exception 'idempotency key reused with different booking parameters' using errcode = '22023'; end if;
    return query select 'existing'::text, v_existing.id, v_existing.status, v_existing.starts_at, v_existing.service_ends_at, v_existing.reserved_until, v_existing.updated_at; return;
  end if;

  select profile.id as profile_id, profile.public_location, profile.exact_address, profile.confirmation_mode, service.id as service_id, service.service_name, service.service_name_i18n, service.duration_minutes, service.buffer_minutes, service.price_czk, service.currency, service.price_kind
  into v_profile
  from public.beauty_professional_profiles profile join public.beauty_professional_services service on service.profile_id = profile.id
  where profile.id = p_profile_id and profile.publication_state = 'published' and profile.city_id = 'olomouc' and service.id = p_service_id and service.active = true and coalesce(service.archived, false) = false for share of profile, service;
  if not found then return query select 'service_unavailable'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return; end if;

  if v_profile.price_kind='from' and (p_expected_price_kind is distinct from 'from' or p_expected_price_czk is distinct from v_profile.price_czk or v_profile.confirmation_mode<>'manual') then
    return query select 'service_unavailable'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return;
  end if;
  if p_expected_price_kind='from' and v_profile.price_kind is distinct from 'from' then
    return query select 'service_unavailable'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return;
  end if;

  v_initial_status := case when v_profile.confirmation_mode = 'automatic' then 'confirmed' else 'pending' end;
  if p_starts_at <= now() then return query select 'slot_unavailable'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return; end if;
  v_service_ends_at := p_starts_at + make_interval(mins => v_profile.duration_minutes);
  v_reserved_until := v_service_ends_at + make_interval(mins => v_profile.buffer_minutes);
  v_local_start := p_starts_at at time zone 'Europe/Prague'; v_local_reserved := v_reserved_until at time zone 'Europe/Prague';
  select exists (select 1 from public.beauty_availability_rules rule where rule.profile_id = p_profile_id and rule.active = true and rule.timezone = 'Europe/Prague' and rule.weekday = extract(isodow from v_local_start)::smallint and v_local_start::date = v_local_reserved::date and v_local_start::time >= rule.start_time and v_local_reserved::time <= rule.end_time and mod(extract(epoch from (v_local_start::time - rule.start_time))::bigint, rule.slot_interval_minutes::bigint * 60) = 0) into v_allowed;
  if not v_allowed then return query select 'slot_unavailable'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return; end if;
  if exists (select 1 from public.beauty_time_blocks time_block where time_block.profile_id = p_profile_id and time_block.blocked_range && tstzrange(p_starts_at, v_reserved_until, '[)')) then return query select 'slot_blocked'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return; end if;

  begin
    insert into public.beauty_bookings (profile_id, service_id, client_user_key, status, starts_at, service_ends_at, reserved_until, confirmed_at, client_name_snapshot, client_contact_snapshot, service_name_snapshot, duration_minutes_snapshot, buffer_minutes_snapshot, price_czk_snapshot, price_kind_snapshot, starting_price_czk_snapshot, currency, public_location_snapshot, exact_address_snapshot, idempotency_key)
    values (p_profile_id, p_service_id, v_user_key, v_initial_status, p_starts_at, v_service_ends_at, v_reserved_until, case when v_initial_status = 'confirmed' then now() else null end, v_client_name, v_client_contact, case when jsonb_typeof(v_profile.service_name_i18n) = 'object' then v_profile.service_name_i18n else jsonb_build_object('en', v_profile.service_name) end, v_profile.duration_minutes, v_profile.buffer_minutes, v_profile.price_czk, v_profile.price_kind, case when v_profile.price_kind='from' then v_profile.price_czk else null end, v_profile.currency, v_profile.public_location, v_profile.exact_address, v_idempotency_key) returning * into v_booking;
  exception
    when exclusion_violation then return query select 'slot_taken'::text, null::uuid, null::text, null::timestamptz, null::timestamptz, null::timestamptz, null::timestamptz; return;
    when unique_violation then
      select * into v_existing from public.beauty_bookings booking where booking.client_user_key = v_user_key and booking.idempotency_key = v_idempotency_key;
      if found and v_existing.profile_id = p_profile_id and v_existing.service_id = p_service_id and v_existing.starts_at = p_starts_at then return query select 'existing'::text, v_existing.id, v_existing.status, v_existing.starts_at, v_existing.service_ends_at, v_existing.reserved_until, v_existing.updated_at; return; end if;
      raise;
  end;

  insert into public.beauty_booking_events (booking_id, event_type, actor_user_key, from_status, to_status, payload, deduplication_key)
  values (v_booking.id, 'booking_created', v_user_key, null, v_initial_status, jsonb_build_object('source', 'client_rpc', 'confirmation_mode', v_profile.confirmation_mode), 'beauty-booking:' || v_booking.id::text || ':created');
  return query select 'created'::text, v_booking.id, v_booking.status, v_booking.starts_at, v_booking.service_ends_at, v_booking.reserved_until, v_booking.updated_at;
end;
$function$
;
revoke all on function public.go_irl_create_beauty_booking_priced_impl(uuid,uuid,timestamptz,text,text,text,text,integer) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_create_beauty_booking(p_profile_id uuid, p_service_id uuid, p_starts_at timestamp with time zone, p_client_name text, p_client_contact text, p_idempotency_key text)
 RETURNS TABLE(result text, booking_id uuid, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $fn$ select * from public.go_irl_create_beauty_booking_priced_impl(p_profile_id,p_service_id,p_starts_at,p_client_name,p_client_contact,p_idempotency_key,null,null); $fn$;
CREATE OR REPLACE FUNCTION public.go_irl_create_beauty_booking_v3(p_profile_id uuid, p_service_id uuid, p_starts_at timestamp with time zone, p_client_name text, p_client_contact text, p_idempotency_key text, p_expected_price_kind text, p_expected_price_czk integer, p_source text DEFAULT NULL::text, p_medium text DEFAULT NULL::text, p_campaign text DEFAULT NULL::text, p_ref text DEFAULT NULL::text)
 RETURNS TABLE(result text, booking_id uuid, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_source text := nullif(lower(btrim(coalesce(p_source, ''))), '');
  v_medium text := nullif(lower(btrim(coalesce(p_medium, ''))), '');
  v_campaign text := nullif(btrim(coalesce(p_campaign, '')), '');
  v_ref text := nullif(btrim(coalesce(p_ref, '')), '');
  v_result record;
begin
  if v_source is not null and v_source not in ('telegram','whatsapp','messenger','instagram','facebook','native','copy') then
    raise exception 'invalid Beauty acquisition source' using errcode = '22023';
  end if;
  if v_medium is not null and v_medium not in ('message','share','post','story','reel','copy') then
    raise exception 'invalid Beauty acquisition medium' using errcode = '22023';
  end if;
  if v_campaign is not null and (char_length(v_campaign) > 64 or v_campaign !~ '^[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*$') then
    raise exception 'invalid Beauty acquisition campaign' using errcode = '22023';
  end if;
  if v_ref is not null and (char_length(v_ref) > 96 or v_ref !~ '^[A-Za-z0-9_-]+$') then
    raise exception 'invalid Beauty acquisition ref' using errcode = '22023';
  end if;

  select * into v_result
  from public.go_irl_create_beauty_booking_priced_impl(
    p_profile_id,
    p_service_id,
    p_starts_at,
    p_client_name,
    p_client_contact,
    p_idempotency_key,p_expected_price_kind,p_expected_price_czk
  );

  if v_result.result = 'created'
    and (v_source is not null or v_medium is not null or v_campaign is not null or v_ref is not null) then
    insert into public.beauty_booking_events (
      booking_id,
      event_type,
      actor_user_key,
      from_status,
      to_status,
      payload,
      deduplication_key
    ) values (
      v_result.booking_id,
      'booking_acquisition_attributed',
      public.go_irl_auth_user_key(),
      v_result.booking_status,
      v_result.booking_status,
      jsonb_strip_nulls(jsonb_build_object(
        'source', v_source,
        'medium', v_medium,
        'campaign', v_campaign,
        'ref', v_ref
      )),
      'beauty-booking:' || v_result.booking_id::text || ':acquisition'
    ) on conflict (deduplication_key) do nothing;
  end if;

  return query select
    v_result.result::text,
    v_result.booking_id::uuid,
    v_result.booking_status::text,
    v_result.starts_at::timestamptz,
    v_result.service_ends_at::timestamptz,
    v_result.reserved_until::timestamptz,
    v_result.updated_at::timestamptz;
end;
$function$
;
revoke all on function public.go_irl_create_beauty_booking_v3(uuid,uuid,timestamptz,text,text,text,text,integer,text,text,text,text) from public,anon;
grant execute on function public.go_irl_create_beauty_booking_v3(uuid,uuid,timestamptz,text,text,text,text,integer,text,text,text,text) to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_transition_beauty_booking_priced_impl(p_booking_id uuid, p_expected_status text, p_expected_updated_at timestamp with time zone, p_target_status text,p_final_price_czk integer)
 RETURNS TABLE(result text, booking_id uuid, booking_status text, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_booking public.beauty_bookings%rowtype;
  v_actor text := public.go_irl_auth_user_key();
  v_allowed boolean := false;
  v_event_type text := 'status_changed';
begin
  if v_actor is null then
    raise exception 'trusted authenticated user required' using errcode = '42501';
  end if;
  if p_final_price_czk is not null and not exists(select 1 from public.app_users u where u.user_key=v_actor and u.status='active') then
    raise exception 'active GO IRL user required' using errcode='42501';
  end if;

  select * into v_booking
  from public.beauty_bookings booking
  where booking.id = p_booking_id
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid, null::text, null::timestamptz;
    return;
  end if;

  if not public.go_irl_owns_beauty_profile(v_booking.profile_id) then
    raise exception 'current professional profile ownership required' using errcode = '42501';
  end if;

  if p_expected_status is distinct from v_booking.status
    or p_expected_updated_at is distinct from v_booking.updated_at then
    return query select 'stale'::text, v_booking.id, v_booking.status, v_booking.updated_at;
    return;
  end if;

  v_allowed :=
    (v_booking.status = 'pending' and p_target_status in ('confirmed', 'declined'))
    or (v_booking.status = 'confirmed' and p_target_status in ('cancelled', 'completed', 'no_show'));

  if v_booking.price_kind_snapshot='from' and p_target_status='confirmed' then
    if p_final_price_czk is null or p_final_price_czk<v_booking.starting_price_czk_snapshot or p_final_price_czk>100000 then
      v_allowed:=false;
    end if;
  elsif p_final_price_czk is not null then v_allowed:=false;
  end if;

  if not v_allowed then
    return query select 'invalid_transition'::text, v_booking.id, v_booking.status, v_booking.updated_at;
    return;
  end if;

  if p_target_status in ('completed', 'no_show')
    and now() < v_booking.service_ends_at then
    return query select 'invalid_transition'::text, v_booking.id, v_booking.status, v_booking.updated_at;
    return;
  end if;

  if p_target_status = 'cancelled' then
    v_event_type := 'booking_cancelled';
  end if;

  update public.beauty_bookings booking
  set
    status = p_target_status,
    price_czk_snapshot = case when p_target_status='confirmed' and booking.price_kind_snapshot='from' then p_final_price_czk else booking.price_czk_snapshot end,
    final_price_czk_snapshot = case when p_target_status='confirmed' and booking.price_kind_snapshot='from' then p_final_price_czk else booking.final_price_czk_snapshot end,
    confirmed_at = case when p_target_status = 'confirmed' then now() else booking.confirmed_at end,
    cancelled_at = case when p_target_status = 'cancelled' then now() else booking.cancelled_at end,
    completed_at = case when p_target_status = 'completed' then now() else booking.completed_at end
  where booking.id = v_booking.id
  returning * into v_booking;

  insert into public.beauty_booking_events (
    booking_id,
    event_type,
    actor_user_key,
    from_status,
    to_status,
    payload,
    deduplication_key
  )
  values (
    v_booking.id,
    v_event_type,
    v_actor,
    p_expected_status,
    p_target_status,
    jsonb_strip_nulls(jsonb_build_object('source', 'professional_rpc','finalPriceCzk',case when p_target_status='confirmed' then v_booking.final_price_czk_snapshot else null end)),
    'beauty-booking:' || v_booking.id::text || ':' || p_expected_status || ':' || p_target_status || ':' || extract(epoch from p_expected_updated_at)::bigint::text
  );

  return query select 'changed'::text, v_booking.id, v_booking.status, v_booking.updated_at;
end;
$function$
;
revoke all on function public.go_irl_transition_beauty_booking_priced_impl(uuid,text,timestamptz,text,integer) from public,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_transition_beauty_booking(p_booking_id uuid, p_expected_status text, p_expected_updated_at timestamp with time zone, p_target_status text)
 RETURNS TABLE(result text, booking_id uuid, booking_status text, updated_at timestamp with time zone)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $fn$ select * from public.go_irl_transition_beauty_booking_priced_impl(p_booking_id,p_expected_status,p_expected_updated_at,p_target_status,null); $fn$;
create function public.go_irl_confirm_beauty_booking_quote(p_booking_id uuid,p_expected_updated_at timestamptz,p_final_price_czk integer)
returns table(result text,booking_id uuid,booking_status text,updated_at timestamptz) language sql security definer set search_path to 'pg_catalog','public'
as $fn$ select * from public.go_irl_transition_beauty_booking_priced_impl(p_booking_id,'pending',p_expected_updated_at,'confirmed',p_final_price_czk); $fn$;
revoke all on function public.go_irl_confirm_beauty_booking_quote(uuid,timestamptz,integer) from public,anon;
grant execute on function public.go_irl_confirm_beauty_booking_quote(uuid,timestamptz,integer) to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_list_public_beauty_professionals(p_requested_city_id text DEFAULT 'olomouc'::text)
 RETURNS TABLE(profile_id uuid, slug text, display_name text, city_id text, public_location text, service_name text, duration_minutes integer, price_czk integer, currency text, public_link text, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select profile.id, profile.slug, profile.display_name, profile.city_id,
    profile.public_location, service.service_name,
    service.duration_minutes, service.price_czk, service.currency,
    '/beauty/' || profile.slug,
    greatest(profile.updated_at, service.updated_at)
  from public.beauty_professional_profiles profile
  join public.beauty_professional_services service on service.profile_id = profile.id
  where p_requested_city_id = 'olomouc'
    and profile.city_id = p_requested_city_id
    and profile.publication_state = 'published'
    and service.active = true
    and service.archived = false
    and service.price_kind is distinct from 'from'
  order by profile.display_name, profile.id, service.sort_order, service.id;
$function$
;
CREATE OR REPLACE FUNCTION public.go_irl_list_public_beauty_professionals_v2(p_requested_city_id text DEFAULT 'olomouc'::text, p_language text DEFAULT 'en'::text)
 RETURNS TABLE(profile_id uuid, slug text, display_name text, city_id text, public_location text, description text, service_name text, duration_minutes integer, price_czk integer, currency text, public_link text, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select profile.id, profile.slug, profile.display_name, profile.city_id,
    profile.public_location,
    public.go_irl_beauty_i18n_pick(profile.description_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(service.service_name_i18n, p_language, service.service_name),
    service.duration_minutes, service.price_czk, service.currency,
    '/beauty/' || profile.slug,
    greatest(profile.updated_at, service.updated_at)
  from public.beauty_professional_profiles profile
  join public.beauty_professional_services service on service.profile_id = profile.id
  where p_requested_city_id = 'olomouc'
    and profile.city_id = p_requested_city_id
    and profile.publication_state = 'published'
    and service.active = true
    and service.archived = false
    and service.price_kind is distinct from 'from'
  order by profile.display_name, profile.id, service.sort_order, service.id;
$function$
;
CREATE OR REPLACE FUNCTION public.go_irl_list_public_beauty_professionals_v3(p_requested_city_id text DEFAULT 'olomouc'::text, p_language text DEFAULT 'en'::text)
 RETURNS TABLE(profile_id uuid, service_id uuid, slug text, display_name text, city_id text, public_location text, description text, instagram_url text, experience text, specialization text, hygiene text, materials text, spoken_languages text, certificates text, booking_notes text, portfolio jsonb, service_name text, duration_minutes integer, price_czk integer, buffer_minutes integer, currency text, public_link text, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select profile.id, service.id, profile.slug, profile.display_name,
    profile.city_id, profile.public_location,
    public.go_irl_beauty_i18n_pick(profile.description_i18n, p_language, ''),
    profile.instagram_url,
    public.go_irl_beauty_i18n_pick(profile.experience_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.specialization_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.hygiene_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.materials_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.spoken_languages_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.certificates_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.booking_notes_i18n, p_language, ''),
    profile.portfolio,
    public.go_irl_beauty_i18n_pick(service.service_name_i18n, p_language, service.service_name),
    service.duration_minutes, service.price_czk, service.buffer_minutes,
    service.currency, '/beauty/' || profile.slug,
    greatest(profile.updated_at, service.updated_at)
  from public.beauty_professional_profiles profile
  join public.beauty_professional_services service on service.profile_id = profile.id
  where p_requested_city_id = 'olomouc'
    and profile.city_id = p_requested_city_id
    and profile.publication_state = 'published'
    and service.active = true
    and service.archived = false
    and service.price_kind is distinct from 'from'
  order by profile.display_name, profile.id, service.sort_order, service.id;
$function$
;
CREATE OR REPLACE FUNCTION public.go_irl_list_public_beauty_professionals_v4(p_requested_city_id text DEFAULT 'olomouc'::text, p_language text DEFAULT 'en'::text)
 RETURNS TABLE(profile_id uuid, service_id uuid, slug text, display_name text, city_id text, public_location text, description text, instagram_url text, experience text, specialization text, hygiene text, materials text, spoken_languages text, certificates text, booking_notes text, portfolio jsonb, service_name text, duration_minutes integer, price_czk integer, buffer_minutes integer, currency text, public_link text, updated_at timestamp with time zone, price_kind text,service_specialization text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select profile.id, service.id, profile.slug, profile.display_name,
    profile.city_id, profile.public_location,
    public.go_irl_beauty_i18n_pick(profile.description_i18n, p_language, ''),
    profile.instagram_url,
    public.go_irl_beauty_i18n_pick(profile.experience_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.specialization_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.hygiene_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.materials_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.spoken_languages_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.certificates_i18n, p_language, ''),
    public.go_irl_beauty_i18n_pick(profile.booking_notes_i18n, p_language, ''),
    profile.portfolio,
    public.go_irl_beauty_i18n_pick(service.service_name_i18n, p_language, service.service_name),
    service.duration_minutes, service.price_czk, service.buffer_minutes,
    service.currency, '/beauty/' || profile.slug,
    greatest(profile.updated_at, service.updated_at),service.price_kind,service.specialization
  from public.beauty_professional_profiles profile
  join public.beauty_professional_services service on service.profile_id = profile.id
  where p_requested_city_id = 'olomouc'
    and profile.city_id = p_requested_city_id
    and profile.publication_state = 'published'
    and service.active = true
    and service.archived = false
  order by profile.display_name, profile.id, service.sort_order, service.id;
$function$
;
revoke all on function public.go_irl_list_public_beauty_professionals_v4(text,text) from public;
grant execute on function public.go_irl_list_public_beauty_professionals_v4(text,text) to anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_get_public_master_v2(p_slug text, p_profession text, p_language text)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  select to_jsonb(v) || jsonb_build_object('service_specialization',s.specialization,
      'public_link',case when s.specialization ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
                          then '/master/'||s.specialization||'/'||v.slug else v.public_link end)
  from public.beauty_professional_profiles p
  cross join lateral public.go_irl_list_public_beauty_professionals_v4(p.city_id,p_language) v
  join public.beauty_professional_services s on s.id=v.service_id and s.profile_id=v.profile_id
  where p.slug=p_slug and p.id=v.profile_id and p.publication_state='published'
    and p_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(p_slug) between 3 and 48
    and (p_profession is null or (p_profession=s.specialization and p_profession ~ '^[a-z0-9]+(-[a-z0-9]+)*$'))
    and s.active and not s.archived
  order by s.sort_order,s.id;
$function$
;
revoke all on function public.go_irl_get_public_master_v2(text,text,text) from public;
grant execute on function public.go_irl_get_public_master_v2(text,text,text) to anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_list_my_beauty_bookings(p_limit integer DEFAULT 50)
 RETURNS TABLE(booking_id uuid, profile_id uuid, service_id uuid, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, service_name jsonb, duration_minutes integer, buffer_minutes integer, price_czk integer, currency text, public_location text, exact_address text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_user_key text := public.go_irl_auth_user_key();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if v_user_key is null then
    raise exception 'trusted authenticated user required' using errcode = '42501';
  end if;

  return query
  select
    booking.id,
    booking.profile_id,
    booking.service_id,
    booking.status,
    booking.starts_at,
    booking.service_ends_at,
    booking.reserved_until,
    booking.service_name_snapshot,
    booking.duration_minutes_snapshot,
    booking.buffer_minutes_snapshot,
    booking.price_czk_snapshot,
    booking.currency,
    booking.public_location_snapshot,
    case when booking.status in ('confirmed', 'completed') then booking.exact_address_snapshot else null end,
    booking.created_at,
    booking.updated_at
  from public.beauty_bookings booking
  where booking.client_user_key = v_user_key
    and (booking.price_kind_snapshot is distinct from 'from' or booking.final_price_czk_snapshot is not null)
  order by booking.starts_at desc, booking.created_at desc
  limit v_limit;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.go_irl_list_my_beauty_bookings_v2(p_limit integer DEFAULT 50)
 RETURNS TABLE(booking_id uuid, profile_id uuid, service_id uuid, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, service_name jsonb, duration_minutes integer, buffer_minutes integer, price_czk integer, currency text, public_location text, exact_address text, created_at timestamp with time zone, updated_at timestamp with time zone,price_kind text,starting_price_czk integer,final_price_czk integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_user_key text := public.go_irl_auth_user_key();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 100);
begin
  if v_user_key is null or not exists(select 1 from public.app_users u where u.user_key=v_user_key and u.status='active') then
    raise exception 'trusted authenticated user required' using errcode = '42501';
  end if;

  return query
  select
    booking.id,
    booking.profile_id,
    booking.service_id,
    booking.status,
    booking.starts_at,
    booking.service_ends_at,
    booking.reserved_until,
    booking.service_name_snapshot,
    booking.duration_minutes_snapshot,
    booking.buffer_minutes_snapshot,
    booking.price_czk_snapshot,
    booking.currency,
    booking.public_location_snapshot,
    case when booking.status in ('confirmed', 'completed') then booking.exact_address_snapshot else null end,
    booking.created_at,
    booking.updated_at,booking.price_kind_snapshot,booking.starting_price_czk_snapshot,booking.final_price_czk_snapshot
  from public.beauty_bookings booking
  where booking.client_user_key = v_user_key
  order by booking.starts_at desc, booking.created_at desc
  limit v_limit;
end;
$function$
;
revoke all on function public.go_irl_list_my_beauty_bookings_v2(integer) from public,anon;
grant execute on function public.go_irl_list_my_beauty_bookings_v2(integer) to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_list_my_beauty_professional_bookings(p_profile_id uuid, p_limit integer DEFAULT 100)
 RETURNS TABLE(booking_id uuid, profile_id uuid, service_id uuid, client_user_key text, client_name text, client_contact text, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, service_name jsonb, duration_minutes integer, buffer_minutes integer, price_czk integer, currency text, public_location text, exact_address text, created_at timestamp with time zone, updated_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  if not public.go_irl_owns_beauty_profile(p_profile_id) then
    raise exception 'current professional profile ownership required' using errcode = '42501';
  end if;

  return query
  select
    booking.id,
    booking.profile_id,
    booking.service_id,
    booking.client_user_key,
    booking.client_name_snapshot,
    booking.client_contact_snapshot,
    booking.status,
    booking.starts_at,
    booking.service_ends_at,
    booking.reserved_until,
    booking.service_name_snapshot,
    booking.duration_minutes_snapshot,
    booking.buffer_minutes_snapshot,
    booking.price_czk_snapshot,
    booking.currency,
    booking.public_location_snapshot,
    booking.exact_address_snapshot,
    booking.created_at,
    booking.updated_at
  from public.beauty_bookings booking
  where booking.profile_id = p_profile_id
    and (booking.price_kind_snapshot is distinct from 'from' or booking.final_price_czk_snapshot is not null)
  order by booking.starts_at desc, booking.created_at desc
  limit v_limit;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.go_irl_list_my_beauty_professional_bookings_v2(p_profile_id uuid, p_limit integer DEFAULT 100)
 RETURNS TABLE(booking_id uuid, profile_id uuid, service_id uuid, client_user_key text, client_name text, client_contact text, booking_status text, starts_at timestamp with time zone, service_ends_at timestamp with time zone, reserved_until timestamp with time zone, service_name jsonb, duration_minutes integer, buffer_minutes integer, price_czk integer, currency text, public_location text, exact_address text, created_at timestamp with time zone, updated_at timestamp with time zone,price_kind text,starting_price_czk integer,final_price_czk integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 100), 1), 200);
begin
  if not public.go_irl_owns_beauty_profile(p_profile_id) or not exists(select 1 from public.app_users u where u.user_key=public.go_irl_auth_user_key() and u.status='active') then
    raise exception 'current professional profile ownership required' using errcode = '42501';
  end if;

  return query
  select
    booking.id,
    booking.profile_id,
    booking.service_id,
    booking.client_user_key,
    booking.client_name_snapshot,
    booking.client_contact_snapshot,
    booking.status,
    booking.starts_at,
    booking.service_ends_at,
    booking.reserved_until,
    booking.service_name_snapshot,
    booking.duration_minutes_snapshot,
    booking.buffer_minutes_snapshot,
    booking.price_czk_snapshot,
    booking.currency,
    booking.public_location_snapshot,
    booking.exact_address_snapshot,
    booking.created_at,
    booking.updated_at,booking.price_kind_snapshot,booking.starting_price_czk_snapshot,booking.final_price_czk_snapshot
  from public.beauty_bookings booking
  where booking.profile_id = p_profile_id
  order by booking.starts_at desc, booking.created_at desc
  limit v_limit;
end;
$function$
;
revoke all on function public.go_irl_list_my_beauty_professional_bookings_v2(uuid,integer) from public,anon;
grant execute on function public.go_irl_list_my_beauty_professional_bookings_v2(uuid,integer) to authenticated,service_role;
CREATE OR REPLACE FUNCTION public.go_irl_queue_beauty_booking_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_booking public.beauty_bookings%rowtype;
  v_profile public.beauty_professional_profiles%rowtype;
  v_kind text;
  v_recipient_user_key text;
  v_counterpart_name text;
  v_delivery_key text;
begin
  if new.event_type = 'notification_enqueued' then return new; end if;

  select booking.* into v_booking
  from public.beauty_bookings booking
  where booking.id = new.booking_id;
  if not found then return new; end if;

  select profile.* into v_profile
  from public.beauty_professional_profiles profile
  where profile.id = v_booking.profile_id;
  if not found then return new; end if;

  if new.event_type = 'booking_created' and new.to_status = 'confirmed' then
    v_kind := 'services.booking_confirmed';
    v_recipient_user_key := v_booking.client_user_key;
    v_counterpart_name := v_profile.display_name;
  elsif new.event_type = 'booking_created' then
    v_kind := 'services.booking_requested';
    v_recipient_user_key := v_profile.owner_user_key;
    v_counterpart_name := v_booking.client_name_snapshot;
  elsif new.event_type = 'status_changed'
    and new.from_status = 'confirmed'
    and new.to_status = 'confirmed'
    and new.payload ->> 'action' = 'rescheduled' then
    v_kind := 'services.booking_rescheduled';
    v_recipient_user_key := v_booking.client_user_key;
    v_counterpart_name := v_profile.display_name;
  elsif new.event_type = 'status_changed'
    and new.from_status = 'pending'
    and new.to_status = 'confirmed' then
    v_kind := 'services.booking_confirmed';
    v_recipient_user_key := v_booking.client_user_key;
    v_counterpart_name := v_profile.display_name;
  elsif new.event_type = 'status_changed'
    and new.from_status = 'pending'
    and new.to_status = 'declined' then
    v_kind := 'services.booking_declined';
    v_recipient_user_key := v_booking.client_user_key;
    v_counterpart_name := v_profile.display_name;
  elsif new.event_type = 'booking_cancelled' then
    v_kind := 'services.booking_cancelled';
    if new.actor_user_key = v_booking.client_user_key then
      v_recipient_user_key := v_profile.owner_user_key;
      v_counterpart_name := v_booking.client_name_snapshot;
    else
      v_recipient_user_key := v_booking.client_user_key;
      v_counterpart_name := v_profile.display_name;
    end if;
  else
    return new;
  end if;

  if v_recipient_user_key is null then return new; end if;
  v_delivery_key := 'beauty:' || new.id::text || ':' || v_recipient_user_key || ':' || v_kind;

  insert into public.event_notifications (
    user_key, activity_id, kind, payload, provider, delivery_key
  ) values (
    v_recipient_user_key,
    null,
    v_kind,
    jsonb_build_object(
      'subjectType', 'beauty_booking',
      'bookingId', v_booking.id,
      'title', v_booking.service_name_snapshot,
      'date', to_char(v_booking.starts_at at time zone 'Europe/Prague', 'YYYY-MM-DD'),
      'time', to_char(v_booking.starts_at at time zone 'Europe/Prague', 'HH24:MI:SS'),
      'address', v_booking.public_location_snapshot,
      'counterpartName', v_counterpart_name,
      'bookingStatus', coalesce(new.to_status, v_booking.status),
      'sourceEventId', new.id,
      'openPath', '/services'
    ) || case when v_booking.final_price_czk_snapshot is not null then jsonb_build_object('finalPriceCzk',v_booking.final_price_czk_snapshot) else '{}'::jsonb end,
    'telegram',
    v_delivery_key
  ) on conflict (delivery_key) do nothing;

  return new;
end;
$function$
;
create function public.go_irl_beauty_quote_contract() returns integer language sql stable set search_path to 'pg_catalog' as $fn$ select 1; $fn$;
revoke all on function public.go_irl_beauty_quote_contract() from public,anon;
grant execute on function public.go_irl_beauty_quote_contract() to authenticated,service_role;
-- Existing social source cannot yet render starting-price labels. Do not emit such cards.
CREATE OR REPLACE FUNCTION public.int009_social_008_masters(p_event_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(card jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
 with eligible as (
 select c.id,c.profile_id,c.service_id,p.slug,p.public_location,p.display_name,s.price_czk,s.duration_minutes,
 c.starts_at,c.ends_at,c.consented_at,c.verified_at,c.feed_source_url,c.story_source_url,c.verification_evidence_id,
 greatest(p.updated_at,s.updated_at,c.verified_at,c.consented_at) as updated_at,t.translations
 from public.int009_social_008_master_campaigns c
 join public.beauty_professional_profiles p on p.id=c.profile_id
 join public.beauty_professional_services s on s.id=c.service_id and s.profile_id=p.id
 cross join lateral (select case when c.launch_media_kind is not null then public.int009_social_016_master_service_names(s.service_name_i18n,s.specialization) else s.service_name_i18n end as names) tr
 join lateral (
 select jsonb_object_agg(l,jsonb_build_object(
  'title',p.display_name||' · '||btrim(tr.names->>l),
  'description',btrim(tr.names->>l)||' · '||s.duration_minutes::text||' min · '||s.price_czk::text||' Kč')) as translations
 from unnest(array['ru','uk','cs','en','pl','sk']) l
 where length(btrim(tr.names->>l)) between 1 and 60
 and length(btrim(p.display_name)||' · '||btrim(tr.names->>l)) between 1 and 70
 and (p.display_name||(tr.names->>l)) !~ '[[:cntrl:]]'
 having count(*)=6
 ) t on true
 where c.revoked_at is null and c.accept_social_placements and c.starts_at<=now() and c.ends_at>now()
 and (p_event_id is not null or c.ends_at>=now()+interval '24 hours 5 minutes')
 and c.verified_real_local_profile and c.verified_media_rights and c.verified_at>=c.consented_at and c.verified_at<=now()
 and c.verification_evidence_id is not null and p.owner_user_key=c.consent_user_key
 and (c.launch_media_kind is null or (p.updated_at=c.launch_profile_updated_at and s.updated_at=c.launch_service_updated_at
  and (c.launch_media_kind='cover' or public.int009_social_016_photo_source_current(c.id))))
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and p.management_state='master_managed' and p.publication_state='published' and p.city_id='olomouc'
 and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and length(btrim(p.public_location)) between 1 and 70 and length(btrim(split_part(p.public_location, ',', 1))) between 1 and 42 and p.public_location !~ '[[:cntrl:]]'
 and p.slug ~ '^[a-z0-9][a-z0-9-]{1,119}$' and s.active and not s.archived
 and s.currency='CZK' and s.price_czk>0 and s.duration_minutes>0
 and s.price_kind is distinct from 'from'
 and c.feed_source_url='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/masters/olomouc/'||c.id::text||'-4x3.jpg'
 and c.story_source_url='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/masters/olomouc/'||c.id::text||'-9x16.jpg'
 and (p_event_id is null or c.id=p_event_id)
 ), cards as (
 select id,profile_id,jsonb_build_object(
 'id',id,'kind','master','status','published','cityId','olomouc','city','Olomouc','category','services',
 'profileId',profile_id,'sourceSlug',slug,'occurrenceId',service_id,
 'sourceUrl','https://go-irl.fun/beauty/'||slug,
 'sourceUpdatedAt',updated_at,'startsAt',starts_at,'expiresAt',ends_at,
 'feedImage',feed_source_url,'storyImage',story_source_url,
 'price',price_czk::text||' Kč','venue',public_location,
 'dateTime','do '||to_char(ends_at at time zone 'Europe/Prague','DD.MM.YYYY HH24:MI'),
 'locale','cs','translations',translations) card from eligible
 )
 select cards.card||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(cards.card::text,'UTF8')),'hex'),'legacyRetired',not exists(select 1 from public.int009_meta_pilot_placements p where p.event_id in (cards.id,cards.profile_id) and p.status not in ('removed','expired_verified')))
 from cards order by (cards.card->>'expiresAt')::timestamptz,id
$function$
;
commit;
