// MASTER001 retained-feed handoff: isolated PostgreSQL-WASM, no external calls.
// Invoke with PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node scripts/qa/master001-published-feed-handoff-local.mjs
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite(); const root=fileURLToPath(new URL('../../',import.meta.url)); const read=p=>readFileSync(root+p,'utf8');
const old=read('supabase/migrations/20260830114500_beauty_workspace_owner_transfer.sql');const lifecycle=read('supabase/migrations/20260903120000_grooming018j_beauty_cabinet_lifecycle.sql');const master=read('supabase/migrations/20261227140000_master001_admin_selected_cabinet_handoff.sql');const social=read('supabase/migrations/20261226142000_int009_social_016_master_launch.sql');
function def(s,name){const a=s.indexOf('create or replace function public.'+name+'(');const b=s.indexOf('\nrevoke all on function public.'+name,a);assert(a>=0&&b>a);return s.slice(a,b);}
await db.exec(`create role anon;create role authenticated;create role service_role; create table public.app_users(id uuid primary key default gen_random_uuid(),user_key text unique not null,status text not null);create table public.user_roles(user_key text primary key,role text,note text,updated_at timestamptz default now());create table public.user_provider_identities(user_key text,provider text,status text);create table public.beauty_professional_profiles(id uuid primary key default gen_random_uuid(),owner_user_key text not null,management_state text not null,management_updated_at timestamptz,updated_at timestamptz not null default now(),admin_archived_at timestamptz,admin_disabled_at timestamptz);create table public.beauty_share_cards(profile_id uuid,updated_at timestamptz);create table public.audit_log(actor_user_key text,action text,entity_type text,entity_id text,metadata jsonb);create table public.masters002_booking_dispatches(master_id text);create table public.beauty_bookings(profile_id uuid);create table public.beauty_booking_waitlist_entries(profile_id uuid);create table public.beauty_google_calendar_connections(profile_id uuid);create table public.beauty_google_calendar_events(profile_id uuid);create table public.beauty_time_blocks(profile_id uuid);create table public.beauty_visit_feedback(profile_id uuid);create table public.int009_social_016_master_launch_intents(profile_id uuid);create table public.int009_social_008_master_campaigns(profile_id uuid);create table public.beauty_master_onboarding_claims(id uuid,claimed_profile_id uuid,claimed_by_user_key text,claimed_at timestamptz,revoked_at timestamptz);create function public.go_irl_beauty_assert_superadmin(a text) returns void language plpgsql as $$begin if a<>'admin' then raise exception 'not_superadmin';end if;end$$; create function public.go_irl_beauty_workspace_revision(a uuid) returns timestamptz language sql as $$select updated_at from public.beauty_professional_profiles where id=a$$;`);
await db.exec(old.slice(old.indexOf('create table if not exists public.beauty_workspace_ownership_transfers'),old.indexOf('create or replace function public.go_irl_request_beauty_workspace_owner_transfer')));
await db.exec(lifecycle.slice(lifecycle.indexOf('alter table public.beauty_workspace_ownership_transfers\n  add column'),lifecycle.indexOf('create index if not exists beauty_workspace_owner_transfer_kind_profile_idx')));
await db.exec(master.slice(master.indexOf('alter table public.beauty_workspace_ownership_transfers\n  add column'),master.indexOf('alter table public.beauty_professional_profiles add column')));
for(const name of ['go_irl_master001_handoff_block_reason','go_irl_master001_handoff_revision','go_irl_admin_prepare_master001_handoff','go_irl_claim_beauty_workspace_owner_transfer','go_irl_master001_guard_targeted_handoff','go_irl_admin_revoke_master001_handoff'])await db.exec(def(master,name));
await db.exec('create trigger master001_guard_targeted_handoff before update of owner_user_key on public.beauty_professional_profiles for each row execute function public.go_irl_master001_guard_targeted_handoff();');await db.exec(def(lifecycle,'go_irl_decide_beauty_workspace_owner_transfer'));
let a=social.indexOf('create function public.int009_social_016_master_owner_evidence('),b=social.indexOf('\nrevoke all on function public.int009_social_016_master_owner_evidence',a);await db.exec(social.slice(a,b));
await db.exec(read('supabase/migrations/20261228210000_master001_current_owner_confirmation.sql'));
await db.exec(read('supabase/migrations/20261229081000_master001_existing_managed_owner_confirmation.sql'));
// Minimal isolated social and auth schema, with real ownership RPCs and actual
// new migration. Canonical-source helper mocked only as deterministic fixture.
await db.exec(`
create schema auth;create schema storage;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('fixture.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('iss','go-irl-supabase-edge','aud','authenticated','role','authenticated','go_irl_auth_provider',current_setting('fixture.provider',true),'go_irl_telegram_id',nullif(current_setting('fixture.telegram_id',true),'')::bigint)$$;
create function public.go_irl_auth_user_key() returns text language sql stable as $$select nullif(current_setting('fixture.user',true),'')$$;
alter table public.app_users add column first_name text,add column last_name text,add column username text;
alter table public.user_provider_identities add column provider_username text,add column provider_email text,add column id uuid default gen_random_uuid() primary key,add column provider_user_id text,add column provider_display_name text;
alter table public.beauty_professional_profiles add column slug text default 'fixture',add column display_name text default 'QA',add column publication_state text default 'published',add column created_at timestamptz default now(),add column admin_disabled_reason text;
create table public.beauty_professional_services(id uuid default gen_random_uuid(),profile_id uuid,specialization text,active boolean,archived boolean,sort_order int,updated_at timestamptz);
alter table public.int009_social_008_master_campaigns add column id uuid default gen_random_uuid() primary key,add column consent_version text,add column revoked_at timestamptz,add column ends_at timestamptz;
create table public.int009_social_019_feed_consent_requests(id uuid primary key,profile_id uuid,owner_user_key text,feed_sha256 text,caption_sha256 text,caption text,consented_at timestamptz,revoked_at timestamptz,superseded_at timestamptz,terminated_at timestamptz,consent_version text);
create table public.int009_social022_jobs(id uuid default gen_random_uuid(),profile_id uuid,state text);
create table public.int009_meta_social_relay(event_id uuid,revision text,placement text,status text,provider_id text,published_at timestamptz,removed_at timestamptz,expires_at timestamptz,event_expires_at timestamptz,approval_manifest jsonb,updated_at timestamptz default now());
create table public.int009_meta_pilot_placements(event_id uuid,status text);
create table storage.objects(bucket_id text,name text);
alter table storage.objects enable row level security;
create function public.int009_social_019_catalog_fingerprint(p_id uuid) returns text language sql stable as $$select encode(sha256(convert_to(jsonb_build_array(p.slug,p.display_name,p.updated_at)::text,'UTF8')),'hex') from public.beauty_professional_profiles p where p.id=p_id$$;
create function public.int009_social_019_is_current(p_id uuid) returns boolean language sql stable as $$select exists(select 1 from public.int009_social_019_feed_consent_requests r join public.beauty_professional_profiles p on p.id=r.profile_id and p.owner_user_key=r.owner_user_key where r.id=p_id and r.revoked_at is null and r.terminated_at is null and r.superseded_at is null and p.publication_state='published')$$;
create function public.int009_social_017_prepared_feed_source(p_id uuid) returns table(card jsonb) language sql stable as $$select jsonb_build_object('sourceFingerprint','source','catalogFingerprint','catalog','feedSha256',r.feed_sha256) from public.int009_social_019_feed_consent_requests r where r.id=p_id and public.int009_social_019_is_current(r.id)$$;
create function public.fixture_touch_profile() returns trigger language plpgsql as $$begin new.updated_at=now();return new;end$$;
create trigger beauty_professional_profiles_touch_updated_at before update on public.beauty_professional_profiles for each row execute function public.fixture_touch_profile();
create function public.fixture_terminate() returns trigger language plpgsql as $$begin if old.owner_user_key<>new.owner_user_key then update public.int009_social_019_feed_consent_requests set terminated_at=now() where profile_id=new.id;update public.int009_social_008_master_campaigns set revoked_at=now() where profile_id=new.id;end if;return new;end$$;
create trigger social020_terminate_on_profile after update of owner_user_key on public.beauty_professional_profiles for each row execute function public.fixture_terminate();
`);
await db.exec(read('supabase/migrations/20261229154600_master001_published_feed_handoff.sql'));
await db.exec(`
create table public.event_notifications(user_key text,activity_id uuid,kind text,payload jsonb,provider text,delivery_key text unique,status text,routing_outcome text,last_error_code text,resolved_at timestamptz);
create table public.communication_preferences(user_key text,primary_route_id uuid,state text);
create table public.communication_routes(id uuid default gen_random_uuid() primary key,user_key text,channel text,provider_identity_id uuid);
create function public.int009_social021_telegram_ready(p_user text) returns boolean language sql stable as $$select true$$;
create function public.master001_notifications_enabled() returns boolean language sql stable as $$select true$$;
create function public.int009_social023_enabled() returns boolean language sql stable as $$select true$$;
`);
await db.exec(read('supabase/migrations/20261229161700_master001_telegram_handoff.sql'));
{
await db.exec(`create function public.fixture_notice() returns trigger language plpgsql as $$begin perform public.master001_queue_transfer_notice(new.id);return new;end$$;create trigger fixture_notice after insert or update on public.beauty_workspace_ownership_transfers for each row execute function public.fixture_notice();`);
}
const q=async(sql,params=[]) => (await db.query(sql,params)).rows[0];
let n=0;const pass=label=>console.log('PASS',++n,label);
const p='11111111-1111-4111-8111-111111111111',c='22222222-2222-4222-8222-222222222222',p2='33333333-3333-4333-8333-333333333333';
const feed='a'.repeat(64),token='b'.repeat(64),cap='Fixture public caption';
await db.exec(`insert into public.app_users(user_key,status) values('admin','active'),('old','active'),('recipient','active'),('wrong','active'),('old2','active'),('recipient2','active');insert into public.user_roles(user_key,role) values('admin','superadmin'),('old','professional'),('recipient','user'),('old2','professional'),('recipient2','user');insert into public.user_provider_identities(user_key,provider,status) values('old','google','active'),('recipient','google','active'),('wrong','google','active'),('old2','google','active'),('recipient2','google','active');insert into public.beauty_professional_profiles(id,owner_user_key,management_state,slug) values('${p}','old','master_managed','qa-published'),('${p2}','old2','master_managed','qa-normal');
insert into public.int009_social_008_master_campaigns(id,profile_id,consent_version,ends_at) values('${c}','${p}','meta-social-feed-only-lifetime-v1','9999-12-31');
insert into public.int009_social_019_feed_consent_requests(id,profile_id,owner_user_key,feed_sha256,caption_sha256,caption,consented_at,consent_version) values('${c}','${p}','old','${feed}',encode(sha256(convert_to('${cap}','UTF8')),'hex'),'${cap}',now(),'meta-social-feed-only-lifetime-v1');
insert into storage.objects values('activity-share-cards','social-consent/${c}/${feed}.jpg');
insert into public.int009_meta_social_relay(event_id,revision,placement,status,provider_id,published_at,expires_at,event_expires_at,approval_manifest)
select '${c}','qa1',x,case when x like '%_feed' then 'published' else 'cancelled' end,case when x like '%_feed' then '1234567890' else null end,case when x like '%_feed' then now() else null end,'9999-12-31','9999-12-31',
jsonb_build_object('sourceKind','master','preparedFeed',true,'feedSha256','${feed}','caption','${cap}','sourceFingerprint','source','catalogFingerprint','catalog') from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x;`);
const actor=async(key,provider='google')=>{const u=await q('select id from public.app_users where user_key=$1',[key]);await q("select set_config('fixture.user',$1,false),set_config('fixture.uid',$2,false),set_config('fixture.provider',$3,false)",[key,u.id,provider]);};
const revision=async id=>(await q('select public.go_irl_master001_handoff_revision($1) rev',[id])).rev;
const prep=async(id,old,recipient,tok)=>q('select * from public.go_irl_admin_prepare_master001_handoff($1,$2,$3,$4,$5,$6)',[id,old,await revision(id),(await q('select id from public.app_users where user_key=$1',[recipient])).id,tok,'admin']);
const claim=async(tok,k)=>q('select * from public.go_irl_claim_beauty_workspace_owner_transfer($1,$2)',[tok,k]);
const decide=async id=>q("select * from public.go_irl_decide_beauty_workspace_owner_transfer($1,'approve','admin')",[id]);


await db.exec(`create table public.master001_crm_drafts(request_id text primary key,zoho_lead_id text unique,profile_id uuid unique,candidate_id uuid);insert into public.beauty_professional_services(profile_id,specialization,active,archived,sort_order) values ('${p}','hairdresser',true,false,1),('${p2}','massage',true,false,1);`);
await db.exec(read('supabase/migrations/20261229165000_master001_crm_handoff_sync.sql'));
const candidateId=async(key)=>(await q('select id from public.app_users where user_key=$1',[key])).id;
const legacyId='1000000000099999', newId='1000000000099998';
const recipient=await candidateId('recipient'),wrong=await candidateId('wrong'),recipient2=await candidateId('recipient2');
const link=async(profile,candidate,lead)=>q('select * from public.go_irl_admin_master001_crm_link($1,$2,$3,$4,$5)',[profile,candidate,lead,await revision(profile),'admin']);
const claimJob=async()=>q('select * from public.master001_crm_handoff_claim()');
const finishJob=async(j,ok,error=null,nonce=j.lease_token)=>q('select public.master001_crm_handoff_finish($1,$2,$3,$4) ok',[j.transfer_id,nonce,ok,error]);
assert.equal(await claimJob(),undefined);pass('disabled worker does not claim');
assert.equal((await link(p,recipient,legacyId)).status,'linked');
assert.equal((await link(p,recipient,legacyId)).status,'linked');
assert.equal((await link(p,recipient,newId)).status,'crm_link_conflict');
assert.equal((await link(p2,wrong,legacyId)).status,'crm_link_conflict');pass('immutable exact recipient and unique Zoho lead binding');
assert.equal((await q("select count(*)::int n from public.master001_crm_handoff_outbox")).n,0);
const t=await prep(p,'old','recipient',token);assert.equal(t.status,'prepared');
await actor('recipient');const offer=(await q('select public.master001_get_handoff_feed_offer($1,null) offer',[t.transfer_id])).offer;assert.equal((await q('select public.master001_accept_handoff_feed($1,$2,$3,$4) ok',[t.transfer_id,c,feed,offer.captionSha256])).ok,true);
assert.equal((await claim(token,'recipient')).status,'pending_superadmin');
assert.equal((await q("select count(*)::int n from public.master001_crm_handoff_outbox")).n,0);pass('no CRM job on preparation or recipient acceptance');
await db.exec('update public.master001_crm_handoff_control set enabled=true');
assert.equal((await decide(t.transfer_id)).status,'approved');assert.equal((await decide(t.transfer_id)).status,'approved');
assert.equal((await q("select count(*)::int n from public.master001_crm_handoff_outbox where state='queued'")).n,1);pass('final owner approval creates exactly one durable job');
const j=await claimJob();assert.equal(j.profile_id,p);assert.equal(j.zoho_lead_id,legacyId);assert.equal(j.request_id,null);assert.equal(j.website,'https://go-irl.fun/master/hairdresser/qa-published/ru');assert.equal(await claimJob(),undefined);
assert.equal((await finishJob(j,true,null,'44444444-4444-4444-8444-444444444444')).ok,false);assert.equal((await finishJob(j,false,'readback_failed')).ok,true);assert.equal(await claimJob(),undefined);pass('lease CAS and backoff');
await db.exec("update public.master001_crm_handoff_outbox set next_attempt_at=now()");
const j2=await claimJob();assert.notEqual(j2.lease_token,j.lease_token);assert.equal((await finishJob(j,true,null)).ok,false);assert.equal((await finishJob(j2,true,null)).ok,true);assert.equal((await finishJob(j2,true,null)).ok,false);
const receipt=await q('select state,verified_at from public.master001_crm_handoff_outbox where transfer_id=$1',[t.transfer_id]);assert.equal(receipt.state,'verified');assert.ok(receipt.verified_at);assert.equal((await q('select public.master001_notice_current($1,$2) ok',['master001-owner:'+t.transfer_id+':crm-verified','admin'])).ok,true);
assert.equal((await q('select count(*)::int n from public.event_notifications where delivery_key=$1',['master001-owner:'+t.transfer_id+':crm-verified'])).n,1);pass('verified receipt only after readback, one Telegram result');
await db.exec("insert into public.communication_preferences(user_key,primary_route_id,state) values('recipient',null,'configured')");
assert.equal((await q('select state from public.master001_crm_handoff_outbox where transfer_id=$1',[t.transfer_id])).state,'queued');
const pref=await claimJob();await db.exec("update public.communication_preferences set state='disabled' where user_key='recipient'");assert.equal((await finishJob(pref,true,null)).ok,true);
assert.equal((await q('select state from public.master001_crm_handoff_outbox where transfer_id=$1',[t.transfer_id])).state,'queued');
await db.exec("update public.master001_crm_handoff_outbox set next_attempt_at=now() where state='queued'");const pref2=await claimJob();assert.equal((await finishJob(pref2,true,null)).ok,true);assert.equal((await q('select count(*)::int n from public.event_notifications where delivery_key=$1',['master001-owner:'+t.transfer_id+':crm-verified'])).n,1);pass('notification selection change re-syncs and concurrent change prevents stale receipt, no duplicate Telegram result');

await db.exec(`insert into public.master001_crm_drafts values ('GOIRL-44444444-4444-4444-8444-444444444444','${newId}','${p2}','${recipient2}')`);
const x=await prep(p2,'old2','recipient2','c'.repeat(64));await actor('recipient2');assert.equal((await claim('c'.repeat(64),'recipient2')).status,'pending_superadmin');assert.equal((await decide(x.transfer_id)).status,'approved');
const second=await claimJob();assert.equal(second.zoho_lead_id,newId);assert.equal(second.request_id,'GOIRL-44444444-4444-4444-8444-444444444444');assert.equal((await finishJob(second,false,'identity_mismatch')).ok,true);assert.equal((await q('select state from public.master001_crm_handoff_outbox where transfer_id=$1',[x.transfer_id])).state,'needs_attention');pass('M07 exact application automatic mapping, wrong Zoho identity stops without retry');

const p3='55555555-5555-4555-8555-555555555555';
await db.exec(`insert into public.app_users(user_key,status) values('old3','active');insert into public.user_roles(user_key,role) values('old3','professional');insert into public.user_provider_identities(user_key,provider,status) values('old3','google','active');insert into public.beauty_professional_profiles(id,owner_user_key,management_state,slug) values('${p3}','old3','master_managed','qa-owner3');insert into public.beauty_professional_services(profile_id,specialization,active,archived,sort_order) values('${p3}','massage',true,false,1);`);
const prior=await q('select * from public.go_irl_admin_prepare_master001_owner_confirmation($1,$2,$3,$4,$5)',[p3,'old3',await revision(p3),'d'.repeat(64),'admin']);
assert.equal(prior.status,'prepared');await actor('old3');assert.equal((await claim('d'.repeat(64),'old3')).status,'pending_superadmin');assert.equal((await decide(prior.transfer_id)).status,'approved');
assert.equal((await q('select state from public.master001_crm_handoff_outbox where transfer_id=$1',[prior.transfer_id])).state,'waiting_link');
assert.equal((await link(p3,await candidateId('old3'),'1000000000099997')).status,'linked');
const ownJob=await claimJob();assert.equal(ownJob.cabinet_status,'Владелец подтверждён');assert.equal((await finishJob(ownJob,true,null)).ok,true);pass('same-owner confirmation and late exact CRM link use separate truthful status');
const rights=await q("select has_function_privilege('anon','public.master001_crm_handoff_claim()','EXECUTE') anon_claim,has_function_privilege('authenticated','public.master001_crm_handoff_finish(uuid,uuid,boolean,text)','EXECUTE') authenticated_finish,has_function_privilege('service_role','public.master001_crm_handoff_claim()','EXECUTE') worker_claim,has_table_privilege('authenticated','public.master001_crm_handoff_outbox','SELECT') direct_table");assert.deepEqual(rights,{anon_claim:false,authenticated_finish:false,worker_claim:true,direct_table:false});pass('worker-only RPCs and no direct table reads');
console.log('PASS',n,'SQL scenarios');await db.close();
