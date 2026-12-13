-- INT005 TEST-only Redis-free Postgres rate limit backend.
-- Applied to Supabase TEST fgajrdwtpvmhgnxhwjqs; NOT to Production.
-- Review carefully before promoting as a production migration.
create table if not exists private.int005_rate_counters (
 scope text not null check (scope in ('mcp','catalog')),
 window_start timestamptz not null,
 identity_hash text not null check (identity_hash ~ '^[0-9a-f]{64}$'),
 hits integer not null check (hits > 0),
 primary key (scope, window_start, identity_hash)
);
revoke all on private.int005_rate_counters from public, anon, authenticated;
alter table private.int005_rate_counters enable row level security;
create or replace function public.int005_rate_limit_increment(p_scope text,p_identity_hash text)
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_window timestamptz; v_hits integer;
begin
 if p_scope not in ('mcp','catalog') or p_scope is null or p_identity_hash is null or p_identity_hash !~ '^[0-9a-f]{64}$' then
  raise exception 'invalid rate limit arguments' using errcode='22023';
 end if;
 v_window := date_trunc('minute',clock_timestamp());
 insert into private.int005_rate_counters(scope,window_start,identity_hash,hits)
 values(p_scope,v_window,p_identity_hash,1)
 on conflict(scope,window_start,identity_hash)
 do update set hits=private.int005_rate_counters.hits+1
 returning hits into v_hits;
 return v_hits;
end $$;
revoke all on function public.int005_rate_limit_increment(text,text) from public, anon, authenticated;
grant execute on function public.int005_rate_limit_increment(text,text) to service_role;
create or replace function private.int005_rate_limit_cleanup()
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_deleted bigint;
begin
 delete from private.int005_rate_counters where window_start < date_trunc('minute',clock_timestamp()) - interval '5 minutes';
 get diagnostics v_deleted = row_count;
 return v_deleted;
end $$;
revoke all on function private.int005_rate_limit_cleanup() from public, anon, authenticated;
grant execute on function private.int005_rate_limit_cleanup() to service_role;
-- Cleanup scheduling is not activated; requires separate operational approval.
