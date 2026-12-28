/* Isolated PostgreSQL via PGlite. No credentials or production rows.
 * PGLITE_MODULE may point at an already installed local package entry.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import process from "node:process";
import {URL} from "node:url";
import console from "node:console";
const {PGlite}=await import(process.env.PGLITE_MODULE||"@electric-sql/pglite");
const db=new PGlite();
const id="3b172dd9-d5e2-4328-86a4-d4107a6359fc", profile="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", service="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", other="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const rev="social-003-prepared-"+"c".repeat(32), fp="a".repeat(64);
await db.exec(`
create role service_role bypassrls; create role authenticated; create role anon;
create table public.beauty_professional_profiles(id uuid primary key,owner_user_key text,management_state text,slug text,updated_at timestamptz,publication_state text,city_id text,public_location text,display_name text);
create table public.beauty_professional_services(id uuid primary key,profile_id uuid,specialization text,active boolean,archived boolean,service_name_i18n jsonb,price_kind text,price_czk int,currency text,duration_minutes int,updated_at timestamptz);
create table public.int009_social_008_master_campaigns(id uuid primary key,profile_id uuid,service_id uuid,consent_user_key text,launch_media_kind text,revoked_at timestamptz,accept_social_placements boolean,verified_media_rights boolean,verified_real_local_profile boolean,expires_at timestamptz,starts_at timestamptz,ends_at timestamptz,consented_at timestamptz,verified_at timestamptz,verification_evidence_id uuid);
create table public.int009_meta_pilot_placements(event_id uuid,status text);
create table public.test_evidence(profile_id uuid,owner_key text,id uuid);
create table public.int009_meta_social_relay(event_id uuid,revision text,placement text,event_expires_at timestamptz,expires_at timestamptz,approval_manifest jsonb,status text default 'queued',provider_id text,updated_at timestamptz default now(),primary key(event_id,revision,placement));
create function public.int009_social_016_master_owner_evidence(p uuid,u text) returns uuid language sql stable set search_path='' as $$select id from public.test_evidence where profile_id=p and owner_key=u limit 1$$;
-- Minimal source projection consistent with existing verified manual campaign RPC.
create function public.int009_social_008_masters(p_event_id uuid default null) returns table(card jsonb) language sql stable set search_path='' as $$
 select jsonb_build_object('id',c.id,'profileId',c.profile_id,'occurrenceId',c.service_id,'sourceSlug',p.slug,'sourceFingerprint','${fp}','sourceUpdatedAt',p.updated_at,'expiresAt',c.expires_at,'sourceUrl','https://go-irl.fun/beauty/'||p.slug,'legacyRetired',true)
 from public.int009_social_008_master_campaigns c join public.beauty_professional_profiles p on p.id=c.profile_id
 where (p_event_id is null or c.id=p_event_id) and c.accept_social_placements and c.verified_media_rights and c.verified_real_local_profile and c.revoked_at is null and c.expires_at>now() and p.management_state='master_managed' and p.owner_user_key=c.consent_user_key$$;
grant usage on schema public to service_role,authenticated,anon;
grant select,insert,update on all tables in schema public to service_role;
insert into public.beauty_professional_profiles values('${profile}','synthetic-master','master_managed','fixture',now(),'published','olomouc','Olomouc, centrum','Fixture');
insert into public.beauty_professional_services values('${service}','${profile}','massage',true,false,'{"cs":"Masáž"}','fixed',500,'CZK',40,now()),('${other}','${profile}','massage',true,false,'{"cs":"Jiná masáž"}','fixed',600,'CZK',45,now());
insert into public.int009_social_008_master_campaigns values('${id}','${profile}','${service}','synthetic-master',null,null,true,false,true,now()+interval '7 days',now()-interval '1 minute',now()+interval '7 days',now()-interval '2 minutes',now()-interval '1 minute','eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee');
insert into public.test_evidence values('${profile}','synthetic-master','dddddddd-dddd-4ddd-8ddd-dddddddddddd');
`);
await db.exec(fs.readFileSync(new URL("../../supabase/migrations/20261228155430_social017_prepared_master_feed_only.sql",import.meta.url),"utf8"));
const query=async(q,args=[])=> (await db.query(q,args)).rows;
await db.exec("set role service_role");
await query("insert into public.int009_social_017_feed_rights(campaign_id,feed_sha256,verification_evidence_id) values($1,$2,'ffffffff-ffff-4fff-8fff-ffffffffffff')",[id,"d".repeat(64)]);
const [e]=await query("select * from public.int009_social_017_manual_master_evidence($1)",[id]);assert(e?.catalog_fingerprint);
const [{card}]=await query("select * from public.int009_social_017_prepared_feed_source($1)",[id]);
const manifest={sourceKind:"master",preparedFeed:true,masterProfession:"massage",catalogFingerprint:e.catalog_fingerprint,reviewKey:"s0review-123",locale:"cs",feedSha256:"d".repeat(64),storySha256:"",sourceFingerprint:card.sourceFingerprint,sourceSlug:"fixture",occurrenceId:service,sourceUpdatedAt:card.sourceUpdatedAt,approvedAt:new Date().toISOString(),caption:"Masáže od 500 Kč\nhttps://go-irl.fun/master/massage/fixture/cs"};
const enqueue=(m=manifest,r=rev)=>query("select * from public.int009_enqueue_social_017_prepared_master($1,$2,$3,$4::jsonb)",[id,r,card.expiresAt,JSON.stringify(m)]);
assert.equal((await query("select * from public.int009_social_017_auto_masters()")).length,0);
for(const m of [{...manifest,caption:"https://go-irl.fun/beauty/fixture"},{...manifest,masterProfession:"barber"},{...manifest,catalogFingerprint:"f".repeat(64)},{...manifest,preparedFeed:false},{...manifest,caption:manifest.caption+"\nhttps://evil.example"}])await assert.rejects(enqueue(m));
await db.exec("reset role");
await db.exec("delete from public.test_evidence");
await db.exec("set role service_role");
assert.equal((await query("select * from public.int009_social_017_manual_master_evidence($1)",[id])).length,0);
await assert.rejects(enqueue());
await db.exec("reset role");
await db.exec(`insert into public.test_evidence values('${profile}','synthetic-master','dddddddd-dddd-4ddd-8ddd-dddddddddddd');`);
await db.exec("set role service_role");
assert.equal((await enqueue()).length,4);
assert.equal((await enqueue()).length,4);
assert.equal((await query("select count(*)::int as n from public.int009_meta_social_relay where placement like '%story' and status='cancelled' and provider_id is null"))[0].n,2);
await assert.rejects(enqueue({...manifest,caption:manifest.caption+" changed"}));
await assert.rejects(enqueue(manifest,"social-003-prepared-"+"f".repeat(32)));
assert.equal((await query("select count(*)::int as n from public.int009_meta_social_relay"))[0].n,4);
assert.equal((await query("select public.int009_social_008_reconcile_master() as n"))[0].n,0);
await db.exec("reset role");
await db.exec(`update public.beauty_professional_services set price_czk=700,updated_at=now() where id='${other}'; update public.int009_meta_social_relay set status='published',provider_id='123456' where placement='facebook_feed';`);
await db.exec("set role service_role");
const [newE]=await query("select * from public.int009_social_017_manual_master_evidence($1)",[id]);assert.notEqual(newE.catalog_fingerprint,manifest.catalogFingerprint);
assert.equal((await query("select public.int009_social_017_reconcile_prepared() as n"))[0].n,2);
assert.equal((await query("select count(*)::int as n from public.int009_meta_social_relay where status='cancelled'"))[0].n,3);
assert.equal((await query("select count(*)::int as n from public.int009_meta_social_relay where status='published' and expires_at<=now()"))[0].n,1);
await db.exec("reset role");
await db.exec("set role anon");
await assert.rejects(query("select * from public.int009_social_017_manual_master_evidence($1)",[id]));
await assert.rejects(enqueue());
await db.exec("reset role");
await db.close();
console.log("PASS isolated PostgreSQL: manual evidence, owner consent required, old/wrong/multiple links rejected, auto exclusion, exact idempotent enqueue 2 feed + 2 cancelled Story placeholders, conflicts rejected, extra-service price change cancels pending and expires existing feed, anon denied. No PROD SQL.");
