-- City Posters Queue v2.2: worker-only CAS advance and verified preparation routing.
create or replace function public.city_posters_queue_advance(
 p_queue_key text,p_expected_version integer,p_expected_revision text,
 p_new_revision text,p_snapshot jsonb,p_receipt jsonb default null)
returns setof public.city_posters_queue
language sql security invoker set search_path='' as $$
 update public.city_posters_queue q
 set state_version=q.state_version+1,claim_id=p_new_revision,updated_at=now()
 where q.queue_key=p_queue_key and q.state_version=p_expected_version
 and q.snapshot_revision=p_expected_revision
 and p_new_revision ~ '^q[0-9]+r[0-9]+$'
 and p_new_revision<>q.claim_id and p_new_revision<>q.snapshot_revision
 and p_snapshot=q.snapshot
 and (p_receipt is null or p_receipt=q.receipt)
 returning q.*;
$$;
revoke all on function public.city_posters_queue_advance(text,integer,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.city_posters_queue_advance(text,integer,text,text,jsonb,jsonb) to service_role;

create or replace function public.city_posters_queue_finish_prepare(
 p_queue_key text,p_expected_version integer,p_expected_revision text,
 p_preparation_claim text,p_card_id text,p_card_revision text,
 p_new_revision text,p_result jsonb)
returns setof public.city_posters_queue
language plpgsql security invoker set search_path='' as $$
declare q public.city_posters_queue; c jsonb; idx integer; next_card jsonb;
begin
 select * into q from public.city_posters_queue
 where queue_key=p_queue_key and state_version=p_expected_version
 and snapshot_revision=p_expected_revision and claim_id=p_preparation_claim for update;
 if not found then return; end if;
 select x,(i-1)::integer into c,idx from jsonb_array_elements(q.snapshot->'items')
 with ordinality a(x,i) where x->>'state' not in ('published_verified','rejected')
 order by i limit 1;
 if (c->>'state'='preparing' and c->>'preparation_claim'=p_preparation_claim
 and c->>'id'=p_card_id and c->>'revision'=p_card_revision
 and c->>'approved_revision'=p_card_revision
 and q.outbox->>'card_id'=p_card_id and q.outbox->>'revision'=p_card_revision
 and q.outbox->>'status'='delivered' and q.outbox->>'action'='preparation_permission'
 and q.outbox->>'owner_decision'='prepare'
 and p_new_revision ~ '^fin[0-9]+r[0-9]+$' and p_new_revision<>q.snapshot_revision
 and jsonb_typeof(p_result)='object' and p_result->>'card_id'=p_card_id
 and p_result->>'revision'=p_card_revision
 and p_result->>'preparation_claim'=p_preparation_claim) is not true then return; end if;
 if p_result->>'kind'='prepared' then
  if (p_result->'production_ready'='true'::jsonb and p_result->'preflight_ok'='true'::jsonb
  and p_result->>'event_id' ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
  and p_result->>'slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and p_result->>'official_url' ~ '^https://[^[:space:]]+$'
  and p_result->>'cover_path' ~ '^afishi/city/[A-Za-z0-9_/-]+-4x3[.]jpg$'
  and p_result->>'portrait_path' ~ '^afishi/city/[A-Za-z0-9_/-]+-9x16[.]jpg$'
  and replace(p_result->>'cover_path','-4x3.jpg','')=replace(p_result->>'portrait_path','-9x16.jpg','')
  and coalesce(p_result->>'expected_city',p_result->>'city')='olomouc'
  and jsonb_typeof(coalesce(p_result->'expected_chat_id',p_result->'chat_id'))='number'
  and jsonb_typeof(coalesce(p_result->'expected_topic_id',p_result->'topic_id'))='number'
  and coalesce(p_result->>'expected_topic_id',p_result->>'topic_id') ~ '^[1-9][0-9]*$'
  and coalesce(p_result->>'expected_chat_id',p_result->>'chat_id') ~ '^-?[1-9][0-9]*$'
  ) is not true then return; end if;
  next_card:=c||jsonb_build_object('state','ready','event_id',p_result->'event_id',
  'slug',p_result->'slug','official_url',p_result->'official_url',
  'cover_path',p_result->'cover_path','portrait_path',p_result->'portrait_path',
  'production_ready',true,'preflight_ok',true,
  'expected_city',coalesce(p_result->>'expected_city',p_result->>'city'),
  'expected_chat_id',coalesce(p_result->'expected_chat_id',p_result->'chat_id'),
  'expected_topic_id',coalesce(p_result->'expected_topic_id',p_result->'topic_id'));
 elsif p_result->>'kind'='preparation_failed' then
  if (jsonb_typeof(p_result->'error_code')='string'
  and length(p_result->>'error_code') between 1 and 200) is not true then return; end if;
  next_card:=c||jsonb_build_object('state','preparation_failed',
  'production_ready',false,'preflight_ok',false,'error_code',p_result->'error_code');
 else return; end if;
 return query update public.city_posters_queue t
 set state_version=t.state_version+1,snapshot_revision=p_new_revision,
 snapshot=jsonb_set(jsonb_set(t.snapshot,array['items',idx::text],next_card),
 array['snapshot_revision'],to_jsonb(p_new_revision)),
 receipt=p_result,updated_at=now()
 where t.queue_key=p_queue_key and t.state_version=p_expected_version returning t.*;
end $$;
revoke all on function public.city_posters_queue_finish_prepare(text,integer,text,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.city_posters_queue_finish_prepare(text,integer,text,text,text,text,text,text,jsonb) to service_role;
