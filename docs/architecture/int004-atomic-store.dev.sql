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

-- DEV only: bounded cleanup; schedule only after explicit deployment approval.
create index oauth_dev_codes_expiry on oauth_dev_codes(expires_at);
create index oauth_dev_consents_expiry on oauth_dev_consents(expires_at);
create function oauth_dev_cleanup() returns void language sql set search_path = public, pg_temp as $$
 delete from public.oauth_dev_codes where digest in (select digest from public.oauth_dev_codes where expires_at < now() order by expires_at limit 1000);
 delete from public.oauth_dev_consents where digest in (select digest from public.oauth_dev_consents where expires_at < now() order by expires_at limit 1000);
$$;
revoke all on function oauth_dev_cleanup() from public, anon, authenticated;
create table oauth_dev_rate (
 user_id uuid not null, resource text not null, bucket bigint not null, count integer not null check(count between 1 and 20),
 primary key(user_id,resource,bucket)
);
alter table oauth_dev_rate enable row level security;
revoke all on oauth_dev_rate from public, anon, authenticated;

create index oauth_dev_rate_bucket on oauth_dev_rate(bucket);
create function oauth_dev_rate_cleanup() returns void language sql set search_path = public, pg_temp as $$
 delete from public.oauth_dev_rate where (user_id,resource,bucket) in (select user_id,resource,bucket from public.oauth_dev_rate where bucket < floor(extract(epoch from now())/60)::bigint-2 order by bucket limit 1000);
$$;
revoke all on function oauth_dev_rate_cleanup() from public, anon, authenticated;

create table oauth_dev_token_rate(resource text not null,bucket bigint not null,count integer not null check(count between 1 and 120),primary key(resource,bucket));
alter table oauth_dev_token_rate enable row level security;
revoke all on oauth_dev_token_rate from public,anon,authenticated;
create function oauth_dev_token_rate_cleanup() returns void language sql set search_path=public,pg_temp as $$
 delete from public.oauth_dev_token_rate where (resource,bucket) in (select resource,bucket from public.oauth_dev_token_rate where bucket<floor(extract(epoch from now())/60)::bigint-2 limit 1000);
$$;
revoke all on function oauth_dev_token_rate_cleanup() from public,anon,authenticated;

create table oauth_dev_link_challenges(digest text primary key,user_id uuid not null,session_digest text not null,expires_at timestamptz not null,consumed_at timestamptz);
create table oauth_dev_provider_links(issuer text not null,client_id text not null,subject text not null,user_id uuid not null,primary key(issuer,client_id,subject));
alter table oauth_dev_link_challenges enable row level security;
alter table oauth_dev_provider_links enable row level security;
revoke all on oauth_dev_link_challenges,oauth_dev_provider_links from public,anon,authenticated;

create table oauth_dev_accounts(id uuid primary key,user_key text unique not null);
alter table oauth_dev_accounts enable row level security;
revoke all on oauth_dev_accounts from public,anon,authenticated;
