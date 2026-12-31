-- pg_cron never deletes its run log; it had grown since July and slowed the
-- health check that reads it every 15 minutes. Two weeks are enough.
do $$
begin
  if to_regclass('cron.job_run_details') is null then return; end if;
  execute $q$
    select cron.schedule('go-irl-job-log-cleanup', '20 3 * * *',
      $c$delete from cron.job_run_details where start_time < now() - interval '14 days'$c$)
  $q$;
end;
$$;

-- Read only the end of the run log through its index instead of the whole table.
create or replace function public.go_irl_operator_issues()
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
    where d.runid > (select max(runid) - 1000 from cron.job_run_details) and d.start_time > pg_catalog.now() - interval '65 minutes' and d.status = 'failed'
    group by j.jobname order by 2 desc limit 10
  ) t;

  return pg_catalog.jsonb_build_object('clientErrors', v_client, 'jobErrors', v_jobs, 'failedCalls', v_calls, 'cronFailures', v_cron);
end;
$$;

-- Exact copies of other indexes: they only slow writes.
drop index if exists public.idx_coach_profiles_active;
drop index if exists public.idx_coach_requests_activity;
drop index if exists public.idx_coach_reviews_activity;
drop index if exists public.idx_coach_reviews_profile;
drop index if exists public.masters002a_slot_lookup_idx;

-- Same rule, but the token is read once per query instead of once per row.
alter policy "beauty share cards staff read" on public.beauty_share_cards
  using (coalesce((select auth.jwt() ->> 'go_irl_role'), '') = any (array['admin', 'superadmin', 'organizer']));
