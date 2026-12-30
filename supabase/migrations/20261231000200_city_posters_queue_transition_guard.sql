create or replace function public.city_posters_queue_transition(
 p_queue_key text,p_expected_version integer,p_expected_revision text,p_new_revision text,p_snapshot jsonb,p_outbox jsonb,p_used_keys jsonb,p_claim_id text,p_receipt jsonb)
returns setof public.city_posters_queue language sql security invoker set search_path='' as $$
update public.city_posters_queue q set state_version=q.state_version+1,snapshot_revision=p_new_revision,snapshot=p_snapshot,outbox=coalesce(nullif(p_outbox,'null'::jsonb),'{}'::jsonb),used_keys=p_used_keys,claim_id=p_claim_id,receipt=coalesce(nullif(p_receipt,'null'::jsonb),'{}'::jsonb),updated_at=now()
where q.queue_key=p_queue_key and q.state_version=p_expected_version and q.snapshot_revision=p_expected_revision
and p_used_keys @> q.used_keys
and jsonb_array_length(p_used_keys)=(select count(distinct k) from jsonb_array_elements(p_used_keys) k)
and (p_snapshot-'items'-'snapshot_revision')=(q.snapshot-'items'-'snapshot_revision')
and jsonb_array_length(p_snapshot->'items')=jsonb_array_length(q.snapshot->'items')
and not exists(select 1 from jsonb_array_elements(q.snapshot->'items') with ordinality a(x,i) join jsonb_array_elements(p_snapshot->'items') with ordinality b(y,j) on i=j where (x->>'id' is distinct from y->>'id') or (x->>'revision' is distinct from y->>'revision'))
and (
(p_new_revision=p_expected_revision and p_snapshot=q.snapshot and p_used_keys=q.used_keys and p_claim_id=q.claim_id
and q.outbox->>'status'='in_flight' and p_outbox->>'status' in ('delivered','unknown','invalid_markup')
and (p_outbox-'status'-'message_id')=(q.outbox-'status'-'message_id')
and (p_outbox->>'status'<>'delivered' or (jsonb_typeof(p_outbox->'message_id')='number' and p_receipt->'message_id'=p_outbox->'message_id')))
or
(p_new_revision<>p_expected_revision and p_claim_id=p_new_revision and p_claim_id<>q.claim_id
and q.outbox->>'status'='delivered' and p_receipt->>'callback_id' ~ '^[0-9]{6,32}$'
and not q.used_keys ? ('callback:'||(p_receipt->>'callback_id'))
and p_used_keys=q.used_keys||jsonb_build_array('callback:'||(p_receipt->>'callback_id'))
and p_receipt->'message_id'=q.outbox->'message_id'
and p_outbox=(q.outbox||jsonb_build_object('owner_decision',p_receipt->>'action'))
and (select count(*) from jsonb_array_elements(q.snapshot->'items') with ordinality a(x,i) join jsonb_array_elements(p_snapshot->'items') with ordinality b(y,j) on i=j where x<>y)=1
and exists(select 1 from jsonb_array_elements(q.snapshot->'items') with ordinality a(x,i) join jsonb_array_elements(p_snapshot->'items') with ordinality b(y,j) on i=j
where x<>y and x->>'id'=q.outbox->>'card_id' and x->>'revision'=q.outbox->>'revision'
and case when jsonb_typeof(x->'expires_ms')='number' then (x->>'expires_ms')::numeric>extract(epoch from clock_timestamp())*1000 else false end
and ((x->>'state'='approved_for_preparation' and q.outbox->>'action'='preparation_permission' and q.outbox->>'owner_decision' is null and ((p_receipt->>'action'='prepare' and y->>'state'='preparation_authorized' and q.outbox->'prepare_supported'='true'::jsonb and x->>'approved_revision'=x->>'revision') or (p_receipt->>'action'='skip' and y->>'state'='rejected')))
or (x->>'state'='ready' and q.outbox->>'action'='publication_permission' and q.outbox->>'owner_decision' is null and ((p_receipt->>'action'='publish' and y->>'state'='publishing' and x->'production_ready'='true'::jsonb and x->'preflight_ok'='true'::jsonb and x->>'approved_revision'=x->>'revision' and x->>'event_id' is not null) or (p_receipt->>'action'='skip' and y->>'state'='rejected')))
or (x->>'state'='preparation_failed' and q.outbox->>'action'='preparation_permission' and q.outbox->>'owner_decision'='prepare' and p_receipt->>'action'='skip' and y->>'state'='rejected'))
and (x-'state'-'owner_queue_decision'-'owner_publication_decision'-'publication_claim')=(y-'state'-'owner_queue_decision'-'owner_publication_decision'-'publication_claim')
)))
returning q.*;
$$;
revoke all on function public.city_posters_queue_transition(text,integer,text,text,jsonb,jsonb,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.city_posters_queue_transition(text,integer,text,text,jsonb,jsonb,jsonb,text,jsonb) to service_role;