begin;
alter table public.beauty_workspace_ownership_transfers
 add column if not exists expected_candidate_user_key text references public.app_users(user_key),
 add column if not exists expected_google_provider_user_id text,
 add column if not exists expected_google_subject_proof text;
create or replace function public.go_irl_prepare_bound_beauty_platform_handoff(
 p_profile_id uuid, p_token_hash text, p_expires_at timestamptz,
 p_superadmin_user_key text, p_candidate_user_key text, p_google_provider_user_id text, p_google_subject_proof text)
returns table(status text, transfer_id uuid, profile_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_result record;
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 if p_google_subject_proof is null or p_google_subject_proof !~ '^[0-9a-f]{64}$' or not exists (select 1 from public.user_provider_identities i
   join public.app_users u on u.user_key=i.user_key
   where i.user_key=p_candidate_user_key and i.provider='google'
     and i.provider_user_id=p_google_provider_user_id and i.status='active' and u.status='active') then
   return query select 'candidate_unavailable'::text,null::uuid,p_profile_id,null::timestamptz;
   return;
 end if;
 select * into v_result from public.go_irl_prepare_beauty_platform_handoff(
   p_profile_id,p_token_hash,p_expires_at,p_superadmin_user_key);
 if v_result.status='prepared' then
   update public.beauty_workspace_ownership_transfers t
   set expected_candidate_user_key=p_candidate_user_key,
       expected_google_provider_user_id=p_google_provider_user_id,
       expected_google_subject_proof=p_google_subject_proof
   where t.id=v_result.transfer_id and t.state='pending_candidate';
 end if;
 return query select v_result.status::text,v_result.transfer_id::uuid,
   v_result.profile_id::uuid,v_result.expires_at::timestamptz;
end; $$;
revoke all on function public.go_irl_prepare_bound_beauty_platform_handoff(uuid,text,timestamptz,text,text,text,text) from public,anon,authenticated;
grant execute on function public.go_irl_prepare_bound_beauty_platform_handoff(uuid,text,timestamptz,text,text,text,text) to service_role;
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

  if v_transfer.transfer_kind = 'platform_handoff' then
    return query select 'candidate_mismatch'::text, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, null::text;
    return;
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
    return query select 'same_owner'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
    return;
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

  if v_candidate_role is not null and v_candidate_role not in ('user', 'professional') then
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

create or replace function public.go_irl_claim_beauty_workspace_owner_transfer(
  p_token_hash text,
  p_candidate_user_key text,
  p_google_subject_proof text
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

  if v_transfer.transfer_kind = 'platform_handoff' and (
    v_transfer.expected_candidate_user_key is distinct from p_candidate_user_key
    or v_transfer.expected_google_provider_user_id is null
    or v_transfer.expected_google_subject_proof is distinct from p_google_subject_proof
    or p_google_subject_proof !~ '^[0-9a-f]{64}$'
    or not exists (select 1 from public.user_provider_identities i
      where i.user_key = p_candidate_user_key and i.provider = 'google'
        and i.provider_user_id = v_transfer.expected_google_provider_user_id
        and i.status = 'active')
  ) then
    return query select 'candidate_mismatch'::text, v_transfer.id, v_transfer.profile_id, v_transfer.requested_by_user_key, null::text;
    return;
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
    return query select 'same_owner'::text, v_transfer.id, v_transfer.profile_id, v_profile.owner_user_key, p_candidate_user_key;
    return;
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

  if v_candidate_role is not null and v_candidate_role not in ('user', 'professional') then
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
revoke all on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text,text) from public,anon,authenticated;
grant execute on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text) to service_role;
grant execute on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text,text) to service_role;
commit;
