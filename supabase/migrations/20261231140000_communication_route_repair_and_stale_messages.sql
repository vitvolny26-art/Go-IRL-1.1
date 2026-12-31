-- On 2026-10-13 routes were marked ready in bulk without the right to send.
-- They could neither deliver nor be confirmed again. Return them to the state
-- in which the person is asked for permission; no permission is granted here.
update public.communication_routes
set readiness = 'candidate',
    consent_state = case when exists (
      select 1 from public.user_provider_identities identity
      where identity.id = provider_identity_id and identity.consented_at is not null
    ) then 'granted' else 'unknown' end,
    health_state = 'unknown',
    readiness_checked_at = null,
    health_checked_at = null,
    updated_at = now()
where readiness = 'ready'
  and not (capabilities @> array['outbound', 'notification']::text[]);

alter table public.communication_routes
  add constraint communication_routes_ready_can_send_check
  check (readiness <> 'ready' or capabilities @> array['outbound', 'notification']::text[]);

-- Every sign-in appended another 'contact' to the list.
create or replace function public.go_irl_sync_communication_route()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provider not in ('telegram','whatsapp','instagram','messenger') then
    return new;
  end if;

  insert into public.communication_routes (
    user_key, channel, provider_identity_id, readiness, capabilities, consent_state,
    health_state, identity_observed_at, updated_at
  ) values (
    new.user_key, new.provider, new.id,
    case when new.status = 'revoked' then 'revoked' else 'candidate' end,
    case when new.last_inbound_at is null then array['contact']::text[] else array['contact','inbound']::text[] end,
    case when new.consented_at is null then 'unknown' else 'granted' end,
    'unknown', coalesce(new.last_inbound_at, new.created_at), now()
  ) on conflict (provider_identity_id) where provider_identity_id is not null do update
  set user_key = excluded.user_key,
      readiness = case when excluded.readiness = 'revoked' then 'revoked' else public.communication_routes.readiness end,
      capabilities = case when 'contact' = any(public.communication_routes.capabilities)
        then public.communication_routes.capabilities
        else public.communication_routes.capabilities || array['contact']::text[] end,
      consent_state = case when excluded.consent_state = 'granted' then 'granted' else public.communication_routes.consent_state end,
      identity_observed_at = excluded.identity_observed_at,
      updated_at = now();
  return new;
end;
$$;

update public.communication_routes route
set capabilities = array(select capability from unnest(route.capabilities) capability group by capability order by capability)
where cardinality(route.capabilities) <> (select count(distinct capability) from unnest(route.capabilities) capability);

-- Undelivered messages wait for a working route. Without this, a person who
-- allows messages today would receive months of reminders for past events.
create function public.go_irl_cancel_stale_event_messages()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_reminders integer;
  v_notifications integer;
begin
  update public.event_reminders
  set status = 'cancelled', next_attempt_at = null, leased_at = null,
      last_error_code = 'event_already_started', updated_at = now()
  where status in ('scheduled', 'failed') and event_starts_at <= now();
  get diagnostics v_reminders = row_count;

  update public.event_notifications notification
  set status = 'cancelled', next_attempt_at = null, leased_at = null,
      last_error_code = 'event_message_expired', updated_at = now()
  where notification.status = 'scheduled'
    and notification.kind in ('join_confirmed', 'join_pending', 'join_waitlisted', 'request_approved',
      'request_rejected', 'event_changed', 'event_cancelled', 'social.favorite_organizer_event_created')
    and coalesce(
      -- Without a known city there is no time zone: keep the message through the event day.
      (select coalesce(
         go_irl_private.postevent_activity_starts_at(activity.event_date, activity.event_time, activity.city_id),
         (activity.event_date + 2)::timestamptz)
       from public.activities activity where activity.id = notification.activity_id),
      -- The event is gone; the news is worth three days.
      notification.created_at + interval '3 days'
    ) <= now();
  get diagnostics v_notifications = row_count;

  return v_reminders + v_notifications;
end;
$$;
revoke all on function public.go_irl_cancel_stale_event_messages() from public, anon, authenticated;
grant execute on function public.go_irl_cancel_stale_event_messages() to service_role;
