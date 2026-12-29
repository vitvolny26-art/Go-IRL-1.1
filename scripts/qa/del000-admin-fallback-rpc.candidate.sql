-- DEL000 admin fallback SQL candidate. DO NOT APPLY until dedicated worker identity,
-- TEST SQL and exact release are explicitly approved. Initial state always off.
CREATE SCHEMA IF NOT EXISTS del000_private;
REVOKE ALL ON SCHEMA del000_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS del000_private.admin_gate(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 worker_uid uuid,
 mode text NOT NULL DEFAULT 'off' CHECK(mode IN ('off','observe','delete')),
 activated_after timestamptz,
 routes jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(routes)='object'),
 CHECK(mode='off' OR (worker_uid IS NOT NULL AND activated_after IS NOT NULL))
);
INSERT INTO del000_private.admin_gate(singleton) VALUES(true) ON CONFLICT DO NOTHING;
REVOKE ALL ON TABLE del000_private.admin_gate FROM PUBLIC, anon, authenticated;

-- No direct ledger grants. The worker borrows only these specific operations.
CREATE OR REPLACE FUNCTION del000_private.admin_dispatch(p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 cfg del000_private.admin_gate%ROWTYPE;
 oldrow public.city_posters_telegram_publications%ROWTYPE;
 proposed public.city_posters_telegram_publications%ROWTYPE;
 actual public.city_posters_telegram_publications%ROWTYPE;
 eid uuid; result jsonb; expected jsonb; scope_sql boolean;
 terminal constant text := 'terminal_telegram_delete:';
 claim_reason constant text := 'terminal_telegram_delete:admin_claimed';
 bot_reason constant text := 'terminal_telegram_delete:mtproto_delete_forbidden';
BEGIN
 SELECT * INTO STRICT cfg FROM del000_private.admin_gate WHERE singleton;
 IF auth.uid() IS NULL OR cfg.worker_uid IS DISTINCT FROM auth.uid()
    OR cfg.mode NOT IN ('observe','delete') OR cfg.activated_after IS NULL
    OR cfg.activated_after > clock_timestamp() THEN
  RAISE EXCEPTION 'DEL000 admin gate denied' USING ERRCODE='42501';
 END IF;
 IF p_action='list' THEN
  IF p_payload->>'mode' IS DISTINCT FROM cfg.mode OR (p_payload->>'activatedAfter')::timestamptz IS DISTINCT FROM cfg.activated_after OR
     (p_payload->>'limit')::integer IS DISTINCT FROM 10 OR jsonb_typeof(p_payload->'cities') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_payload->'cities') NOT BETWEEN 1 AND 5
     OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(p_payload->'cities') c WHERE NOT (cfg.routes ? c)) THEN
   RAISE EXCEPTION 'DEL000 invalid list scope' USING ERRCODE='42501';
  END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.updated_at,t.event_id),'[]'::jsonb) INTO result FROM (
   SELECT p.* FROM public.city_posters_telegram_publications p
   WHERE p.delete_state='needs_review' AND p.last_error=bot_reason AND p.deleted_at IS NULL
     AND NOT p.mtproto_required AND p.next_delete_at IS NULL
     AND p.delete_attempts BETWEEN 1 AND 8 AND p.expires_at <= clock_timestamp()
     AND p.updated_at >= cfg.activated_after AND p.updated_at<=clock_timestamp()
     AND (p_payload->'cities') ? p.city_id AND cfg.routes ? p.city_id
     AND p.telegram_chat_id=(cfg.routes->>p.city_id)::bigint
   ORDER BY p.updated_at,p.event_id LIMIT 10
  ) t;
  RETURN result;
 END IF;
 IF p_action IN ('read','event') THEN eid:=(p_payload->>'eventId')::uuid;
 ELSIF p_action='claim' THEN eid:=(p_payload->'row'->>'event_id')::uuid;
 ELSIF p_action='finish' THEN eid:=(p_payload->'claimed'->>'event_id')::uuid;
 ELSE RAISE EXCEPTION 'DEL000 unsupported action' USING ERRCODE='42501';
 END IF;
 SELECT * INTO actual FROM public.city_posters_telegram_publications WHERE event_id=eid FOR UPDATE;
 IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;
 scope_sql := actual.delete_state='needs_review' AND actual.deleted_at IS NULL
   AND NOT actual.mtproto_required AND actual.next_delete_at IS NULL
   AND actual.expires_at<=clock_timestamp() AND actual.updated_at>=cfg.activated_after
   AND actual.updated_at<=clock_timestamp()
   AND cfg.routes ? actual.city_id AND actual.telegram_chat_id=(cfg.routes->>actual.city_id)::bigint;
 IF scope_sql IS DISTINCT FROM true THEN RETURN '[]'::jsonb; END IF;
 IF p_action IN ('read','event') THEN
  IF actual.last_error NOT IN (bot_reason,claim_reason) OR actual.last_error IS NULL THEN RETURN '[]'::jsonb; END IF;
  IF p_action='read' THEN RETURN jsonb_build_array(to_jsonb(actual)); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'city_id',e.city_id,'canonical_slug',e.canonical_slug)),'[]'::jsonb)
   INTO result FROM public.city_posters_events e WHERE e.id=eid AND e.city_id=actual.city_id;
  RETURN result;
 END IF;
 IF cfg.mode<>'delete' THEN RAISE EXCEPTION 'DEL000 observe cannot mutate' USING ERRCODE='42501'; END IF;
 IF p_action='claim' THEN
  IF actual.last_error IS DISTINCT FROM bot_reason OR actual.delete_attempts NOT BETWEEN 1 AND 8 THEN RETURN '[]'::jsonb; END IF;
  oldrow:=jsonb_populate_record(NULL::public.city_posters_telegram_publications,p_payload->'row');
 ELSE
  IF actual.last_error IS DISTINCT FROM claim_reason OR actual.delete_attempts NOT BETWEEN 2 AND 9 THEN RETURN '[]'::jsonb; END IF;
  oldrow:=jsonb_populate_record(NULL::public.city_posters_telegram_publications,p_payload->'claimed');
 END IF;
 IF actual IS DISTINCT FROM oldrow THEN RETURN '[]'::jsonb; END IF;
 proposed:=jsonb_populate_record(NULL::public.city_posters_telegram_publications,p_payload->'next');
 IF proposed.updated_at IS NULL OR proposed.updated_at<actual.updated_at
    OR abs(extract(epoch FROM (clock_timestamp()-proposed.updated_at)))>120 THEN RETURN '[]'::jsonb; END IF;
 -- Compare full typed snapshots, allowing only narrowly controlled changes.
 IF p_action='claim' THEN
  expected := to_jsonb(actual)||jsonb_build_object('updated_at',proposed.updated_at,'delete_attempts',actual.delete_attempts+1,'last_error',claim_reason);
 ELSIF proposed.delete_state='deleted' THEN
  IF proposed.deleted_at IS DISTINCT FROM proposed.updated_at THEN RETURN '[]'::jsonb; END IF;
  expected := to_jsonb(actual)||jsonb_build_object('updated_at',proposed.updated_at,'delete_state','deleted','deleted_at',proposed.updated_at,'last_error',NULL::text);
 ELSE
  IF proposed.last_error IS NULL OR NOT (proposed.last_error=ANY(ARRAY[
   terminal||'admin_already_absent',terminal||'admin_identity_mismatch',terminal||'admin_forbidden',
   terminal||'admin_transport_uncertain',terminal||'admin_still_present'])) THEN RETURN '[]'::jsonb; END IF;
  expected := to_jsonb(actual)||jsonb_build_object('updated_at',proposed.updated_at,'last_error',proposed.last_error);
 END IF;
 IF to_jsonb(proposed) IS DISTINCT FROM expected THEN RETURN '[]'::jsonb; END IF;
 UPDATE public.city_posters_telegram_publications p
 SET updated_at=proposed.updated_at,delete_attempts=proposed.delete_attempts,last_error=proposed.last_error,
     delete_state=proposed.delete_state,deleted_at=proposed.deleted_at
 WHERE p.event_id=eid AND p IS NOT DISTINCT FROM oldrow
 RETURNING p.* INTO actual;
 IF NOT FOUND THEN RETURN '[]'::jsonb; END IF;
 RETURN jsonb_build_array(to_jsonb(actual));
END $$;
REVOKE ALL ON FUNCTION del000_private.admin_dispatch(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA del000_private TO authenticated;
GRANT EXECUTE ON FUNCTION del000_private.admin_dispatch(text,jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.del000_admin_dispatch(p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT del000_private.admin_dispatch(p_action,p_payload);
$$;
REVOKE ALL ON FUNCTION public.del000_admin_dispatch(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.del000_admin_dispatch(text,jsonb) TO authenticated;
-- Do not configure a live worker UID, live routes, or enable observe/delete in this migration.
