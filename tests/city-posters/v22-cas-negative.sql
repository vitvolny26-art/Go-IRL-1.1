-- City Posters Queue v2.2 TEST-only negative CAS regression. Always rollback.
begin;
do $t$
declare s jsonb; q public.city_posters_queue; n integer; passed integer:=0;
begin
s:='{"queue_id":"v22_cas_negative","snapshot_revision":"q1r1","owner_chat_id":123,"items":[{"id":"c1","revision":"r1","state":"queued","expires_ms":4102444800000}]}'::jsonb;
insert into public.city_posters_queue(queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id,receipt)
values('v22_cas_negative',1,'q1r1',s,'{}','[]','q1r1','{}');
select count(*) into n from public.city_posters_queue_advance('v22_cas_negative',1,'q1r1','q2r2',s,'{}');
if n<>1 then raise exception 'first claimant failed';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_cas_negative',1,'q1r1','q3r3',s,'{}');
if n<>0 then raise exception 'stale competing claimant won';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_cas_negative',2,'q1r1','q2r2',s,'{}');
if n<>0 then raise exception 'duplicate claim accepted';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_cas_negative',2,'q1r1','q3r3',jsonb_set(s,'{items,0,state}','"published_verified"'),'{}');
if n<>0 then raise exception 'forged snapshot accepted';end if;passed:=passed+1;
select count(*) into n from public.city_posters_queue_advance('v22_cas_negative',2,'q1r1','q3r3',s,'{"fake":true}');
if n<>0 then raise exception 'forged receipt accepted';end if;passed:=passed+1;
select * into q from public.city_posters_queue where queue_key='v22_cas_negative';
if q.state_version<>2 or q.claim_id<>'q2r2' or q.snapshot<>s then raise exception 'CAS invariant violated';end if;passed:=passed+1;
raise notice 'PASS % additional CAS assertions',passed;
end $t$;
rollback;