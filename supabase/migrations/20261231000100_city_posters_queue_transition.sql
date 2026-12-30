-- Router CAS: trusted service role only; owner authorization remains in router.
create function public.city_posters_queue_transition(
 p_queue_key text,p_expected_version integer,p_expected_revision text,
 p_new_revision text,p_snapshot jsonb,p_outbox jsonb,p_used_keys jsonb,
 p_claim_id text,p_receipt jsonb)
returns setof public.city_posters_queue language sql security invoker set search_path='' as $$
 update public.city_posters_queue q set
 state_version=q.state_version+1,snapshot_revision=p_new_revision,
 snapshot=p_snapshot,outbox=coalesce(nullif(p_outbox,'null'::jsonb),'{}'::jsonb),
 used_keys=p_used_keys,claim_id=p_claim_id,
 receipt=coalesce(nullif(p_receipt,'null'::jsonb),'{}'::jsonb),updated_at=now()
 where q.queue_key=p_queue_key and q.state_version=p_expected_version
 and q.snapshot_revision=p_expected_revision
 and p_used_keys @> q.used_keys
 and (p_new_revision<>p_expected_revision or
 (p_snapshot=q.snapshot and p_used_keys=q.used_keys and p_claim_id=q.claim_id
 and q.outbox->>'status'='in_flight'
 and p_outbox->>'status' in ('delivered','unknown','invalid_markup')
 and (p_outbox-'status'-'message_id')=(q.outbox-'status'-'message_id')
 and (p_outbox->>'status'<>'delivered' or
 (jsonb_typeof(p_outbox->'message_id')='number' and p_receipt->'message_id'=p_outbox->'message_id'))))
 returning q.*;
$$;
revoke all on function public.city_posters_queue_transition(text,integer,text,text,jsonb,jsonb,jsonb,text,jsonb) from public,anon,authenticated;
grant execute on function public.city_posters_queue_transition(text,integer,text,text,jsonb,jsonb,jsonb,text,jsonb) to service_role;
