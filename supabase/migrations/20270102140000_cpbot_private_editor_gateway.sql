-- C112 private editor gateway: no database LOGIN, no broad ACL changes.
BEGIN;
CREATE FUNCTION cpbot_live.editor_caller_allowed() RETURNS boolean
LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT session_user='cpbot_live_writer' OR
   (session_user='authenticator' AND current_setting('role',true)='service_role'
   AND coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role');
$$;
REVOKE ALL ON FUNCTION cpbot_live.editor_caller_allowed() FROM PUBLIC,anon,authenticated,service_role,cpbot_live_writer,cpbot_live_edge;
-- Bound changes to exact applied C093 function definitions. Preserve all business logic and ACL.
DO $guard$
DECLARE x record; oid oid; original text; revised text;
BEGIN
 FOR x IN SELECT * FROM (VALUES
 ('cpbot_live.bind_private_delivery(jsonb)','854b92450e92a8a8639a61783ec3337e'),
 ('cpbot_live.claim_private_delivery(jsonb)','048c661f0f22bdbe6c9abb219be76c93'),
 ('cpbot_live.editor_apply(uuid, integer, text, jsonb)','c7486f6b035915f54b9d7079c1855094'),
 ('cpbot_live.editor_port(jsonb)','1ca9298df57e91861a23eb55564e35cb'),
 ('cpbot_live.editor_resolve(jsonb)','d770fd5b1676c34b88be8d9f4e760981'),
 ('cpbot_live.reserve_private(jsonb)','cb6a43d426cb7b05d26f7ce7a6e20a52')
 ) AS v(sig,hash) LOOP
   oid:=to_regprocedure(x.sig);
   IF oid IS NULL THEN RAISE EXCEPTION 'C112 missing %',x.sig; END IF;
   original:=pg_get_functiondef(oid);
   IF md5(original)<>x.hash THEN RAISE EXCEPTION 'C112 drift %',x.sig; END IF;
   revised:=replace(original,'session_user<>''cpbot_live_writer''','NOT cpbot_live.editor_caller_allowed()');
   IF original=revised THEN RAISE EXCEPTION 'C112 missing guard %',x.sig; END IF;
   EXECUTE revised;
 END LOOP;
END $guard$;
CREATE TABLE cpbot_live.private_editor_request_nonce (
  nonce uuid PRIMARY KEY,
  issued_at timestamptz NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE cpbot_live.private_editor_request_nonce ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cpbot_live.private_editor_request_nonce FROM PUBLIC,anon,authenticated,service_role,cpbot_live_writer,cpbot_live_edge;
CREATE INDEX private_editor_request_nonce_accepted_at_idx ON cpbot_live.private_editor_request_nonce(accepted_at);
CREATE FUNCTION public.cpbot_private_editor_gateway_v1(q jsonb, nonce uuid, issued_ms bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $gateway$
DECLARE inserted int; result jsonb; accepted timestamptz:=clock_timestamp();
BEGIN
 IF session_user<>'authenticator' OR current_setting('role',true) IS DISTINCT FROM 'service_role'
 OR coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')<>'service_role'
 THEN RETURN jsonb_build_object('status','HOLD_ROLE'); END IF;
 IF nonce IS NULL OR issued_ms IS NULL OR abs(extract(epoch from accepted)*1000-issued_ms)>30000
 OR NOT coalesce(jsonb_typeof(q)='object' AND length(q::text) BETWEEN 1 AND 160000
 AND q->'publication_authorized'='false'::jsonb
 AND q->>'status' IN ('EDITOR_RESERVE_PRIVATE_REQUEST','EDITOR_RESOLVE_REQUEST','EDITOR_STAGE_REQUEST','EDITOR_APPLY_REQUEST','EDITOR_PRIVATE_DELIVERY_CLAIM_REQUEST','EDITOR_PRIVATE_DELIVERY_RECEIPT_REQUEST'),false)
 THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_EDITOR_INPUT'); END IF;
 IF NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled AND targets->'private_editor_v1'='true'::jsonb)
 THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_EDITOR_CONFIG'); END IF;
 INSERT INTO cpbot_live.private_editor_request_nonce(nonce,issued_at) VALUES(nonce,to_timestamp(issued_ms/1000.0)) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS inserted=ROW_COUNT;
 IF inserted<>1 THEN RETURN jsonb_build_object('status','HOLD_REPLAY'); END IF;
 DELETE FROM cpbot_live.private_editor_request_nonce n WHERE n.accepted_at<accepted-interval '10 minutes';
 result:=cpbot_live.editor_port(q);
 RETURN result;
END $gateway$;
REVOKE ALL ON FUNCTION public.cpbot_private_editor_gateway_v1(jsonb,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_writer,cpbot_live_edge;
GRANT EXECUTE ON FUNCTION public.cpbot_private_editor_gateway_v1(jsonb,uuid,bigint) TO service_role;
-- Do not enable route_config, change LOGIN, grant membership, expose private schema or modify publication port.
COMMIT;
