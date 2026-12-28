-- Run in GO IRL 1.1 TEST only; abort on existing relay/control objects. Not a migration.
\set ON_ERROR_STOP on
begin;
do $$begin if to_regclass('public.int009_meta_social_relay') is not null or to_regclass('public.int009_social018_control') is not null or to_regclass('public.int009_social018_releases') is not null then raise exception 'unexpected existing objects';end if;end$$;
create table public.int009_meta_social_relay(event_id uuid not null,revision text not null,placement text not null,status text not null,provider_id text,approval_manifest jsonb,primary key(event_id,revision,placement));
\ir ../../supabase/migrations/20261228180000_social018_compact_slot.sql

do $$declare a uuid:='11111111-1111-4111-8111-111111111111';b uuid:='22222222-2222-4222-8222-222222222222';rv text:='social-003-prepared-'||repeat('a',32);rv2 text:='social-003-prepared-'||repeat('b',32);begin
 if public.int009_social018_claim(a,rv,'s0review-1') is distinct from false then raise exception 'disabled gate';end if;
 update public.int009_social018_control set enabled=true;
 if public.int009_social018_claim(a,rv,'s0review-1') is distinct from true then raise exception 'claim';end if;
 if public.int009_social018_claim(b,rv2,'s0review-2') is distinct from false then raise exception 'global slot';end if;
 if public.int009_social018_claim(a,rv,'s0review-1') is distinct from false then raise exception 'replay claim';end if;
 if public.int009_social018_claim(b,rv2,'s0review-2','s0review-1') is distinct from false then raise exception 'cross campaign';end if;
 if public.int009_social018_claim(a,rv2,'s0review-2','s0review-3') is distinct from false then raise exception 'wrong parent';end if;
 if public.int009_social018_claim(a,rv2,'s0review-2','s0review-1') is distinct from true then raise exception 'revision';end if;
 if public.int009_social018_release(a,rv,'s0review-1') is distinct from false or public.int009_social018_release(a,rv2,'s0review-2') is distinct from false then raise exception 'no receipts';end if;
 insert into public.int009_meta_social_relay values(a,rv2,'facebook_feed','published','12345_67890','{"reviewKey":"s0review-2"}'),(a,rv2,'instagram_feed','queued',null,'{"reviewKey":"s0review-2"}'),(a,rv2,'facebook_story','cancelled',null,'{"reviewKey":"s0review-2"}'),(a,rv2,'instagram_story','cancelled',null,'{"reviewKey":"s0review-2"}');
 if public.int009_social018_release(a,rv2,'s0review-2') is distinct from false then raise exception '1/2';end if;
 update public.int009_meta_social_relay set status='published',provider_id='123456789' where placement='instagram_feed';
 update public.int009_meta_social_relay set status='queued' where placement='instagram_story';
 if public.int009_social018_release(a,rv2,'s0review-2') is distinct from false then raise exception 'story live';end if;
 update public.int009_meta_social_relay set status='cancelled' where placement='instagram_story';
 if public.int009_social018_release(a,rv2,'s0review-2') is distinct from true then raise exception '2/2';end if;
 if public.int009_social018_claim(a,rv2,'s0review-2') is distinct from false then raise exception 'released reclaim';end if;
 if public.int009_social018_claim(b,rv,'s0review-4') is distinct from true then raise exception 'next slot';end if;
 if public.int009_social018_release(a,rv2,'s0review-2') is distinct from true then raise exception 'release replay';end if;
 if (select review_key from public.int009_social018_control) is distinct from 's0review-4' then raise exception 'next slot overwritten';end if;
 if has_function_privilege('anon','public.int009_social018_claim(uuid,text,text,text)','execute') or has_function_privilege('authenticated','public.int009_social018_release(uuid,text,text)','execute') or has_table_privilege('anon','public.int009_social018_control','select') or has_table_privilege('authenticated','public.int009_social018_control','select') or not has_function_privilege('service_role','public.int009_social018_claim(uuid,text,text,text)','execute') or not has_function_privilege('service_role','public.int009_social018_release(uuid,text,text)','execute') then raise exception 'privilege';end if;
end$$;
select 'SOCIAL018 TEST transactional assertions PASS' as result;
rollback;
