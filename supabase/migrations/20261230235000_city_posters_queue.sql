-- Atomic queue; preserve n8n RPC signatures. Router transition authorization remains external.
create table public.city_posters_queue (
 queue_key text primary key check (length(queue_key)>0),
 state_version integer not null default 1 check(state_version>0),
 snapshot_revision text not null check(length(snapshot_revision)>0),
 snapshot jsonb not null, outbox jsonb not null,
 used_keys jsonb not null default '[]'::jsonb,
 claim_id text not null check(length(claim_id)>0),
 receipt jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check ((jsonb_typeof(snapshot)='object' and snapshot->>'queue_id'=queue_key and snapshot->>'snapshot_revision'=snapshot_revision and jsonb_typeof(snapshot->'items')='array') is true),
 check (jsonb_typeof(outbox)='object'), check(jsonb_typeof(used_keys)='array'), check(jsonb_typeof(receipt)='object')
);
alter table public.city_posters_queue enable row level security;
revoke all on public.city_posters_queue from public, anon, authenticated;
grant select,insert,update on public.city_posters_queue to service_role;
create function public.city_posters_queue_create(p_queue_key text,p_revision text,p_snapshot jsonb,p_outbox jsonb,p_claim_id text,p_receipt jsonb default '{}'::jsonb)
returns setof public.city_posters_queue language sql security invoker set search_path='' as $$
 insert into public.city_posters_queue(queue_key,snapshot_revision,snapshot,outbox,claim_id,receipt)
 values(p_queue_key,p_revision,p_snapshot,p_outbox,p_claim_id,p_receipt)
 on conflict(queue_key) do nothing returning *;
$$;
create function public.city_posters_queue_advance(p_queue_key text,p_expected_version integer,p_expected_revision text,p_new_revision text,p_snapshot jsonb,p_receipt jsonb default null)
returns setof public.city_posters_queue language sql security invoker set search_path='' as $$
 update public.city_posters_queue q set state_version=q.state_version+1,snapshot_revision=p_new_revision,snapshot=p_snapshot,receipt=coalesce(p_receipt,q.receipt),updated_at=now()
 where q.queue_key=p_queue_key and q.state_version=p_expected_version and q.snapshot_revision=p_expected_revision and p_new_revision<>p_expected_revision returning q.*;
$$;
revoke all on function public.city_posters_queue_create(text,text,jsonb,jsonb,text,jsonb) from public,anon,authenticated;
revoke all on function public.city_posters_queue_advance(text,integer,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.city_posters_queue_create(text,text,jsonb,jsonb,text,jsonb) to service_role;
grant execute on function public.city_posters_queue_advance(text,integer,text,text,jsonb,jsonb) to service_role;
