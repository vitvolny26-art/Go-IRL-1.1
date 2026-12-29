-- MASTER001: verify an existing master-managed owner without reassigning the cabinet.
-- The old platform handoff and private-activity gates remain intact.
-- Explicit Google acceptance and separate superadmin approval are mandatory.
-- No data backfill, automatic evidence, consent, contact changes, or publication.
do $preflight$
begin
  if (select md5(prosrc) from pg_proc where oid='public.go_irl_admin_prepare_master001_owner_confirmation(uuid,text,timestamptz,text,text)'::regprocedure) <> 'd26637969d1e72965207c13ee497f938'
  or (select md5(prosrc) from pg_proc where oid='public.go_irl_claim_beauty_workspace_owner_transfer(text,text)'::regprocedure) <> 'ffa52ed31143727e8adb7a9f6584041b'
  or (select md5(prosrc) from pg_proc where oid='public.go_irl_decide_beauty_workspace_owner_transfer(uuid,text,text)'::regprocedure) <> '1e4691438b1b4bb3fa9be6ace83d1a82'
  or (select md5(prosrc) from pg_proc where oid='public.go_irl_master001_guard_targeted_handoff()'::regprocedure) <> 'a31d29411dca05b6ca54a94b9daf3ce8'
  then raise exception 'master001_confirmation_base_drift';end if;
end;$preflight$;

alter table public.beauty_workspace_ownership_transfers
  add column admin_same_owner_expected_management_state text;
alter table public.beauty_workspace_ownership_transfers
  add constraint master001_same_owner_management_binding_check check (
    admin_same_owner_expected_management_state is null
    or (admin_same_owner_confirmation and admin_same_owner_expected_management_state in ('platform_managed','master_managed'))
  );
-- NULL means an existing legacy platform-managed confirmation; no data backfill.

create or replace function public.go_irl_admin_prepare_master001_owner_confirmation(p_profile_id uuid,p_expected_owner text,p_expected_revision timestamptz,p_token_hash text,p_superadmin_user_key text)
returns table(status text,transfer_id uuid,profile_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_profile public.beauty_professional_profiles%rowtype;v_candidate public.app_users%rowtype;v_role text;v_block text;v_transfer public.beauty_workspace_ownership_transfers%rowtype;
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  if p_profile_id is null or p_expected_owner is null or p_expected_revision is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return query select 'invalid_request'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text,0));
  select p.* into v_profile from public.beauty_professional_profiles p where p.id=p_profile_id for update;
  if not found then return query select 'not_found'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.owner_user_key is distinct from p_expected_owner or public.go_irl_master001_handoff_revision(p_profile_id) is distinct from p_expected_revision then return query select 'conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.management_state not in ('platform_managed','master_managed') or v_profile.admin_archived_at is not null or v_profile.admin_disabled_at is not null then return query select 'invalid_state'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  select u.* into v_candidate from public.app_users u where u.user_key=v_profile.owner_user_key and u.status='active' for update;
  if not found or v_candidate.user_key=p_superadmin_user_key or not exists(select 1 from public.user_provider_identities i where i.user_key=v_candidate.user_key and i.status='active' and i.provider='google') then return query select 'candidate_unavailable'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.management_state='master_managed' and public.int009_social_016_master_owner_evidence(p_profile_id,p_expected_owner) is not null then return query select 'already_confirmed'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  v_block:=public.go_irl_master001_handoff_block_reason(p_profile_id,null);
  if v_block is not null then return query select v_block,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if exists(select 1 from public.beauty_workspace_ownership_transfers q where q.admin_selected_candidate_user_key=v_candidate.user_key and q.profile_id<>p_profile_id and q.state in ('pending_candidate','pending_superadmin') and q.revoked_at is null and q.expires_at>now()) then return query select 'candidate_pending'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if exists(select 1 from public.beauty_professional_profiles p where p.owner_user_key=v_candidate.user_key and p.id<>p_profile_id) then return query select 'profile_conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  select r.role into v_role from public.user_roles r where r.user_key=v_candidate.user_key;
  if (v_profile.management_state='master_managed' and v_role is distinct from 'professional') or coalesce(v_role,'user') not in ('user','professional') then return query select 'role_conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  update public.beauty_workspace_ownership_transfers t set revoked_at=now() where t.profile_id=p_profile_id and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at<=now();
  insert into public.beauty_workspace_ownership_transfers(profile_id,requested_by_user_key,token_hash,expires_at,transfer_kind,admin_selected_candidate_user_key,admin_requested_by_user_key,admin_expected_revision,admin_same_owner_confirmation,admin_same_owner_expected_management_state)
  values(p_profile_id,p_expected_owner,p_token_hash,now()+interval '2 days','owner_transfer',v_candidate.user_key,p_superadmin_user_key,p_expected_revision,true,v_profile.management_state) returning * into v_transfer;
  insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(p_superadmin_user_key,'master001.owner_confirmation_prepared','beauty_workspace_ownership_transfer',v_transfer.id::text,jsonb_build_object('profile_id',p_profile_id,'previous_owner_user_key',p_expected_owner,'candidate_user_key',v_candidate.user_key,'expires_at',v_transfer.expires_at,'same_owner_confirmation',true));
  return query select 'prepared'::text,v_transfer.id,p_profile_id,v_transfer.expires_at;
end;$$;
revoke all on function public.go_irl_admin_prepare_master001_owner_confirmation(uuid,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_prepare_master001_owner_confirmation(uuid,text,timestamptz,text,text) to service_role;

create or replace function public.go_irl_claim_beauty_workspace_owner_transfer(
  p_token_hash text,
  p_candidate_user_key text
)
returns table(status text, transfer_id uuid, profile_id uuid, current_owner_user_key text, candidate_user_key text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_transfer public.beauty_workspace_ownership_transfers%rowtype;
  v_profile public.beauty_professional_profiles%rowtype;
  v_candidate_role text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_candidate_user_key is null then
    return query select 'invalid'::text, null::uuid, null::uuid, null::text, null::text;
    return;
  end if;

  select transfer.* into v_transfer
  from public.beauty_workspace_ownership_transfers transfer
  where transfer.token_hash = p_token_hash
  for update;

  if not found then
    return query select 'invalid'::text, null::uuid, null::uuid, null::text, null::text;
    return;
  end if;

  if v_transfer.admin_selected_candidate_user_key is not null and (v_transfer.admin_selected_candidate_user_key is distinct from p_candidate_user_key or not exists(select 1 from public.user_provider_identities i where i.user_key=p_candidate_user_key and i.status='active' and i.provider='google')) then
    return query select 'invalid'::text,null::uuid,null::uuid,null::text,null::text;return;
  end if;

  if v_transfer.revoked_at is not null or v_transfer.expires_at <= now() then
    return query select 'expired_or_revoked'::text, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, null::text;
    return;
  end if;

  if v_transfer.state in ('approved', 'rejected') then
    if v_transfer.candidate_user_key = p_candidate_user_key then
      return query select v_transfer.state, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.candidate_user_key;
    end if;
    return query select 'invalid'::text, null::uuid, null::uuid, null::text, null::text;
    return;
  end if;

  if v_transfer.state = 'pending_superadmin' then
    if v_transfer.transfer_kind = 'owner_transfer' and v_transfer.candidate_user_key = p_candidate_user_key then
      return query select 'already_claimed'::text, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.candidate_user_key;
    end if;
    return query select 'invalid'::text, null::uuid, null::uuid, null::text, null::text;
    return;
  end if;

  if v_transfer.state <> 'pending_candidate' then
    return query select v_transfer.state, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.candidate_user_key;
    return;
  end if;

  select profile.* into v_profile
  from public.beauty_professional_profiles profile
  where profile.id = v_transfer.profile_id
  for update;

  if not found or v_profile.owner_user_key <> v_transfer.requested_by_user_key then
    return query select 'owner_changed'::text, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, null::text;
    return;
  end if;

  if p_candidate_user_key = v_profile.owner_user_key then
    if not v_transfer.admin_same_owner_confirmation then
      return query select 'same_owner'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
      return;
    end if;
    if v_profile.management_state is distinct from coalesce(v_transfer.admin_same_owner_expected_management_state,'platform_managed') or v_profile.admin_disabled_at is not null
      or v_profile.admin_archived_at is not null or v_transfer.admin_expected_revision is distinct from public.go_irl_master001_handoff_revision(v_profile.id)
      or public.go_irl_master001_handoff_block_reason(v_profile.id,v_transfer.id) is not null then
      return query select 'owner_changed'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
      return;
    end if;
  end if;

  if not exists (
    select 1 from public.app_users app_user
    where app_user.user_key = p_candidate_user_key and app_user.status = 'active'
  ) then
    return query select 'candidate_unavailable'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
    return;
  end if;

  if exists (
    select 1 from public.beauty_professional_profiles profile
    where profile.owner_user_key = p_candidate_user_key
      and profile.id <> v_transfer.profile_id
  ) then
    return query select 'profile_conflict'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
    return;
  end if;

  select role into v_candidate_role
  from public.user_roles
  where user_key = p_candidate_user_key
  for update;

  if (v_transfer.admin_same_owner_confirmation and v_transfer.admin_same_owner_expected_management_state='master_managed' and v_candidate_role is distinct from 'professional')
    or (v_candidate_role is not null and v_candidate_role not in ('user', 'professional')) then
    return query select 'role_conflict'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
    return;
  end if;

  if v_transfer.transfer_kind = 'platform_handoff' then
    if v_profile.management_state <> 'platform_managed'
      or v_transfer.initiated_by_superadmin_user_key is null then
      return query select 'management_state_changed'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
      return;
    end if;

    if v_candidate_role is null then
      insert into public.user_roles(user_key, role, note)
      values (p_candidate_user_key, 'professional', 'Assigned through GO IRL Beauty platform handoff');
    elsif v_candidate_role = 'user' then
      update public.user_roles
      set role = 'professional',
          note = 'Assigned through GO IRL Beauty platform handoff',
          updated_at = now()
      where user_key = p_candidate_user_key;
    end if;

    update public.beauty_professional_profiles profile
    set owner_user_key = p_candidate_user_key,
        management_state = 'master_managed',
        management_updated_at = now(),
        updated_at = now()
    where profile.id = v_transfer.profile_id
      and profile.owner_user_key = v_transfer.requested_by_user_key
      and profile.management_state = 'platform_managed';

    if not found then
      raise exception 'ownership_conflict' using errcode = '40001';
    end if;

    update public.beauty_workspace_ownership_transfers transfer
    set state = 'approved',
        candidate_user_key = p_candidate_user_key,
        candidate_claimed_at = now(),
        decided_at = now(),
        decided_by_user_key = v_transfer.initiated_by_superadmin_user_key
    where transfer.id = v_transfer.id;

    insert into public.audit_log(actor_user_key, action, entity_type, entity_id, metadata)
    values (
      v_transfer.initiated_by_superadmin_user_key,
      'beauty_workspace_platform_handoff.approved',
      'beauty_workspace_ownership_transfer',
      v_transfer.id::text,
      jsonb_build_object(
        'profile_id', v_transfer.profile_id,
        'previous_owner_user_key', v_transfer.requested_by_user_key,
        'current_owner_user_key', p_candidate_user_key,
        'candidate_google_claimed', true
      )
    );

    return query select 'approved'::text, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, p_candidate_user_key;
    return;
  end if;

  update public.beauty_workspace_ownership_transfers transfer
  set state = 'pending_superadmin',
      candidate_user_key = p_candidate_user_key,
      candidate_claimed_at = now()
  where transfer.id = v_transfer.id;

  insert into public.audit_log(actor_user_key, action, entity_type, entity_id, metadata)
  values (
    p_candidate_user_key,
    'beauty_workspace_ownership_transfer.candidate_claimed',
    'beauty_workspace_ownership_transfer',
    v_transfer.id::text,
    jsonb_build_object('profile_id', v_transfer.profile_id, 'current_owner_user_key', v_profile.owner_user_key)
  );

  return query select 'pending_superadmin'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
end;
$$;
revoke all on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text) from public,anon,authenticated;
grant execute on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text) to service_role;

create or replace function public.go_irl_decide_beauty_workspace_owner_transfer(
  p_transfer_id uuid,
  p_decision text,
  p_superadmin_user_key text
)
returns table(status text, profile_id uuid, previous_owner_user_key text, current_owner_user_key text)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_transfer public.beauty_workspace_ownership_transfers%rowtype;
  v_profile public.beauty_professional_profiles%rowtype;
  v_candidate_role text;
begin
  if p_decision not in ('approve', 'reject') then
    return query select 'invalid_decision'::text, null::uuid, null::text, null::text;
    return;
  end if;

  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);

  select transfer.* into v_transfer
  from public.beauty_workspace_ownership_transfers transfer
  where transfer.id = p_transfer_id
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid, null::text, null::text;
    return;
  end if;

  if v_transfer.transfer_kind <> 'owner_transfer' then
    return query select 'not_decidable'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.requested_by_user_key;
    return;
  end if;

  if v_transfer.state in ('approved', 'rejected') then
    return query select v_transfer.state, v_transfer.profile_id, v_transfer.requested_by_user_key,
      case when v_transfer.state = 'approved' then v_transfer.candidate_user_key else v_transfer.requested_by_user_key end;
    return;
  end if;

  if v_transfer.state <> 'pending_superadmin'
    or v_transfer.candidate_user_key is null
    or v_transfer.revoked_at is not null
    or v_transfer.expires_at <= now() then
    return query select 'not_decidable'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.requested_by_user_key;
    return;
  end if;

  -- Match the prepare path's advisory-lock-before-profile-lock order.
  if v_transfer.admin_same_owner_confirmation and v_transfer.admin_same_owner_expected_management_state='master_managed' then
    perform set_config('lock_timeout','3s',true);
    perform pg_advisory_xact_lock(hashtextextended(v_transfer.profile_id::text,0));
  end if;

  select profile.* into v_profile
  from public.beauty_professional_profiles profile
  where profile.id = v_transfer.profile_id
  for update;

  if not found or v_profile.owner_user_key <> v_transfer.requested_by_user_key then
    return query select 'owner_changed'::text, v_transfer.profile_id, v_transfer.requested_by_user_key,
      case when found then v_profile.owner_user_key else null end;
    return;
  end if;

  if p_decision = 'reject' then
    update public.beauty_workspace_ownership_transfers transfer
    set state = 'rejected',
        decided_at = now(),
        decided_by_user_key = p_superadmin_user_key
    where transfer.id = v_transfer.id;

    insert into public.audit_log(actor_user_key, action, entity_type, entity_id, metadata)
    values (
      p_superadmin_user_key,
      'beauty_workspace_ownership_transfer.rejected',
      'beauty_workspace_ownership_transfer',
      v_transfer.id::text,
      jsonb_build_object(
        'profile_id', v_transfer.profile_id,
        'previous_owner_user_key', v_transfer.requested_by_user_key,
        'candidate_user_key', v_transfer.candidate_user_key
      )
    );

    return query select 'rejected'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.requested_by_user_key;
    return;
  end if;

  if not exists (
    select 1 from public.app_users app_user
    where app_user.user_key = v_transfer.candidate_user_key and app_user.status = 'active'
  ) then
    return query select 'candidate_unavailable'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.requested_by_user_key;
    return;
  end if;

  if exists (
    select 1 from public.beauty_professional_profiles profile
    where profile.owner_user_key = v_transfer.candidate_user_key
      and profile.id <> v_transfer.profile_id
  ) then
    return query select 'profile_conflict'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.requested_by_user_key;
    return;
  end if;

  select role into v_candidate_role
  from public.user_roles
  where user_key = v_transfer.candidate_user_key
  for update;

  -- Confirmation of an already-managed cabinet: an explicit Google claim
  -- and superadmin decision, without touching profile, role or private data.
  if v_transfer.admin_same_owner_confirmation and v_transfer.admin_same_owner_expected_management_state='master_managed' then
    if v_candidate_role is distinct from 'professional' then
      return query select 'role_conflict'::text,v_transfer.profile_id,v_transfer.requested_by_user_key,v_profile.owner_user_key;return;
    end if;
    if v_transfer.candidate_claimed_at is null or v_transfer.admin_requested_by_user_key is null
      or v_transfer.admin_selected_candidate_user_key is distinct from v_transfer.requested_by_user_key
      or v_transfer.candidate_user_key is distinct from v_transfer.requested_by_user_key
      or v_profile.owner_user_key is distinct from v_transfer.candidate_user_key
      or v_profile.management_state is distinct from 'master_managed'
      or v_profile.admin_disabled_at is not null or v_profile.admin_archived_at is not null then
      raise exception 'master001_handoff_conflict' using errcode='40001';
    end if;
    lock table public.beauty_bookings,public.masters002_booking_dispatches,public.beauty_booking_waitlist_entries,public.beauty_google_calendar_connections,public.beauty_google_calendar_events,public.beauty_time_blocks,public.beauty_visit_feedback,public.int009_social_016_master_launch_intents,public.int009_social_008_master_campaigns in share row exclusive mode;
    if public.go_irl_master001_handoff_block_reason(v_profile.id,v_transfer.id) is not null then
      raise exception 'master001_handoff_privacy_conflict' using errcode='42501';
    end if;
    if v_transfer.admin_expected_revision is distinct from public.go_irl_master001_handoff_revision(v_profile.id) then
      raise exception 'master001_handoff_conflict' using errcode='40001';
    end if;
    if not exists(select 1 from public.user_provider_identities i where i.user_key=v_transfer.candidate_user_key and i.status='active' and i.provider='google') then
      return query select 'candidate_unavailable'::text,v_transfer.profile_id,v_transfer.requested_by_user_key,v_profile.owner_user_key;return;
    end if;
    if public.int009_social_016_master_owner_evidence(v_profile.id,v_profile.owner_user_key) is not null then
      return query select 'already_confirmed'::text,v_transfer.profile_id,v_transfer.requested_by_user_key,v_profile.owner_user_key;return;
    end if;
    update public.beauty_workspace_ownership_transfers t
      set state='approved',decided_at=now(),decided_by_user_key=p_superadmin_user_key
      where t.id=v_transfer.id;
    insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata)
      values(p_superadmin_user_key,'master001.existing_owner_confirmation.approved','beauty_workspace_ownership_transfer',v_transfer.id::text,
        jsonb_build_object('profile_id',v_profile.id,'current_owner_user_key',v_profile.owner_user_key,'same_owner_confirmation',true,'management_state_unchanged',true));
    return query select 'approved'::text,v_transfer.profile_id,v_transfer.requested_by_user_key,v_profile.owner_user_key;return;
  end if;

  if v_candidate_role is null then
    insert into public.user_roles(user_key, role, note)
    values (v_transfer.candidate_user_key, 'professional', 'Assigned through approved Beauty workspace ownership transfer');
  elsif v_candidate_role = 'user' then
    update public.user_roles
    set role = 'professional',
        note = 'Assigned through approved Beauty workspace ownership transfer',
        updated_at = now()
    where user_key = v_transfer.candidate_user_key;
  elsif v_candidate_role <> 'professional' then
    return query select 'role_conflict'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.requested_by_user_key;
    return;
  end if;

  update public.beauty_professional_profiles profile
  set owner_user_key = v_transfer.candidate_user_key,
      management_state = 'master_managed',
      management_updated_at = now(),
      updated_at = now()
  where profile.id = v_transfer.profile_id
    and profile.owner_user_key = v_transfer.requested_by_user_key;

  if not found then
    raise exception 'ownership_conflict' using errcode = '40001';
  end if;

  update public.beauty_workspace_ownership_transfers transfer
  set state = 'approved',
      decided_at = now(),
      decided_by_user_key = p_superadmin_user_key
  where transfer.id = v_transfer.id;

  insert into public.audit_log(actor_user_key, action, entity_type, entity_id, metadata)
  values (
    p_superadmin_user_key,
    'beauty_workspace_ownership_transfer.approved',
    'beauty_workspace_ownership_transfer',
    v_transfer.id::text,
    jsonb_build_object(
      'profile_id', v_transfer.profile_id,
      'previous_owner_user_key', v_transfer.requested_by_user_key,
      'current_owner_user_key', v_transfer.candidate_user_key
    )
  );

  return query select 'approved'::text, v_transfer.profile_id, v_transfer.requested_by_user_key, v_transfer.candidate_user_key;
end;
$$;
revoke all on function public.go_irl_decide_beauty_workspace_owner_transfer(uuid,text,text) from public,anon,authenticated;
grant execute on function public.go_irl_decide_beauty_workspace_owner_transfer(uuid,text,text) to service_role;
