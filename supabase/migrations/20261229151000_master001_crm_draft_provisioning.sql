-- MASTER001 M07: metadata-only approval from verified Zoho application and atomic,
-- owner-targeted platform draft. No CRM content snapshot, email, phone, exact address,
-- credentials or media URL is retained. Existing owner confirmation handles acceptance.
begin;

create table public.master001_crm_drafts (
 request_id text primary key check (request_id ~ '^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$'),
 zoho_lead_id text not null unique check (zoho_lead_id ~ '^[0-9]{10,24}$'),
 source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
 requested_mode text not null check(requested_mode in ('call_only','semi_automatic','automatic')),
 prepared_by text not null references public.app_users(user_key),
 prepared_at timestamptz not null default now(),
 profile_id uuid unique references public.beauty_professional_profiles(id) on delete restrict,
 candidate_id uuid references public.app_users(id) on delete restrict,
 transfer_id uuid unique references public.beauty_workspace_ownership_transfers(id) on delete restrict,
 provisioned_at timestamptz,
 check ((profile_id is null and candidate_id is null and transfer_id is null and provisioned_at is null)
     or (profile_id is not null and candidate_id is not null and transfer_id is not null and provisioned_at is not null))
);
alter table public.master001_crm_drafts enable row level security;
revoke all on public.master001_crm_drafts from public, anon, authenticated, service_role;
comment on table public.master001_crm_drafts is 'Metadata only; Zoho is the source of applicant private data. No full application or approved payload is persisted.';

-- Live schema requires contact/precise address for published profiles. Permit explicitly
-- empty values only when not published; keep the exact previous bounds otherwise.
-- Never use fabricated placeholder contact or location to satisfy constraints.
alter table public.beauty_professional_profiles
 drop constraint beauty_professional_profiles_contact_check,
 add constraint beauty_professional_profiles_contact_check check (
   (publication_state <> 'published' and contact='') or (contact=btrim(contact) and char_length(contact) between 3 and 160)),
 drop constraint beauty_professional_profiles_exact_address_check,
 add constraint beauty_professional_profiles_exact_address_check check (
   (publication_state <> 'published' and exact_address='') or (exact_address=btrim(exact_address) and char_length(exact_address) between 5 and 200));

-- A new intake-created profile cannot be published by the platform before the
-- existing targeted owner confirmation has received a final superadmin decision.
create function public.go_irl_master001_crm_publication_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
 if new.publication_state='published' and old.publication_state is distinct from new.publication_state
 and exists(select 1 from public.master001_crm_drafts d where d.profile_id=new.id)
 and (new.management_state<>'master_managed' or not exists(
   select 1 from public.beauty_workspace_ownership_transfers t where t.profile_id=new.id
   and t.candidate_user_key=new.owner_user_key and t.state='approved' and t.decided_at is not null
 )) then raise exception 'master001_crm_owner_confirmation_required' using errcode='42501';end if;
 return new;
end;$$;
revoke all on function public.go_irl_master001_crm_publication_guard() from public,anon,authenticated,service_role;
create trigger master001_crm_publication_guard before update of publication_state on public.beauty_professional_profiles
for each row execute function public.go_irl_master001_crm_publication_guard();

create function public.go_irl_admin_master001_crm_draft_status(p_request_id text,p_superadmin_user_key text)
returns table(status text,request_id text,source_hash text,profile_id uuid,transfer_id uuid,expires_at timestamptz)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 return query
 select case when d.profile_id is null then 'prepared' else 'provisioned' end,
   d.request_id,d.source_hash,d.profile_id,d.transfer_id,t.expires_at
 from public.master001_crm_drafts d left join public.beauty_workspace_ownership_transfers t on t.id=d.transfer_id
 where d.request_id=p_request_id;
 if not found then return query select 'not_prepared'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz; end if;
end;$$;

create function public.go_irl_admin_master001_crm_prepare(p_request_id text,p_zoho_lead_id text,p_source_hash text,p_requested_mode text,p_superadmin_user_key text)
returns table(status text,request_id text,source_hash text,profile_id uuid,transfer_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public as $$
declare d public.master001_crm_drafts%rowtype;
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 if p_request_id is null or p_request_id !~ '^GOIRL-[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$'
 or p_zoho_lead_id is null or p_zoho_lead_id !~ '^[0-9]{10,24}$' or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$'
 or p_requested_mode is null or p_requested_mode not in ('call_only','semi_automatic','automatic') then
 return query select 'invalid_request'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz;return;end if;
 perform pg_advisory_xact_lock(hashtextextended('master001-crm:'||p_request_id,0));
 select x.* into d from public.master001_crm_drafts x where x.request_id=p_request_id for update;
 if found then
   if d.zoho_lead_id is distinct from p_zoho_lead_id then
      return query select 'source_conflict'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz;return;end if;
   if d.profile_id is not null then
      return query select 'already_provisioned'::text,d.request_id,d.source_hash,d.profile_id,d.transfer_id,null::timestamptz;return;end if;
   if d.source_hash=p_source_hash and d.requested_mode=p_requested_mode then
      return query select 'prepared'::text,d.request_id,d.source_hash,null::uuid,null::uuid,null::timestamptz;return;end if;
   update public.master001_crm_drafts x set source_hash=p_source_hash,requested_mode=p_requested_mode,prepared_by=p_superadmin_user_key,prepared_at=now() where x.request_id=p_request_id;
 else
   insert into public.master001_crm_drafts(request_id,zoho_lead_id,source_hash,requested_mode,prepared_by)
   values(p_request_id,p_zoho_lead_id,p_source_hash,p_requested_mode,p_superadmin_user_key);
 end if;
 insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata)
 values(p_superadmin_user_key,'master001.crm_draft_prepared','master001_crm_draft',p_request_id,jsonb_build_object('source_hash',p_source_hash));
 return query select 'prepared'::text,p_request_id,p_source_hash,null::uuid,null::uuid,null::timestamptz;
end;$$;

-- Server-only: return an existing single active Google identity for match with Zoho.
-- This does not resolve or return contact details to the browser.
create function public.go_irl_admin_master001_crm_candidate(p_candidate_id uuid,p_superadmin_user_key text)
returns table(identity_id uuid,identity_revision timestamptz,email text)
language plpgsql stable security definer set search_path=pg_catalog,public as $$
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 return query select i.id,i.updated_at,lower(btrim(i.provider_email))
 from public.app_users u join public.user_provider_identities i on i.user_key=u.user_key
 left join public.user_roles r on r.user_key=u.user_key
 where u.id=p_candidate_id and u.status='active' and u.user_key<>p_superadmin_user_key
 and coalesce(r.role,'user') in ('user','professional')
 and i.provider='google' and i.status='active' and i.provider_email is not null
 and btrim(i.provider_email) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
 and (select count(*) from public.user_provider_identities g where g.user_key=u.user_key and g.provider='google' and g.status='active')=1;
end;$$;

create function public.go_irl_admin_master001_crm_provision(
 p_request_id text,p_zoho_lead_id text,p_source_hash text,p_candidate_id uuid,p_google_identity_id uuid,p_google_revision timestamptz,
 p_token_hash text,p_draft jsonb,p_superadmin_user_key text)
returns table(status text,request_id text,source_hash text,profile_id uuid,transfer_id uuid,expires_at timestamptz)
language plpgsql security definer set search_path=pg_catalog,public as $$
declare d public.master001_crm_drafts%rowtype; u public.app_users%rowtype; p_id uuid; tr record;
 v_language text; v_mode text; v_profile jsonb; s jsonb; v_idx integer; v_av jsonb; v_day text; v_weekday smallint;
 v_start time; v_end time; v_break_start time; v_break_end time; v_has_break boolean;
begin
 perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
 if p_request_id is null or p_candidate_id is null or p_google_identity_id is null or p_google_revision is null
 or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$' or p_source_hash is null or p_source_hash !~ '^[a-f0-9]{64}$'
 or p_draft is null or jsonb_typeof(p_draft)<>'object'
 then return query select 'invalid_request'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz;return;end if;
 perform pg_advisory_xact_lock(hashtextextended('master001-crm:'||p_request_id,0));
 select x.* into d from public.master001_crm_drafts x where x.request_id=p_request_id for update;
 if not found then return query select 'not_prepared'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz;return;end if;
 if d.zoho_lead_id is distinct from p_zoho_lead_id or d.source_hash is distinct from p_source_hash then
 return query select 'source_changed'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz;return;end if;
 if d.profile_id is not null then
   if d.candidate_id is distinct from p_candidate_id then return query select 'candidate_conflict'::text,p_request_id,null::text,null::uuid,null::uuid,null::timestamptz;return;end if;
   return query select 'already_provisioned'::text,d.request_id,d.source_hash,d.profile_id,d.transfer_id,null::timestamptz;return;
 end if;
 -- Current live database only supports manual/automatic. Never silently turn a
 -- call-only application into bookable service. An automatic request is drafted
 -- in manual mode until the owner connects their calendar (no bookings while draft).
 if d.requested_mode='call_only' then
 return query select 'booking_mode_unavailable'::text,p_request_id,d.source_hash,null::uuid,null::uuid,null::timestamptz;return;end if;
 select x.* into u from public.app_users x where x.id=p_candidate_id and x.status='active' for update;
 if not found or u.user_key=p_superadmin_user_key
 or not exists(select 1 from public.user_provider_identities i where i.id=p_google_identity_id and i.updated_at=p_google_revision and i.user_key=u.user_key and i.provider='google' and i.status='active')
 or (select count(*) from public.user_provider_identities i where i.user_key=u.user_key and i.provider='google' and i.status='active')<>1
 or coalesce((select r.role from public.user_roles r where r.user_key=u.user_key),'user') not in ('user','professional') then
 return query select 'candidate_unavailable'::text,p_request_id,d.source_hash,null::uuid,null::uuid,null::timestamptz;return;end if;
 -- Prevent a verified identity change between matching Zoho and preparing the claim.
 perform 1 from public.user_provider_identities i where i.id=p_google_identity_id and i.updated_at=p_google_revision
 and i.user_key=u.user_key and i.provider='google' and i.status='active' for share;
 if not found then return query select 'candidate_unavailable'::text,p_request_id,d.source_hash,null::uuid,null::uuid,null::timestamptz;return;end if;
 if exists(select 1 from public.beauty_professional_profiles q where q.owner_user_key=u.user_key) then
 return query select 'profile_conflict'::text,p_request_id,d.source_hash,null::uuid,null::uuid,null::timestamptz;return;end if;
 if exists(select 1 from public.beauty_workspace_ownership_transfers t where t.admin_selected_candidate_user_key=u.user_key and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now()) then
 return query select 'candidate_pending'::text,p_request_id,d.source_hash,null::uuid,null::uuid,null::timestamptz;return;end if;
 -- Defense in depth: no contact or media fields accepted into this write path.
 if (select count(*) from jsonb_object_keys(p_draft))<>11 or not (p_draft ?& array['requestId','zohoLeadId','profession','language','cityId','requestedBookingMode','displayName','publicLocation','profile','services','availability'])
 then raise exception 'invalid draft fields' using errcode='22023';end if;
 if p_draft->>'requestId' is distinct from p_request_id or p_draft->>'zohoLeadId' is distinct from p_zoho_lead_id
 or p_draft->>'requestedBookingMode' is distinct from d.requested_mode or p_draft->>'cityId' is distinct from 'olomouc'
 or coalesce(p_draft->>'profession','') not in ('hairdresser','barber','nails','massage')
 or coalesce(p_draft->>'language','') not in ('ru','uk','cs','en','pl','sk')
 then raise exception 'invalid draft identity' using errcode='22023';end if;
 v_language:=p_draft->>'language'; v_mode:='manual'; v_profile:=p_draft->'profile';v_av:=p_draft->'availability';
 if jsonb_typeof(v_profile) is distinct from 'object' or (select count(*) from jsonb_object_keys(v_profile))<>8
 or not (v_profile ?& array['about','spokenLanguages','experience','specialization','hygiene','materials','certificates','bookingNotes'])
 or exists(select 1 from jsonb_each(v_profile) x where jsonb_typeof(x.value)<>'string')
 or char_length(btrim(coalesce(v_profile->>'about',''))) not between 5 and 1200
 or jsonb_typeof(p_draft->'services') is distinct from 'array' or jsonb_array_length(p_draft->'services') not between 1 and 12
 or jsonb_typeof(v_av) is distinct from 'object' or (select count(*) from jsonb_object_keys(v_av))<>5
 or not (v_av ?& array['weekdays','start_time','end_time','break_start','break_end'])
 or jsonb_typeof(v_av->'weekdays') is distinct from 'array' or jsonb_array_length(v_av->'weekdays') not between 1 and 7
 then raise exception 'invalid draft content' using errcode='22023';end if;
 if coalesce(v_av->>'start_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 or coalesce(v_av->>'end_time','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
 or (select count(distinct value) from jsonb_array_elements_text(v_av->'weekdays'))<>jsonb_array_length(v_av->'weekdays')
 then raise exception 'invalid schedule' using errcode='22023';end if;
 v_start:=(v_av->>'start_time')::time;v_end:=(v_av->>'end_time')::time;
 if v_start>=v_end then raise exception 'invalid schedule' using errcode='22023';end if;
 v_has_break:=coalesce(v_av->>'break_start','')<>'' or coalesce(v_av->>'break_end','')<>'';
 if v_has_break then
   if coalesce(v_av->>'break_start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(v_av->>'break_end','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'invalid break' using errcode='22023';end if;
   v_break_start:=(v_av->>'break_start')::time;v_break_end:=(v_av->>'break_end')::time;
   if not (v_start<=v_break_start and v_break_start<v_break_end and v_break_end<=v_end) or (v_start=v_break_start and v_break_end=v_end) then raise exception 'invalid break' using errcode='22023';end if;
 end if;
 p_id:=gen_random_uuid();
 insert into public.beauty_professional_profiles(id,owner_user_key,slug,city_id,display_name,public_location,contact,exact_address,publication_state,management_state,confirmation_mode,
 description_i18n,experience_i18n,specialization_i18n,hygiene_i18n,materials_i18n,spoken_languages_i18n,certificates_i18n,booking_notes_i18n,instagram_url,portfolio)
 values(p_id,u.user_key,'master-'||replace(p_id::text,'-',''),'olomouc',btrim(p_draft->>'displayName'),btrim(p_draft->>'publicLocation'),'','','draft','platform_managed',v_mode,
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'about'),1200),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'experience'),700),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'specialization'),700),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'hygiene'),700),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'materials'),700),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'spokenLanguages'),400),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'certificates'),700),
 public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,v_profile->>'bookingNotes'),700),'','[]'::jsonb);
 for s,v_idx in select value,(ordinality-1)::integer from jsonb_array_elements(p_draft->'services') with ordinality loop
   if jsonb_typeof(s) is distinct from 'object' or (select count(*) from jsonb_object_keys(s))<>5
     or not(s ?& array['name','price_czk','price_kind','duration_minutes','buffer_minutes'])
     or coalesce(s->>'price_kind','') not in ('fixed','from') or jsonb_typeof(s->'name')<>'string'
     or jsonb_typeof(s->'price_czk')<>'number' or jsonb_typeof(s->'duration_minutes')<>'number' or jsonb_typeof(s->'buffer_minutes')<>'number'
     or (s->>'price_czk') !~ '^[0-9]+$' or (s->>'duration_minutes') !~ '^[0-9]+$' or (s->>'buffer_minutes') !~ '^[0-9]+$'
   then raise exception 'invalid service' using errcode='22023';end if;
   insert into public.beauty_professional_services(profile_id,client_key,specialization,service_name,service_name_i18n,duration_minutes,price_czk,price_kind,buffer_minutes,currency,active,sort_order,archived)
   values(p_id,'service-'||v_idx,p_draft->>'profession',btrim(s->>'name'),public.go_irl_beauty_i18n_sanitize(jsonb_build_object(v_language,s->>'name'),120),
   (s->>'duration_minutes')::int,(s->>'price_czk')::int,s->>'price_kind',(s->>'buffer_minutes')::int,'CZK',true,v_idx,false);
 end loop;
 for v_day in select value from jsonb_array_elements_text(v_av->'weekdays') loop
   v_weekday:=case v_day when 'mon' then 1 when 'tue' then 2 when 'wed' then 3 when 'thu' then 4 when 'fri' then 5 when 'sat' then 6 when 'sun' then 7 end;
   if v_weekday is null then raise exception 'invalid weekday' using errcode='22023';end if;
   if not v_has_break then
     insert into public.beauty_availability_rules(profile_id,weekday,start_time,end_time,timezone,slot_interval_minutes,active) values(p_id,v_weekday,v_start,v_end,'Europe/Prague',30,true);
   else
     if v_start<v_break_start then insert into public.beauty_availability_rules(profile_id,weekday,start_time,end_time,timezone,slot_interval_minutes,active) values(p_id,v_weekday,v_start,v_break_start,'Europe/Prague',30,true);end if;
     if v_break_end<v_end then insert into public.beauty_availability_rules(profile_id,weekday,start_time,end_time,timezone,slot_interval_minutes,active) values(p_id,v_weekday,v_break_end,v_end,'Europe/Prague',30,true);end if;
   end if;
 end loop;
 -- Existing two-stage confirmation checks the registered owner, grants role only
 -- on final approval, sends existing private notifications and never publishes.
 select * into tr from public.go_irl_admin_prepare_master001_owner_confirmation(p_id,u.user_key,public.go_irl_master001_handoff_revision(p_id),p_token_hash,p_superadmin_user_key);
 if not found or tr.status is distinct from 'prepared' or tr.transfer_id is null then raise exception 'owner_confirmation_not_prepared' using errcode='40001';end if;
 update public.master001_crm_drafts x set profile_id=p_id,candidate_id=p_candidate_id,transfer_id=tr.transfer_id,provisioned_at=now() where x.request_id=p_request_id;
 insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata)
 values(p_superadmin_user_key,'master001.crm_draft_provisioned','beauty_professional_profile',p_id::text,jsonb_build_object('request_id',p_request_id,'transfer_id',tr.transfer_id,'requested_mode',d.requested_mode));
 return query select 'provisioned'::text,p_request_id,d.source_hash,p_id,tr.transfer_id,tr.expires_at;
end;$$;

revoke all on function public.go_irl_admin_master001_crm_draft_status(text,text) from public,anon,authenticated;
revoke all on function public.go_irl_admin_master001_crm_prepare(text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.go_irl_admin_master001_crm_candidate(uuid,text) from public,anon,authenticated;
revoke all on function public.go_irl_admin_master001_crm_provision(text,text,text,uuid,uuid,timestamptz,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.go_irl_admin_master001_crm_draft_status(text,text) to service_role;
grant execute on function public.go_irl_admin_master001_crm_prepare(text,text,text,text,text) to service_role;
grant execute on function public.go_irl_admin_master001_crm_candidate(uuid,text) to service_role;
grant execute on function public.go_irl_admin_master001_crm_provision(text,text,text,uuid,uuid,timestamptz,text,jsonb,text) to service_role;
notify pgrst,'reload schema';
commit;
