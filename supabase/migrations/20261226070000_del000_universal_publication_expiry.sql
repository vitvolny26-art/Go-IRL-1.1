begin;
alter table public.city_posters_telegram_publications
  add column if not exists delete_attempts integer not null default 0,
  add column if not exists next_delete_at timestamptz,
  add column if not exists delete_state text not null default 'pending',
  add column if not exists mtproto_required boolean not null default false,
  add column if not exists publication_fingerprint text;
alter table public.city_posters_telegram_publications drop constraint if exists city_posters_telegram_delete_state_check;
alter table public.city_posters_telegram_publications add constraint city_posters_telegram_delete_state_check check (delete_state in ('pending','claimed','deleted','fallback_pending','needs_review'));
create index if not exists city_posters_telegram_expiry_queue_idx on public.city_posters_telegram_publications(next_delete_at, expires_at) where deleted_at is null and delete_state in ('pending','fallback_pending');
alter table public.int009_meta_social_relay add column if not exists delete_attempts integer not null default 0, add column if not exists next_delete_at timestamptz, add column if not exists publication_fingerprint text;
create index if not exists int009_meta_relay_expiry_queue_idx on public.int009_meta_social_relay(next_delete_at, expires_at) where status in ('published','published_pending_verification','needs_review');
commit;
