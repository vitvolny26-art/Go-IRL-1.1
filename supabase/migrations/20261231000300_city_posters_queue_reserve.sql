create function public.city_posters_queue_reserve(p_queue_key text,p_expected_version integer,p_expected_revision text,p_claim_id text,p_outbox jsonb)
returns setof public.city_posters_queue language sql security invoker set search_path='' as $$
update public.city_posters_queue q set state_version=q.state_version+1,claim_id=p_claim_id,outbox=p_outbox,used_keys=q.used_keys||jsonb_build_array(p_outbox->>'key'),receipt='{}'::jsonb,updated_at=now()
where q.queue_key=p_queue_key and q.state_version=p_expected_version and q.snapshot_revision=p_expected_revision
and p_claim_id ~ '^q[0-9]+r[0-9]+$' and p_claim_id<>q.claim_id and p_claim_id<>q.snapshot_revision
and (q.outbox='{}'::jsonb or q.outbox->>'status' in ('delivered','abandoned'))
and p_outbox->>'status'='in_flight' and p_outbox->>'claim_id'=p_claim_id
and p_outbox->'owner_chat_id'=q.snapshot->'owner_chat_id' and jsonb_typeof(p_outbox->'owner_chat_id')='number'
and not (p_outbox ?| array['message_id','owner_decision'])
and jsonb_array_length(q.used_keys)<499 and not q.used_keys ? (p_outbox->>'key')
and exists(select 1 from (select x from jsonb_array_elements(q.snapshot->'items') with ordinality a(x,i) where x->>'state' not in ('published_verified','rejected') order by i limit 1) c
where c.x->>'id'=p_outbox->>'card_id' and c.x->>'revision'=p_outbox->>'revision'
and case when jsonb_typeof(c.x->'expires_ms')='number' then (c.x->>'expires_ms')::numeric>extract(epoch from clock_timestamp())*1000 else false end
and p_outbox->>'key'=replace(jsonb_build_array(q.queue_key,c.x->>'id',c.x->>'revision',p_outbox->>'action')::text,', ', ',')
and ((c.x->>'state'='queued' and p_outbox->>'action'='review') or (c.x->>'state'='approved_for_preparation' and p_outbox->>'action'='preparation_permission' and c.x->>'approved_revision'=c.x->>'revision') or (c.x->>'state'='ready' and p_outbox->>'action'='publication_permission' and c.x->>'approved_revision'=c.x->>'revision' and c.x->'production_ready'='true'::jsonb and c.x->'preflight_ok'='true'::jsonb and c.x->>'event_id' is not null)))
returning q.*;
$$;
revoke all on function public.city_posters_queue_reserve(text,integer,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.city_posters_queue_reserve(text,integer,text,text,jsonb) to service_role;