-- Ephemeral CI fixture only. Do not execute against PROD.
-- Dedicated NOLOGIN function owner; runtime is not a member.
create role int004a_functions nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
create role int004a_maintenance nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema public to int004a_functions,int004a_maintenance;
create table public.oauth_dev_openai_rate(user_id uuid not null,client_id text not null,phase text not null,bucket bigint not null,hits integer not null check(hits between 1 and 10),primary key(user_id,client_id,phase,bucket));
create index int004a_rate_expiry on public.oauth_dev_openai_rate(bucket);
alter table public.oauth_dev_openai_rate enable row level security;
revoke all on public.oauth_dev_openai_rate from public,int004a_runtime;
grant select on public.oauth_dev_openai_accounts to int004a_functions;
grant update(id) on public.oauth_dev_openai_accounts to int004a_functions;
grant select,insert,delete on public.oauth_dev_openai_transactions to int004a_functions;
-- SELECT FOR UPDATE SKIP LOCKED requires column UPDATE privilege for the NOLOGIN function owner.
-- Runtime and maintenance callers retain EXECUTE-only grants.
grant update(expires_at) on public.oauth_dev_openai_transactions to int004a_functions;
grant select,insert,update(user_id) on public.oauth_dev_openai_links to int004a_functions;
grant select,insert,update(hits),delete on public.oauth_dev_openai_rate to int004a_functions;
create policy int004a_fn_account_read on public.oauth_dev_openai_accounts for select to int004a_functions using(active);
create policy int004a_fn_account_lock on public.oauth_dev_openai_accounts for update to int004a_functions using(active) with check(false);
create policy int004a_fn_tx on public.oauth_dev_openai_transactions for all to int004a_functions using(true) with check(true);
create policy int004a_fn_links on public.oauth_dev_openai_links for all to int004a_functions using(true) with check(true);
create policy int004a_fn_rate on public.oauth_dev_openai_rate for all to int004a_functions using(true) with check(true);
create function public.int004a_lookup(p_key text) returns table(id text,user_key text) language sql security definer set search_path=pg_catalog,pg_temp as $$ select a.id::text,a.user_key from public.oauth_dev_openai_accounts a where a.user_key=p_key and a.active $$;
create function public.int004a_put(p_state text,p_browser text,p_client text,p_user uuid,p_session text,p_nonce text,p_verifier text,p_exp bigint) returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
 if p_state !~ '^[a-f0-9]{64}$' or p_browser !~ '^[a-f0-9]{64}$' or p_session !~ '^[a-f0-9]{64}$' or p_client !~ '^oaiapp_[A-Za-z0-9_-]+$' or p_nonce !~ '^[A-Za-z0-9_-]{43}$' or p_verifier !~ '^[A-Za-z0-9_-]{43}$' then return false; end if;
 insert into public.oauth_dev_openai_transactions(state_digest,browser_digest,client_id,user_id,session_digest,nonce,verifier,expires_at)
 select p_state,p_browser,p_client,a.id,p_session,p_nonce,p_verifier,to_timestamp(p_exp::double precision/1000) from public.oauth_dev_openai_accounts a where a.id=p_user and a.active and to_timestamp(p_exp::double precision/1000)>now() and to_timestamp(p_exp::double precision/1000)<=now()+interval '10 minutes';
 return found;
end $$;
create function public.int004a_consume(p_state text,p_browser text,p_client text) returns table("user" text,session text,nonce text,verifier text,expires text) language sql security definer set search_path=pg_catalog,pg_temp as $$
 delete from public.oauth_dev_openai_transactions t where t.state_digest=p_state and t.browser_digest=p_browser and t.client_id=p_client and t.expires_at>now() returning t.user_id::text,t.session_digest,t.nonce,t.verifier,(extract(epoch from t.expires_at)*1000)::bigint::text
$$;
create function public.int004a_link(p_user uuid,p_issuer text,p_client text,p_subject text) returns text language sql security definer set search_path=pg_catalog,pg_temp as $$
 with active as (select id from public.oauth_dev_openai_accounts where id=p_user and active and p_issuer='https://auth.openai.com' and p_client ~ '^oaiapp_[A-Za-z0-9_-]+$' and length(p_subject) between 1 and 255 for share),
 linked as (insert into public.oauth_dev_openai_links(issuer,client_id,subject,user_id) select p_issuer,p_client,p_subject,id from active on conflict(issuer,client_id,subject) do update set user_id=oauth_dev_openai_links.user_id where oauth_dev_openai_links.user_id=excluded.user_id returning user_id)
 select case when exists(select 1 from linked) then 'linked' when exists(select 1 from active) then 'conflict' else 'denied' end
$$;
create function public.int004a_rate(p_user uuid,p_client text,p_phase text) returns boolean language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare lim integer; b bigint;
begin
 if p_client is null or p_client !~ '^oaiapp_[A-Za-z0-9_-]+$' or p_phase is null or p_phase not in ('start','callback') then return false; end if;
 lim:=case when p_phase='start' then 5 else 10 end;
 b:=floor(extract(epoch from clock_timestamp())/60)::bigint;
 insert into public.oauth_dev_openai_rate(user_id,client_id,phase,bucket,hits) select id,p_client,p_phase,b,1 from public.oauth_dev_openai_accounts where id=p_user and active
 on conflict(user_id,client_id,phase,bucket) do update set hits=oauth_dev_openai_rate.hits+1 where oauth_dev_openai_rate.hits<lim;
 return found;
end $$;
create function public.int004a_cleanup() returns integer language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare n integer; m integer;
begin
 delete from public.oauth_dev_openai_transactions where state_digest in (select state_digest from public.oauth_dev_openai_transactions where expires_at<=now() order by expires_at limit 1000 for update skip locked);
 get diagnostics n=row_count;
 delete from public.oauth_dev_openai_rate where (user_id,client_id,phase,bucket) in (select user_id,client_id,phase,bucket from public.oauth_dev_openai_rate where bucket<floor(extract(epoch from now())/60)::bigint-2 order by bucket limit 1000 for update skip locked);
 get diagnostics m=row_count;
 return n+m;
end $$;
-- Revoke default PUBLIC execute on all six exact signatures before granting.
alter function public.int004a_lookup(text) owner to int004a_functions;
alter function public.int004a_put(text,text,text,uuid,text,text,text,bigint) owner to int004a_functions;
alter function public.int004a_consume(text,text,text) owner to int004a_functions;
alter function public.int004a_link(uuid,text,text,text) owner to int004a_functions;
alter function public.int004a_rate(uuid,text,text) owner to int004a_functions;
alter function public.int004a_cleanup() owner to int004a_functions;
revoke all on function public.int004a_lookup(text),public.int004a_put(text,text,text,uuid,text,text,text,bigint),public.int004a_consume(text,text,text),public.int004a_link(uuid,text,text,text),public.int004a_rate(uuid,text,text),public.int004a_cleanup() from public;
grant execute on function public.int004a_lookup(text),public.int004a_put(text,text,text,uuid,text,text,text,bigint),public.int004a_consume(text,text,text),public.int004a_link(uuid,text,text,text),public.int004a_rate(uuid,text,text) to int004a_runtime;
grant execute on function public.int004a_cleanup() to int004a_maintenance;
revoke all on public.oauth_dev_openai_accounts,public.oauth_dev_openai_transactions,public.oauth_dev_openai_links from int004a_runtime;
revoke update(id) on public.oauth_dev_openai_accounts from int004a_runtime;
revoke update(user_id) on public.oauth_dev_openai_links from int004a_runtime;
