-- MASTER001 M10: durable record of actual final approval; only technical references.
-- Existing CRM draft (M07) provides automatic binding. Legacy masters require
-- explicit superadmin-selected exact Zoho lead and exact recipient. No provider
-- contact details, raw CRM payload or secrets are persisted here.
begin;
create table public.master001_crm_handoff_links (
 profile_id uuid not null references public.beauty_professional_profiles(id) on delete restrict,
 candidate_id uuid not null references public.app_users(id) on delete restrict,
 zoho_lead_id text not null unique check(zoho_lead_id ~ '^[0-9]{10,24}$'),
 linked_by text not null references public.app_users(user_key), linked_at timestamptz not null default now(),
 primary key(profile_id,candidate_id)
);
create table public.master001_crm_handoff_outbox (
 transfer_id uuid primary key references public.beauty_workspace_ownership_transfers(id) on delete restrict,
 profile_id uuid not null references public.beauty_professional_profiles(id) on delete restrict,
 candidate_id uuid not null references public.app_users(id) on delete restrict,
 confirmation_kind text not null check(confirmation_kind in ('transfer','owner_confirmation')),
 state text not null default 'queued' check(state in ('queued','waiting_link','leased','verified','needs_attention','superseded')),
 refresh_requested boolean not null default false,
 attempts integer not null default 0 check(attempts between 0 and 8),
 next_attempt_at timestamptz not null default now(),
 lease_token uuid, lease_until timestamptz, verified_at timestamptz, created_at timestamptz not null default now(),
 error_code text check(error_code in ('read_failed','identity_mismatch','field_conflict','write_failed','readback_failed','lease_exhausted','unlinked','invalid_profile')),
 check ((state='leased')=(lease_token is not null and lease_until is not null)),
 check ((state='verified')=(verified_at is not null))
);
create index master001_crm_handoff_due_idx on public.master001_crm_handoff_outbox(next_attempt_at) where state in ('queued','leased');
create table public.master001_crm_handoff_control(singleton boolean primary key default true check(singleton), enabled boolean not null default false);
insert into public.master001_crm_handoff_control(singleton,enabled) values(true,false);
alter table public.master001_crm_handoff_links enable row level security;
alter table public.master001_crm_handoff_outbox enable row level security;
alter table public.master001_crm_handoff_control enable row level security;
revoke all on public.master001_crm_handoff_links,public.master001_crm_handoff_outbox,public.master001_crm_handoff_control from public,anon,authenticated,service_role;

-- A binding is not based on names/email; exactly one immutable candidate/lead
-- pair must exist. The worker additionally checks the record's CRM-side proof.
create function public.master001_crm_handoff_binding(p_profile uuid,p_candidate uuid)
returns table(zoho_lead_id text,request_id text) language sql stable security definer set search_path='' as $$
 with b as (
 select d.zoho_lead_id,d.request_id from public.master001_crm_drafts d where d.profile_id=p_profile and d.candidate_id=p_candidate
 union
 select l.zoho_lead_id,null::text from public.master001_crm_handoff_links l where l.profile_id=p_profile and l.candidate_id=p_candidate
 ) select b.zoho_lead_id,b.request_id from b where (select count(*) from b)=1
$$;
create function public.master001_crm_handoff_current(p_transfer uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.beauty_workspace_ownership_transfers t join public.beauty_professional_profiles p on p.id=t.profile_id
 join public.app_users u on u.user_key=t.candidate_user_key and u.status='active'
 where t.id=p_transfer and t.state='approved' and t.revoked_at is null and t.decided_by_user_key is not null
 and t.admin_requested_by_user_key is not null and t.admin_selected_candidate_user_key=t.candidate_user_key
 and ((not t.admin_same_owner_confirmation and t.requested_by_user_key is distinct from t.candidate_user_key) or (t.admin_same_owner_confirmation and t.requested_by_user_key=t.candidate_user_key))
 and p.owner_user_key=t.candidate_user_key)
$$;
create function public.master001_crm_handoff_enqueue(p_transfer uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare t public.beauty_workspace_ownership_transfers%rowtype; candidate uuid; linked boolean;
begin
 if not public.master001_crm_handoff_current(p_transfer) then return false;end if;
 select * into t from public.beauty_workspace_ownership_transfers where id=p_transfer;
 select id into candidate from public.app_users where user_key=t.candidate_user_key and status='active';
 if candidate is null then return false;end if;
 linked:=exists(select 1 from public.master001_crm_handoff_binding(t.profile_id,candidate));
 insert into public.master001_crm_handoff_outbox(transfer_id,profile_id,candidate_id,confirmation_kind,state,error_code)
 values(t.id,t.profile_id,candidate,case when t.admin_same_owner_confirmation then 'owner_confirmation' else 'transfer' end,case when linked then 'queued' else 'waiting_link' end,case when linked then null else 'unlinked' end)
 on conflict(transfer_id) do nothing;
 return true;
end;$$;
create function public.master001_crm_handoff_after_approval()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.state is distinct from new.state and new.state='approved' then perform public.master001_crm_handoff_enqueue(new.id);end if;return new;
end;$$;
create trigger master001_crm_handoff_after_approval after update of state on public.beauty_workspace_ownership_transfers
 for each row execute function public.master001_crm_handoff_after_approval();

create function public.go_irl_admin_master001_crm_link(p_profile_id uuid,p_candidate_id uuid,p_zoho_lead_id text,p_expected_revision timestamptz,p_superadmin_user_key text)
returns table(status text) language plpgsql security definer set search_path='' as $$
declare v_owner text; current_link text;
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 if p_candidate_id is null or p_profile_id is null or p_zoho_lead_id is null or p_zoho_lead_id !~ '^[0-9]{10,24}$' or p_expected_revision is null then return query select 'invalid_request'::text;return;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_profile_id::text,0));
 select p.owner_user_key into v_owner from public.beauty_professional_profiles p where p.id=p_profile_id and p.admin_archived_at is null for update;
 if not found or public.go_irl_master001_handoff_revision(p_profile_id) is distinct from p_expected_revision then return query select 'conflict'::text;return;end if;
 if not exists(select 1 from public.app_users u where u.id=p_candidate_id and u.status='active') then return query select 'candidate_unavailable'::text;return;end if;
 -- Existing CRM application has its own immutable lead/recipient proof, not a second mapping.
 if exists(select 1 from public.master001_crm_drafts d where d.zoho_lead_id=p_zoho_lead_id or (d.profile_id=p_profile_id and d.candidate_id=p_candidate_id)) then return query select 'crm_draft_binding_exists'::text;return;end if;
 select l.zoho_lead_id into current_link from public.master001_crm_handoff_links l where l.profile_id=p_profile_id and l.candidate_id=p_candidate_id for update;
 if found and current_link<>p_zoho_lead_id then return query select 'crm_link_conflict'::text;return;end if;
 if not found then
  begin
   insert into public.master001_crm_handoff_links values(p_profile_id,p_candidate_id,p_zoho_lead_id,p_superadmin_user_key,now());
  exception when unique_violation then return query select 'crm_link_conflict'::text;return;end;
  insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(p_superadmin_user_key,'master001.crm_handoff_linked','beauty_professional_profile',p_profile_id::text,jsonb_build_object('candidate_id',p_candidate_id,'zoho_lead_id',p_zoho_lead_id));
 end if;
 update public.master001_crm_handoff_outbox o set state='queued',error_code=null,next_attempt_at=now() where o.profile_id=p_profile_id and o.candidate_id=p_candidate_id and o.state='waiting_link' and public.master001_crm_handoff_current(o.transfer_id);
 return query select 'linked'::text;
end;$$;

create function public.go_irl_admin_master001_crm_handoff_status(p_profile_id uuid,p_superadmin_user_key text)
returns table(transfer_id uuid,candidate_id uuid,state text,verified_at timestamptz,error_code text) language plpgsql stable security definer set search_path='' as $$
begin perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 return query select o.transfer_id,o.candidate_id,o.state,o.verified_at,o.error_code from public.master001_crm_handoff_outbox o where o.profile_id=p_profile_id order by o.created_at desc limit 1;
end;$$;
create function public.master001_crm_handoff_enabled()
returns boolean language sql stable security definer set search_path='' as $$select coalesce((select enabled from public.master001_crm_handoff_control where singleton),false)$$;
-- Lease only one record each invocation. Recover interrupted writes by rereading
-- Zoho first. Never send or accept a client-provided profile/lead mapping.
create function public.master001_crm_handoff_claim()
returns table(transfer_id uuid,lease_token uuid,profile_id uuid,zoho_lead_id text,request_id text,website text,notification_channel text,cabinet_status text) language plpgsql security definer set search_path='' as $$
declare o public.master001_crm_handoff_outbox%rowtype; b record; website_value text; prof text; slug_val text; channel_val text;
begin
 if not public.master001_crm_handoff_enabled() then return;end if;
 update public.master001_crm_handoff_outbox x set state='superseded',lease_token=null,lease_until=null,error_code=null where x.state in ('queued','waiting_link','leased') and not public.master001_crm_handoff_current(x.transfer_id);
 -- A failed/crashed last attempt has an honest terminal state.
 update public.master001_crm_handoff_outbox x set state='needs_attention',lease_token=null,lease_until=null,error_code='lease_exhausted' where x.state='leased' and x.lease_until<=now() and x.attempts>=8;
 select x.* into o from public.master001_crm_handoff_outbox x where (x.state='queued' and x.next_attempt_at<=now() or x.state='leased' and x.lease_until<=now()) and x.attempts<8 order by x.next_attempt_at,x.created_at for update skip locked limit 1;
 if not found then return;end if;
 select * into b from public.master001_crm_handoff_binding(o.profile_id,o.candidate_id);
 if not found then update public.master001_crm_handoff_outbox x set state='waiting_link',lease_token=null,lease_until=null,error_code='unlinked' where x.transfer_id=o.transfer_id;return;end if;
 select p.slug into slug_val from public.beauty_professional_profiles p where p.id=o.profile_id;
 select min(s.specialization) into prof from public.beauty_professional_services s where s.profile_id=o.profile_id and s.active and not s.archived having count(distinct s.specialization)=1;
 if prof is null or prof !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or slug_val is null or slug_val !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then update public.master001_crm_handoff_outbox x set state='needs_attention',lease_token=null,lease_until=null,error_code='invalid_profile' where x.transfer_id=o.transfer_id;return;end if;
 website_value:='https://go-irl.fun/master/'||prof||'/'||slug_val||'/ru';
 select cr.channel into channel_val from public.app_users u join public.communication_preferences cp on cp.user_key=u.user_key and cp.state='configured' join public.communication_routes cr on cr.id=cp.primary_route_id and cr.user_key=cp.user_key where u.id=o.candidate_id and cr.channel in ('telegram','whatsapp','messenger','instagram');
 update public.master001_crm_handoff_outbox x set state='leased',refresh_requested=false,attempts=x.attempts+1,lease_token=gen_random_uuid(),lease_until=now()+interval '5 minutes',error_code=null where x.transfer_id=o.transfer_id returning * into o;
 return query select o.transfer_id,o.lease_token,o.profile_id,b.zoho_lead_id,b.request_id,website_value,channel_val,case when o.confirmation_kind='transfer' then 'Кабинет передан'::text else 'Владелец подтверждён'::text end;
end;$$;
create function public.master001_crm_handoff_finish(p_transfer_id uuid,p_lease_token uuid,p_verified boolean,p_error_code text)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.master001_crm_handoff_outbox%rowtype; v_state text;
begin
 if not public.master001_crm_handoff_enabled() or p_transfer_id is null or p_lease_token is null or p_verified is null or (p_verified and p_error_code is not null) or (not p_verified and (p_error_code is null or p_error_code not in ('read_failed','identity_mismatch','field_conflict','write_failed','readback_failed'))) then return false;end if;
 select * into o from public.master001_crm_handoff_outbox x where x.transfer_id=p_transfer_id and x.state='leased' and x.lease_token=p_lease_token and x.lease_until>now() for update;
 if not found then return false;end if;
 if not public.master001_crm_handoff_current(p_transfer_id) then v_state:='superseded';
 elsif o.refresh_requested then v_state:='queued';
 elsif p_verified then v_state:='verified';
 elsif p_error_code in ('identity_mismatch','field_conflict') or o.attempts>=8 then v_state:='needs_attention';
 else v_state:='queued';end if;
 update public.master001_crm_handoff_outbox x set state=v_state,refresh_requested=false,attempts=case when o.refresh_requested then 0 else x.attempts end,lease_token=null,lease_until=null,verified_at=case when v_state='verified' then now() else null end,error_code=case when v_state in ('superseded','verified') or o.refresh_requested then null else p_error_code end,next_attempt_at=now()+interval '5 minutes' where x.transfer_id=p_transfer_id;
 return true;
end;$$;

-- Re-sync the already verified CRM record if master changes their notification
-- preference. A concurrent change during a lease forces a fresh readback.
-- No repeat success message: the delivery_key remains tied to the original transfer.
create function public.master001_crm_handoff_refresh_preference()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_candidate uuid;
begin
 if tg_op='UPDATE' and old.primary_route_id is not distinct from new.primary_route_id and old.state is not distinct from new.state then return new;end if;
 select u.id into v_candidate from public.app_users u where u.user_key=new.user_key;
 if v_candidate is null then return new;end if;
 update public.master001_crm_handoff_outbox o set
 state=case when o.state='verified' then 'queued' else o.state end,
 verified_at=case when o.state='verified' then null else o.verified_at end,
 attempts=case when o.state='verified' then 0 else o.attempts end,
 next_attempt_at=case when o.state='verified' then now() else o.next_attempt_at end,
 refresh_requested=case when o.state='leased' then true else o.refresh_requested end
 where o.candidate_id=v_candidate and o.state in ('verified','leased') and public.master001_crm_handoff_current(o.transfer_id);
 return new;
end;$$;
create trigger master001_crm_handoff_preference_refresh after insert or update of primary_route_id,state on public.communication_preferences
for each row execute function public.master001_crm_handoff_refresh_preference();

-- Existing private Telegram outbox, no second bot or direct outbound access.
create function public.master001_crm_handoff_notify()
returns trigger language plpgsql security definer set search_path='' as $$
declare t public.beauty_workspace_ownership_transfers%rowtype; recipient text; v_key text; titles jsonb; ready boolean;
begin
 if not public.master001_crm_handoff_enabled() or new.state not in ('verified','needs_attention','waiting_link') or (tg_op='UPDATE' and old.state=new.state) then return new;end if;
 select * into t from public.beauty_workspace_ownership_transfers where id=new.transfer_id;
 recipient:=t.admin_requested_by_user_key;if recipient is null then return new;end if;
 v_key:='master001-owner:'||t.id::text||':crm-'||new.state;
 titles:=case when new.state='verified' and new.confirmation_kind='owner_confirmation' then jsonb_build_object('ru','✅ GO IRL: текущий владелец подтверждён, статус Zoho проверен.','uk','✅ GO IRL: власника підтверджено, статус Zoho перевірено.','cs','✅ GO IRL: vlastník ověřen, stav Zoho potvrzen.','en','✅ GO IRL: current owner confirmed, Zoho status verified.','pl','✅ GO IRL: właściciel potwierdzony, status Zoho sprawdzony.','sk','✅ GO IRL: vlastník potvrdený, stav Zoho overený.') when new.state='verified' then jsonb_build_object('ru','✅ GO IRL: кабинет передан, статус Zoho подтверждён.','uk','✅ GO IRL: кабінет передано, статус Zoho підтверджено.','cs','✅ GO IRL: kabinet předán, stav Zoho ověřen.','en','✅ GO IRL: cabinet transferred, Zoho status verified.','pl','✅ GO IRL: gabinet przekazany, status Zoho potwierdzony.','sk','✅ GO IRL: kabinet odovzdaný, stav Zoho overený.') else jsonb_build_object('ru','⚠ GO IRL: кабинет передан, статус CRM требует проверки.','uk','⚠ GO IRL: кабінет передано, статус CRM потребує перевірки.','cs','⚠ GO IRL: kabinet předán, CRM vyžaduje kontrolu.','en','⚠ GO IRL: cabinet transferred, CRM requires review.','pl','⚠ GO IRL: gabinet przekazany, CRM wymaga sprawdzenia.','sk','⚠ GO IRL: kabinet odovzdaný, CRM treba skontrolovať.') end;
 ready:=public.master001_notifications_enabled() and public.int009_social021_telegram_ready(recipient);
 insert into public.event_notifications(user_key,activity_id,kind,payload,provider,delivery_key,status,routing_outcome,last_error_code,resolved_at)
 values(recipient,null,'services.master001_owner_confirmation',jsonb_build_object('ownerRequestId',t.id,'openPath','/admin','title',titles,'master001DecisionEnabled',false),'telegram',v_key,case when ready then 'scheduled' else 'cancelled' end,case when ready then null else 'needs_attention' end,case when ready then null else 'master001_telegram_route_unavailable' end,case when ready then null else now() end)
 on conflict(delivery_key) do nothing;return new;
end;$$;
-- Extend the already-existing MASTER001 guard while retaining prior branches.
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
 (p_recipient=t.admin_requested_by_user_key and t.state='approved' and exists(select 1 from public.master001_crm_handoff_outbox o where o.transfer_id=t.id and o.state in ('verified','needs_attention','waiting_link') and p_key='master001-owner:'||t.id::text||':crm-'||o.state))
 or (p_key='master001-owner:'||t.id||':request' and p_recipient=t.admin_selected_candidate_user_key and t.state='pending_candidate' and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':request-unavailable' and p_recipient=t.admin_requested_by_user_key and t.state='pending_candidate' and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':claimed' and p_recipient=t.admin_requested_by_user_key and t.state='pending_superadmin' and t.candidate_user_key=t.admin_selected_candidate_user_key and t.revoked_at is null and t.expires_at>now())
 or (p_key='master001-owner:'||t.id||':approved' and p_recipient=t.admin_selected_candidate_user_key and t.state='approved' and t.revoked_at is null and t.candidate_user_key=t.admin_selected_candidate_user_key)
 or (p_key='master001-owner:'||t.id||':rejected' and p_recipient=t.admin_selected_candidate_user_key and t.state='rejected')
 or (p_key='master001-owner:'||t.id||':revoked' and p_recipient=t.admin_selected_candidate_user_key and t.revoked_at is not null and t.state in ('pending_candidate','pending_superadmin'))
 ))
$function$;
create trigger master001_crm_handoff_notify after insert or update of state on public.master001_crm_handoff_outbox for each row execute function public.master001_crm_handoff_notify();
revoke all on function public.master001_crm_handoff_binding(uuid,uuid),public.master001_crm_handoff_current(uuid),public.master001_crm_handoff_enqueue(uuid),public.master001_crm_handoff_after_approval(),public.master001_crm_handoff_notify(),public.master001_crm_handoff_refresh_preference(),public.go_irl_admin_master001_crm_link(uuid,uuid,text,timestamptz,text),public.go_irl_admin_master001_crm_handoff_status(uuid,text),public.master001_crm_handoff_enabled(),public.master001_crm_handoff_claim(),public.master001_crm_handoff_finish(uuid,uuid,boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.go_irl_admin_master001_crm_link(uuid,uuid,text,timestamptz,text),public.go_irl_admin_master001_crm_handoff_status(uuid,text),public.master001_crm_handoff_enabled(),public.master001_crm_handoff_claim(),public.master001_crm_handoff_finish(uuid,uuid,boolean,text) to service_role;
notify pgrst,'reload schema';
commit;
