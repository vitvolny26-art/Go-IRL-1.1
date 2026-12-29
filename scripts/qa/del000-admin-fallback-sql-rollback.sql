BEGIN;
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

DO $cfg$ BEGIN PERFORM set_config('del000.test.fence',(clock_timestamp()-interval '1 hour')::text,true); END $cfg$;
DO $cfg$ BEGIN PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true); END $cfg$;
DO $cfg$ BEGIN PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true); END $cfg$;
INSERT INTO public.city_posters_events(id,vertical,city_id,canonical_slug) SELECT ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'cinema',CASE WHEN n=7 THEN 'praha' ELSE 'olomouc' END,'del000-test-'||n FROM generate_series(1,15) n;
INSERT INTO public.city_posters_telegram_publications(event_id,city_id,telegram_chat_id,telegram_message_id,language,expires_at,published_at,updated_at,deleted_at,last_error,delete_attempts,next_delete_at,delete_state,mtproto_required,publication_fingerprint)
SELECT id,city_id,CASE WHEN n=8 THEN -1009999999999 WHEN n=7 THEN -1009876543210 ELSE -1001234567890 END,
 100+n,'cs',CASE WHEN n=5 THEN clock_timestamp()+interval '1 day' ELSE clock_timestamp()-interval '1 hour' END,clock_timestamp()-interval '2 days',
 CASE WHEN n=6 THEN clock_timestamp()-interval '2 hours' ELSE clock_timestamp()-interval '10 minutes' END,
 CASE WHEN n=10 THEN clock_timestamp()-interval '3 minutes' ELSE NULL END,
 CASE WHEN n=9 THEN 'terminal_telegram_delete:mtproto_initially_absent' WHEN n=11 THEN 'terminal_telegram_delete:admin_claimed' ELSE 'terminal_telegram_delete:mtproto_delete_forbidden' END,
 CASE WHEN n=14 THEN 9 ELSE 1 END, CASE WHEN n=13 THEN clock_timestamp()+interval '1 day' ELSE NULL END,
 CASE WHEN n=10 THEN 'deleted' WHEN n=12 THEN 'pending' ELSE 'needs_review' END,n=15,'fixture-'||n
FROM (SELECT e.*,right(e.id::text,12)::integer AS n FROM public.city_posters_events e WHERE e.canonical_slug LIKE 'del000-test-%') q;
CREATE TEMP TABLE del000_test_original ON COMMIT DROP AS SELECT * FROM public.city_posters_telegram_publications;
DO $t$ BEGIN
 IF (SELECT mode FROM del000_private.admin_gate WHERE singleton)<>'off' THEN RAISE EXCEPTION 'not off'; END IF;
 IF has_table_privilege('authenticated','public.city_posters_telegram_publications','SELECT') OR has_table_privilege('authenticated','public.city_posters_telegram_publications','UPDATE') OR has_table_privilege('anon','public.city_posters_telegram_publications','SELECT') THEN RAISE EXCEPTION 'direct access'; END IF;
 IF has_table_privilege('authenticated','del000_private.admin_gate','SELECT') OR has_table_privilege('authenticated','del000_private.admin_gate','UPDATE') THEN RAISE EXCEPTION 'config access'; END IF;
END $t$;
SET LOCAL ROLE anon;
DO $t$ BEGIN BEGIN PERFORM public.del000_admin_dispatch('list','{}'); RAISE EXCEPTION 'anon accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $t$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $t$ BEGIN BEGIN PERFORM public.del000_admin_dispatch('list','{}'); RAISE EXCEPTION 'off accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $t$;
RESET ROLE;
UPDATE del000_private.admin_gate SET worker_uid='00000000-0000-4000-8000-000000000001',mode='observe',activated_after=current_setting('del000.test.fence')::timestamptz,routes='{"olomouc":-1001234567890}' WHERE singleton;
DO $cfg$ BEGIN PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true); END $cfg$;
DO $cfg$ BEGIN PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000002","role":"authenticated"}',true); END $cfg$;
SET LOCAL ROLE authenticated;
DO $t$ BEGIN BEGIN PERFORM public.del000_admin_dispatch('list','{}'); RAISE EXCEPTION 'wrong auth accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $t$;
RESET ROLE;
DO $cfg$ BEGIN PERFORM set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true); END $cfg$;
DO $cfg$ BEGIN PERFORM set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated"}',true); END $cfg$;
SET LOCAL ROLE authenticated;
DO $t$ DECLARE v jsonb; a jsonb; p jsonb; BEGIN
 p:=jsonb_build_object('mode','observe','activatedAfter',current_setting('del000.test.fence'),'limit',10,'cities',jsonb_build_array('olomouc'));
 v:=public.del000_admin_dispatch('list',p);
 IF jsonb_array_length(v)<>4 OR EXISTS(SELECT 1 FROM jsonb_array_elements(v) x WHERE (x->>'telegram_message_id')::int NOT BETWEEN 101 AND 104) THEN RAISE EXCEPTION 'observe list failed: %',v; END IF;
 a:=v->0;
 IF jsonb_array_length(public.del000_admin_dispatch('read',jsonb_build_object('eventId',a->>'event_id')))<>1 OR jsonb_array_length(public.del000_admin_dispatch('event',jsonb_build_object('eventId',a->>'event_id')))<>1 THEN RAISE EXCEPTION 'read/event failed'; END IF;
 IF public.del000_admin_dispatch('read',jsonb_build_object('eventId','00000000-0000-4000-9000-000000000005'))<>'[]'::jsonb OR public.del000_admin_dispatch('event',jsonb_build_object('eventId','00000000-0000-4000-9000-000000000007'))<>'[]'::jsonb THEN RAISE EXCEPTION 'protected read allowed'; END IF;
 BEGIN PERFORM public.del000_admin_dispatch('claim',jsonb_build_object('row',a,'next',a)); RAISE EXCEPTION 'observe can mutate'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.del000_admin_dispatch('list',p||'{"cities":["praha"]}'); RAISE EXCEPTION 'wrong city accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.del000_admin_dispatch('list',p||'{"limit":11}'); RAISE EXCEPTION 'unbounded accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.del000_admin_dispatch('list',p||'{"mode":"delete"}'); RAISE EXCEPTION 'mode mismatch accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.del000_admin_dispatch('list',p-'activatedAfter'); RAISE EXCEPTION 'missing fence accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $t$;
RESET ROLE;
DO $t$ BEGIN IF EXISTS(SELECT 1 FROM public.city_posters_telegram_publications p JOIN pg_temp.del000_test_original o USING(event_id) WHERE to_jsonb(p)<>to_jsonb(o)) THEN RAISE EXCEPTION 'observe mutation'; END IF; END $t$;
UPDATE del000_private.admin_gate SET mode='delete' WHERE singleton;
SET LOCAL ROLE authenticated;
DO $t$ DECLARE v jsonb; a jsonb; b jsonb; c jsonb; next jsonb; outrow jsonb; p jsonb; BEGIN
 p:=jsonb_build_object('mode','delete','activatedAfter',current_setting('del000.test.fence'),'limit',10,'cities',jsonb_build_array('olomouc'));
 v:=public.del000_admin_dispatch('list',p);
 IF jsonb_array_length(v)<>4 THEN RAISE EXCEPTION 'delete list failed'; END IF;
 SELECT x INTO a FROM jsonb_array_elements(v) x WHERE x->>'event_id'='00000000-0000-4000-9000-000000000001';
 next:=a||jsonb_build_object('updated_at',clock_timestamp(),'delete_attempts',2,'last_error','terminal_telegram_delete:admin_claimed');
 IF public.del000_admin_dispatch('claim',jsonb_build_object('row',a||'{"telegram_message_id":999}','next',next))<>'[]'::jsonb THEN RAISE EXCEPTION 'stale ID accepted'; END IF;
 IF public.del000_admin_dispatch('claim',jsonb_build_object('row',a,'next',next||'{"telegram_message_id":999}'))<>'[]'::jsonb THEN RAISE EXCEPTION 'changed target accepted'; END IF;
 outrow:=public.del000_admin_dispatch('claim',jsonb_build_object('row',a,'next',next));
 IF jsonb_array_length(outrow)<>1 OR outrow->0->>'last_error'<>'terminal_telegram_delete:admin_claimed' OR (outrow->0->>'delete_attempts')::int<>2 THEN RAISE EXCEPTION 'claim failed: %',outrow; END IF;
 b:=outrow->0;
 IF public.del000_admin_dispatch('claim',jsonb_build_object('row',a,'next',next))<>'[]'::jsonb THEN RAISE EXCEPTION 'repeat claim accepted'; END IF;
 IF jsonb_array_length(public.del000_admin_dispatch('list',p))<>3 THEN RAISE EXCEPTION 'claimed returned in queue'; END IF;
 next:=b||jsonb_build_object('updated_at',clock_timestamp(),'last_error','terminal_telegram_delete:admin_forbidden');
 IF public.del000_admin_dispatch('finish',jsonb_build_object('claimed',b,'next',next||'{"delete_attempts":999}'))<>'[]'::jsonb THEN RAISE EXCEPTION 'bad finish allowed'; END IF;
 IF public.del000_admin_dispatch('finish',jsonb_build_object('claimed',b,'next',next||'{"last_error":"terminal_telegram_delete:mtproto_delete_forbidden"}'))<>'[]'::jsonb THEN RAISE EXCEPTION 'requeue allowed'; END IF;
 IF jsonb_array_length(public.del000_admin_dispatch('finish',jsonb_build_object('claimed',b,'next',next)))<>1 THEN RAISE EXCEPTION 'quarantine fail'; END IF;
 IF public.del000_admin_dispatch('finish',jsonb_build_object('claimed',b,'next',next))<>'[]'::jsonb THEN RAISE EXCEPTION 'repeat finish allowed'; END IF;
 SELECT x INTO a FROM jsonb_array_elements(v) x WHERE x->>'event_id'='00000000-0000-4000-9000-000000000002';
 next:=a||jsonb_build_object('updated_at',clock_timestamp(),'delete_attempts',2,'last_error','terminal_telegram_delete:admin_claimed');
 outrow:=public.del000_admin_dispatch('claim',jsonb_build_object('row',a,'next',next));
 IF jsonb_array_length(outrow)<>1 THEN RAISE EXCEPTION 'second claim failed'; END IF;
 b:=outrow->0;
 next:=b||jsonb_build_object('updated_at',clock_timestamp(),'delete_state','deleted','deleted_at',NULL::timestamptz,'last_error',NULL::text);
 IF public.del000_admin_dispatch('finish',jsonb_build_object('claimed',b,'next',next))<>'[]'::jsonb THEN RAISE EXCEPTION 'false delete accepted'; END IF;
 next:=next||jsonb_build_object('deleted_at',next->>'updated_at');
 outrow:=public.del000_admin_dispatch('finish',jsonb_build_object('claimed',b,'next',next));
 IF jsonb_array_length(outrow)<>1 OR outrow->0->>'delete_state'<>'deleted' THEN RAISE EXCEPTION 'verified closure failed: %',outrow; END IF;
 -- claim crash: claimed row no automatic requeue.
 SELECT x INTO a FROM jsonb_array_elements(v) x WHERE x->>'event_id'='00000000-0000-4000-9000-000000000003';
 next:=a||jsonb_build_object('updated_at',clock_timestamp(),'delete_attempts',2,'last_error','terminal_telegram_delete:admin_claimed');
 IF jsonb_array_length(public.del000_admin_dispatch('claim',jsonb_build_object('row',a,'next',next)))<>1 THEN RAISE EXCEPTION 'crash claim failed'; END IF;
 IF jsonb_array_length(public.del000_admin_dispatch('list',p))<>1 THEN RAISE EXCEPTION 'terminal or claim requeued'; END IF;
END $t$;
RESET ROLE;
DO $t$ BEGIN
 IF (SELECT count(*) FROM public.city_posters_telegram_publications)<>15 THEN RAISE EXCEPTION 'row count changed'; END IF;
 IF (SELECT count(*) FROM public.city_posters_telegram_publications p JOIN pg_temp.del000_test_original o USING(event_id) WHERE to_jsonb(p)<>to_jsonb(o))<>3 THEN RAISE EXCEPTION 'unexpected changed rows'; END IF;
 IF EXISTS(SELECT 1 FROM public.city_posters_telegram_publications p JOIN pg_temp.del000_test_original o USING(event_id) WHERE (to_jsonb(p)-ARRAY['updated_at','deleted_at','last_error','delete_attempts','delete_state'])<>(to_jsonb(o)-ARRAY['updated_at','deleted_at','last_error','delete_attempts','delete_state'])) THEN RAISE EXCEPTION 'immutable fields changed'; END IF;
END $t$;
UPDATE del000_private.admin_gate SET mode='off' WHERE singleton;
SET LOCAL ROLE authenticated;
DO $t$ BEGIN BEGIN PERFORM public.del000_admin_dispatch('read',jsonb_build_object('eventId','00000000-0000-4000-9000-000000000003')); RAISE EXCEPTION 'kill switch failed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; END $t$;
RESET ROLE;
SELECT 'PASS' AS score,'schema/roles/off/observe/allowed scopes/atomic claim/stale CAS/repeat/finish/active/protected rollback' AS gates,15 AS fixtures,3 AS changed_in_transaction,12 AS untouched;
ROLLBACK;
