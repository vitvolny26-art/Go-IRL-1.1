-- Disposable CI role only, not a production migration.
alter table oauth_dev_openai_accounts add column user_key text unique;
create role int004a_runtime login password 'fixture-runtime-only' nosuperuser nocreatedb nocreaterole noinherit nobypassrls;
grant usage on schema public to int004a_runtime;
grant select on oauth_dev_openai_accounts to int004a_runtime;
-- SELECT FOR SHARE requires UPDATE privilege on at least one column.
-- Grant it on id only; there is no UPDATE RLS policy, so rows cannot be modified.
grant update(id) on oauth_dev_openai_accounts to int004a_runtime;
grant select,insert,delete on oauth_dev_openai_transactions to int004a_runtime;
grant select,insert,update(user_id) on oauth_dev_openai_links to int004a_runtime;
create policy int004a_account_read on oauth_dev_openai_accounts for select to int004a_runtime using (active);
create policy int004a_transaction_read on oauth_dev_openai_transactions for select to int004a_runtime using (true);
create policy int004a_transaction_insert on oauth_dev_openai_transactions for insert to int004a_runtime with check (true);
create policy int004a_transaction_delete on oauth_dev_openai_transactions for delete to int004a_runtime using (true);
create policy int004a_link_read on oauth_dev_openai_links for select to int004a_runtime using (true);
create policy int004a_link_insert on oauth_dev_openai_links for insert to int004a_runtime with check (true);
-- The storage adapter performs an idempotent UPDATE only; enforce immutability even for direct SQL.
create function int004a_immutable_owner() returns trigger language plpgsql as $$ begin
 if new.user_id is distinct from old.user_id then raise exception 'identity owner immutable'; end if;
 return new;
end; $$;
create trigger int004a_immutable_owner before update on oauth_dev_openai_links for each row execute function int004a_immutable_owner();
create policy int004a_link_update on oauth_dev_openai_links for update to int004a_runtime using (true) with check (true);

-- Row locking also requires an UPDATE visibility policy. WITH CHECK false prevents actual writes.
create policy int004a_account_lock on oauth_dev_openai_accounts for update to int004a_runtime using (active) with check (false);
