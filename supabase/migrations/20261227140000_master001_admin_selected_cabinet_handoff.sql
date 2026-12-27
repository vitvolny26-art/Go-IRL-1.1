-- MASTER001: superadmin prepares a targeted transfer, verified recipient claims, superadmin approves.
-- Existing owner-transfer state machine is retained.
-- Preserve profile ID, content, public slug, service IDs and schedule. Never transfer private records or credentials.
create or replace function public.go_irl_master001_handoff_block_reason(p_profile_id uuid,p_exclude_transfer_id uuid default null)
returns text language sql stable security definer set search_path=pg_catalog,public as $$
 select case
  when exists(select 1 from public.beauty_workspace_ownership_transfers t where t.profile_id=p_profile_id and t.id is distinct from p_exclude_transfer_id and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now()) then 'transfer_active'
  when exists(select 1 from public.masters002_booking_dispatches b where b.master_id=p_profile_id::text)
    or exists(select 1 from public.beauty_bookings b where b.profile_id=p_profile_id)
    or exists(select 1 from public.beauty_booking_waitlist_entries b where b.profile_id=p_profile_id)
    or exists(select 1 from public.beauty_google_calendar_connections c where c.profile_id=p_profile_id)
    or exists(select 1 from public.beauty_google_calendar_events c where c.profile_id=p_profile_id)
    or exists(select 1 from public.beauty_time_blocks c where c.profile_id=p_profile_id)
    or exists(select 1 from public.beauty_visit_feedback c where c.profile_id=p_profile_id)
    or exists(select 1 from public.int009_social_016_master_launch_intents c where c.profile_id=p_profile_id)
    or exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=p_profile_id) then 'private_activity_exists'
  else null end;
$$;
revoke all on function public.go_irl_master001_handoff_block_reason(uuid,uuid) from public,anon,authenticated;
grant execute on function public.go_irl_master001_handoff_block_reason(uuid,uuid) to service_role;

create or replace function public.go_irl_master001_handoff_revision(p_profile_id uuid)
returns timestamptz language sql stable security definer set search_path=pg_catalog,public as $$
 select greatest(public.go_irl_beauty_workspace_revision(p_profile_id),(select max(c.updated_at) from public.beauty_share_cards c where c.profile_id=p_profile_id))
$$;
revoke all on function public.go_irl_master001_handoff_revision(uuid) from public,anon,authenticated;
grant execute on function public.go_irl_master001_handoff_revision(uuid) to service_role;

alter table public.beauty_workspace_ownership_transfers
  add column if not exists admin_selected_candidate_user_key text references public.app_users(user_key) on delete restrict,
  add column if not exists admin_requested_by_user_key text references public.app_users(user_key) on delete restrict,
  add column if not exists admin_expected_revision timestamptz;
alter table public.beauty_workspace_ownership_transfers add constraint master001_targeted_transfer_binding_check check (
 (admin_selected_candidate_user_key is null and admin_requested_by_user_key is null and admin_expected_revision is null)
 or (transfer_kind='owner_transfer' and admin_selected_candidate_user_key is not null and admin_requested_by_user_key is not null and admin_expected_revision is not null
 and admin_selected_candidate_user_key<>requested_by_user_key and (candidate_user_key is null or candidate_user_key=admin_selected_candidate_user_key)));

alter table public.beauty_professional_profiles add column if not exists admin_disabled_at timestamptz,
 add column if not exists admin_disabled_reason text,
 add column if not exists admin_previous_publication_state text,
 add column if not exists admin_archived_at timestamptz;
alter table public.beauty_professional_profiles add constraint master001_admin_lifecycle_check check (
 (admin_disabled_at is null and admin_disabled_reason is null and admin_previous_publication_state is null and admin_archived_at is null)
 or (admin_disabled_at is not null and admin_disabled_reason is not null and admin_previous_publication_state is not null and admin_previous_publication_state in ('draft','published','hidden') and publication_state='hidden'));

create or replace function public.go_irl_admin_list_master001_handoff_cabinets(p_superadmin_user_key text,p_query text default '')
returns table(profile_id uuid,slug text,display_name text,publication_state text,management_state text,owner_user_key text,owner_label text,revision timestamptz,block_reason text,profession text,created_at timestamptz,owner_identifiers jsonb,pending_transfer_id uuid,pending_transfer_state text,admin_disabled_at timestamptz,admin_archived_at timestamptz,admin_disabled_reason text)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_query text:=lower(btrim(coalesce(p_query,'')));
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  if char_length(v_query)>180 then return;end if;
  return query select p.id,p.slug,p.display_name,p.publication_state,p.management_state,p.owner_user_key,
    coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),nullif(u.username,''),p.owner_user_key),
    public.go_irl_master001_handoff_revision(p.id),public.go_irl_master001_handoff_block_reason(p.id),
    coalesce((select s.specialization from public.beauty_professional_services s where s.profile_id=p.id and s.active and not s.archived order by s.sort_order,s.id limit 1),'unknown'),
    p.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('provider',i.provider,'username',i.provider_username,'email_hint',case when i.provider_email like '%@%' then left(i.provider_email,1)||'***@'||split_part(i.provider_email,'@',2) end) order by i.provider) from public.user_provider_identities i where i.user_key=p.owner_user_key and i.status='active'),'[]'::jsonb),
    t.id,t.state,p.admin_disabled_at,p.admin_archived_at,p.admin_disabled_reason
  from public.beauty_professional_profiles p join public.app_users u on u.user_key=p.owner_user_key
  left join lateral (select tr.id,tr.state from public.beauty_workspace_ownership_transfers tr where tr.profile_id=p.id and tr.state in ('pending_candidate','pending_superadmin') and tr.revoked_at is null and tr.expires_at>now() limit 1) t on true
  where v_query='' or position(v_query in lower(concat_ws(' ',p.display_name,p.slug,p.id::text,u.first_name,u.last_name,u.username,p.owner_user_key)))>0
    or exists(select 1 from public.user_provider_identities i where i.user_key=p.owner_user_key and i.status='active' and (lower(coalesce(i.provider_email,''))=v_query or position(trim(leading '@' from v_query) in lower(coalesce(i.provider_username,'')))>0))
  order by case when p.publication_state='draft' then 0 else 1 end,lower(p.display_name),p.id;
end;$$;
revoke all on function public.go_irl_admin_list_master001_handoff_cabinets(text,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_list_master001_handoff_cabinets(text,text) to service_role;

-- Search only active, already registered accounts; never return unmasked email or provider credentials.
create or replace function public.go_irl_admin_search_master001_handoff_candidates(p_query text,p_superadmin_user_key text)
returns table(user_id uuid, label text, username text, provider_label text, role text, eligible boolean)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_query text := lower(btrim(coalesce(p_query,'')));
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  if char_length(v_query)<2 or char_length(v_query)>180 then return; end if;
  return query
  select u.id,coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),nullif(u.username,''),'Пользователь'),coalesce(u.username,''),
      case when i.provider='google' and i.provider_email like '%@%' then 'Google · '||left(i.provider_email,1)||'***@'||split_part(i.provider_email,'@',2) else i.provider end,
      coalesce(r.role,'user'), (coalesce(r.role,'user') in ('user','professional') and exists(select 1 from public.user_provider_identities g where g.user_key=u.user_key and g.status='active' and g.provider='google') and not exists(select 1 from public.beauty_professional_profiles b where b.owner_user_key=u.user_key) and not exists(select 1 from public.beauty_workspace_ownership_transfers t where t.admin_selected_candidate_user_key=u.user_key and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now()))
  from public.app_users u
  join lateral (select i2.provider,i2.provider_email from public.user_provider_identities i2 where i2.user_key=u.user_key and i2.status='active' and i2.provider in ('google','telegram') order by case when lower(coalesce(i2.provider_email,''))=v_query then 0 when i2.provider='google' then 1 else 2 end limit 1) i on true
  left join public.user_roles r on r.user_key=u.user_key
  where u.status='active' and u.user_key<>p_superadmin_user_key and (
    u.id::text=v_query or lower(u.user_key)=v_query or position(v_query in lower(concat_ws(' ',u.first_name,u.last_name,u.username)))>0
    or exists(select 1 from public.user_provider_identities x where x.user_key=u.user_key and x.status='active' and x.provider in ('google','telegram') and (lower(coalesce(x.provider_email,''))=v_query or lower(coalesce(x.provider_username,''))=trim(leading '@' from v_query))))
  order by case when u.id::text=v_query then 0 else 1 end,lower(coalesce(u.first_name,'')),u.id limit 30;
end;$$;
revoke all on function public.go_irl_admin_search_master001_handoff_candidates(text,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_search_master001_handoff_candidates(text,text) to service_role;

create or replace function public.go_irl_admin_prepare_master001_handoff(p_profile_id uuid,p_expected_owner text,p_expected_revision timestamptz,p_candidate_id uuid,p_token_hash text,p_superadmin_user_key text)
returns table(status text,transfer_id uuid,profile_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_profile public.beauty_professional_profiles%rowtype;v_candidate public.app_users%rowtype;v_role text;v_block text;v_transfer public.beauty_workspace_ownership_transfers%rowtype;
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  if p_profile_id is null or p_candidate_id is null or p_expected_owner is null or p_expected_revision is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then return query select 'invalid_request'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text,0));
  select p.* into v_profile from public.beauty_professional_profiles p where p.id=p_profile_id for update;
  if not found then return query select 'not_found'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.owner_user_key is distinct from p_expected_owner or public.go_irl_master001_handoff_revision(p_profile_id) is distinct from p_expected_revision then return query select 'conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_profile.admin_archived_at is not null then return query select 'archived'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  select u.* into v_candidate from public.app_users u where u.id=p_candidate_id and u.status='active' for update;
  if not found or v_candidate.user_key=p_superadmin_user_key or not exists(select 1 from public.user_provider_identities i where i.user_key=v_candidate.user_key and i.status='active' and i.provider='google') then return query select 'candidate_unavailable'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if v_candidate.user_key=v_profile.owner_user_key then return query select 'same_owner'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  v_block:=public.go_irl_master001_handoff_block_reason(p_profile_id,null);
  if v_block is not null then return query select v_block,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if exists(select 1 from public.beauty_workspace_ownership_transfers q where q.admin_selected_candidate_user_key=v_candidate.user_key and q.profile_id<>p_profile_id and q.state in ('pending_candidate','pending_superadmin') and q.revoked_at is null and q.expires_at>now()) then return query select 'candidate_pending'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  if exists(select 1 from public.beauty_professional_profiles p where p.owner_user_key=v_candidate.user_key) then return query select 'profile_conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  select r.role into v_role from public.user_roles r where r.user_key=v_candidate.user_key;
  if coalesce(v_role,'user') not in ('user','professional') then return query select 'role_conflict'::text,null::uuid,p_profile_id,null::timestamptz;return;end if;
  update public.beauty_workspace_ownership_transfers t set revoked_at=now() where t.profile_id=p_profile_id and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at<=now();
  insert into public.beauty_workspace_ownership_transfers(profile_id,requested_by_user_key,token_hash,expires_at,transfer_kind,admin_selected_candidate_user_key,admin_requested_by_user_key,admin_expected_revision)
  values(p_profile_id,p_expected_owner,p_token_hash,now()+interval '2 days','owner_transfer',v_candidate.user_key,p_superadmin_user_key,p_expected_revision) returning * into v_transfer;
  insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(p_superadmin_user_key,'master001.handoff_prepared','beauty_workspace_ownership_transfer',v_transfer.id::text,jsonb_build_object('profile_id',p_profile_id,'previous_owner_user_key',p_expected_owner,'candidate_user_key',v_candidate.user_key,'expires_at',v_transfer.expires_at));
  return query select 'prepared'::text,v_transfer.id,p_profile_id,v_transfer.expires_at;
end;$$;
revoke all on function public.go_irl_admin_prepare_master001_handoff(uuid,text,timestamptz,uuid,text,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_prepare_master001_handoff(uuid,text,timestamptz,uuid,text,text) to service_role;

-- Reuse the existing claim RPC and the existing final superadmin decision. The binding constraint rejects spoofed updates.
-- In-flight OAuth callbacks must not attach the previous owner's calendar after handoff.
create or replace function public.go_irl_master001_guard_calendar_owner()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if not exists(select 1 from public.beauty_professional_profiles p where p.id=new.profile_id and p.owner_user_key=new.owner_user_key) then
    raise exception 'calendar_owner_changed' using errcode='42501';
  end if;
  return new;
end;$$;
revoke all on function public.go_irl_master001_guard_calendar_owner() from public,anon,authenticated,service_role;
drop trigger if exists master001_guard_calendar_owner on public.beauty_google_calendar_connections;
create trigger master001_guard_calendar_owner before insert or update of owner_user_key,profile_id on public.beauty_google_calendar_connections for each row execute function public.go_irl_master001_guard_calendar_owner();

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

revoke all on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text) from public, anon, authenticated;
grant execute on function public.go_irl_claim_beauty_workspace_owner_transfer(text,text) to service_role;

-- Existing approval changes owner only after candidate claim. Recheck privacy and exact revision in the transaction.
create or replace function public.go_irl_master001_guard_targeted_handoff()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_transfer public.beauty_workspace_ownership_transfers%rowtype;v_block text;
begin
  if new.owner_user_key is not distinct from old.owner_user_key then return new;end if;
  select t.* into v_transfer from public.beauty_workspace_ownership_transfers t where t.profile_id=old.id and t.admin_selected_candidate_user_key is not null and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now();
  if not found then return new;end if;
  if v_transfer.state<>'pending_superadmin' or v_transfer.candidate_user_key is distinct from new.owner_user_key or v_transfer.requested_by_user_key is distinct from old.owner_user_key or v_transfer.admin_expected_revision is distinct from public.go_irl_master001_handoff_revision(old.id) then raise exception 'master001_handoff_conflict' using errcode='40001';end if;
  perform pg_advisory_xact_lock(hashtextextended(old.id::text,0));
  perform set_config('lock_timeout','3s',true);
  lock table public.beauty_bookings,public.masters002_booking_dispatches,public.beauty_booking_waitlist_entries,public.beauty_google_calendar_connections,public.beauty_google_calendar_events,public.beauty_time_blocks,public.beauty_visit_feedback,public.int009_social_016_master_launch_intents,public.int009_social_008_master_campaigns in share row exclusive mode;
  v_block:=public.go_irl_master001_handoff_block_reason(old.id,v_transfer.id);
  if v_block is not null then raise exception 'master001_handoff_privacy_conflict' using errcode='42501';end if;
  if not exists(select 1 from public.user_provider_identities i where i.user_key=new.owner_user_key and i.status='active' and i.provider='google') then raise exception 'master001_handoff_candidate_unavailable' using errcode='42501';end if;
  return new;
end;$$;
revoke all on function public.go_irl_master001_guard_targeted_handoff() from public,anon,authenticated,service_role;
drop trigger if exists master001_guard_targeted_handoff on public.beauty_professional_profiles;
create trigger master001_guard_targeted_handoff before update of owner_user_key on public.beauty_professional_profiles for each row execute function public.go_irl_master001_guard_targeted_handoff();

-- Owner-facing publish/update RPCs may not override an administrative suspension or edit admin-only state.
create or replace function public.go_irl_master001_guard_admin_lifecycle()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if current_user not in ('postgres','supabase_admin','service_role') and ((tg_op='INSERT' and (new.admin_disabled_at is not null or new.admin_archived_at is not null)) or (tg_op='UPDATE' and (new.admin_disabled_at,new.admin_disabled_reason,new.admin_previous_publication_state,new.admin_archived_at) is distinct from (old.admin_disabled_at,old.admin_disabled_reason,old.admin_previous_publication_state,old.admin_archived_at))) then raise exception 'master001_admin_state_forbidden' using errcode='42501';end if;
  if new.admin_disabled_at is not null and new.publication_state<>'hidden' then raise exception 'master001_cabinet_disabled' using errcode='42501';end if;
  return new;
end;$$;
revoke all on function public.go_irl_master001_guard_admin_lifecycle() from public,anon,authenticated,service_role;
drop trigger if exists master001_guard_admin_lifecycle on public.beauty_professional_profiles;
create trigger master001_guard_admin_lifecycle before insert or update on public.beauty_professional_profiles for each row execute function public.go_irl_master001_guard_admin_lifecycle();

create or replace function public.go_irl_admin_master001_cabinet_state(p_profile_id uuid,p_expected_revision timestamptz,p_action text,p_reason text,p_superadmin_user_key text)
returns table(status text,profile_id uuid) language plpgsql security definer set search_path=pg_catalog,public as $$
declare p public.beauty_professional_profiles%rowtype;v_reason text:=btrim(coalesce(p_reason,''));v_result text;
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 if p_action not in ('disable','enable','archive','restore') or char_length(v_reason)<3 or char_length(v_reason)>250 then return query select 'invalid_request'::text,p_profile_id;return;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text,0));
 select x.* into p from public.beauty_professional_profiles x where x.id=p_profile_id for update;
 if not found then return query select 'not_found'::text,p_profile_id;return;end if;
 if p_expected_revision is null or public.go_irl_master001_handoff_revision(p_profile_id) is distinct from p_expected_revision then return query select 'conflict'::text,p_profile_id;return;end if;
 if p_action='disable' and p.admin_disabled_at is null then
  update public.beauty_professional_profiles set publication_state='hidden',admin_disabled_at=now(),admin_disabled_reason=v_reason,admin_previous_publication_state=p.publication_state,updated_at=now() where id=p_profile_id;v_result:='disabled';
 elsif p_action='enable' and p.admin_disabled_at is not null and p.admin_archived_at is null then
  if p.admin_previous_publication_state='published' and not exists(select 1 from public.beauty_professional_services s where s.profile_id=p_profile_id and s.active and not s.archived) then return query select 'service_unavailable'::text,p_profile_id;return;end if;
  update public.beauty_professional_profiles set publication_state=p.admin_previous_publication_state,admin_disabled_at=null,admin_disabled_reason=null,admin_previous_publication_state=null,updated_at=now() where id=p_profile_id;v_result:='enabled';
 elsif p_action='archive' and p.admin_archived_at is null then
  perform set_config('lock_timeout','3s',true);
  lock table public.beauty_bookings,public.masters002_booking_dispatches,public.beauty_booking_waitlist_entries,public.beauty_google_calendar_connections,public.beauty_google_calendar_events,public.beauty_time_blocks,public.beauty_visit_feedback,public.int009_social_016_master_launch_intents,public.int009_social_008_master_campaigns in share row exclusive mode;
  if public.go_irl_master001_handoff_block_reason(p_profile_id,null) is not null then return query select 'private_activity_exists'::text,p_profile_id;return;end if;
  update public.beauty_professional_profiles set publication_state='hidden',admin_disabled_at=coalesce(p.admin_disabled_at,now()),admin_disabled_reason=v_reason,admin_previous_publication_state=coalesce(p.admin_previous_publication_state,p.publication_state),admin_archived_at=now(),updated_at=now() where id=p_profile_id;v_result:='archived';
 elsif p_action='restore' and p.admin_archived_at is not null then
  update public.beauty_professional_profiles set publication_state='draft',admin_disabled_at=null,admin_disabled_reason=null,admin_previous_publication_state=null,admin_archived_at=null,updated_at=now() where id=p_profile_id;v_result:='restored';
 else return query select 'invalid_state'::text,p_profile_id;return;end if;
 insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(p_superadmin_user_key,'master001.'||v_result,'beauty_professional_profile',p_profile_id::text,jsonb_build_object('previous_publication_state',p.publication_state,'new_publication_state',(select x.publication_state from public.beauty_professional_profiles x where x.id=p_profile_id),'reason',v_reason,'result','success'));
 return query select v_result,p_profile_id;
end;$$;
revoke all on function public.go_irl_admin_master001_cabinet_state(uuid,timestamptz,text,text,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_master001_cabinet_state(uuid,timestamptz,text,text,text) to service_role;

create or replace function public.go_irl_admin_master001_cabinet_audit(p_profile_id uuid,p_superadmin_user_key text)
returns table(event_id uuid,actor_user_key text,action text,created_at timestamptz,details jsonb) language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 return query select a.id,a.actor_user_key,a.action,a.created_at,jsonb_strip_nulls(jsonb_build_object('previous_owner',a.metadata->>'previous_owner_user_key','current_owner',a.metadata->>'current_owner_user_key','candidate',a.metadata->>'candidate_user_key','previous_state',a.metadata->>'previous_publication_state','new_state',a.metadata->>'new_publication_state','reason',a.metadata->>'reason','result',a.metadata->>'result'))
 from public.audit_log a where (a.entity_type='beauty_professional_profile' and a.entity_id=p_profile_id::text or a.entity_type='beauty_workspace_ownership_transfer' and a.metadata->>'profile_id'=p_profile_id::text) and (a.action like 'master001.%' or a.action like 'beauty_workspace_%' or a.action like 'beauty_professional_%') order by a.created_at desc limit 100;
end;$$;
revoke all on function public.go_irl_admin_master001_cabinet_audit(uuid,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_master001_cabinet_audit(uuid,text) to service_role;

-- New cabinet creation and self-publication audit. Historical entries are not fabricated.
create or replace function public.go_irl_master001_audit_cabinet_publication()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if tg_op='INSERT' then
   insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(coalesce(public.go_irl_auth_user_key(),'system'),'master001.created','beauty_professional_profile',new.id::text,jsonb_build_object('new_publication_state',new.publication_state,'result','success'));
 elsif new.publication_state is distinct from old.publication_state and (new.admin_disabled_at,new.admin_archived_at) is not distinct from (old.admin_disabled_at,old.admin_archived_at) then
   insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(coalesce(public.go_irl_auth_user_key(),'system'),'master001.publication_changed','beauty_professional_profile',new.id::text,jsonb_build_object('previous_publication_state',old.publication_state,'new_publication_state',new.publication_state,'result','success'));
 end if;
 return new;
end;$$;
revoke all on function public.go_irl_master001_audit_cabinet_publication() from public,anon,authenticated,service_role;
drop trigger if exists master001_audit_cabinet_publication on public.beauty_professional_profiles;
create trigger master001_audit_cabinet_publication after insert or update of publication_state on public.beauty_professional_profiles for each row execute function public.go_irl_master001_audit_cabinet_publication();

-- RLS has only a SELECT policy, but default relation grants can still include TRUNCATE.
-- Retain existing staff read policy and service/definer event writes; remove all client mutation privileges.
revoke insert,update,delete,truncate,trigger,references on table public.audit_log from public,anon,authenticated;

-- Owner is unchanged until approval; superadmin can cancel an unclaimed or claimed targeted request.
create or replace function public.go_irl_admin_revoke_master001_handoff(p_transfer_id uuid,p_superadmin_user_key text)
returns table(status text,profile_id uuid) language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_transfer public.beauty_workspace_ownership_transfers%rowtype;
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  select t.* into v_transfer from public.beauty_workspace_ownership_transfers t where t.id=p_transfer_id for update;
  if not found or v_transfer.admin_selected_candidate_user_key is null then return query select 'not_found'::text,null::uuid;return;end if;
  if v_transfer.state not in ('pending_candidate','pending_superadmin') or v_transfer.revoked_at is not null then return query select 'invalid_state'::text,v_transfer.profile_id;return;end if;
  update public.beauty_workspace_ownership_transfers set revoked_at=now() where id=p_transfer_id;
  insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(p_superadmin_user_key,'master001.handoff_revoked','beauty_workspace_ownership_transfer',p_transfer_id::text,jsonb_build_object('profile_id',v_transfer.profile_id,'candidate_user_key',v_transfer.admin_selected_candidate_user_key,'result','success'));
  return query select 'revoked'::text,v_transfer.profile_id;
end;$$;
revoke all on function public.go_irl_admin_revoke_master001_handoff(uuid,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_revoke_master001_handoff(uuid,text) to service_role;
