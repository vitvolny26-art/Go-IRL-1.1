-- MASTER001 M08: transfer a published cabinet only if existing feed is fully
-- verified and the selected Google recipient separately accepts keeping it.
-- No publication, provider call, data backfill, or historical row deletion.
begin;
create table public.master001_handoff_feed_retention (
 transfer_id uuid primary key references public.beauty_workspace_ownership_transfers(id) on delete restrict,
 profile_id uuid not null references public.beauty_professional_profiles(id) on delete restrict,
 campaign_id uuid not null references public.int009_social_008_master_campaigns(id) on delete restrict,
 candidate_user_key text not null references public.app_users(user_key) on delete restrict,
 revision text not null, feed_sha256 text not null check(feed_sha256 ~ '^[0-9a-f]{64}$'),
 caption_sha256 text not null check(caption_sha256 ~ '^[0-9a-f]{64}$'),
 accepted_at timestamptz not null default now(), activated_at timestamptz,
 retention_fingerprint text, revoked_at timestamptz,
 check ((activated_at is null and retention_fingerprint is null) or (activated_at is not null and retention_fingerprint ~ '^[0-9a-f]{64}$'))
);
create unique index master001_handoff_feed_one_activated on public.master001_handoff_feed_retention(campaign_id) where activated_at is not null;
alter table public.master001_handoff_feed_retention enable row level security;
revoke all on public.master001_handoff_feed_retention from public,anon,authenticated,service_role;

-- Completed removal receipts are historical, not private client activity.
-- An active or unresolved legacy placement still blocks transfer.
create function public.master001_social_campaign_retired(p_campaign uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.int009_social_008_master_campaigns c where c.id=p_campaign
 and (c.revoked_at is not null or c.ends_at<=now())
 and not exists(select 1 from public.int009_meta_social_relay r where r.event_id=c.id and
   (r.status not in ('removed','expired_verified','cancelled') or (r.status='cancelled' and r.provider_id is not null)
    or (r.status in ('removed','expired_verified') and r.removed_at is null)))
 and not exists(select 1 from public.int009_meta_pilot_placements x where x.event_id in (c.id,c.profile_id) and x.status not in ('removed','expired_verified','cancelled')))
$$;
revoke all on function public.master001_social_campaign_retired(uuid) from public,anon,authenticated,service_role;

-- Only the existing feed-only lifetime contract and exact readback 2/2.
-- Any ambiguous history, unfinished job, legacy promotion or private history fails closed.
create function public.master001_completed_feed_for_handoff(p_id uuid)
returns table(campaign_id uuid,revision text,feed_sha256 text,caption_sha256 text,caption text)
language sql stable security definer set search_path='' as $$
 select c.id,g.revision,r.feed_sha256,r.caption_sha256,r.caption
 from public.int009_social_008_master_campaigns c
 join public.int009_social_019_feed_consent_requests r on r.id=c.id and r.profile_id=c.profile_id
 join public.beauty_professional_profiles p on p.id=c.profile_id
 join lateral (
   select min(x.revision) revision from public.int009_meta_social_relay x where x.event_id=c.id
   having count(*)=4 and count(distinct x.revision)=1 and count(distinct x.placement)=4
   and count(*) filter(where x.placement in ('facebook_feed','instagram_feed') and x.status='published' and x.provider_id ~ '^[0-9]{5,30}(_[0-9]{5,30})?$' and x.published_at is not null and x.removed_at is null and x.expires_at>now())=2
   and count(*) filter(where x.placement in ('facebook_story','instagram_story') and x.status='cancelled' and x.provider_id is null and x.published_at is null)=2
   and bool_and(coalesce(x.approval_manifest->>'sourceKind'='master' and x.approval_manifest->'preparedFeed'='true'::jsonb
      and x.approval_manifest->>'feedSha256'=r.feed_sha256 and encode(sha256(convert_to(x.approval_manifest->>'caption','UTF8')),'hex')=r.caption_sha256
      and x.event_expires_at='9999-12-31T00:00:00Z'::timestamptz,false))
 ) g on true
 where c.profile_id=p_id and p.publication_state='published' and p.management_state='master_managed'
 and c.consent_version='meta-social-feed-only-lifetime-v1' and c.revoked_at is null and c.ends_at>now()
 and r.owner_user_key=p.owner_user_key and r.consented_at is not null and public.int009_social_019_is_current(r.id)
 and (select count(*) from public.int009_social_008_master_campaigns z where z.profile_id=p_id and not public.master001_social_campaign_retired(z.id))=1
 and exists(select 1 from public.int009_social_017_prepared_feed_source(c.id) s
   where not exists(select 1 from public.int009_meta_social_relay x where x.event_id=c.id
     and (s.card->>'sourceFingerprint' is distinct from x.approval_manifest->>'sourceFingerprint'
       or s.card->>'catalogFingerprint' is distinct from x.approval_manifest->>'catalogFingerprint')))
 and exists(select 1 from storage.objects o where o.bucket_id='activity-share-cards' and o.name='social-consent/'||r.id::text||'/'||r.feed_sha256||'.jpg')
 and not exists(select 1 from public.int009_social022_jobs j where j.profile_id=p_id and j.state not in ('done','cancelled'))
$$;
revoke all on function public.master001_completed_feed_for_handoff(uuid) from public,anon,authenticated,service_role;

-- Keep the old guard for archive and same-owner confirmation. Relax only
-- targeted different-owner transfer, and only the single proven campaign.
create function public.master001_transfer_block_reason(p_id uuid,p_exclude uuid default null)
returns text language sql stable security definer set search_path='' as $$
 select case
 when exists(select 1 from public.beauty_workspace_ownership_transfers t where t.profile_id=p_id and t.id is distinct from p_exclude and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now()) then 'transfer_active'
 when exists(select 1 from public.masters002_booking_dispatches b where b.master_id=p_id::text)
 or exists(select 1 from public.beauty_bookings b where b.profile_id=p_id)
 or exists(select 1 from public.beauty_booking_waitlist_entries b where b.profile_id=p_id)
 or exists(select 1 from public.beauty_google_calendar_connections b where b.profile_id=p_id)
 or exists(select 1 from public.beauty_google_calendar_events b where b.profile_id=p_id)
 or exists(select 1 from public.beauty_time_blocks b where b.profile_id=p_id)
 or exists(select 1 from public.beauty_visit_feedback b where b.profile_id=p_id)
 or exists(select 1 from public.int009_social_016_master_launch_intents b where b.profile_id=p_id)
 or exists(select 1 from public.int009_social022_jobs b where b.profile_id=p_id and b.state not in ('done','cancelled'))
 or exists(select 1 from public.int009_social_019_feed_consent_requests b where b.profile_id=p_id and public.int009_social_019_is_current(b.id) and not exists(select 1 from public.int009_social_008_master_campaigns c where c.id=b.id))
 or (exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=p_id and not public.master001_social_campaign_retired(c.id)) and not exists(select 1 from public.master001_completed_feed_for_handoff(p_id)))
 then 'private_activity_exists' else null end
$$;
revoke all on function public.master001_transfer_block_reason(uuid,uuid) from public,anon,authenticated,service_role;

-- Recipient-facing RPCs recognize only a trusted Google session and the exact
-- selected recipient; the link's opaque token is hashed in the browser.
create function public.master001_handoff_google_actor()
returns text language plpgsql stable security definer set search_path='' as $$
declare a text:=public.go_irl_auth_user_key();
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or auth.jwt()->>'go_irl_auth_provider' is distinct from 'google'
 or not exists(select 1 from public.app_users u join public.user_provider_identities i on i.user_key=u.user_key and i.status='active' and i.provider='google' where u.id=auth.uid() and u.user_key=a and u.status='active') then raise exception 'master001_feed_auth' using errcode='42501';end if;
 return a;
end;$$;
revoke all on function public.master001_handoff_google_actor() from public,anon,authenticated,service_role;

create function public.master001_get_handoff_feed_offer(p_request_id uuid,p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a text:=public.master001_handoff_google_actor(); t public.beauty_workspace_ownership_transfers%rowtype; f record;
begin
 if (p_request_id is null)=(p_token_hash is null) then raise exception 'master001_feed_invalid';end if;
 select * into t from public.beauty_workspace_ownership_transfers x where (x.id=p_request_id or x.token_hash=p_token_hash);
 if not found or (t.admin_selected_candidate_user_key is not null and t.admin_selected_candidate_user_key<>a)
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
end;$$;
revoke all on function public.master001_get_handoff_feed_offer(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.master001_get_handoff_feed_offer(uuid,text) to authenticated;

create function public.master001_accept_handoff_feed(p_transfer_id uuid,p_campaign_id uuid,p_feed_hash text,p_caption_hash text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a text:=public.master001_handoff_google_actor();t public.beauty_workspace_ownership_transfers%rowtype;f record; inserted boolean;
begin
 select * into t from public.beauty_workspace_ownership_transfers x where x.id=p_transfer_id for update;
 if not found or t.admin_selected_candidate_user_key is distinct from a or t.admin_requested_by_user_key is null or t.admin_same_owner_confirmation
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
end;$$;
revoke all on function public.master001_accept_handoff_feed(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.master001_accept_handoff_feed(uuid,uuid,text,text) to authenticated;

-- Activated only by the checked ownership transaction, not by accepting a link.
create function public.master001_activate_handoff_feed()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.owner_user_key is distinct from old.owner_user_key then
 update public.master001_handoff_feed_retention k set activated_at=now(),retention_fingerprint=public.int009_social_019_catalog_fingerprint(new.id)
 from public.beauty_workspace_ownership_transfers t where t.id=k.transfer_id and k.profile_id=new.id and k.candidate_user_key=new.owner_user_key and t.state='pending_superadmin' and t.requested_by_user_key=old.owner_user_key and t.candidate_user_key=new.owner_user_key and k.activated_at is null and k.revoked_at is null and not public.master001_social_campaign_retired(k.campaign_id);
 end if;return new;
end;$$;
revoke all on function public.master001_activate_handoff_feed() from public,anon,authenticated,service_role;
create trigger master001_activate_handoff_feed after update of owner_user_key on public.beauty_professional_profiles for each row execute function public.master001_activate_handoff_feed();

-- This is permission to KEEP the two exact published receipts, not source
-- approval, campaign enrollment or permission to create/repost anything.
create function public.master001_retained_feed_is_current(p_campaign uuid,p_revision text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.master001_handoff_feed_retention k
 join public.beauty_workspace_ownership_transfers t on t.id=k.transfer_id and t.profile_id=k.profile_id and t.state='approved' and t.candidate_user_key=k.candidate_user_key
 join public.beauty_professional_profiles p on p.id=k.profile_id and p.owner_user_key=k.candidate_user_key
 join public.int009_social_019_feed_consent_requests r on r.id=k.campaign_id and r.profile_id=k.profile_id and r.feed_sha256=k.feed_sha256 and r.caption_sha256=k.caption_sha256
 join public.app_users u on u.user_key=p.owner_user_key and u.status='active'
 where k.campaign_id=p_campaign and k.revision=p_revision and k.activated_at is not null and k.revoked_at is null
 and p.publication_state='published' and p.management_state='master_managed' and p.admin_archived_at is null and p.admin_disabled_at is null
 and r.revoked_at is null and r.superseded_at is null and r.consented_at is not null
 and k.retention_fingerprint=public.int009_social_019_catalog_fingerprint(p.id))
$$;
revoke all on function public.master001_retained_feed_is_current(uuid,text) from public,anon,authenticated,service_role;

-- Keep the previous owner request inaccessible. New owner can view/revoke a
-- separate retention acknowledgement, never the previous owner's authorization.
create function public.master001_my_retained_feed(p_slug text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a text:=public.go_irl_auth_user_key(); k record;
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or not exists(select 1 from public.app_users u where u.id=auth.uid() and u.user_key=a and u.status='active') then raise exception 'master001_feed_auth' using errcode='42501';end if;
 select x.*,r.caption into k from public.master001_handoff_feed_retention x join public.beauty_professional_profiles p on p.id=x.profile_id and p.owner_user_key=a
 join public.int009_social_019_feed_consent_requests r on r.id=x.campaign_id
 where p.slug=p_slug and x.candidate_user_key=a and x.activated_at is not null order by x.activated_at desc limit 1;
 if not found then return null;end if;
 return jsonb_build_object('transferId',k.transfer_id,'campaignId',k.campaign_id,'feedSha256',k.feed_sha256,'captionSha256',k.caption_sha256,'caption',k.caption,'revoked',k.revoked_at is not null,'current',public.master001_retained_feed_is_current(k.campaign_id,k.revision));
end;$$;
revoke all on function public.master001_my_retained_feed(text) from public,anon,authenticated,service_role;
grant execute on function public.master001_my_retained_feed(text) to authenticated;

create function public.master001_revoke_retained_feed(p_transfer_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare a text:=public.go_irl_auth_user_key();
begin
 if auth.uid() is null or auth.jwt()->>'iss' is distinct from 'go-irl-supabase-edge' or not exists(select 1 from public.app_users u where u.id=auth.uid() and u.user_key=a and u.status='active') then raise exception 'master001_feed_auth' using errcode='42501';end if;
 update public.master001_handoff_feed_retention k set revoked_at=now() where k.transfer_id=p_transfer_id and k.activated_at is not null and k.revoked_at is null and k.candidate_user_key=a and exists(select 1 from public.beauty_professional_profiles p where p.id=k.profile_id and p.owner_user_key=a);
 if found then
 insert into public.audit_log(actor_user_key,action,entity_type,entity_id,metadata) values(a,'master001.existing_feed_retention.revoked','beauty_workspace_ownership_transfer',p_transfer_id::text,jsonb_build_object('reason','owner_withdrew_retention'));
 elsif not exists(select 1 from public.master001_handoff_feed_retention k join public.beauty_professional_profiles p on p.id=k.profile_id and p.owner_user_key=a where k.transfer_id=p_transfer_id and k.candidate_user_key=a and k.activated_at is not null and k.revoked_at is not null) then
 raise exception 'master001_feed_conflict' using errcode='42501';
 end if;
 return true;
end;$$;
revoke all on function public.master001_revoke_retained_feed(uuid) from public,anon,authenticated,service_role;
grant execute on function public.master001_revoke_retained_feed(uuid) to authenticated;

-- Candidate can download only exact already-published prior card during
-- targeted request; current retained owner can inspect that same card.
create function public.master001_handoff_feed_asset_allowed(p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and auth.jwt()->>'iss'='go-irl-supabase-edge'
 and exists(select 1 from public.app_users u where u.id=auth.uid() and u.user_key=public.go_irl_auth_user_key() and u.status='active') and (
 exists(select 1 from public.beauty_workspace_ownership_transfers t cross join lateral public.master001_completed_feed_for_handoff(t.profile_id) f
 where t.admin_selected_candidate_user_key=public.go_irl_auth_user_key() and auth.jwt()->>'go_irl_auth_provider'='google'
 and t.admin_requested_by_user_key is not null and not t.admin_same_owner_confirmation and t.state in ('pending_candidate','pending_superadmin') and t.revoked_at is null and t.expires_at>now()
 and p_path='social-consent/'||f.campaign_id::text||'/'||f.feed_sha256||'.jpg')
 or exists(select 1 from public.master001_handoff_feed_retention k join public.beauty_professional_profiles p on p.id=k.profile_id and p.owner_user_key=k.candidate_user_key
 where k.candidate_user_key=public.go_irl_auth_user_key() and k.activated_at is not null and p_path='social-consent/'||k.campaign_id::text||'/'||k.feed_sha256||'.jpg'))
$$;
revoke all on function public.master001_handoff_feed_asset_allowed(text) from public,anon,authenticated,service_role;
grant execute on function public.master001_handoff_feed_asset_allowed(text) to authenticated;
create policy master001_handoff_feed_exact_asset on storage.objects for select to authenticated using(bucket_id='activity-share-cards' and public.master001_handoff_feed_asset_allowed(name));

-- No duplicate campaigns while the previously approved posts remain live,
-- even after withdrawal while DEL000 is verifying removal.
create function public.master001_retained_feed_unremoved(p_profile uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.master001_handoff_feed_retention k join public.int009_meta_social_relay r on r.event_id=k.campaign_id and r.revision=k.revision
 where k.profile_id=p_profile and k.activated_at is not null and r.status not in ('removed','expired_verified','cancelled'))
$$;
revoke all on function public.master001_retained_feed_unremoved(uuid) from public,anon,authenticated,service_role;
create function public.master001_prevent_retained_feed_duplication()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.master001_retained_feed_unremoved(new.profile_id) then
   if tg_table_name='int009_social022_jobs' then return null;end if;
   raise exception 'master001_retained_feed_still_published' using errcode='42501';
 end if;return new;
end;$$;
revoke all on function public.master001_prevent_retained_feed_duplication() from public,anon,authenticated,service_role;
create trigger master001_no_duplicate_retained_job before insert on public.int009_social022_jobs for each row execute function public.master001_prevent_retained_feed_duplication();
create trigger master001_no_duplicate_retained_campaign before insert on public.int009_social_008_master_campaigns for each row execute function public.master001_prevent_retained_feed_duplication();
CREATE OR REPLACE FUNCTION public.go_irl_admin_list_master001_handoff_cabinets(p_superadmin_user_key text, p_query text DEFAULT ''::text)
 RETURNS TABLE(profile_id uuid, slug text, display_name text, publication_state text, management_state text, owner_user_key text, owner_label text, revision timestamp with time zone, block_reason text, profession text, created_at timestamp with time zone, owner_identifiers jsonb, pending_transfer_id uuid, pending_transfer_state text, admin_disabled_at timestamp with time zone, admin_archived_at timestamp with time zone, admin_disabled_reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_query text:=lower(btrim(coalesce(p_query,'')));
begin
  perform public.go_irl_beauty_assert_superadmin(p_superadmin_user_key);
  if char_length(v_query)>180 then return;end if;
  return query select p.id,p.slug,p.display_name,p.publication_state,p.management_state,p.owner_user_key,
    coalesce(nullif(concat_ws(' ',u.first_name,u.last_name),''),nullif(u.username,''),p.owner_user_key),
    public.go_irl_master001_handoff_revision(p.id),public.master001_transfer_block_reason(p.id,null),
    coalesce((select s.specialization from public.beauty_professional_services s where s.profile_id=p.id and s.active and not s.archived order by s.sort_order,s.id limit 1),'unknown'),
    p.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('provider',i.provider,'username',i.provider_username,'email_hint',case when i.provider_email like '%@%' then left(i.provider_email,1)||'***@'||split_part(i.provider_email,'@',2) end) order by i.provider) from public.user_provider_identities i where i.user_key=p.owner_user_key and i.status='active'),'[]'::jsonb),
    t.id,t.state,p.admin_disabled_at,p.admin_archived_at,p.admin_disabled_reason
  from public.beauty_professional_profiles p join public.app_users u on u.user_key=p.owner_user_key
  left join lateral (select tr.id,tr.state from public.beauty_workspace_ownership_transfers tr where tr.profile_id=p.id and tr.state in ('pending_candidate','pending_superadmin') and tr.revoked_at is null and tr.expires_at>now() limit 1) t on true
  where v_query='' or position(v_query in lower(concat_ws(' ',p.display_name,p.slug,p.id::text,u.first_name,u.last_name,u.username,p.owner_user_key)))>0
    or exists(select 1 from public.user_provider_identities i where i.user_key=p.owner_user_key and i.status='active' and (lower(coalesce(i.provider_email,''))=v_query or position(trim(leading '@' from v_query) in lower(coalesce(i.provider_username,'')))>0))
  order by case when p.publication_state='draft' then 0 else 1 end,lower(p.display_name),p.id;
end;$function$;

CREATE OR REPLACE FUNCTION public.go_irl_admin_prepare_master001_handoff(p_profile_id uuid, p_expected_owner text, p_expected_revision timestamp with time zone, p_candidate_id uuid, p_token_hash text, p_superadmin_user_key text)
 RETURNS TABLE(status text, transfer_id uuid, profile_id uuid, expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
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
  v_block:=public.master001_transfer_block_reason(p_profile_id,null);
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
  if not exists(select 1 from public.user_provider_identities i where i.user_key=new.owner_user_key and i.status='active' and i.provider='google') then raise exception 'master001_handoff_candidate_unavailable' using errcode='42501';end if;
  if new.owner_user_key is distinct from old.owner_user_key and exists(select 1 from public.int009_social_008_master_campaigns c where c.profile_id=old.id and not public.master001_social_campaign_retired(c.id)) then
    select * into v_feed from public.master001_completed_feed_for_handoff(old.id);
    if not found or not exists(select 1 from public.master001_handoff_feed_retention k where k.transfer_id=v_transfer.id and k.profile_id=old.id and k.candidate_user_key=new.owner_user_key and k.campaign_id=v_feed.campaign_id and k.revision=v_feed.revision and k.feed_sha256=v_feed.feed_sha256 and k.caption_sha256=v_feed.caption_sha256 and k.activated_at is null and k.revoked_at is null) then
      raise exception 'master001_handoff_feed_consent_required' using errcode='42501';
    end if;
  end if;
  return new;
end;$function$;

CREATE OR REPLACE FUNCTION public.int009_social_017_reconcile_prepared()
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
 SET "TimeZone" TO 'UTC'
AS $function$
declare changed integer;
begin
 with invalid as (
 select distinct r.event_id,r.revision
 from public.int009_meta_social_relay r
 where r.approval_manifest->>'sourceKind'='master' and r.approval_manifest->'preparedFeed'='true'::jsonb
 and (r.status in ('queued','uploaded') or (r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') and r.expires_at>now()))
 and not (r.status='published' and r.placement in ('facebook_feed','instagram_feed') and public.master001_retained_feed_is_current(r.event_id,r.revision))
 and not exists (select 1 from public.int009_social_017_prepared_feed_source(r.event_id) x where x.card->>'sourceFingerprint'=r.approval_manifest->>'sourceFingerprint' and x.card->>'catalogFingerprint'=r.approval_manifest->>'catalogFingerprint' and x.card->>'feedSha256'=r.approval_manifest->>'feedSha256')
 )
 update public.int009_meta_social_relay r set
 status=case when r.status in ('queued','uploaded') and r.provider_id is null then 'cancelled' else r.status end,
 expires_at=case when r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') then least(r.expires_at,now()) else r.expires_at end,
 updated_at=now()
 from invalid i where r.event_id=i.event_id and r.revision=i.revision and (
 (r.status in ('queued','uploaded') and r.provider_id is null) or
 (r.placement in ('facebook_feed','instagram_feed') and r.status in ('published','published_pending_verification') and r.expires_at>now()));
 get diagnostics changed=row_count;
 return changed;
end;$function$;
notify pgrst,'reload schema';
commit;
