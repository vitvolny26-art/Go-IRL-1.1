-- City Posters Queue v2.2 TEST-only preparation -> simulated publication regression.
-- Run in Supabase TEST fgajrdwtpvmhgnxhwjqs. No external publication. All writes ROLLBACK.
begin;
do $test$
declare s jsonb;o jsonb;k jsonb;r jsonb;q public.city_posters_queue;n int;passed int:=0; result jsonb;
begin
s:='{"queue_id":"v22_cas_e2e","snapshot_revision":"q1r1","owner_chat_id":123,"items":[{"id":"c1","revision":"r1","approved_revision":"r1","state":"preparation_authorized","expires_ms":4102444800000,"owner_queue_decision":{"action":"prepare","message_id":777}}]}'::jsonb;
o:='{"status":"delivered","claim_id":"q0r0","owner_chat_id":123,"card_id":"c1","revision":"r1","action":"preparation_permission","key":"fixture-key","prepare_supported":true,"message_id":777,"owner_decision":"prepare"}'::jsonb;
k:='["fixture-key","callback:123456"]'::jsonb;
insert into public.city_posters_queue(queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id,receipt)
values ('v22_cas_e2e',1,'q1r1',s,o,k,'q1r1','{"action":"prepare","message_id":777,"callback_id":"123456"}');
select count(*) into n from public.city_posters_queue_start_prepare('v22_cas_e2e',1,'q1r1','q1r1','q2r2','wrong',777);
if n<>0 then raise exception 'wrong outbox claim accepted';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_start_prepare('v22_cas_e2e',1,'q1r1','q1r1','q2r2','q0r0',777);
if n<>1 then raise exception 'start_prepare rejected';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_start_prepare('v22_cas_e2e',1,'q1r1','q1r1','q3r3','q0r0',777);
if n<>0 then raise exception 'stale start_prepare accepted';end if;passed:=passed+1;
result:='{"kind":"prepared","card_id":"c1","revision":"r1","preparation_claim":"q2r2","production_ready":true,"preflight_ok":true,"event_id":"11111111-1111-4111-8111-111111111111","slug":"test-event","official_url":"https://example.org/event","cover_path":"afishi/city/test-4x3.jpg","portrait_path":"afishi/city/test-9x16.jpg","city":"olomouc","chat_id":-1001234567890,"topic_id":42}'::jsonb;
select count(*) into n from public.city_posters_queue_finish_prepare('v22_cas_e2e',2,'q2r2','q2r2','c1','r1','fin1r1',result||'{"topic_id":0}'::jsonb);
if n<>0 then raise exception 'invalid topic accepted';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_finish_prepare('v22_cas_e2e',2,'q2r2','q2r2','c1','r1','fin1r1',result);
if n<>1 then raise exception 'finish_prepare rejected';end if;passed:=passed+1;
select * into q from public.city_posters_queue where queue_key='v22_cas_e2e';
if q.snapshot->'items'->0->>'state'<>'ready' or q.snapshot->'items'->0->>'expected_city'<>'olomouc' then raise exception 'ready routing';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_finish_prepare('v22_cas_e2e',2,'q2r2','q2r2','c1','r1','fin2r2',result);
if n<>0 then raise exception 'finish_prepare replay accepted';end if;passed:=passed+1;
-- The publication-stage fixture is SQL-only: no n8n, site, Telegram or Meta calls.
s:=jsonb_set(jsonb_set(q.snapshot,'{snapshot_revision}','"q3r3"'),'{items,0}',q.snapshot->'items'->0||'{"state":"publishing","publication_claim":"q3r3"}'::jsonb);
o:='{"status":"delivered","claim_id":"q3r3","owner_chat_id":123,"card_id":"c1","revision":"r1","action":"publication_permission","key":"pub-fixture","message_id":888,"owner_decision":"publish"}'::jsonb;
update public.city_posters_queue set state_version=4,snapshot_revision='q3r3',snapshot=s,outbox=o,claim_id='q3r3',receipt='{}' where queue_key='v22_cas_e2e';
result:='{"card_id":"c1","revision":"r1","publication_claim":"q3r3","event_id":"11111111-1111-4111-8111-111111111111","site_visible":false,"telegram_live":false,"reason":"dry_run_no_publication"}'::jsonb;
select count(*) into n from public.city_posters_queue_finish_publish('v22_cas_e2e',4,'q3r3','q3r3','c1','r1','11111111-1111-4111-8111-111111111111','fin2r2',result);
if n<>1 then raise exception 'finish_publish unverified rejected';end if;passed:=passed+1;
select * into q from public.city_posters_queue where queue_key='v22_cas_e2e';
if q.snapshot->'items'->0->>'state'<>'published_unverified' then raise exception 'unverified status';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_finish_publish('v22_cas_e2e',4,'q3r3','q3r3','c1','r1','11111111-1111-4111-8111-111111111111','fin3r3',result);
if n<>0 then raise exception 'finish_publish replay';end if;passed:=passed+1;
raise notice 'PASS % TEST-only preparation/publication assertions',passed;
end $test$;
rollback;