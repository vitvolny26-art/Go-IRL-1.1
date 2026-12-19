-- Additive, operator-gated migration. Requires the existing INT005 private
-- grants schema and Supabase Cron already provisioned in GO IRL Production.
-- Apply before enabling INT005_MCP_REFRESH_ENABLED; no OAuth grant is
-- created for a real user by this migration. No linked accounts are changed.
create table int005_mcp_oauth_private.refresh_families (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  subject uuid not null,
  client_id text not null check (length(client_id) between 1 and 128),
  resource text not null check (resource = 'https://go-irl.fun/mcp'),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index int005_refresh_families_due on int005_mcp_oauth_private.refresh_families(expires_at, id);
create index if not exists int005_grants_cleanup_due on int005_mcp_oauth_private.grants(expires_at, kind, digest);
create table int005_mcp_oauth_private.refresh_tokens (
  digest text primary key check (digest ~ '^[A-Za-z0-9_-]{43}$'),
  family_id uuid not null references int005_mcp_oauth_private.refresh_families(id) on delete cascade,
  used_at timestamptz
);
create index int005_refresh_tokens_family on int005_mcp_oauth_private.refresh_tokens(family_id);
alter table int005_mcp_oauth_private.refresh_families enable row level security;
alter table int005_mcp_oauth_private.refresh_families force row level security;
alter table int005_mcp_oauth_private.refresh_tokens enable row level security;
alter table int005_mcp_oauth_private.refresh_tokens force row level security;
revoke all on int005_mcp_oauth_private.refresh_families, int005_mcp_oauth_private.refresh_tokens from public, anon, authenticated;
grant select, insert, update, delete on int005_mcp_oauth_private.refresh_families, int005_mcp_oauth_private.refresh_tokens to service_role;

create function public.int005_mcp_refresh_issue(
  p_code_digest text, p_next_digest text, p_redirect_uri text, p_challenge text,
  p_subject uuid, p_client_id text, p_resource text
) returns uuid language plpgsql set search_path = '' as $$
declare v_family uuid;
begin
  if p_resource is distinct from 'https://go-irl.fun/mcp' then return null; end if;
  delete from int005_mcp_oauth_private.grants g
    where g.kind='code' and g.digest=p_code_digest and g.expires_at > pg_catalog.clock_timestamp()
      and g.binding=pg_catalog.jsonb_build_object('clientId',p_client_id,'redirectUri',p_redirect_uri,
          'resource',p_resource,'challenge',p_challenge)
      and g.payload->>'subject'=p_subject::text
      and exists (select 1 from public.app_users a join public.user_provider_identities i using(user_key)
                  where a.id=p_subject and a.status='active' and i.provider='google' and i.status='active');
  if not found then return null; end if;
  insert into int005_mcp_oauth_private.refresh_families(subject,client_id,resource,expires_at)
    values(p_subject,p_client_id,p_resource,pg_catalog.clock_timestamp()+interval '7 days')
    returning id into v_family;
  insert into int005_mcp_oauth_private.refresh_tokens(digest,family_id) values(p_next_digest,v_family);
  return v_family;
end $$;

create function public.int005_mcp_refresh_rotate(
  p_previous_digest text, p_next_digest text, p_subject uuid, p_client_id text, p_resource text
) returns uuid language plpgsql set search_path = '' as $$
declare v_family uuid; v_used_at timestamptz;
begin
  -- Serialize one grant family; then re-read the specific token after acquiring
  -- that lock so parallel redemption cannot issue two refresh successors.
  select f.id into v_family
    from int005_mcp_oauth_private.refresh_families f
    join int005_mcp_oauth_private.refresh_tokens t on t.family_id=f.id
    where t.digest=p_previous_digest and f.subject=p_subject
      and f.client_id=p_client_id and f.resource=p_resource
      and f.revoked_at is null and f.expires_at > pg_catalog.clock_timestamp()
    for update of f;
  if not found then return null; end if;
  select t.used_at into v_used_at
    from int005_mcp_oauth_private.refresh_tokens t where t.digest=p_previous_digest and t.family_id=v_family;
  if not found then return null; end if;
  if v_used_at is not null then
    update int005_mcp_oauth_private.refresh_families set revoked_at=pg_catalog.clock_timestamp() where id=v_family;
    return null;
  end if;
  if not exists (select 1 from public.app_users a join public.user_provider_identities i using(user_key)
                where a.id=p_subject and a.status='active' and i.provider='google' and i.status='active') then
    update int005_mcp_oauth_private.refresh_families set revoked_at=pg_catalog.clock_timestamp() where id=v_family;
    return null;
  end if;
  update int005_mcp_oauth_private.refresh_tokens set used_at=pg_catalog.clock_timestamp() where digest=p_previous_digest;
  insert into int005_mcp_oauth_private.refresh_tokens(digest,family_id) values(p_next_digest,v_family);
  return v_family;
end $$;

create function public.int005_mcp_refresh_is_active(
  p_family uuid, p_subject uuid, p_client_id text, p_resource text
) returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from int005_mcp_oauth_private.refresh_families f
    join public.app_users a on a.id=f.subject
    where f.id=p_family and f.subject=p_subject and f.client_id=p_client_id and f.resource=p_resource
      and f.revoked_at is null and f.expires_at > pg_catalog.statement_timestamp() and a.status='active'
      and exists (select 1 from public.user_provider_identities i
                  where i.user_key=a.user_key and i.provider='google' and i.status='active')
  );
$$;

create function public.int005_mcp_refresh_revoke(
  p_digest text, p_subject uuid, p_client_id text, p_resource text
) returns void language sql set search_path = '' as $$
  update int005_mcp_oauth_private.refresh_families f set revoked_at=pg_catalog.clock_timestamp()
    from int005_mcp_oauth_private.refresh_tokens t
    where t.digest=p_digest and t.family_id=f.id and f.subject=p_subject
      and f.client_id=p_client_id and f.resource=p_resource and f.revoked_at is null;
$$;

create function public.int005_mcp_oauth_cleanup_expired()
returns table (grants_removed bigint,families_removed bigint) language sql set search_path = '' as $$
  with due_grants as (
    select g.kind,g.digest from int005_mcp_oauth_private.grants g
    where g.expires_at <= pg_catalog.statement_timestamp()
    order by g.expires_at,g.kind,g.digest limit 500
  ), removed_grants as (
    delete from int005_mcp_oauth_private.grants g using due_grants d
    where g.kind=d.kind and g.digest=d.digest and g.expires_at <= pg_catalog.statement_timestamp() returning 1
  ), due_families as (
    select f.id from int005_mcp_oauth_private.refresh_families f
    where f.expires_at <= pg_catalog.statement_timestamp()
    order by f.expires_at,f.id limit 100 for update skip locked
  ), removed_families as (
    delete from int005_mcp_oauth_private.refresh_families f using due_families d
    where f.id=d.id returning 1
  )
  select (select count(*) from removed_grants),(select count(*) from removed_families);
$$;

revoke all on function public.int005_mcp_refresh_issue(text,text,text,text,uuid,text,text),
  public.int005_mcp_refresh_rotate(text,text,uuid,text,text),public.int005_mcp_refresh_is_active(uuid,uuid,text,text),
  public.int005_mcp_refresh_revoke(text,uuid,text,text),public.int005_mcp_oauth_cleanup_expired() from public,anon,authenticated;
grant execute on function public.int005_mcp_refresh_issue(text,text,text,text,uuid,text,text),
  public.int005_mcp_refresh_rotate(text,text,uuid,text,text),public.int005_mcp_refresh_is_active(uuid,uuid,text,text),
  public.int005_mcp_refresh_revoke(text,uuid,text,text),public.int005_mcp_oauth_cleanup_expired() to service_role;

-- Run cleanup through existing pg_cron. It is bounded and takes no identity,
-- quota, or client parameters. Never run against auth.users or app_users.
select cron.schedule('goirl-int005-oauth-expired-cleanup','*/15 * * * *',
  $job$select public.int005_mcp_oauth_cleanup_expired()$job$);
