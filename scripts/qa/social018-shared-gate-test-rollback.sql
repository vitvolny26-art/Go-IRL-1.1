\set ON_ERROR_STOP on
-- GO IRL TEST ONLY: both migrations and fixture are rolled back.
begin;
do $$begin if to_regclass('public.int009_meta_social_relay') is not null or to_regclass('public.int009_social018_control') is not null or to_regclass('public.int009_social018_releases') is not null or to_regclass('public.int009_social018_legacy_slot') is not null or to_regclass('public.int009_social018_legacy_releases') is not null then raise exception 'unexpected existing objects';end if;end$$;
create table public.int009_meta_social_relay(event_id uuid not null,revision text not null,placement text not null,status text not null,provider_id text,approval_manifest jsonb,primary key(event_id,revision,placement));
\ir ../../supabase/migrations/20261228180000_social018_compact_slot.sql
\ir ../../supabase/migrations/20261228183000_social018_shared_review_gate.sql
do $$declare a uuid:='11111111-1111-4111-8111-111111111111';b uuid:='22222222-2222-4222-8222-222222222222';c uuid:='33333333-3333-4333-8333-333333333333';cr text:='social-003-prepared-'||repeat('a',32);lr text:='social-003-abcdefgh';lr2 text:='social-003-ijklmnop';begin
 if public.int009_social018_claim_legacy(a,lr,'s0review-1') is distinct from false then raise exception 'disabled legacy';end if;
 if public.int009_social018_claim_shared(b,cr,'s0review-2') is distinct from false then raise exception 'disabled compact';end if;
 update public.int009_social018_control set enabled=true;
 if public.int009_social018_claim_legacy(a,lr,'s0review-1') is distinct from true then raise exception 'legacy claim';end if;
 if public.int009_social018_claim_shared(b,cr,'s0review-2') is distinct from false then raise exception 'legacy blocks compact';end if;
 if public.int009_social018_claim_legacy(a,lr,'s0review-1') is distinct from false then raise exception 'legacy duplicate';end if;
 if public.int009_social018_claim_legacy(b,lr2,'s0review-3','s0review-1') is distinct from false then raise exception 'foreign replacement';end if;
 if public.int009_social018_claim_legacy(a,lr,'s0review-4','s0review-1') is distinct from false then raise exception 'same revision replacement';end if;
 if public.int009_social018_claim_legacy(a,lr2,'s0review-4','s0review-1') is distinct from true then raise exception 'exact revision replacement';end if;
 if public.int009_social018_release_legacy(a,lr,'s0review-1') is distinct from false then raise exception 'stale release';end if;
 insert into public.int009_meta_social_relay values(a,lr2,'facebook_feed','published','123450','{"reviewKey":"s0review-4"}'),(a,lr2,'instagram_feed','published','123451','{"reviewKey":"s0review-4"}'),(a,lr2,'facebook_story','published','123452','{"reviewKey":"s0review-4"}'),(a,lr2,'instagram_story','queued',null,'{"reviewKey":"s0review-4"}');
 if public.int009_social018_release_legacy(a,lr2,'s0review-4') is distinct from false then raise exception '3/4 cannot release';end if;
 if public.int009_social018_claim_shared(b,cr,'s0review-2') is distinct from false then raise exception 'partial holds lock';end if;
 update public.int009_meta_social_relay set status='published',provider_id='123459' where event_id=a and placement='instagram_story';
 if public.int009_social018_release_legacy(a,lr2,'s0review-4') is distinct from true then raise exception '4/4 release';end if;
 if public.int009_social018_claim_shared(b,cr,'s0review-2') is distinct from true then raise exception 'compact next';end if;
 if public.int009_social018_claim_legacy(c,lr,'s0review-5') is distinct from false then raise exception 'compact blocks legacy';end if;
 if public.int009_social018_release_legacy(a,lr2,'s0review-4') is distinct from true then raise exception 'release replay';end if;
 if (select review_key from public.int009_social018_control) is distinct from 's0review-2' then raise exception 'replay cleared compact';end if;
 insert into public.int009_meta_social_relay values(b,cr,'facebook_feed','published','543210','{"reviewKey":"s0review-2"}'),(b,cr,'instagram_feed','published','543211','{"reviewKey":"s0review-2"}'),(b,cr,'facebook_story','cancelled',null,'{"reviewKey":"s0review-2"}'),(b,cr,'instagram_story','cancelled',null,'{"reviewKey":"s0review-2"}');
 if public.int009_social018_release(b,cr,'s0review-2') is distinct from true then raise exception 'feeds release';end if;
 if public.int009_social018_claim_legacy(c,lr,'s0review-5') is distinct from true then raise exception 'new legacy';end if;
 if public.int009_social018_claim_shared(a,cr,'s0review-6') is distinct from false then raise exception 'new legacy blocks compact';end if;
 if public.int009_social018_claim_legacy(a,cr,'s0review-8') is distinct from false then raise exception 'legacy prepared rejected';end if;
 if has_function_privilege('anon','public.int009_social018_claim_legacy(uuid,text,text,text)','execute') or has_function_privilege('authenticated','public.int009_social018_claim_legacy(uuid,text,text,text)','execute') or has_function_privilege('anon','public.int009_social018_claim_shared(uuid,text,text,text)','execute') or has_function_privilege('authenticated','public.int009_social018_claim_shared(uuid,text,text,text)','execute') then raise exception 'public role privilege';end if;
 if has_function_privilege('service_role','public.int009_social018_claim(uuid,text,text,text)','execute') or not has_function_privilege('service_role','public.int009_social018_claim_shared(uuid,text,text,text)','execute') or not has_function_privilege('service_role','public.int009_social018_claim_legacy(uuid,text,text,text)','execute') then raise exception 'service role bypass ACL';end if;
 if has_table_privilege('service_role','public.int009_social018_legacy_slot','update') or has_table_privilege('anon','public.int009_social018_legacy_slot','select') then raise exception 'legacy table ACL';end if;
end$$;
select 'SOCIAL018 SHARED GATE TEST transactional assertions PASS' as result;
rollback;
