-- MASTER001 M09: a targeted, verified Telegram Mini App recipient is an
-- independent ownership method. Existing Google and CRM paths stay Google-only.
begin;
alter table public.beauty_workspace_ownership_transfers
 add column admin_selected_candidate_provider text not null default 'google',
 add column admin_selected_telegram_identity_id uuid references public.user_provider_identities(id) on delete restrict,
 add column admin_selected_telegram_id text;
alter table public.beauty_workspace_ownership_transfers
 add constraint master001_selected_provider_check check (
 (admin_selected_candidate_provider='google' and admin_selected_telegram_identity_id is null and admin_selected_telegram_id is null) or
 (admin_selected_candidate_provider='telegram' and transfer_kind='owner_transfer' and admin_requested_by_user_key is not null
 and admin_selected_candidate_user_key is not null and not admin_same_owner_confirmation
 and admin_selected_telegram_identity_id is not null and admin_selected_telegram_id is not null and admin_selected_telegram_id ~ '^[1-9][0-9]{0,15}$'));

-- Existing verified Telegram JWT carries a signed numeric go_irl_telegram_id.
-- Do not infer identity from username, URL, initDataUnsafe or client text.
create function public.master001_telegram_session_identity()
returns text language sql stable security definer set search_path='' as $$
 select case when auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge'
 and auth.jwt()->>'aud'='authenticated' and auth.jwt()->>'role'='authenticated'
 and coalesce(auth.jwt()->>'go_irl_auth_provider','telegram')='telegram'
 and jsonb_typeof(auth.jwt()->'go_irl_telegram_id')='number'
 and auth.jwt()->>'go_irl_telegram_id' ~ '^[1-9][0-9]{0,15}$'
 and exists(select 1 from public.app_users u join public.user_provider_identities i on i.user_key=u.user_key
  where u.id=auth.uid() and u.user_key=public.go_irl_auth_user_key() and u.status='active'
  and i.provider='telegram' and i.status='active' and i.provider_user_id=auth.jwt()->>'go_irl_telegram_id')
 then auth.jwt()->>'go_irl_telegram_id' else null end
$$;
revoke all on function public.master001_telegram_session_identity() from public,anon,authenticated,service_role;

create function public.master001_transfer_telegram_identity_current(p_transfer uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.beauty_workspace_ownership_transfers t
 join public.app_users u on u.user_key=t.admin_selected_candidate_user_key and u.status='active'
 join public.user_provider_identities i on i.id=t.admin_selected_telegram_identity_id and i.user_key=u.user_key
 where t.id=p_transfer and t.admin_selected_candidate_provider='telegram'
 and i.provider='telegram' and i.status='active' and i.provider_user_id=t.admin_selected_telegram_id)
$$;
revoke all on function public.master001_transfer_telegram_identity_current(uuid) from public,anon,authenticated,service_role;

-- Exact @username/numeric Telegram ID (or app user UUID), not vague name match.
-- Identity UUID + immutable provider subject are returned for explicit binding.
create function public.go_irl_admin_search_master001_telegram_candidates(p_query text,p_superadmin_user_key text)
returns table(user_id uuid,label text,username text,provider_label text,role text,eligible boolean,telegram_identity_id uuid,telegram_id text)
language plpgsql stable security definer set search_path='' as $$
declare q text:=lower(btrim(coalesce(p_query,'')));
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 if length(q)<3 or length(q)>180 then return;end if;
 return query select u.id,coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),nullif(u.username,''),'Telegram'),
 coalesce(i.provider_username,''),'Telegram ID '||i.provider_user_id,coalesce(r.role,'user'),
 (coalesce(r.role,'user') in ('user','professional') and not exists(select 1 from public.beauty_professional_profiles b where b.owner_user_key=u.user_key)
 and not exists(select 1 from public.beauty_workspace_ownership_transfers t where t.admin_selected_candidate_user_key=u.user_key and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now())),i.id,i.provider_user_id
 from public.user_provider_identities i join public.app_users u on u.user_key=i.user_key and u.status='active'
 left join public.user_roles r on r.user_key=u.user_key
 where i.provider='telegram' and i.status='active' and i.provider_user_id ~ '^[1-9][0-9]{0,15}$'
 and u.user_key<>p_superadmin_user_key and (i.provider_user_id=q or lower(coalesce(i.provider_username,''))=trim(leading '@' from q) or u.id::text=q or lower(btrim(coalesce(i.provider_display_name,'')))=q)
 order by i.provider_user_id limit 30;
end;$$;
revoke all on function public.go_irl_admin_search_master001_telegram_candidates(text,text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_admin_search_master001_telegram_candidates(text,text) to service_role;

-- JWT actor for existing-feed proof. Google acceptance remains tied to Google
-- requests; Telegram acceptance requires the exact bound active identity.
create function public.master001_handoff_session_actor()
returns text language plpgsql stable security definer set search_path='' as $$
declare a text:=public.go_irl_auth_user_key();
begin
 if public.master001_telegram_session_identity() is not null then return a;end if;
 return public.master001_handoff_google_actor();
end;$$;
revoke all on function public.master001_handoff_session_actor() from public,anon,authenticated,service_role;
create function public.master001_handoff_session_matches(p_transfer uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.beauty_workspace_ownership_transfers t
 where t.id=p_transfer and auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge'
 and (t.admin_selected_candidate_user_key is null or t.admin_selected_candidate_user_key=public.go_irl_auth_user_key())
 and (
 (t.admin_selected_candidate_provider='telegram' and t.admin_selected_telegram_id=public.master001_telegram_session_identity() and public.master001_transfer_telegram_identity_current(t.id))
 or (t.admin_selected_candidate_provider='google' and auth.jwt()->>'go_irl_auth_provider'='google'
 and exists(select 1 from public.app_users u join public.user_provider_identities i on i.user_key=u.user_key and i.status='active' and i.provider='google' where u.id=auth.uid() and u.status='active' and u.user_key=public.go_irl_auth_user_key()))
 ))
$$;
revoke all on function public.master001_handoff_session_matches(uuid) from public,anon,authenticated,service_role;

-- Authenticated Mini App endpoint. Only a selected Telegram recipient with a
-- signed verified session can claim or see its status; no role or owner change
-- until the existing superadmin decision. Never return hashes/tokens.
create function public.master001_telegram_handoff_action(p_request_id uuid,p_action text)
returns table(status text,transfer_id uuid,profile_id uuid)
language plpgsql security definer set search_path='' as $$
declare a text:=public.go_irl_auth_user_key(); t public.beauty_workspace_ownership_transfers%rowtype; p public.beauty_professional_profiles%rowtype; f record; v_role text; v_block text;
begin
 if p_action is null or p_action not in ('claim','status') or p_request_id is null or public.master001_telegram_session_identity() is null then raise exception 'master001_telegram_auth' using errcode='42501';end if;
 select * into t from public.beauty_workspace_ownership_transfers x where x.id=p_request_id for update;
 if not found or t.admin_selected_candidate_provider<>'telegram' or t.admin_selected_candidate_user_key is distinct from a
 or not public.master001_handoff_session_matches(t.id) then return query select 'invalid'::text,null::uuid,null::uuid;return;end if;
 if t.revoked_at is not null or (t.expires_at<=now() and t.state not in ('approved','rejected')) then return query select 'expired_or_revoked'::text,t.id,t.profile_id;return;end if;
 if t.state='approved' then
 if not exists(select 1 from public.beauty_professional_profiles b join public.user_roles r on r.user_key=b.owner_user_key and r.role='professional' where b.id=t.profile_id and b.owner_user_key=a) then return query select 'owner_changed'::text,t.id,t.profile_id;return;end if;
 return query select 'approved'::text,t.id,t.profile_id;return;end if;
 if t.state='rejected' then return query select 'rejected'::text,t.id,t.profile_id;return;end if;
 if t.state='pending_superadmin' and t.candidate_user_key=a then return query select 'pending_superadmin'::text,t.id,t.profile_id;return;end if;
 if p_action='status' then return query select 'pending_candidate'::text,t.id,t.profile_id;return;end if;
 if t.state<>'pending_candidate' then return query select 'invalid'::text,null::uuid,null::uuid;return;end if;
 select * into p from public.beauty_professional_profiles b where b.id=t.profile_id for update;
 if not found or p.owner_user_key is distinct from t.requested_by_user_key or p.admin_archived_at is not null or t.admin_expected_revision is distinct from public.go_irl_master001_handoff_revision(t.profile_id) then return query select 'owner_changed'::text,t.id,t.profile_id;return;end if;
 if exists(select 1 from public.beauty_professional_profiles b where b.owner_user_key=a) then return query select 'profile_conflict'::text,t.id,t.profile_id;return;end if;
 select r.role into v_role from public.user_roles r where r.user_key=a for update;
 if coalesce(v_role,'user') not in ('user','professional') then return query select 'role_conflict'::text,t.id,t.profile_id;return;end if;
 v_block:=public.master001_transfer_block_reason(t.profile_id,t.id);
 if v_block is not null then return query select v_block,t.id,t.profile_id;return;end if;
 if exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=t.profile_id and not public.master001_social_campaign_retired(c.id)) then
 select * into f from public.master001_completed_feed_for_handoff(t.profile_id);
 if not found or not exists(select 1 from public.master001_handoff_feed_retention k where k.transfer_id=t.id and k.candidate_user_key=a and k.campaign_id=f.campaign_id and k.revision=f.revision and k.feed_sha256=f.feed_sha256 and k.caption_sha256=f.caption_sha256 and k.activated_at is null and k.revoked_at is null) then return query select 'feed_retention_required'::text,t.id,t.profile_id;return;end if;
 end if;
 -- Lock and recheck the actual selected Telegram identity before committing claim.
 perform 1 from public.user_provider_identities i where i.id=t.admin_selected_telegram_identity_id and i.user_key=a and i.provider='telegram' and i.status='active' and i.provider_user_id=t.admin_selected_telegram_id for share;
 if not found then return query select 'candidate_unavailable'::text,t.id,t.profile_id;return;end if;
 update public.beauty_workspace_ownership_transfers x set state='pending_superadmin',candidate_user_key=a,candidate_claimed_at=now() where x.id=t.id;
 insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(a,'beauty_workspace_ownership_transfer.candidate_claimed','beauty_workspace_ownership_transfer',t.id::text,jsonb_build_object('profile_id',t.profile_id,'current_owner_user_key',p.owner_user_key,'identity_provider','telegram'));
 return query select 'pending_superadmin'::text,t.id,t.profile_id;
end;$$;
revoke all on function public.master001_telegram_handoff_action(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.master001_telegram_handoff_action(uuid,text) to authenticated;
CREATE OR REPLACE FUNCTION public.go_irl_admin_prepare_master001_telegram_handoff(p_profile_id uuid, p_expected_owner text, p_expected_revision timestamp with time zone, p_candidate_id uuid, p_telegram_identity_id uuid, p_telegram_id text, p_token_hash text, p_superadmin_user_key text)
 RETURNS TABLE(status text, transfer_id uuid, profile_id uuid, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_profile public.beauty_professional_profiles%rowtype;v_candidate public.app_users%rowtype;v_role text;v_block text;v_transfer public.beauty_workspace_ownership_transfers%rowtype;
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  if p_telegram_identity_id is null or p_telegram_id is null or p_telegram_id !~ '^[1-9][0-9]{0,15}$' or p_profile_id is null or p_candidate_id is null or p_expected_owner is null or p_expected_revision is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return query select 'invalid_request'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text,0));
  select p.* into v_profile from public.beauty_professional_profiles p where p.id=p_profile_id for update;
  if not found then return query select 'not_found'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.owner_user_key is distinct from p_expected_owner or public.go_irl_master001_handoff_revision(p_profile_id) is distinct from p_expected_revision then return query select 'conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.admin_archived_at is not null then return query select 'archived'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  select u.* into v_candidate from public.app_users u where u.id=p_candidate_id and u.status='active' for update;
  if not found or v_candidate.user_key=p_superadmin_user_key or not exists(select 1 from public.user_provider_identities i where i.user_key=v_candidate.user_key and i.id=p_telegram_identity_id and i.provider_user_id=p_telegram_id and i.status='active' and i.provider='telegram') then return query select 'candidate_unavailable'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_candidate.user_key=v_profile.owner_user_key then return query select 'same_owner'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  perform 1 from public.user_provider_identities i where i.id=p_telegram_identity_id and i.user_key=v_candidate.user_key and i.provider='telegram' and i.status='active' and i.provider_user_id=p_telegram_id for share;
  if not found then return query select 'candidate_unavailable'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  v_block:=public.master001_transfer_block_reason(p_profile_id,null);
  if v_block is not null then return query select v_block,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if exists(select 1 from public.beauty_workspace_ownership_transfers q where q.admin_selected_candidate_user_key=v_candidate.user_key and q.profile_id<>p_profile_id and q.state in ('pending_candidate','pending_superadmin') and q.revoked_at is null and q.expires_at>now()) then return query select 'candidate_pending'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if exists(select 1 from public.beauty_professional_profiles p where p.owner_user_key=v_candidate.user_key) then return query select 'profile_conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  select r.role into v_role from public.user_roles r where r.user_key=v_candidate.user_key;
  if coalesce(v_role,'user') not in ('user','professional') then return query select 'role_conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  update public.beauty_workspace_ownership_transfers t set revoked_at=now() where t.profile_id=p_profile_id and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at<=now();
  insert into public.beauty_workspace_ownership_transfers(profile_id,requested_by_user_key,token_hash,expires_at,transfer_kind,admin_selected_candidate_user_key,admin_requested_by_user_key,admin_expected_revision,admin_selected_candidate_provider,admin_selected_telegram_identity_id,admin_selected_telegram_id)
  values(p_profile_id,p_expected_owner,p_token_hash,now()+interval '2 days','owner_transfer',v_candidate.user_key,p_superadmin_user_key,p_expected_revision,'telegram',p_telegram_identity_id,p_telegram_id) returning * into v_transfer;
  insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(p_superadmin_user_key,'master001.handoff_prepared','beauty_workspace_ownership_transfer',v_transfer.id::text,jsonb_build_object('profile_id',p_profile_id,'previous_owner_user_key',p_expected_owner,'candidate_user_key',v_candidate.user_key,'identity_provider','telegram','expires_at',v_transfer.expires_at));
  return query select 'prepared'::text,v_transfer.id,p_profile_id,v_transfer.expires_at;
end;$function$;
revoke all on function public.go_irl_admin_prepare_master001_telegram_handoff(uuid,text,timestamptz,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_admin_prepare_master001_telegram_handoff(uuid,text,timestamptz,uuid,uuid,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.go_irl_claim_beauty_workspace_owner_transfer(p_token_hash text, p_candidate_user_key text)
 RETURNS TABLE(status text, transfer_id uuid, profile_id uuid, current_owner_user_key text, candidate_user_key text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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

  if not found or v_transfer.admin_selected_candidate_provider<>'google' then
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
$function$;

CREATE OR REPLACE FUNCTION public.go_irl_get_beauty_workspace_owner_transfer_status(p_token_hash text, p_candidate_user_key text)
 RETURNS TABLE(status text, transfer_id uuid, profile_id uuid, candidate_user_key text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_transfer public.beauty_workspace_ownership_transfers%rowtype;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_candidate_user_key is null then
    return query select 'invalid'::text, null::uuid, null::uuid, null::text;
    return;
  end if;

  select transfer.* into v_transfer
  from public.beauty_workspace_ownership_transfers transfer
  where transfer.token_hash = p_token_hash;

  if not found or v_transfer.admin_selected_candidate_provider<>'google' or v_transfer.candidate_user_key is distinct from p_candidate_user_key then
    return query select 'invalid'::text, null::uuid, null::uuid, null::text;
    return;
  end if;

  if v_transfer.revoked_at is not null or (v_transfer.expires_at <= now() and v_transfer.state not in ('approved', 'rejected')) then
    return query select 'expired_or_revoked'::text, v_transfer.id, v_transfer.profile_id, v_transfer.candidate_user_key;
    return;
  end if;

  return query select v_transfer.state, v_transfer.id, v_transfer.profile_id, v_transfer.candidate_user_key;
end;
$function$;

CREATE OR REPLACE FUNCTION public.master001_targeted_owner_transfer_action(p_request_id uuid, p_candidate_user_key text, p_action text)
 RETURNS TABLE(status text, transfer_id uuid, profile_id uuid, current_owner_user_key text, candidate_user_key text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.beauty_workspace_ownership_transfers%rowtype;
begin
 if p_action is null or p_action not in ('claim','status') or p_candidate_user_key is null then return query select 'invalid'::text,null::uuid,null::uuid,null::text,null::text;return;end if;
 select q.* into t from public.beauty_workspace_ownership_transfers q where q.id=p_request_id for update;
 if not found or t.admin_selected_candidate_provider<>'google' or t.transfer_kind<>'owner_transfer' or t.admin_requested_by_user_key is null or t.admin_selected_candidate_user_key is distinct from p_candidate_user_key
 or not exists(select 1 from public.app_users u join public.user_provider_identities i on i.user_key=u.user_key and i.provider='google' and i.status='active' where u.user_key=p_candidate_user_key and u.status='active')
 then return query select 'invalid'::text,null::uuid,null::uuid,null::text,null::text;return;end if;
 if p_action='claim' then
 return query select r.status,r.transfer_id,r.profile_id,r.current_owner_user_key,r.candidate_user_key from public.go_irl_claim_beauty_workspace_owner_transfer(t.token_hash,p_candidate_user_key) r;
 else
 return query select r.status,r.transfer_id,r.profile_id,null::text,r.candidate_user_key from public.go_irl_get_beauty_workspace_owner_transfer_status(t.token_hash,p_candidate_user_key) r;
 end if;
end;$function$;

CREATE OR REPLACE FUNCTION public.go_irl_master001_guard_targeted_handoff()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_transfer public.beauty_workspace_ownership_transfers%rowtype;v_block text; v_feed record;
begin
  -- For a targeted current-owner acknowledgement, UPDATE OF owner_user_key fires
  -- even though its value is unchanged. Check the same revision, privacy and
  -- claimant gates; don't change the traditional transfer branch.
  select t.* into v_transfer from public.beauty_workspace_ownership_transfers t where t.profile_id=old.id and t.admin_selected_candidate_user_key is not null and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now();
  if not found then
    if new.owner_user_key is distinct from old.owner_user_key and exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=old.id) then
      raise exception 'master001_handoff_privacy_conflict' using errcode='42501';
    end if;
    return new;
  end if;
  if new.owner_user_key is not distinct from old.owner_user_key and not v_transfer.admin_same_owner_confirmation then return new;end if;
  if v_transfer.admin_same_owner_confirmation and (new.owner_user_key is distinct from old.owner_user_key or old.management_state <> 'platform_managed' or new.management_state <> 'master_managed' or old.admin_disabled_at is not null or old.admin_archived_at is not null) then raise exception 'master001_handoff_conflict' using errcode='40001';end if;
  if v_transfer.state<>'pending_superadmin' or v_transfer.candidate_user_key is distinct from new.owner_user_key or v_transfer.requested_by_user_key is distinct from old.owner_user_key or v_transfer.admin_expected_revision is distinct from public.go_irl_master001_handoff_revision(old.id) then raise exception 'master001_handoff_conflict' using errcode='40001';end if;
  perform pg_advisory_xact_lock(hashtextextended(old.id::text,0));
  perform set_config('lock_timeout','3s',true);
  lock table public.beauty_bookings,public.masters002_booking_dispatches,public.beauty_booking_waitlist_entries,public.beauty_google_calendar_connections,public.beauty_google_calendar_events,public.beauty_time_blocks,public.beauty_visit_feedback,public.int009_social_016_master_launch_intents,public.int009_social_008_master_campaigns,public.int009_social_019_feed_consent_requests,public.int009_meta_social_relay,public.int009_social022_jobs in share row exclusive mode;
  v_block:=case when new.owner_user_key is distinct from old.owner_user_key then public.master001_transfer_block_reason(old.id,v_transfer.id) else public.go_irl_master001_handoff_block_reason(old.id,v_transfer.id) end;
  if v_block is not null then raise exception 'master001_handoff_privacy_conflict' using errcode='42501';end if;
  if v_transfer.admin_selected_candidate_provider='telegram' then
    perform 1 from public.user_provider_identities i where i.id=v_transfer.admin_selected_telegram_identity_id and i.user_key=new.owner_user_key and i.provider='telegram' and i.status='active' and i.provider_user_id=v_transfer.admin_selected_telegram_id for share;
    if not found or not public.master001_transfer_telegram_identity_current(v_transfer.id) then raise exception 'master001_handoff_candidate_unavailable' using errcode='42501';end if;
  elsif not exists(select 1 from public.user_provider_identities i where i.user_key=new.owner_user_key and i.status='active' and i.provider='google') then raise exception 'master001_handoff_candidate_unavailable' using errcode='42501';end if;
  if new.owner_user_key is distinct from old.owner_user_key and exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=old.id and not public.master001_social_campaign_retired(c.id)) then
    select * into v_feed from public.master001_completed_feed_for_handoff(old.id);
    if not found or not exists(select 1 from public.master001_handoff_feed_retention k where k.transfer_id=v_transfer.id and k.profile_id=old.id and k.candidate_user_key=new.owner_user_key and k.campaign_id=v_feed.campaign_id and k.revision=v_feed.revision and k.feed_sha256=v_feed.feed_sha256 and k.caption_sha256=v_feed.caption_sha256 and k.activated_at is null and k.revoked_at is null) then
      raise exception 'master001_handoff_feed_consent_required' using errcode='42501';
    end if;
  end if;
  return new;
end;$function$;

CREATE OR REPLACE FUNCTION public.master001_get_handoff_feed_offer(p_request_id uuid, p_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a text:=public.master001_handoff_session_actor(); t public.beauty_workspace_ownership_transfers%rowtype; f record;
begin
 if (p_request_id is null)=(p_token_hash is null) then raise exception 'master001_feed_invalid';end if;
 select * into t from public.beauty_workspace_ownership_transfers x where (x.id=p_request_id or x.token_hash=p_token_hash);
 if not found or not public.master001_handoff_session_matches(t.id) or (t.admin_selected_candidate_user_key is not null and t.admin_selected_candidate_user_key<>a)
 or (p_request_id is not null and t.admin_selected_candidate_user_key is null) then raise exception 'master001_feed_invalid' using errcode='42501';end if;
 if t.state in ('approved','rejected') then return jsonb_build_object('required',false);end if;
 if t.revoked_at is not null or t.expires_at<=now() then raise exception 'master001_feed_expired';end if;
 if t.admin_same_owner_confirmation then return jsonb_build_object('required',false);end if;
 if not exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=t.profile_id and not public.master001_social_campaign_retired(c.id)) then return jsonb_build_object('required',false);end if;
 if t.admin_selected_candidate_user_key is distinct from a or t.admin_requested_by_user_key is null or public.master001_transfer_block_reason(t.profile_id,t.id) is not null then raise exception 'master001_feed_conflict' using errcode='42501';end if;
 select * into f from public.master001_completed_feed_for_handoff(t.profile_id);
 if not found then raise exception 'master001_feed_conflict';end if;
 return jsonb_build_object('required',true,'transferId',t.id,'campaignId',f.campaign_id,'feedSha256',f.feed_sha256,'captionSha256',f.caption_sha256,'caption',f.caption,
 'accepted',exists(select 1 from public.master001_handoff_feed_retention k where k.transfer_id=t.id and k.campaign_id=f.campaign_id and k.revision=f.revision and k.feed_sha256=f.feed_sha256 and k.caption_sha256=f.caption_sha256 and k.candidate_user_key=a and k.revoked_at is null));
end;$function$;

CREATE OR REPLACE FUNCTION public.master001_accept_handoff_feed(p_transfer_id uuid, p_campaign_id uuid, p_feed_hash text, p_caption_hash text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a text:=public.master001_handoff_session_actor();t public.beauty_workspace_ownership_transfers%rowtype;f record; inserted boolean;
begin
 select * into t from public.beauty_workspace_ownership_transfers x where x.id=p_transfer_id for update;
 if not found or not public.master001_handoff_session_matches(t.id) or t.admin_selected_candidate_user_key is distinct from a or t.admin_requested_by_user_key is null or t.admin_same_owner_confirmation
 or t.state not in ('pending_candidate','pending_superadmin') or t.revoked_at is not null or t.expires_at<=now()
 or public.master001_transfer_block_reason(t.profile_id,t.id) is not null
 or t.admin_expected_revision is distinct from public.go_irl_master001_handoff_revision(t.profile_id)
 then raise exception 'master001_feed_conflict' using errcode='42501';end if;
 select * into f from public.master001_completed_feed_for_handoff(t.profile_id);
 if not found or f.campaign_id is distinct from p_campaign_id or f.feed_sha256 is distinct from p_feed_hash or f.caption_sha256 is distinct from p_caption_hash then raise exception 'master001_feed_mismatch';end if;
 insert into public.master001_handoff_feed_retention(transfer_id,profile_id,campaign_id,candidate_user_key,revision,feed_sha256,caption_sha256)
 values(t.id,t.profile_id,f.campaign_id,a,f.revision,f.feed_sha256,f.caption_sha256)
 on conflict(transfer_id) do nothing;
 inserted:=found;
 if not exists(select 1 from public.master001_handoff_feed_retention k where k.transfer_id=t.id and k.campaign_id=f.campaign_id and k.revision=f.revision and k.feed_sha256=f.feed_sha256 and k.caption_sha256=f.caption_sha256 and k.candidate_user_key=a and k.revoked_at is null) then raise exception 'master001_feed_mismatch';end if;
 if inserted then
 insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(a,'master001.existing_feed_retention.consented','beauty_workspace_ownership_transfer',t.id::text,jsonb_build_object('campaign_id',f.campaign_id,'feed_sha256',f.feed_sha256,'caption_sha256',f.caption_sha256));
 end if;
 return true;
end;$function$;

CREATE OR REPLACE FUNCTION public.master001_handoff_feed_asset_allowed(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge'
 and exists(select 1 from public.app_users u where u.id=auth.uid() and u.user_key=public.go_irl_auth_user_key() and u.status='active') and (
 exists(select 1 from public.beauty_workspace_ownership_transfers t cross join lateral public.master001_completed_feed_for_handoff(t.profile_id) f
 where t.admin_selected_candidate_user_key=public.go_irl_auth_user_key() and public.master001_handoff_session_matches(t.id)
 and t.admin_requested_by_user_key is not null and not t.admin_same_owner_confirmation and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now()
 and p_path='social-consent/'||f.campaign_id::text||'/'||f.feed_sha256||'.jpg')
 or exists(select 1 from public.master001_handoff_feed_retention k join public.beauty_professional_profiles p on p.id=k.profile_id and p.owner_user_key=k.candidate_user_key
 where k.candidate_user_key=public.go_irl_auth_user_key() and k.activated_at is not null and p_path='social-consent/'||k.campaign_id::text||'/'||k.feed_sha256||'.jpg'))
$function$;

CREATE OR REPLACE FUNCTION public.master001_queue_transfer_notice(p_request_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.beauty_workspace_ownership_transfers%rowtype; step text; recipient text; destination text; title jsonb; k text; ready boolean;
begin
 select q.* into t from public.beauty_workspace_ownership_transfers q where q.id=p_request_id for update;
 if not found or t.transfer_kind<>'owner_transfer' or t.admin_requested_by_user_key is null or t.admin_selected_candidate_user_key is null then return false;end if;
 recipient:=t.admin_selected_candidate_user_key;
 destination:='/beauty/workspace';
 if t.revoked_at is not null and t.state in ('pending_candidate','pending_superadmin') then
 step:='revoked';title:=jsonb_build_object('ru','GO IRL: запрос подтверждения кабинета отозван.','uk','GO IRL: запит підтвердження кабінету відкликано.','cs','GO IRL: žádost o potvrzení kabinetu byla odvolána.','en','GO IRL: workspace confirmation request withdrawn.','pl','GO IRL: wycofano prośbę o potwierdzenie gabinetu.','sk','GO IRL: žiadosť o potvrdenie kabinetu bola odvolaná.');
 elsif t.state='pending_candidate' then
 step:='request';destination:='/beauty/claim?owner_request='||t.id::text;
 title:=jsonb_build_object('ru','🔐 GO IRL: подтвердите кабинет мастера. Откройте ссылку и войдите в привязанный Google-аккаунт.','uk','🔐 GO IRL: підтвердьте кабінет майстра. Відкрийте посилання та увійдіть у прив’язаний Google-акаунт.','cs','🔐 GO IRL: potvrďte kabinet. Otevřete odkaz a přihlaste se propojeným účtem Google.','en','🔐 GO IRL: confirm your workspace. Open the link and sign in with the linked Google account.','pl','🔐 GO IRL: potwierdź gabinet. Otwórz link i zaloguj się powiązanym kontem Google.','sk','🔐 GO IRL: potvrďte kabinet. Otvorte odkaz a prihláste sa prepojeným účtom Google.');
 if t.admin_selected_candidate_provider='telegram' then
 destination:=destination||'&via=telegram';
 title:=jsonb_build_object('ru','🔐 GO IRL: примите кабинет мастера через Telegram. Откройте мини-приложение с вашего аккаунта.','uk','🔐 GO IRL: прийміть кабінет майстра через Telegram. Відкрийте мінізастосунок зі свого акаунта.','cs','🔐 GO IRL: převezměte kabinet v Telegramu. Otevřete miniaplikaci ze svého účtu.','en','🔐 GO IRL: accept your workspace through Telegram. Open the Mini App from your account.','pl','🔐 GO IRL: przyjmij gabinet przez Telegram. Otwórz miniaplikację ze swojego konta.','sk','🔐 GO IRL: prevezmite kabinet cez Telegram. Otvorte miniaplikáciu zo svojho účtu.');
 end if;
 elsif t.state='pending_superadmin' then
 -- Legacy direct notifier owns this transitional step until the new lane is enabled.
 if not public.master001_notifications_enabled() then return false;end if;
 step:='claimed';recipient:=t.admin_requested_by_user_key;destination:='/admin?beauty_transfer='||t.id::text;
 title:=jsonb_build_object('ru','✅ GO IRL: мастер подтвердил аккаунт. Проверьте и одобрите кабинет в Admin.','uk','✅ GO IRL: майстер підтвердив акаунт. Перевірте і схваліть кабінет в Admin.','cs','✅ GO IRL: mistr potvrdil účet. Zkontrolujte a schvalte kabinet v Admin.','en','✅ GO IRL: master confirmed their account. Review and approve the workspace in Admin.','pl','✅ GO IRL: mistrz potwierdził konto. Sprawdź i zatwierdź gabinet w Admin.','sk','✅ GO IRL: majster potvrdil účet. Skontrolujte a schváľte kabinet v Admin.');
 elsif t.state='approved' then
 step:='approved';title:=jsonb_build_object('ru','✅ GO IRL: кабинет подтверждён. Согласие на рекламу оформляется отдельно.','uk','✅ GO IRL: кабінет підтверджено. Згода на рекламу оформлюється окремо.','cs','✅ GO IRL: kabinet potvrzen. Souhlas s propagací se uděluje zvlášť.','en','✅ GO IRL: workspace confirmed. Promotion consent is separate.','pl','✅ GO IRL: gabinet potwierdzony. Zgoda na promocję jest oddzielna.','sk','✅ GO IRL: kabinet potvrdený. Súhlas s propagáciou sa udeľuje samostatne.');
 elsif t.state='rejected' then
 step:='rejected';title:=jsonb_build_object('ru','GO IRL: подтверждение кабинета отклонено.','uk','GO IRL: підтвердження кабінету відхилено.','cs','GO IRL: potvrzení kabinetu zamítnuto.','en','GO IRL: workspace confirmation declined.','pl','GO IRL: potwierdzenie gabinetu odrzucono.','sk','GO IRL: potvrdenie kabinetu zamietnuté.');
 else return false;end if;
 if step='claimed' and public.int009_social023_enabled() then
  select coalesce(jsonb_object_agg(v.key,v.value||coalesce(case when p.publication_state='published' and length(btrim(p.display_name))>0 then ' ['||left(p.display_name,60)||']' end,'')||chr(10)||
 case v.key when 'ru' then 'Кабинеты на проверку: ' when 'uk' then 'Кабінети на перевірку: ' when 'cs' then 'Kabinety ke kontrole: ' when 'pl' then 'Gabinety do sprawdzenia: ' when 'sk' then 'Kabinety na kontrolu: ' else 'Workspaces to review: ' end||
 (select count(*)::text from public.beauty_workspace_ownership_transfers q where q.admin_requested_by_user_key=recipient and q.state='pending_superadmin' and q.revoked_at is null and q.expires_at>now())||
 case v.key when 'ru' then ' · Посты в очереди: ' when 'uk' then ' · Дописи в черзі: ' when 'cs' then ' · Příspěvky ve frontě: ' when 'pl' then ' · Posty w kolejce: ' when 'sk' then ' · Príspevky vo fronte: ' else ' · Posts queued: ' end||
 (select count(*)::text from public.int009_social022_jobs q where q.state in ('ready_review','dispatching','review_pending'))),title) into title from jsonb_each_text(title) v left join public.beauty_professional_profiles p on p.id=t.profile_id;
 end if;
 k:='master001-owner:'||t.id||':'||step;
 if not public.master001_notice_current(k,recipient) then return false;end if;
 ready:=public.int009_social021_telegram_ready(recipient) and exists(select 1 from public.app_users u where u.user_key=recipient and u.status='active')
 and (t.admin_selected_candidate_provider<>'telegram' or recipient<>t.admin_selected_candidate_user_key or
    (public.master001_transfer_telegram_identity_current(t.id) and exists(select 1 from public.communication_preferences cp join public.communication_routes cr on cr.id=cp.primary_route_id and cr.user_key=cp.user_key where cp.user_key=recipient and cp.state='configured' and cr.channel='telegram' and cr.provider_identity_id=t.admin_selected_telegram_identity_id)));
 insert into public.event_notifications(user_key,activity_id,kind,payload,provider,delivery_key,status,routing_outcome,last_error_code,resolved_at)
 values(recipient,null,'services.master001_owner_confirmation',jsonb_build_object('ownerRequestId',t.id,'openPath',destination,'title',title,'master001DecisionEnabled',step='claimed' and public.int009_social023_enabled()),'telegram',k,
 case when ready then 'scheduled' else 'cancelled' end,case when ready then null else 'needs_attention' end,case when ready then null else 'master001_telegram_route_unavailable' end,case when ready then null else now() end)
 on conflict(delivery_key) do nothing;
 return true;
end;$function$;

CREATE OR REPLACE FUNCTION public.master001_notice_current(p_key text, p_recipient text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select exists(select 1 from public.beauty_workspace_ownership_transfers t
 where t.id=case when split_part(p_key,':',2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then split_part(p_key,':',2)::uuid end and t.transfer_kind='owner_transfer' and t.admin_requested_by_user_key is not null and t.admin_selected_candidate_user_key is not null
 and (t.admin_selected_candidate_provider<>'telegram' or p_recipient<>t.admin_selected_candidate_user_key
 or not exists(select 1 from public.event_notifications n where n.delivery_key=p_key and n.status in ('scheduled','sending','failed'))
 or (public.master001_transfer_telegram_identity_current(t.id) and exists(select 1 from public.communication_preferences cp join public.communication_routes cr on cr.id=cp.primary_route_id and cr.user_key=cp.user_key where cp.user_key=p_recipient and cp.state='configured' and cr.channel='telegram' and cr.provider_identity_id=t.admin_selected_telegram_identity_id)))
 and (
 (p_key='master001-owner:'||t.id||':request' and p_recipient=t.admin_selected_candidate_user_key and t.state='pending_candidate' and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':request-unavailable' and p_recipient=t.admin_requested_by_user_key and t.state='pending_candidate' and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':claimed' and p_recipient=t.admin_requested_by_user_key and t.state='pending_superadmin' and t.candidate_user_key=t.admin_selected_candidate_user_key and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':approved' and p_recipient=t.admin_selected_candidate_user_key and t.state='approved' and t.revoked_at is null and t.candidate_user_key=t.admin_selected_candidate_user_key)
 or (p_key='master001-owner:'||t.id||':rejected' and p_recipient=t.admin_selected_candidate_user_key and t.state='rejected')
 or (p_key='master001-owner:'||t.id||':revoked' and p_recipient=t.admin_selected_candidate_user_key and t.revoked_at is not null and t.state in ('pending_candidate','pending_superadmin'))
 ))
$function$;
notify pgrst,'reload schema';
commit;
