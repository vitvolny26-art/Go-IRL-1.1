-- SOCIAL003: extend existing relay ledger; preserve all legacy rows and receipts.
alter table public.int009_meta_social_relay
  add column approval_manifest jsonb,
  drop constraint int009_meta_social_relay_event_id_check,
  drop constraint int009_meta_social_relay_revision_check,
  drop constraint int009_meta_social_relay_event_expires_at_check,
  add constraint int009_meta_social_relay_scope_check check (
    (approval_manifest is null and event_id='7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid and revision='social-002-approved-20261226' and event_expires_at='2026-12-27T17:00:00Z'::timestamptz)
    or (approval_manifest is not null and revision ~ '^social-003-[a-z0-9-]{8,48}$' and jsonb_typeof(approval_manifest)='object')
  );
-- Only the owner-authorized internal n8n workflow may invoke this using its existing service-role credential.
create function public.int009_enqueue_social_003_activity(p_event_id uuid,p_revision text,p_expires_at timestamptz,p_manifest jsonb)
returns table(placement text,status text) language plpgsql security invoker set search_path='' as $$
declare
  a public.activities%rowtype;
  m jsonb;
  start_at timestamptz;
  end_at timestamptz;
  duration_minutes integer;
begin
  if p_event_id is null or p_revision is null or p_revision !~ '^social-003-[a-z0-9-]{8,48}$' or
     p_expires_at is null or p_expires_at <= now() or jsonb_typeof(p_manifest) is distinct from 'object' or
     coalesce(p_manifest->>'reviewKey','') !~ '^s0review-[0-9]{1,20}$' or
     coalesce(p_manifest->>'locale','') not in ('ru','uk','cs','en','pl','sk') or
     coalesce(p_manifest->>'feedSha256','') !~ '^[a-f0-9]{64}$' or
     coalesce(p_manifest->>'storySha256','') !~ '^[a-f0-9]{64}$' or
     length(coalesce(p_manifest->>'caption','')) not between 1 and 2200 or
     position('https://go-irl.fun/e/'||p_event_id::text in coalesce(p_manifest->>'caption',''))=0 or
     p_manifest->>'sourceUpdatedAt' is null or p_manifest->>'approvedAt' is null or
     (p_manifest->>'approvedAt')::timestamptz > now()+interval '1 minute' or
     (p_manifest->>'approvedAt')::timestamptz <= now()-interval '1 day'
  then raise exception 'social_003_invalid_approval'; end if;
  select * into a from public.activities where id=p_event_id and city_id='olomouc' and visibility='public'
    and updated_at=(p_manifest->>'sourceUpdatedAt')::timestamptz for update;
  if not found then raise exception 'social_003_source_changed'; end if;
  start_at=(a.event_date+a.event_time) at time zone 'Europe/Prague';
  if a.event_all_day then
    end_at=((coalesce(a.event_end_date,a.event_date)+1)::timestamp) at time zone 'Europe/Prague';
  elsif coalesce(a.metadata->'sport'->>'durationMinutes','') ~ '^[0-9]{1,4}$' then
    duration_minutes=(a.metadata->'sport'->>'durationMinutes')::integer;
    if duration_minutes not between 1 and 1440 then raise exception 'social_003_duration_invalid'; end if;
    end_at=start_at+make_interval(mins=>duration_minutes);
  else
    raise exception 'social_003_verified_end_required';
  end if;
  if p_expires_at < start_at or p_expires_at > end_at then raise exception 'social_003_end_mismatch'; end if;
  -- A repeat of the exact same decision is idempotent, not an overwrite.
  if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision and (r.approval_manifest is distinct from p_manifest or r.event_expires_at<>p_expires_at))
  then raise exception 'social_003_revision_conflict'; end if;
  -- Never silently replace a previous revision. The owner must retire the old publication first.
  if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision<>p_revision and r.status not in ('removed','expired_verified','cancelled'))
  then raise exception 'social_003_previous_revision_active'; end if;
  insert into public.int009_meta_social_relay(event_id,revision,placement,event_expires_at,expires_at,approval_manifest)
   select p_event_id,p_revision,x,p_expires_at,p_expires_at,p_manifest from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x
   on conflict do nothing;
  return query select r.placement,r.status from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision order by r.placement;
end;$$;
revoke all on function public.int009_enqueue_social_003_activity(uuid,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.int009_enqueue_social_003_activity(uuid,text,timestamptz,jsonb) to service_role;
