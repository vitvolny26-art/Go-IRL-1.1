-- Anonymous technical error counters from the web client. No user identifier,
-- address, message text or event identifier is stored.
create table public.client_error_reports (
  fingerprint text not null,
  hour timestamptz not null,
  kind text not null check (kind in ('render', 'error', 'rejection')),
  message text not null,
  source text not null,
  route text not null,
  surface text not null,
  app_version text not null,
  occurrences integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (fingerprint, hour)
);
create index client_error_reports_last_seen_idx on public.client_error_reports (last_seen_at desc);
alter table public.client_error_reports enable row level security;
revoke all on table public.client_error_reports from public, anon, authenticated;
grant select, delete on table public.client_error_reports to service_role;

-- Guests can crash too, so anon may call this. Every field is cleaned and cut
-- here, repeated errors only raise a counter, and one hour holds at most 100
-- different errors.
create function public.go_irl_report_client_error(
  p_kind text, p_message text, p_source text, p_route text, p_surface text, p_version text
) returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hour timestamptz := pg_catalog.date_trunc('hour', pg_catalog.now());
  v_message text := pg_catalog.left(coalesce(p_message, ''), 1000);
  v_source text := pg_catalog.left(pg_catalog.regexp_replace(coalesce(p_source, ''), '[^A-Za-z0-9_.:-]', '', 'g'), 80);
  v_route text := pg_catalog.left(pg_catalog.regexp_replace(coalesce(p_route, ''), '[^a-z_/:-]', '', 'g'), 60);
  v_version text := pg_catalog.left(pg_catalog.regexp_replace(coalesce(p_version, ''), '[^A-Za-z0-9.-]', '', 'g'), 20);
  v_surface text := case when p_surface in ('telegram', 'pwa', 'web') then p_surface else 'web' end;
  v_fingerprint text;
begin
  if p_kind is null or p_kind not in ('render', 'error', 'rejection') then return; end if;
  v_message := pg_catalog.regexp_replace(v_message, '[[:cntrl:]]+', ' ', 'g');
  v_message := pg_catalog.regexp_replace(v_message, '[a-z][a-z0-9+.-]*://[^[:space:]]+', '[url]', 'gi');
  v_message := pg_catalog.regexp_replace(v_message, '[^[:space:]@]+@[^[:space:]@]+', '[email]', 'g');
  v_message := pg_catalog.regexp_replace(v_message, '(?=[A-Za-z0-9_-]*[0-9])[A-Za-z0-9_-]{20,}', '[id]', 'g');
  v_message := pg_catalog.regexp_replace(v_message, '[0-9]{5,}', '[n]', 'g');
  v_message := pg_catalog.left(pg_catalog.btrim(v_message), 200);
  if v_message = '' then return; end if;
  v_fingerprint := pg_catalog.md5(p_kind || '|' || v_message || '|' || v_source);

  update public.client_error_reports
  set occurrences = least(occurrences + 1, 100000), last_seen_at = pg_catalog.now(),
      route = v_route, surface = v_surface, app_version = v_version
  where fingerprint = v_fingerprint and hour = v_hour;
  if found then return; end if;

  if (select pg_catalog.count(*) from public.client_error_reports where hour = v_hour) >= 100 then return; end if;
  delete from public.client_error_reports where hour < pg_catalog.now() - interval '30 days';
  insert into public.client_error_reports (fingerprint, hour, kind, message, source, route, surface, app_version)
  values (v_fingerprint, v_hour, p_kind, v_message, v_source, v_route, v_surface, v_version)
  on conflict (fingerprint, hour) do update
  set occurrences = least(public.client_error_reports.occurrences + 1, 100000), last_seen_at = pg_catalog.now();
end;
$$;
revoke all on function public.go_irl_report_client_error(text, text, text, text, text, text) from public;
grant execute on function public.go_irl_report_client_error(text, text, text, text, text, text) to anon, authenticated;

-- What went wrong in the last hour: client errors, errors that a scheduled job
-- returned inside its answer, unanswered calls and failed cron runs.
create function public.go_irl_operator_issues()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_client jsonb; v_jobs jsonb; v_calls integer; v_cron jsonb;
begin
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.occurrences desc), '[]'::jsonb) into v_client
  from (
    select kind, message, source, max(route) as route, max(app_version) as version, sum(occurrences)::integer as occurrences
    from public.client_error_reports
    where last_seen_at > pg_catalog.now() - interval '65 minutes'
    group by kind, message, source order by sum(occurrences) desc limit 20
  ) t;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.count desc), '[]'::jsonb) into v_jobs
  from (
    select m.code[1] as code, pg_catalog.count(*)::integer as count
    from net._http_response r
    cross join lateral pg_catalog.regexp_matches(r.content, '"error"\s*:\s*"([A-Za-z0-9_:-]{1,72})"', 'g') m(code)
    where r.created > pg_catalog.now() - interval '65 minutes'
    group by m.code[1] order by 2 desc limit 10
  ) t;

  select pg_catalog.count(*)::integer into v_calls
  from net._http_response r
  where r.created > pg_catalog.now() - interval '65 minutes'
    and (r.timed_out or r.error_msg is not null or r.status_code >= 400);

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.count desc), '[]'::jsonb) into v_cron
  from (
    select j.jobname as job, pg_catalog.count(*)::integer as count
    from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where d.start_time > pg_catalog.now() - interval '65 minutes' and d.status = 'failed'
    group by j.jobname order by 2 desc limit 10
  ) t;

  return pg_catalog.jsonb_build_object('clientErrors', v_client, 'jobErrors', v_jobs, 'failedCalls', v_calls, 'cronFailures', v_cron);
end;
$$;
revoke all on function public.go_irl_operator_issues() from public, anon, authenticated;
grant execute on function public.go_irl_operator_issues() to service_role;

-- This view reads cinema source health with its owner's rights and no client uses it.
revoke all on table public.cinema_ingestion_health_v from anon, authenticated;
