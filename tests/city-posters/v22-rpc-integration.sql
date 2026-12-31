-- v2.2 SQL integration regression; synthetic data only, always ROLLBACK.
begin;
do $t$
declare s jsonb;o jsonb;k jsonb;n integer;q public.city_posters_queue; ns jsonb;passed integer:=0;
begin
s:='{"queue_id":"v22_rpc_test","snapshot_revision":"q1r1","owner_chat_id":123,"items":[{"id":"card1","revision":"r1","approved_revision":"r1","state":"approved_for_preparation","expires_ms":4102444800000}]}'::jsonb;
o:='{"status":"in_flight","claim_id":"q1r1","owner_chat_id":123,"card_id":"card1","revision":"r1","action":"preparation_permission","key":"fixture-key","prepare_supported":true}'::jsonb;
k:='["fixture-key"]'::jsonb;
insert into public.city_posters_queue(queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id) values ('v22_rpc_test',1,'q1r1',s,o,k,'q1r1');
select count(*) into n from public.city_posters_queue_transition('v22_rpc_test',1,'q1r1','q1r1',s,o||'{"status":"delivered","message_id":777}'::jsonb,k,'q1r1','{"message_id":777}'::jsonb);
if n<>1 then raise exception 'delivery RPC'; end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_transition('v22_rpc_test',1,'q1r1','q1r1',s,o||'{"status":"delivered","message_id":777}'::jsonb,k,'q1r1','{"message_id":777}'::jsonb);
if n<>0 then raise exception 'delivery replay'; end if;passed:=passed+1;
select * into q from public.city_posters_queue where queue_key='v22_rpc_test';
ns:=jsonb_set(jsonb_set(s,'{snapshot_revision}','"q2r2"'),'{items,0}',s->'items'->0||'{"state":"preparation_authorized","owner_queue_decision":{"action":"prepare","message_id":777}}'::jsonb);
select count(*) into n from public.city_posters_queue_transition('v22_rpc_test',2,'q1r1','q2r2',ns,q.outbox||'{"owner_decision":"prepare"}'::jsonb,k||'["callback:123456"]'::jsonb,'q2r2','{"message_id":777,"action":"prepare","callback_id":"123456"}'::jsonb);
if n<>1 then raise exception 'owner RPC'; end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_transition('v22_rpc_test',3,'q2r2','q3r3',jsonb_set(ns,'{snapshot_revision}','"q3r3"'),q.outbox||'{"owner_decision":"prepare"}'::jsonb,k||'["callback:123456"]'::jsonb,'q3r3','{"message_id":777,"action":"prepare","callback_id":"123456"}'::jsonb);
if n<>0 then raise exception 'callback replay'; end if;passed:=passed+1;
select * into q from public.city_posters_queue where queue_key='v22_rpc_test';
if q.snapshot->'items'->0->>'state'<>'preparation_authorized' or not(q.used_keys ? 'callback:123456') then raise exception 'state/keys'; end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_rpc_test',3,'q2r2','bad-claim',q.snapshot,null);
if n<>0 then raise exception 'bad claim'; end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_rpc_test',3,'q2r2','q4r4',q.snapshot,'{"forged":true}'::jsonb);
if n<>0 then raise exception 'forged receipt'; end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_rpc_test',3,'q2r2','q4r4',q.snapshot,null);
if n<>1 then raise exception 'worker claim'; end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_rpc_test',4,'q2r2','q4r4',q.snapshot,null);
if n<>0 then raise exception 'duplicate claim'; end if;passed:=passed+1;
raise notice 'PASS % SQL assertions',passed;
end $t$;
rollback;