-- Ephemeral CI fixture only; not a migration.
create table oauth_dev_link_challenges(digest text primary key,user_id uuid not null,session_digest text not null,expires_at timestamptz not null,consumed_at timestamptz);
create table oauth_dev_provider_links(issuer text not null,client_id text not null,subject text not null,user_id uuid not null,primary key(issuer,client_id,subject));
alter table oauth_dev_link_challenges enable row level security;
alter table oauth_dev_provider_links enable row level security;
revoke all on oauth_dev_link_challenges,oauth_dev_provider_links from public;
