-- One exact pilot item can have four independent external placements.
-- No background job or public access is enabled by this migration.
create table public.int009_meta_pilot_placements (
 event_id uuid not null check (event_id in ('3bc82571-fad6-43eb-9420-c8ca4e76d903'::uuid,'7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid)),
 placement text not null check (placement in ('facebook_feed','instagram_feed','facebook_story','instagram_story')),
 fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
 status text not null default 'claimed' check (status in ('claimed','uploaded','published','removing','needs_review','removed','expired_verified')),
 expires_at timestamptz not null,
 upload_id text, provider_id text, created_at timestamptz not null default now(), published_at timestamptz, removed_at timestamptz,
 primary key(event_id,placement),
 check (status not in ('published','removed','expired_verified') or (provider_id is not null and published_at is not null)),
 check (status not in ('removed','expired_verified') or removed_at is not null)
);
create unique index int009_meta_pilot_provider_unique on public.int009_meta_pilot_placements (placement,provider_id) where provider_id is not null;
create index int009_meta_pilot_expiry on public.int009_meta_pilot_placements (expires_at) where status='published';
alter table public.int009_meta_pilot_placements enable row level security;
revoke all on public.int009_meta_pilot_placements from public,anon,authenticated;
grant select,insert,update on public.int009_meta_pilot_placements to service_role;
