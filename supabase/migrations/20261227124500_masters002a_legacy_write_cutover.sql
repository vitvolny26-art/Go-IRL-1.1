-- MASTERS002A: guarded legacy write cutover.
-- Run only WITH the verified technical scheduling migration/release, not by itself.
-- Requires technical create/read/status/availability and private delivery smoke evidence.
-- Protect the empty-table precondition against concurrent legacy writes.
LOCK TABLE public.beauty_bookings IN ACCESS EXCLUSIVE MODE;
DO $gate$
DECLARE
  v_dispatch regclass := to_regclass('public.masters002_booking_dispatches');
  v_proc record;
BEGIN
  IF v_dispatch IS NULL THEN
    RAISE EXCEPTION 'masters002_dispatch_not_installed';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_class WHERE oid=v_dispatch AND relrowsecurity
  ) THEN
    RAISE EXCEPTION 'masters002_dispatch_rls_missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname='go_irl_masters002_create_dispatch'
      AND has_function_privilege('authenticated',p.oid,'EXECUTE')
      AND NOT has_function_privilege('anon',p.oid,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'masters002_authenticated_create_rpc_missing';
  END IF;
  IF EXISTS (SELECT 1 FROM public.beauty_bookings) THEN
    RAISE EXCEPTION 'masters002_existing_legacy_bookings_require_migration';
  END IF;
  -- Keep legacy creation functions in schema for rollback, but old clients cannot call them. Legacy read endpoints remain empty for UI compatibility.
  FOR v_proc IN SELECT p.oid::regprocedure AS signature
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN (
      'go_irl_create_beauty_booking',
      'go_irl_create_beauty_booking_v2',
      'go_irl_create_beauty_booking_v3',
      'go_irl_create_beauty_booking_priced_impl'
    )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', v_proc.signature);
  END LOOP;
END
$gate$;
-- Backstop SECURITY DEFINER wrappers, stale internal callers, and direct inserts.
-- No raw data ever reaches row storage or legacy notification triggers after cutover.
CREATE OR REPLACE FUNCTION public.go_irl_masters002_reject_legacy_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'masters002_legacy_booking_disabled' USING ERRCODE='42501';
END;
$$;
REVOKE ALL ON FUNCTION public.go_irl_masters002_reject_legacy_insert() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS masters002_reject_legacy_insert ON public.beauty_bookings;
CREATE TRIGGER masters002_reject_legacy_insert
BEFORE INSERT OR UPDATE ON public.beauty_bookings
FOR EACH ROW EXECUTE FUNCTION public.go_irl_masters002_reject_legacy_insert();
-- Keep read access needed for old empty-read endpoints and schema compatibility.
REVOKE INSERT, UPDATE ON TABLE public.beauty_bookings FROM PUBLIC, anon, authenticated, service_role;
