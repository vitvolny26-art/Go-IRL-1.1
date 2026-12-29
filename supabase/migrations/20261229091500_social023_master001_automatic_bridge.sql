-- SOCIAL023: event-based MASTER001 -> SOCIAL022, manual accepted-consent adoption,
-- and private Telegram superadmin moderation. Disabled until exact release verified.
-- No backfill, no new bot/cron, no automatic consent or publication approval.
do $preflight$
begin
 if (select md5(prosrc) from pg_proc where oid='public.master001_queue_transfer_notice(uuid)'::regprocedure) <> '313045c9e11947a219dd5c1732c004bf'
 or (select md5(prosrc) from pg_proc where oid='public.go_irl_decide_beauty_workspace_owner_transfer(uuid,text,text)'::regprocedure) <> '3c89d387c7f3babffd43652fca952338'
 or (select md5(prosrc) from pg_proc where oid='public.int009_social022_consent_event()'::regprocedure) <> '39b7800ebfcef073a682c38f9da1f55d'
 or (select md5(prosrc) from pg_proc where oid='public.int009_social022_queue_profile()'::regprocedure) <> '01d5f2a4dfcbdeb9b56c86a6584dfcab'
 or (select md5(prosrc) from pg_proc where oid='public.int009_social022_review_source(uuid)'::regprocedure) <> 'c643f4b9c9b7d5afba1524cd37dd8eea'
 then raise exception 'social023_base_drift';end if;
end;$preflight$;

create table public.int009_social023_control(singleton boolean primary key default true check(singleton),enabled boolean not null default false);
alter table public.int009_social023_control enable row level security;
revoke all on public.int009_social023_control from public,anon,authenticated,service_role;
insert into public.int009_social023_control(singleton) values(true);
create function public.int009_social023_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.int009_social023_control where singleton),false)
$$;
revoke all on function public.int009_social023_enabled() from public,anon,authenticated,service_role;
grant execute on function public.int009_social023_enabled() to service_role;
create function public.int009_social023_configure(p_enabled boolean,p_admin text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform public.go_irl_beauty_assert_superadmin(p_admin);
 if p_enabled is null or (p_enabled and (not public.int009_social022_enabled() or not public.master001_notifications_enabled())) then raise exception 'social023_predecessor_required';end if;
 update public.int009_social023_control set enabled=p_enabled where singleton;
 return p_enabled;
end;$$;
revoke all on function public.int009_social023_configure(boolean,text) from public,anon,authenticated,service_role;
grant execute on function public.int009_social023_configure(boolean,text) to service_role;

-- A confirmation with a missing current card or incomplete services still gets waiting_card.
-- Existing SOCIAL022 candidate validation and its one-time waiting notice handle that state.
create function public.int009_social023_confirmed_profile(p_id uuid,p_owner text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.beauty_professional_profiles p
 join public.app_users u on u.user_key=p.owner_user_key and u.status='active'
 join public.user_roles ur on ur.user_key=p.owner_user_key and ur.role='professional'
 where p.id=p_id and p.owner_user_key=p_owner and p.publication_state='published' and p.management_state='master_managed'
 and p.admin_disabled_at is null and p.admin_archived_at is null and p.city_id='olomouc'
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key) is not null)
$$;
revoke all on function public.int009_social023_confirmed_profile(uuid,text) from public,anon,authenticated,service_role;

-- Only the existing verified Olomouc destination, live public master, exact current owner.
-- Auto candidate still independently verifies the current JPEG and every service before prepare.
create function public.int009_social023_eligible(p_id uuid,p_owner text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.beauty_professional_profiles p
 join public.app_users u on u.user_key=p.owner_user_key and u.status='active'
 join public.user_roles ur on ur.user_key=p.owner_user_key and ur.role='professional'
 where p.id=p_id and p.owner_user_key=p_owner and p.publication_state='published' and p.management_state='master_managed'
 and p.admin_disabled_at is null and p.admin_archived_at is null and p.city_id='olomouc'
 and p.public_location ~* '(^|[^[:alpha:]])olomouc([^[:alpha:]]|$)' and p.public_location !~* 'přerov|prerov'
 and p.slug ~ '^[a-z0-9][a-z0-9-]{1,119}$' and length(btrim(p.display_name)) between 1 and 60 and length(btrim(p.public_location)) between 1 and 70
 and p.id not in ('02509c67-a046-4489-98e5-8a354d85ffff','cae58281-85e3-4524-9c00-e966da368f46')
 and public.int009_social_016_master_owner_evidence(p.id,p.owner_user_key) is not null
 and exists(select 1 from public.beauty_professional_services s where s.profile_id=p.id and s.active and not s.archived and s.currency='CZK' and s.price_czk>0 and s.specialization in ('nails','barber','massage','hairdresser'))
 and not exists(select 1 from public.beauty_professional_services s where s.profile_id=p.id and s.active and not s.archived and s.specialization not in ('nails','barber','massage','hairdresser'))
 and (select count(distinct s.specialization) from public.beauty_professional_services s where s.profile_id=p.id and s.active and not s.archived)=1)
$$;
revoke all on function public.int009_social023_eligible(uuid,text) from public,anon,authenticated,service_role;

-- MASTER001 can confirm an already master_managed profile without editing the profile.
-- Only the actual approved transition, not historic rows, starts promotion preparation.
create function public.int009_social023_confirmation_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not public.int009_social023_enabled() or not public.int009_social022_enabled() or old.state is not distinct from new.state or new.state<>'approved'
 or new.transfer_kind<>'owner_transfer' or new.admin_requested_by_user_key is null or new.admin_selected_candidate_user_key is null
 or new.candidate_user_key is distinct from new.admin_selected_candidate_user_key or new.revoked_at is not null
 or not public.int009_social023_confirmed_profile(new.profile_id,new.candidate_user_key) then return new;end if;
 if not exists(select 1 from public.int009_social_019_feed_consent_requests r where r.profile_id=new.profile_id and public.int009_social_019_is_current(r.id))
 and not exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=new.profile_id and c.revoked_at is null and c.ends_at>now()) then
 insert into public.int009_social022_jobs(profile_id,owner_user_key) values(new.profile_id,new.candidate_user_key) on conflict do nothing;
 -- Also wakes a waiting_card job already created by the original publication trigger.
 perform public.int009_social022_wake();
 end if;
 return new;
end;$$;
revoke all on function public.int009_social023_confirmation_event() from public,anon,authenticated,service_role;
create trigger social023_confirmation_event after update of state on public.beauty_workspace_ownership_transfers for each row execute function public.int009_social023_confirmation_event();

create function public.int009_social023_adoption_attention(p_id uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare a text;
begin
 if p_reason not in ('active_job','asset_missing') then return;end if;
 select admin_user_key into a from public.int009_social022_control where singleton and enabled;
 if a is not null then perform public.int009_social021_enqueue(p_id,a,'services.promotion_consent_decided','social023-conflict:'||p_id,'/admin',jsonb_build_object(
 'ru','⚠️ Согласие мастера принято, но продвижение требует проверки очереди или файла.','uk','⚠️ Згоду отримано, але потрібно перевірити чергу або файл.','cs','⚠️ Souhlas uložen, ale je třeba zkontrolovat frontu nebo soubor.','en','⚠️ Consent recorded, but the queue or asset needs review.','pl','⚠️ Zgoda zapisana, ale kolejka lub plik wymaga sprawdzenia.','sk','⚠️ Súhlas uložený, ale treba skontrolovať front alebo súbor.'));end if;
end;$$;
revoke all on function public.int009_social023_adoption_attention(uuid,text) from public,anon,authenticated,service_role;

-- Adopt an actual accepted manually prepared lifetime consent. Never re-render or override it.
-- The existing SOCIAL022 review/rights/asset checks remain the only path to a provider post.
create function public.int009_social023_consent_bridge() returns trigger language plpgsql security definer set search_path='' as $$
declare j public.int009_social022_jobs%rowtype;
begin
 if not public.int009_social023_enabled() or not public.int009_social022_enabled() or old.consented_at is not null or new.consented_at is null
 or new.consent_version<>'meta-social-feed-only-lifetime-v1' or not public.int009_social_019_is_current(new.id)
 or not public.int009_social023_eligible(new.profile_id,new.owner_user_key)
 or not exists(select 1 from public.user_roles ur join public.app_users u on u.user_key=ur.user_key and u.status='active' where ur.user_key=new.created_by and ur.role='superadmin')
 or exists(select 1 from public.int009_social022_jobs q where q.id=new.id)
 or exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=new.profile_id and c.revoked_at is null and c.ends_at>now())
 or exists(select 1 from public.int009_meta_social_relay z where z.event_id=new.id) then return new;end if;
 if not exists(select 1 from storage.objects o where o.bucket_id='activity-share-cards' and o.name='social-consent/'||new.id||'/'||new.feed_sha256||'.jpg') then perform public.int009_social023_adoption_attention(new.id,'asset_missing');return new;end if;
 -- Safely supersede only an unstarted waiting_card with no consent/campaign. Never touch in-flight/review jobs.
 select * into j from public.int009_social022_jobs q where q.profile_id=new.profile_id and q.state not in ('done','cancelled') for update skip locked;
 if found and j.state='waiting_card' and not exists(select 1 from public.int009_social_019_feed_consent_requests r where r.id=j.id)
 and not exists(select 1 from public.int009_social_008_master_campaigns c where c.id=j.id) then
 update public.int009_social022_jobs set state='cancelled',error_code='manual_exact_consent_adopted',updated_at=now() where id=j.id and state='waiting_card';
 end if;
 if exists(select 1 from public.int009_social022_jobs q where q.profile_id=new.profile_id and q.state not in ('done','cancelled')) then
 perform public.int009_social023_adoption_attention(new.id,'active_job');
 return new;
 end if;
 insert into public.int009_social022_jobs(id,profile_id,owner_user_key,state) values(new.id,new.profile_id,new.owner_user_key,'ready_review') on conflict do nothing;
 if not found and not exists(select 1 from public.int009_social022_jobs q where q.id=new.id) then perform public.int009_social023_adoption_attention(new.id,'active_job');return new;end if;
 perform public.int009_social022_wake();return new;
end;$$;
revoke all on function public.int009_social023_consent_bridge() from public,anon,authenticated,service_role;
-- Lexical order after the original social022 consent trigger; auto jobs are therefore already ready_review.
create trigger social023_consent_bridge after update of consented_at on public.int009_social_019_feed_consent_requests for each row execute function public.int009_social023_consent_bridge();

-- No direct SELECT grants: the actual private Telegram message receipt, active exact
-- Telegram identity, current superadmin role and existing MASTER001 RPC are mandatory.
create function public.master001_telegram_decide(p_request_id uuid,p_action text,p_telegram_user_id text,p_message_id text) returns text
language plpgsql security definer set search_path='' as $$
declare t public.beauty_workspace_ownership_transfers%rowtype; a text; outcome text;
begin
 if not public.int009_social023_enabled() or not public.master001_notifications_enabled() or p_request_id is null or p_action is null or p_action not in ('approve','reject')
 or coalesce(p_telegram_user_id,'') !~ '^[1-9][0-9]{0,15}$' or coalesce(p_message_id,'') !~ '^[1-9][0-9]{0,14}$' then return 'invalid';end if;
 select q.* into t from public.beauty_workspace_ownership_transfers q where q.id=p_request_id for update;
 if not found or t.transfer_kind<>'owner_transfer' or t.admin_requested_by_user_key is null or t.admin_selected_candidate_user_key is null or t.candidate_user_key is distinct from t.admin_selected_candidate_user_key or t.revoked_at is not null then return 'invalid';end if;
 select i.user_key into a from public.event_notifications n
 join public.communication_routes cr on cr.id=n.selected_route_id and cr.user_key=n.user_key and cr.channel='telegram' and cr.readiness='ready' and cr.consent_state='granted' and cr.health_state in ('unknown','healthy')
 join public.user_provider_identities i on i.id=cr.provider_identity_id and i.user_key=n.user_key and i.provider='telegram' and i.status='active' and i.provider_user_id=p_telegram_user_id
 join public.app_users u on u.user_key=i.user_key and u.status='active' join public.user_roles ur on ur.user_key=i.user_key and ur.role='superadmin'
 where n.delivery_key='master001-owner:'||t.id||':claimed' and n.user_key=t.admin_requested_by_user_key and n.kind='services.master001_owner_confirmation' and n.provider='telegram' and n.status='sent' and n.provider_message_id=p_message_id;
 if a is null then return 'invalid';end if;
 if t.state='approved' and p_action='approve' then return 'approved';end if;
 if t.state='rejected' and p_action='reject' then return 'rejected';end if;
 if t.state<>'pending_superadmin' or t.expires_at<=now() then return 'not_decidable';end if;
 select d.status into outcome from public.go_irl_decide_beauty_workspace_owner_transfer(t.id,p_action,a) d;
 return coalesce(outcome,'invalid');
end;$$;
revoke all on function public.master001_telegram_decide(uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.master001_telegram_decide(uuid,text,text,text) to service_role;

-- Preserve existing outbox function except adding a capability-bound flag to the admin notice.
-- Public display name disambiguates multiple simultaneous cabinet requests; never include private profile data.
do $notice$
declare d text; needle text; replacement text;
begin
 select pg_get_functiondef('public.master001_queue_transfer_notice(uuid)'::regprocedure) into d;
 needle:=' k:=''master001-owner:''||t.id||'':''||step;';
 if position(needle in d)=0 then raise exception 'social023_notice_anchor';end if;
 replacement:=' if step=''claimed'' and public.int009_social023_enabled() then
  select coalesce(jsonb_object_agg(v.key,v.value||coalesce(case when p.publication_state=''published'' and length(btrim(p.display_name))>0 then '' [''||left(p.display_name,60)||'']'' end,'''')||chr(10)||
 case v.key when ''ru'' then ''Кабинеты на проверку: '' when ''uk'' then ''Кабінети на перевірку: '' when ''cs'' then ''Kabinety ke kontrole: '' when ''pl'' then ''Gabinety do sprawdzenia: '' when ''sk'' then ''Kabinety na kontrolu: '' else ''Workspaces to review: '' end||
 (select count(*)::text from public.beauty_workspace_ownership_transfers q where q.admin_requested_by_user_key=recipient and q.state=''pending_superadmin'' and q.revoked_at is null and q.expires_at>now())||
 case v.key when ''ru'' then '' · Посты в очереди: '' when ''uk'' then '' · Дописи в черзі: '' when ''cs'' then '' · Příspěvky ve frontě: '' when ''pl'' then '' · Posty w kolejce: '' when ''sk'' then '' · Príspevky vo fronte: '' else '' · Posts queued: '' end||
 (select count(*)::text from public.int009_social022_jobs q where q.state in (''ready_review'',''dispatching'',''review_pending''))),title) into title from jsonb_each_text(title) v left join public.beauty_professional_profiles p on p.id=t.profile_id;
 end if;'||chr(10)||needle;
 execute replace(d,needle,replacement);
 select pg_get_functiondef('public.master001_queue_transfer_notice(uuid)'::regprocedure) into d;
 needle:='jsonb_build_object(''ownerRequestId'',t.id,''openPath'',destination,''title'',title)';
 if position(needle in d)=0 then raise exception 'social023_notice_payload_anchor';end if;
 execute replace(d,needle,'jsonb_build_object(''ownerRequestId'',t.id,''openPath'',destination,''title'',title,''master001DecisionEnabled'',step=''claimed'' and public.int009_social023_enabled())');
end;$notice$;
