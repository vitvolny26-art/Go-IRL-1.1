create table public.int009_instagram_pilot_publications (
  event_id uuid primary key check (event_id in ('3bc82571-fad6-43eb-9420-c8ca4e76d903'::uuid, '7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid)),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  status text not null check (status in ('claimed','published','needs_review')),
  container_id text,
  media_id text,
  created_at timestamptz not null default now(),
  published_at timestamptz,
  check (status <> 'published' or (container_id is not null and media_id is not null and published_at is not null))
);
alter table public.int009_instagram_pilot_publications enable row level security;
revoke all on table public.int009_instagram_pilot_publications from public, anon, authenticated;
grant select, insert, update on table public.int009_instagram_pilot_publications to service_role;
