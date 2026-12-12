-- REVIEW ONLY. Not a migration. Never execute against PROD.
create table oauth_dev_codes (
 digest text primary key, user_id uuid not null, client_id text not null,
 redirect_uri text not null, challenge text not null, resource text not null,
 scopes text[] not null, expires_at timestamptz not null, consumed_at timestamptz
);
alter table oauth_dev_codes enable row level security;
revoke all on oauth_dev_codes from public, anon, authenticated;
-- Parameterized server-side transaction template:
-- update oauth_dev_codes set consumed_at = now()
-- where digest = $1 and client_id = $2 and redirect_uri = $3
-- and challenge = $4 and resource = $5 and consumed_at is null
-- and expires_at > now() returning user_id, client_id, resource, scopes;
-- Exactly one row required. Server-only access and cleanup policy required.

create table oauth_dev_consents (
 digest text primary key, user_id uuid not null, session_digest text not null,
 params text not null check (length(params)<=4096), resource text not null,
 expires_at timestamptz not null, consumed_at timestamptz
);
alter table oauth_dev_consents enable row level security;
revoke all on oauth_dev_consents from public, anon, authenticated;
