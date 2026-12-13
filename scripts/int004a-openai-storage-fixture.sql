-- Isolated CI only. Never apply to PROD.
create table oauth_dev_openai_accounts(id uuid primary key,active boolean not null);
create table oauth_dev_openai_transactions(state_digest text primary key,browser_digest text not null,client_id text not null,user_id uuid not null references oauth_dev_openai_accounts(id),session_digest text not null,nonce text not null,verifier text not null,expires_at timestamptz not null);
create index oauth_dev_openai_expiry on oauth_dev_openai_transactions(expires_at);
create table oauth_dev_openai_links(issuer text not null,client_id text not null,subject text not null,user_id uuid not null references oauth_dev_openai_accounts(id),primary key(issuer,client_id,subject));
alter table oauth_dev_openai_accounts enable row level security;
alter table oauth_dev_openai_transactions enable row level security;
alter table oauth_dev_openai_links enable row level security;
revoke all on oauth_dev_openai_accounts,oauth_dev_openai_transactions,oauth_dev_openai_links from public;
