// M07 isolated PostgreSQL-WASM test using the real existing owner-confirmation functions. No production connection or writes.
// Invoke with PGLITE_MODULE=/absolute/path/to/pglite/dist/index.js node scripts/qa/master001-crm-draft-local.mjs
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite(); const root=fileURLToPath(new URL('../../',import.meta.url)); const read=p=>readFileSync(root+p,'utf8');
const old=read('supabase/migrations/20260830114500_beauty_workspace_owner_transfer.sql');const lifecycle=read('supabase/migrations/20260903120000_grooming018j_beauty_cabinet_lifecycle.sql');const master=read('supabase/migrations/20261227140000_master001_admin_selected_cabinet_handoff.sql');const social=read('supabase/migrations/20261226142000_int009_social_016_master_launch.sql');
function def(s,name){const a=s.indexOf('create or replace function public.'+name+'(');const b=s.indexOf('\nrevoke all on function public.'+name,a);assert(a>=0&&b>a);return s.slice(a,b);}
await db.exec(`create role anon;create role authenticated;create role service_role; create table public.app_users(id uuid primary key default gen_random_uuid(),user_key text unique not null,status text not null);create table public.user_roles(user_key text primary key,role text,note text,updated_at timestamptz default now());create table public.user_provider_identities(user_key text,provider text,status text);create table public.beauty_professional_profiles(id uuid primary key default gen_random_uuid(),owner_user_key text not null,management_state text not null,management_updated_at timestamptz,updated_at timestamptz not null default now(),admin_archived_at timestamptz,admin_disabled_at timestamptz);create table public.beauty_share_cards(profile_id uuid,updated_at timestamptz);create table public.audit_log(actor_user_key text,action text,entity_type text,entity_id text,metadata jsonb);create table public.masters002_booking_dispatches(master_id text);create table public.beauty_bookings(profile_id uuid);create table public.beauty_booking_waitlist_entries(profile_id uuid);create table public.beauty_google_calendar_connections(profile_id uuid);create table public.beauty_google_calendar_events(profile_id uuid);create table public.beauty_time_blocks(profile_id uuid);create table public.beauty_visit_feedback(profile_id uuid);create table public.int009_social_016_master_launch_intents(profile_id uuid);create table public.int009_social_008_master_campaigns(profile_id uuid);create table public.beauty_master_onboarding_claims(id uuid,claimed_profile_id uuid,claimed_by_user_key text,claimed_at timestamptz,revoked_at timestamptz);create function public.go_irl_beauty_assert_superadmin(p_user_key text) returns void language plpgsql as $$begin if p_user_key<>'admin' then raise exception 'not_superadmin';end if;end$$; create function public.go_irl_beauty_workspace_revision(a uuid) returns timestamptz language sql as $$select updated_at from public.beauty_professional_profiles where id=a$$;`);
await db.exec(old.slice(old.indexOf('create table if not exists public.beauty_workspace_ownership_transfers'),old.indexOf('create or replace function public.go_irl_request_beauty_workspace_owner_transfer')));
await db.exec(lifecycle.slice(lifecycle.indexOf('alter table public.beauty_workspace_ownership_transfers\n  add column'),lifecycle.indexOf('create index if not exists beauty_workspace_owner_transfer_kind_profile_idx')));
await db.exec(master.slice(master.indexOf('alter table public.beauty_workspace_ownership_transfers\n  add column'),master.indexOf('alter table public.beauty_professional_profiles add column')));
for(const name of ['go_irl_master001_handoff_block_reason','go_irl_master001_handoff_revision','go_irl_admin_prepare_master001_handoff','go_irl_claim_beauty_workspace_owner_transfer','go_irl_master001_guard_targeted_handoff','go_irl_admin_revoke_master001_handoff'])await db.exec(def(master,name));
await db.exec('create trigger master001_guard_targeted_handoff before update of owner_user_key on public.beauty_professional_profiles for each row execute function public.go_irl_master001_guard_targeted_handoff();');await db.exec(def(lifecycle,'go_irl_decide_beauty_workspace_owner_transfer'));
let a=social.indexOf('create function public.int009_social_016_master_owner_evidence('),b=social.indexOf('\nrevoke all on function public.int009_social_016_master_owner_evidence',a);await db.exec(social.slice(a,b));
await db.exec(read('supabase/migrations/20261228210000_master001_current_owner_confirmation.sql'));
await db.exec(read('supabase/migrations/20261229081000_master001_existing_managed_owner_confirmation.sql'));
await db.exec(`
alter table public.user_provider_identities add column id uuid default gen_random_uuid() primary key,add column provider_email text,add column updated_at timestamptz not null default now();
alter table public.beauty_professional_profiles add unique(owner_user_key),add column slug text not null unique,add column city_id text not null default 'olomouc' check(city_id='olomouc'),
 add column display_name text not null check(char_length(display_name) between 2 and 80),add column public_location text not null check(char_length(public_location) between 2 and 120),
 add column contact text not null constraint beauty_professional_profiles_contact_check check(contact=btrim(contact) and char_length(contact) between 3 and 160),
 add column exact_address text not null constraint beauty_professional_profiles_exact_address_check check(exact_address=btrim(exact_address) and char_length(exact_address) between 5 and 200),
 add column publication_state text not null default 'draft' check(publication_state in ('draft','hidden','published')),
 add column confirmation_mode text not null default 'manual' check(confirmation_mode in ('manual','automatic')),
 add column description_i18n jsonb default '{}',add column experience_i18n jsonb default '{}',add column specialization_i18n jsonb default '{}',add column hygiene_i18n jsonb default '{}',add column materials_i18n jsonb default '{}',add column spoken_languages_i18n jsonb default '{}',add column certificates_i18n jsonb default '{}',add column booking_notes_i18n jsonb default '{}',add column instagram_url text default '',add column portfolio jsonb default '[]';
create table public.beauty_professional_services(id uuid primary key default gen_random_uuid(),profile_id uuid references public.beauty_professional_profiles(id),client_key text,specialization text check(specialization in ('nails','barber','hairdresser','massage')),service_name text check(char_length(service_name) between 2 and 120),service_name_i18n jsonb,duration_minutes int check(duration_minutes between 5 and 480),price_czk int check(price_czk between 0 and 100000),price_kind text check(price_kind in ('fixed','from')),buffer_minutes int check(buffer_minutes between 0 and 240),currency text,active boolean,sort_order int,archived boolean,unique(profile_id,client_key));
create table public.beauty_availability_rules(id uuid primary key default gen_random_uuid(),profile_id uuid references public.beauty_professional_profiles(id),weekday smallint check(weekday between 1 and 7),start_time time,end_time time,timezone text,slot_interval_minutes int,active boolean,check(start_time<end_time));
`);
const i18nSource=read('supabase/migrations/20260828120000_grooming018_beauty_city_i18n.sql');
const start=i18nSource.indexOf('create or replace function public.go_irl_beauty_i18n_sanitize(');
const end=i18nSource.indexOf('$$;',start)+3;assert.ok(start>=0&&end>start);await db.exec(i18nSource.slice(start,end));
await db.exec(def(lifecycle,'go_irl_beauty_assert_superadmin'));
await db.exec(read('supabase/migrations/20261229151000_master001_crm_draft_provisioning.sql'));
const q=async(sql,params=[]) => (await db.query(sql,params)).rows;
const first=async(sql,params=[]) => (await q(sql,params))[0];
let n=0;const pass=label=>console.log('PASS',++n,label);
await db.exec(`insert into public.app_users(user_key,status) values('admin','active'),('new-master','active'),('wrong','active'),('nogoogle','active'),('second-master','active'),('third-master','active');
insert into public.user_roles(user_key,role) values('admin','superadmin'),('new-master','user'),('wrong','user'),('nogoogle','user'),('second-master','user'),('third-master','user');
insert into public.user_provider_identities(user_key,provider,status,provider_email) values('new-master','google','active','fixture@example.test'),('wrong','google','active','wrong@example.test'),('second-master','google','active','two@example.test'),('third-master','google','active','three@example.test');`);
const id='GOIRL-838D2819-27BF-4AFA-A8C6-83DC8B0F7F4A',id2='GOIRL-11111111-1111-4111-8111-111111111111',id3='GOIRL-22222222-2222-4222-8222-222222222222';
const lead='1064249000000731002',hash='a'.repeat(64),token='b'.repeat(64);
const fixture={requestId:id,zohoLeadId:lead,profession:'hairdresser',language:'ru',cityId:'olomouc',requestedBookingMode:'semi_automatic',displayName:'QA M07 Synthetic',publicLocation:'Olomouc, centrum',profile:{about:'Контрольный черновик, не публиковать',spokenLanguages:'cs, ru',experience:'',specialization:'',hygiene:'',materials:'',certificates:'',bookingNotes:''},services:[{name:'QA тестовая стрижка',price_czk:500,price_kind:'from',duration_minutes:45,buffer_minutes:0}],availability:{weekdays:['mon','tue','wed','thu','fri'],start_time:'09:00',end_time:'17:00',break_start:'',break_end:''}};
const candidate=async key=>{const user=await first('select id from public.app_users where user_key=$1',[key]);const identity=await first('select * from public.go_irl_admin_master001_crm_candidate($1,$2)',[user.id,'admin']);return {id:user.id,identity}};
const c=await candidate('new-master'),wrong=await candidate('wrong'),nogoogle=await candidate('nogoogle'),second=await candidate('second-master'),third=await candidate('third-master');
const status=async r=>first('select * from public.go_irl_admin_master001_crm_draft_status($1,$2)',[r,'admin']);
const prepare=(r,l,h=hash,mode='semi_automatic',actor='admin')=>first('select * from public.go_irl_admin_master001_crm_prepare($1,$2,$3,$4,$5)',[r,l,h,mode,actor]);
const provision=(r,l,who,p=fixture,h=hash,t=token,rev=who.identity?.identity_revision,actor='admin')=>first('select * from public.go_irl_admin_master001_crm_provision($1,$2,$3,$4,$5,$6,$7,$8,$9)',[r,l,h,who.id,who.identity?.identity_id,rev,t,p,actor]);
await assert.rejects(prepare(id,lead,hash,'semi_automatic','wrong'),/access_denied/);
assert.equal((await status(id)).status,'not_prepared');pass('non-superadmin denied; initially no metadata');
const rights=await first("select has_table_privilege('authenticated','public.master001_crm_drafts','SELECT') auth,has_table_privilege('anon','public.master001_crm_drafts','SELECT') anon,has_function_privilege('authenticated','public.go_irl_admin_master001_crm_provision(text,text,text,uuid,uuid,timestamptz,text,jsonb,text)','EXECUTE') auth_exec,has_function_privilege('service_role','public.go_irl_admin_master001_crm_provision(text,text,text,uuid,uuid,timestamptz,text,jsonb,text)','EXECUTE') server");
assert.deepEqual(rights,{auth:false,anon:false,auth_exec:false,server:true});pass('metadata and provisioning RPC not exposed to browser roles');
assert.equal((await prepare(id,lead)).status,'prepared');assert.equal((await prepare(id,lead)).status,'prepared');
assert.equal((await first('select count(*)::int as n from public.master001_crm_drafts')).n,1);
assert.equal((await first('select count(*)::int as n from public.beauty_professional_profiles')).n,0);
pass('one durable technical draft, repeated preparation has no duplicate or profile');
assert.equal((await prepare(id,'1064249000000731003')).status,'source_conflict');
assert.equal((await provision(id,lead,c,fixture,'f'.repeat(64))).status,'source_changed');pass('conflicting Zoho identity and stale source hash denied');
assert.equal(nogoogle.identity,undefined);assert.equal((await provision(id,lead,c,fixture,hash,token,'2020-01-01T00:00:00Z')).status,'candidate_unavailable');pass('missing or changed Google identity blocked');
await assert.rejects(provision(id,lead,c,{...fixture,contact:'private@example.test'}),/invalid draft fields/);
assert.equal((await first('select count(*)::int n from public.beauty_professional_profiles')).n,0);pass('surplus confidential fields fail atomically');
const result=await provision(id,lead,c);
assert.equal(result.status,'provisioned');assert.ok(result.profile_id&&result.transfer_id);
const profile=await first('select owner_user_key,publication_state,management_state,contact,exact_address,portfolio,instagram_url,confirmation_mode,description_i18n from public.beauty_professional_profiles where id=$1',[result.profile_id]);
assert.equal(profile.owner_user_key,'new-master');assert.equal(profile.publication_state,'draft');assert.equal(profile.management_state,'platform_managed');assert.equal(profile.contact,'');assert.equal(profile.exact_address,'');assert.deepEqual(profile.portfolio,[]);assert.equal(profile.instagram_url,'');assert.equal(profile.confirmation_mode,'manual');assert.equal(profile.description_i18n.ru,fixture.profile.about);assert.equal(profile.description_i18n.cs,'');
const service=await first('select specialization,price_czk,price_kind,duration_minutes,service_name from public.beauty_professional_services where profile_id=$1',[result.profile_id]);assert.deepEqual(service,{specialization:'hairdresser',price_czk:500,price_kind:'from',duration_minutes:45,service_name:fixture.services[0].name});
assert.equal((await first('select count(*)::int as n from public.beauty_availability_rules where profile_id=$1 and start_time=$2 and end_time=$3',[result.profile_id,'09:00','17:00'])).n,5);
assert.equal((await first('select role from public.user_roles where user_key=$1',['new-master'])).role,'user');
pass('actual platform-managed draft, no PII, price qualifier, exact five days, no elevated role');
assert.equal((await provision(id,lead,c,fixture,hash,'c'.repeat(64))).status,'already_provisioned');
assert.equal((await provision(id,lead,wrong,fixture,hash,'d'.repeat(64))).status,'candidate_conflict');
assert.equal((await first('select count(*)::int n from public.beauty_professional_profiles')).n,1);
assert.equal((await first('select count(*)::int n from public.beauty_workspace_ownership_transfers')).n,1);pass('idempotent provision, different candidate denied, no extra transfer');
await assert.rejects(q("update public.beauty_professional_profiles set contact='public contact',exact_address='public address',publication_state='published' where id=$1",[result.profile_id]),/master001_crm_owner_confirmation_required/);pass('cannot publish before genuine owner consent');
const claim=(t,u)=>first('select * from public.go_irl_claim_beauty_workspace_owner_transfer($1,$2)',[t,u]);
const decide=t=>first("select * from public.go_irl_decide_beauty_workspace_owner_transfer($1,'approve','admin')",[t]);
assert.equal((await claim(token,'wrong')).status,'invalid');assert.equal((await decide(result.transfer_id)).status,'not_decidable');
assert.equal((await claim(token,'new-master')).status,'pending_superadmin');assert.equal((await first("select role from public.user_roles where user_key='new-master'")).role,'user');
assert.equal((await decide(result.transfer_id)).status,'approved');
assert.equal((await first("select role from public.user_roles where user_key='new-master'")).role,'professional');
assert.equal((await first('select publication_state,management_state from public.beauty_professional_profiles where id=$1',[result.profile_id])).publication_state,'draft');pass('existing two-party acceptance succeeds, grants role, leaves cabinet unpublished');
await assert.rejects(q("update public.beauty_professional_profiles set publication_state='published' where id=$1",[result.profile_id]),/contact_check|exact_address_check/);pass('published profile still requires actual public contact and address');
const fixture2={...fixture,requestId:id2,zohoLeadId:'1064249000000731003',availability:{...fixture.availability,weekdays:['mon'],break_start:'12:00',break_end:'13:00'}};
await prepare(id2,fixture2.zohoLeadId,hash,'semi_automatic');
const r2=await provision(id2,fixture2.zohoLeadId,second,fixture2,hash,'e'.repeat(64));assert.equal(r2.status,'provisioned');
assert.equal((await first('select count(*)::int n from public.beauty_availability_rules where profile_id=$1',[r2.profile_id])).n,2);pass('split workday preserves exact lunch break');
const fixture3={...fixture,requestId:id3,zohoLeadId:'1064249000000731004',requestedBookingMode:'call_only'};
await prepare(id3,fixture3.zohoLeadId,hash,'call_only');
assert.equal((await provision(id3,fixture3.zohoLeadId,third,fixture3,hash,'f'.repeat(64))).status,'booking_mode_unavailable');
assert.equal((await status(id3)).status,'prepared');pass('unsupported live call-only mode fails closed, keeps metadata draft');
const metadata=await q("select column_name from information_schema.columns where table_name='master001_crm_drafts' order by ordinal_position");
assert.ok(!metadata.some(r=>/email|phone|address|payload|description|profile_data/.test(r.column_name)));
assert.equal((await first('select count(*)::int n from public.int009_social_008_master_campaigns')).n,0);
pass('new table contains technical references only; no social campaign created');
console.log('PASS',n,'SQL checks');await db.close();
