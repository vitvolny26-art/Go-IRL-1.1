-- The scheduled relay runs int009_social_017_reconcile_prepared() as service_role.
-- That function is security invoker and calls the function below, which had no
-- service_role grant, so every scheduled run stopped before expiry handling.
grant execute on function public.master001_retained_feed_is_current(uuid, text) to service_role;

-- Guests have no row level security policy on these tables, so the table
-- privileges only widen the surface visible to automated scans.
revoke all on table
  public.cinema_events,
  public.cinema_ingestion_jobs,
  public.cinema_parse_runs,
  public.cinema_publish_jobs,
  public.cinema_screening_staging,
  public.cinema_source_snapshots,
  public.cinema_sources,
  public.communication_delivery_audit,
  public.communication_preference_history,
  public.communication_preferences,
  public.communication_route_history,
  public.communication_routes
from anon;

-- The event page reads this table for guests too and expects an empty result.
revoke all on table public.activity_external_telegram_chats from anon;
grant select on table public.activity_external_telegram_chats to anon;
