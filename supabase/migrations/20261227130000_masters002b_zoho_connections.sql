-- MASTERS002B: per-master Zoho connection metadata and encrypted token envelope.
create table if not exists public.masters002_zoho_connections (
  master_key text primary key,
  zoho_account_id text,
  organization_id text,
  contacts_url text,
  access_token_ciphertext text not null,
  refresh_token_ciphertext text,
  token_expires_at timestamptz,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.masters002_zoho_connections enable row level security;
revoke all on public.masters002_zoho_connections from anon, authenticated;
comment on table public.masters002_zoho_connections is 'MASTERS002B technical Zoho connection only; ciphertext uses server-only key; no client records.';
