-- LOCAL CANDIDATE ONLY. Requires a separately approved migration and cutover.
-- Same C02/C03 queue and journal names/schema; production currently has neither.
BEGIN;
CREATE TABLE public.city_posters_queue (
 queue_key text PRIMARY KEY, state_version integer NOT NULL CHECK(state_version>0),
 snapshot_revision text NOT NULL, snapshot jsonb NOT NULL, outbox jsonb NOT NULL,
 used_keys jsonb NOT NULL CHECK(jsonb_typeof(used_keys)='array'), claim_id text NOT NULL,
 receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((jsonb_typeof(snapshot)='object' AND snapshot->>'queue_id'=queue_key AND snapshot->>'snapshot_revision'=snapshot_revision AND jsonb_typeof(snapshot->'items')='array') IS TRUE),
 CHECK(jsonb_typeof(outbox)='object')
);
ALTER TABLE public.city_posters_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.city_posters_queue FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE public.city_posters_channel_journal (
 event_id uuid NOT NULL REFERENCES public.city_posters_events(id),
 channel text NOT NULL CHECK (channel IN ('site','telegram','fb_feed','fb_story','ig_feed','ig_story')),
 target text NOT NULL CHECK (length(target) BETWEEN 1 AND 256 AND target !~ '^fixture:'),
 queue_key text NOT NULL,
 card_id text NOT NULL,
 event_revision text NOT NULL,
 media_revision text NOT NULL,
 manifest_sha256 text NOT NULL CHECK (manifest_sha256 ~ '^[a-f0-9]{64}$'),
 approval_id text NOT NULL,
 caption_sha256 text NOT NULL CHECK (caption_sha256 ~ '^[a-f0-9]{64}$'),
 asset_sha256 text NOT NULL CHECK (asset_sha256 ~ '^[a-f0-9]{64}$'),
 publication_key text NOT NULL CHECK (publication_key = encode(sha256(convert_to('["'||event_id::text||'","'||channel||'","'||target||'","create"]','UTF8')),'hex')),
 state text NOT NULL DEFAULT 'authorized' CHECK (state IN ('authorized','claimed','in_flight','unknown','published_verified','failed_retryable','failed_terminal')),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 attempt integer NOT NULL DEFAULT 0 CHECK (attempt>=0),
 claim_token uuid,
 lease_until timestamptz,
 receipt jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(receipt)='object'),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 test_only boolean NOT NULL DEFAULT false CHECK (NOT test_only),
 PRIMARY KEY (event_id,channel),
 UNIQUE (publication_key),
 CHECK ((state IN ('claimed','in_flight','unknown')) = (claim_token IS NOT NULL)),
 CHECK ((state IN ('claimed','in_flight')) = (lease_until IS NOT NULL)),
 CHECK ((state <> 'published_verified' OR (receipt->'simulated'='false'::jsonb AND receipt->'actual_publication'='true'::jsonb AND receipt->'independent_readback'='true'::jsonb AND receipt->>'proof'='verified' AND length(coalesce(receipt->>'provider_ref',''))>0)) IS TRUE)
);
ALTER TABLE public.city_posters_channel_journal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.city_posters_channel_journal FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.city_posters_channel_journal FROM service_role;
-- Preserve existing DEL000 event_id PK/expiry columns, never overwrite historical receipts.
ALTER TABLE public.city_posters_telegram_publications ADD COLUMN cpbot_publication_key text UNIQUE;
ALTER TABLE public.city_posters_telegram_publications ADD COLUMN cpbot_thread_id bigint;
ALTER TABLE public.city_posters_telegram_publications ADD COLUMN cpbot_manifest_sha256 text;
ALTER TABLE public.city_posters_telegram_publications ADD CONSTRAINT cpbot_exact_receipt_check CHECK(
 cpbot_publication_key IS NULL OR (cpbot_publication_key ~ '^[a-f0-9]{64}$' AND cpbot_manifest_sha256 ~ '^[a-f0-9]{64}$'
 AND publication_fingerprint ~ '^[a-f0-9]{64}$' AND (cpbot_thread_id IS NULL OR cpbot_thread_id>0)) IS TRUE) NOT VALID;
-- Dedicated role created NOLOGIN. Credentials and role opening are a later approved step.
CREATE ROLE cpbot_live_edge NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS CONNECTION LIMIT 2;
ALTER ROLE cpbot_live_edge SET statement_timeout='10s';
CREATE SCHEMA cpbot_live;
REVOKE ALL ON SCHEMA cpbot_live FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA cpbot_live TO cpbot_live_edge;
CREATE TABLE cpbot_live.route_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false, owner_id bigint NOT NULL CHECK(owner_id>0), bot_id bigint NOT NULL CHECK(bot_id>0),
 city_id text NOT NULL, targets jsonb NOT NULL CHECK(jsonb_typeof(targets)='object')
);
ALTER TABLE cpbot_live.route_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON cpbot_live.route_config FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;


CREATE FUNCTION cpbot_live.canonical(j jsonb) RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path='' AS $$
DECLARE s text;
BEGIN
 CASE jsonb_typeof(j)
 WHEN 'object' THEN SELECT '{'||coalesce(string_agg(to_jsonb(key)::text||':'||cpbot_live.canonical(value),',' ORDER BY key COLLATE "C"),'')||'}' INTO s FROM jsonb_each(j);
 WHEN 'array' THEN SELECT '['||coalesce(string_agg(cpbot_live.canonical(value),',' ORDER BY ord),'')||']' INTO s FROM jsonb_array_elements(j) WITH ORDINALITY a(value,ord);
 WHEN 'number' THEN s:=trim_scale((j::text)::numeric)::text;
 ELSE s:=j::text;
 END CASE; RETURN s;
END $$;
REVOKE ALL ON FUNCTION cpbot_live.canonical(jsonb) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;
-- Materializer writes cpbot_transport_v1 only after exact owner approval + renderer receipt.
-- Its live writer is NOT enabled by this migration; a separately reviewed C03 writer is required.
-- Seal is compared to the immutable approval, the actual catalog rows, and downloaded asset hashes.
CREATE FUNCTION cpbot_live.port(p_op text,p_wire jsonb,p_digest text,p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
DECLARE e jsonb:=p_wire->'service_envelope'; m jsonb; card jsonb; a jsonb; pkg jsonb; spec jsonb; seal jsonb; ident jsonb;
 q public.city_posters_queue%ROWTYPE; j public.city_posters_channel_journal%ROWTYPE; v public.city_posters_events%ROWTYPE;
 tg public.city_posters_telegram_publications%ROWTYPE; ch text:=e->>'channel'; ev uuid; tok uuid; site_ok boolean; marker jsonb;
 occ public.city_posters_occurrences%ROWTYPE; expected_target text; tstamp timestamptz:=clock_timestamp();
BEGIN
 IF session_user<>'cpbot_live_edge' OR NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled) OR NOT coalesce(p_wire->'testOnly'='false'::jsonb AND p_wire->'publicationAllowed'='true'::jsonb
 AND e->'testOnly'='false'::jsonb AND e->'publicationAllowed'='true'::jsonb AND e->>'origin'='afishi' AND p_wire->>'origin'='afishi'
 AND p_wire->>'operation'='publish.channel' AND e->>'operation'='publish.channel' AND ch IN ('site','telegram')
 AND p_wire->>'service'=CASE WHEN ch='site' THEN 'existing_goirl_site' ELSE 'existing_telegram' END
 AND p_digest=encode(sha256(convert_to(cpbot_live.canonical(p_wire),'UTF8')),'hex') AND length(p_wire::text)<120000 AND e->>'request_id'=p_wire->>'request_id'
 AND e->>'queue_key' NOT LIKE 'cpbot-c03-fixture%' AND e->>'canonical_event_uuid' NOT LIKE '00000000-0000-4%'
 AND e->>'manifest_sha256'=encode(sha256(convert_to(p_wire->>'canonical_manifest_json','UTF8')),'hex'),false)
 THEN RETURN jsonb_build_object('status','HOLD_SCOPE'); END IF;
 ev:=(e->>'canonical_event_uuid')::uuid;tok:=(e->>'claim_token')::uuid; m:=(p_wire->>'canonical_manifest_json')::jsonb;
 SELECT * INTO q FROM public.city_posters_queue t WHERE t.queue_key=e->>'queue_key' AND t.state_version=(e->>'expected_queue_version')::int
 AND t.snapshot_revision=e->>'queue_revision' AND t.claim_id=e->>'queue_claim' FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_QUEUE');END IF;
 SELECT x INTO card FROM jsonb_array_elements(q.snapshot->'items') WITH ORDINALITY z(x,i)
 WHERE x->>'state' NOT IN ('published_verified','rejected') ORDER BY i LIMIT 1;
 a:=card->'channel_approval_v2';pkg:=card->'approval_package_v2';spec:=a->'channels'->ch;
 IF NOT coalesce(card->>'event_id'=ev::text AND card->>'state'='publishing' AND card->>'revision'=e->>'event_revision'
 AND card->>'approved_revision'=card->>'revision' AND card->>'publication_claim'=q.claim_id
 AND card->'production_ready'='true'::jsonb AND card->'preflight_ok'='true'::jsonb AND (card->>'expires_ms')::numeric>extract(epoch from tstamp)*1000
 AND q.outbox->>'status'='delivered' AND q.outbox->>'action'='publication_permission' AND q.outbox->>'owner_decision'='publish'
 AND q.outbox->>'card_id'=card->>'id' AND q.outbox->>'revision'=card->>'revision' AND q.outbox->'owner_chat_id'=q.snapshot->'owner_chat_id'
 AND a->'testOnly'='false'::jsonb AND a->'publicationAllowed'='true'::jsonb AND a->'owner_verified'='true'::jsonb AND a->>'decision'='approve'
 AND a->>'approval_id'=e->>'approval_id' AND a->>'event_revision'=e->>'event_revision' AND a->>'media_revision'=e->>'media_revision'
 AND a->>'manifest_sha256'=e->>'manifest_sha256' AND a->'owner_id'=q.snapshot->'owner_chat_id' AND a->'message_id'=q.outbox->'message_id'
 AND a->>'callback_id' ~ '^[0-9]{6,32}$' AND a->'scopes' ? 'site_group' AND a->'selected_channels' ? ch
 AND spec->>'target'=e->>'target' AND spec->>'caption_sha256'=e->>'caption_sha256' AND spec->>'asset_sha256'=e->>'asset_sha256'
 AND pkg->>'manifest_json'=p_wire->>'canonical_manifest_json' AND pkg->'version'=e->'approval_revision'
 AND pkg->>'status'='approved' AND pkg->'publicationAllowed'='true'::jsonb AND a->'approval_revision'=pkg->'version'
 AND pkg->'owner_id'=q.snapshot->'owner_chat_id' AND pkg->'bot_id'=a->'bot_id'
 AND (pkg->>'expires_ms')::bigint>extract(epoch from tstamp)*1000
 AND q.receipt->>'result'='approval_committed_live' AND q.receipt->'simulated'='false'::jsonb
 AND q.receipt->>'manifest_sha256'=e->>'manifest_sha256' AND q.receipt->>'approval_id'=e->>'approval_id'
 AND q.receipt->>'event_id'=ev::text AND q.receipt->'selected_channels'=a->'selected_channels'
 AND m->>'canonical_event_uuid'=ev::text AND m->>'event_revision'=e->>'event_revision' AND m->>'media_revision'=e->>'media_revision'
 AND p_wire->>'canonical_manifest_json'=cpbot_live.canonical(m) AND m->>'renderer_version'='3.3' AND m->>'rights_status'='verified' AND m->'selected_channels' ? ch
 AND jsonb_array_length(m->'six_localizations')=6
 AND (SELECT count(*) FROM jsonb_array_elements(m->'channels') c WHERE c->>'channel'=ch)=1
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(m->'channels') c WHERE c->>'channel'=ch AND c->'rights_verified'='true'::jsonb AND c->>'target'=e->>'target' AND c->>'asset_sha256'=e->>'asset_sha256' AND c->>'caption_sha256'=e->>'caption_sha256'),false) THEN RETURN jsonb_build_object('status','HOLD_APPROVAL'); END IF;
 SELECT * INTO j FROM public.city_posters_channel_journal t WHERE t.event_id=ev AND t.channel=ch AND NOT t.test_only
 AND t.queue_key=q.queue_key AND t.card_id=card->>'id' AND t.state='in_flight' AND t.version=(e->>'expected_journal_version')::int
 AND t.claim_token=tok AND t.attempt=(p_wire->>'attempt')::int AND t.lease_until>tstamp
 AND t.manifest_sha256=e->>'manifest_sha256' AND t.approval_id=e->>'approval_id' AND t.target=e->>'target'
 AND t.event_revision=e->>'event_revision' AND t.media_revision=e->>'media_revision' AND t.publication_key=e->>'publication_key'
 AND t.caption_sha256=e->>'caption_sha256' AND t.asset_sha256=e->>'asset_sha256' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_CAS');END IF;
 SELECT * INTO v FROM public.city_posters_events WHERE id=ev FOR UPDATE;
 seal:=v.metadata->'cpbot_transport_v1'; ident:=seal->'site';
 IF NOT coalesce(seal=pkg->'seal' AND v.status IN ('ready','published') AND seal->>'manifestSha256'=j.manifest_sha256 AND seal->>'eventRevision'=j.event_revision
 AND seal->>'mediaRevision'=j.media_revision AND ident->>'eventId'=ev::text AND ident->>'cityId'=v.city_id AND ident->>'slug'=v.canonical_slug
 AND ident->>'coverUrl'=v.hero_media_url AND ident->>'portraitUrl'=v.metadata->>'hero_portrait_url'
 AND seal->>'kind'=CASE WHEN v.metadata->>'created_via'='admin_offer_creation' THEN 'offer' ELSE 'event' END
 AND seal->>'coverSha' ~ '^[a-f0-9]{64}$' AND seal->>'portraitSha' ~ '^[a-f0-9]{64}$'
 AND m->'render_receipt'->'site_asset_binding'->>'portrait_sha256'=seal->>'portraitSha'
 AND m->'render_receipt'->'site_asset_binding'->>'portrait_url'=ident->>'portraitUrl'
 AND m->'render_receipt'->'site_asset_binding'->>'cover_url'=ident->>'coverUrl'
 AND ident->>'timezone'=m->>'timezone' AND (ident->>'startsAt')::timestamptz=(m->>'starts_at')::timestamptz
 AND (ident->>'endsAt')::timestamptz=(m->>'ends_at')::timestamptz AND (ident->>'endsAt')::timestamptz>tstamp,false)
 THEN RETURN jsonb_build_object('status','HOLD_EVENT'); END IF;
 SELECT * INTO occ FROM public.city_posters_occurrences WHERE event_id=ev AND status IN ('scheduled','postponed','rescheduled')
 AND coalesce(ends_at,starts_at+interval '3 hours')>=tstamp ORDER BY starts_at LIMIT 1 FOR SHARE;
 IF NOT FOUND OR occ.starts_at IS DISTINCT FROM (ident->>'startsAt')::timestamptz OR occ.ends_at IS DISTINCT FROM (ident->>'endsAt')::timestamptz
 OR occ.timezone IS DISTINCT FROM ident->>'timezone' OR occ.occurrence_url IS DISTINCT FROM ident->>'officialUrl'
 OR (SELECT count(*) FROM public.city_posters_event_translations tr WHERE tr.event_id=ev AND EXISTS
 (SELECT 1 FROM jsonb_array_elements(m->'six_localizations') z WHERE z->>'lang'=tr.language AND z->>'title'=tr.title AND z->>'description'=tr.description))<>6
 THEN RETURN jsonb_build_object('status','HOLD_CATALOG'); END IF;
 expected_target:=CASE WHEN ch='site' THEN 'site:'||v.city_id||'/'||v.canonical_slug ELSE 'telegram:'||(seal->'telegram'->>'chatId')||':'||coalesce(seal->'telegram'->>'threadId','none') END;
 IF j.target IS DISTINCT FROM expected_target THEN RETURN jsonb_build_object('status','HOLD_TARGET');END IF;
 IF ch='site' AND (seal->>'coverSha' IS DISTINCT FROM j.asset_sha256 OR encode(sha256(convert_to(seal->>'siteCaption','UTF8')),'hex') IS DISTINCT FROM j.caption_sha256)
 THEN RETURN jsonb_build_object('status','HOLD_SITE_ASSET');END IF;
 IF ch='telegram' AND (encode(sha256(convert_to(seal->>'caption','UTF8')),'hex') IS DISTINCT FROM j.caption_sha256 OR seal->>'telegramSha' IS DISTINCT FROM j.asset_sha256)
 THEN RETURN jsonb_build_object('status','HOLD_TELEGRAM_ASSET');END IF;
 site_ok:=EXISTS(SELECT 1 FROM public.city_posters_channel_journal s WHERE s.event_id=ev AND s.channel='site' AND s.state='published_verified'
 AND s.queue_key=j.queue_key AND s.event_revision=j.event_revision AND s.media_revision=j.media_revision AND s.manifest_sha256=j.manifest_sha256
 AND s.approval_id=j.approval_id AND s.receipt->'actual_publication'='true'::jsonb AND s.receipt->'independent_readback'='true'::jsonb);
 IF ch='telegram' AND (NOT site_ok OR v.status<>'published' OR v.metadata->'telegram_auto_publish' IS DISTINCT FROM 'false'::jsonb)
 THEN RETURN jsonb_build_object('status','HOLD_SITE_REQUIRED');END IF;
 marker:=jsonb_build_object('request_sha256',p_digest,'claim_token',tok,'attempt',j.attempt);
 IF p_op='reserve' THEN
  IF j.receipt?'transport_reservation' OR (ch='site' AND v.status<>'ready') OR
     (ch='telegram' AND EXISTS(SELECT 1 FROM public.city_posters_telegram_publications WHERE event_id=ev))
  THEN RETURN jsonb_build_object('status','HOLD_DUPLICATE');END IF;
  UPDATE public.city_posters_channel_journal SET receipt=receipt||jsonb_build_object('transport_reservation',marker),updated_at=tstamp WHERE event_id=ev AND channel=ch;
  RETURN jsonb_build_object('status','RESERVED','seal',seal,'leaseUntil',j.lease_until,'siteReceiptVerified',site_ok);
 END IF;
 IF j.receipt->'transport_reservation' IS DISTINCT FROM marker THEN RETURN jsonb_build_object('status','HOLD_RESERVATION');END IF;
 IF p_op='promote_site' AND ch='site' AND v.status='ready' AND NOT j.receipt?'effect_started' THEN
  UPDATE public.city_posters_events SET status='published',published_at=tstamp,updated_at=tstamp,
   metadata=jsonb_set(metadata,'{telegram_auto_publish}','false'::jsonb) WHERE id=ev AND status='ready';
  IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_PROMOTION');END IF;
  UPDATE public.city_posters_channel_journal SET receipt=receipt||jsonb_build_object('effect_started','site'),updated_at=tstamp WHERE event_id=ev AND channel=ch;
  RETURN jsonb_build_object('status','STORED','eventId',ev);
 ELSIF p_op='read_site' AND v.status='published' AND v.metadata->'telegram_auto_publish'='false'::jsonb THEN
  RETURN jsonb_build_object('status','READ','seal',seal);
 ELSIF p_op='read_telegram' AND ch='telegram' THEN
  SELECT * INTO tg FROM public.city_posters_telegram_publications WHERE event_id=ev;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','ABSENT');END IF;
  RETURN jsonb_build_object('status','READ','ledger',jsonb_build_object('eventId',tg.event_id,'publicationKey',tg.cpbot_publication_key,
   'chatId',tg.telegram_chat_id,'threadId',tg.cpbot_thread_id,'messageId',tg.telegram_message_id,'deletedAt',tg.deleted_at,'lastError',tg.last_error));
 ELSIF p_op='begin_telegram' AND ch='telegram' AND NOT j.receipt?'effect_started' AND NOT EXISTS(SELECT 1 FROM public.city_posters_telegram_publications WHERE event_id=ev) THEN
  UPDATE public.city_posters_channel_journal SET receipt=receipt||jsonb_build_object('effect_started','telegram'),updated_at=tstamp WHERE event_id=ev AND channel=ch;
  RETURN jsonb_build_object('status','STORED');
 ELSIF p_op='record_telegram' AND ch='telegram' AND j.receipt->>'effect_started'='telegram' AND
  p_payload->'chatId'=seal->'telegram'->'chatId' AND p_payload->'threadId'=seal->'telegram'->'threadId' AND (p_payload->>'messageId')::bigint>0 THEN
  INSERT INTO public.city_posters_telegram_publications(event_id,city_id,telegram_chat_id,telegram_message_id,language,expires_at,published_at,updated_at,
   publication_fingerprint,cpbot_publication_key,cpbot_thread_id,cpbot_manifest_sha256)
  VALUES(ev,v.city_id,(p_payload->>'chatId')::bigint,(p_payload->>'messageId')::bigint,'cs',occ.ends_at,tstamp,tstamp,encode(sha256(convert_to(cpbot_live.canonical(jsonb_build_array(j.publication_key,j.manifest_sha256,j.caption_sha256,j.asset_sha256,p_payload)),'UTF8')),'hex'),j.publication_key,(p_payload->>'threadId')::bigint,j.manifest_sha256)
  ON CONFLICT(event_id) DO NOTHING;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_LEDGER');END IF;
  RETURN jsonb_build_object('status','STORED');
 ELSIF p_op='finish' AND j.receipt?'effect_started' THEN
  IF NOT coalesce(p_payload->'simulated'='false'::jsonb AND p_payload->>'publication_key'=j.publication_key AND p_payload->>'target'=j.target
  AND p_payload->>'channel'=ch AND p_payload->>'claim_token'=tok::text AND p_payload->'attempt'=to_jsonb(j.attempt)
  AND p_payload->>'manifest_sha256'=j.manifest_sha256 AND p_payload->>'proof' IN ('verified','unknown'),false)
  THEN RETURN jsonb_build_object('status','HOLD_RECEIPT');END IF;
  IF p_payload->>'proof'='verified' THEN
   IF NOT coalesce(p_payload->'actual_publication'='true'::jsonb AND p_payload->'independent_readback'='true'::jsonb
   AND p_payload->'transport'->>'requestSha256'=p_digest AND p_payload->'transport'->>'eventId'=ev::text
   AND p_payload->'transport'->>'publicationKey'=j.publication_key AND p_payload->'transport'->>'target'=j.target
   AND (CASE WHEN ch='site' THEN v.status='published' AND v.metadata->'telegram_auto_publish'='false'::jsonb
    AND p_payload->'transport'->'publicReadback'='true'::jsonb AND p_payload->>'provider_ref'='site:'||ev::text
    ELSE EXISTS(SELECT 1 FROM public.city_posters_telegram_publications l WHERE l.event_id=ev AND l.cpbot_publication_key=j.publication_key
     AND l.cpbot_manifest_sha256=j.manifest_sha256 AND l.telegram_chat_id=(p_payload->'transport'->>'chatId')::bigint
     AND l.telegram_message_id=(p_payload->'transport'->>'messageId')::bigint AND l.cpbot_thread_id IS NOT DISTINCT FROM (p_payload->'transport'->>'threadId')::bigint
     AND l.deleted_at IS NULL AND l.last_error IS NULL AND p_payload->>'provider_ref'='telegram:'||l.telegram_chat_id||':'||l.telegram_message_id) END),false)
   THEN RETURN jsonb_build_object('status','HOLD_PROOF');END IF;
  END IF;
  UPDATE public.city_posters_channel_journal SET state=CASE WHEN p_payload->>'proof'='verified' THEN 'published_verified' ELSE 'unknown' END,
   version=version+1,lease_until=NULL,claim_token=CASE WHEN p_payload->>'proof'='verified' THEN NULL ELSE tok END,receipt=receipt||p_payload,updated_at=tstamp WHERE event_id=ev AND channel=ch;
  RETURN jsonb_build_object('status','STORED');
 END IF;
 RETURN jsonb_build_object('status','HOLD_OPERATION');
 EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR datetime_field_overflow OR invalid_parameter_value THEN RETURN jsonb_build_object('status','HOLD_INVALID');
END $f$;
REVOKE ALL ON FUNCTION cpbot_live.port(text,jsonb,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cpbot_live.port(text,jsonb,text,jsonb) TO cpbot_live_edge;
-- A timed-out in-flight publication is never automatically retried.
CREATE FUNCTION cpbot_live.expire(p_event uuid,p_channel text,p_version integer,p_token uuid)
RETURNS SETOF public.city_posters_channel_journal LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 UPDATE public.city_posters_channel_journal j SET state=CASE WHEN state='claimed' THEN 'failed_retryable' ELSE 'unknown' END,
 version=version+1,claim_token=CASE WHEN state='claimed' THEN NULL ELSE claim_token END,lease_until=NULL,
 receipt=receipt||jsonb_build_object('proof','lease_expired','retry_allowed',false),updated_at=clock_timestamp()
 WHERE event_id=p_event AND channel=p_channel AND version=p_version AND claim_token=p_token
 AND state IN ('claimed','in_flight') AND lease_until<=clock_timestamp() RETURNING j.*;
$$;
REVOKE ALL ON FUNCTION cpbot_live.expire(uuid,text,integer,uuid) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;

-- C06.7 LOCAL release candidate, NOT APPLIED. Apply only after C065 and explicit owner release.
-- Existing queue, journal, event tables and existing Meta relay. No publishing endpoint or worker.

CREATE ROLE cpbot_live_writer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS CONNECTION LIMIT 2;
ALTER ROLE cpbot_live_writer SET statement_timeout='10s';
GRANT USAGE ON SCHEMA cpbot_live TO cpbot_live_writer;
REVOKE ALL ON cpbot_live.route_config FROM cpbot_live_writer;
-- A single disabled-by-default routing configuration, provisioned by the owner at cutover.
-- No role may edit it via the workflow. Targets are authoritative, not caller selections.
CREATE FUNCTION cpbot_live.hash_text(p text) RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT encode(sha256(convert_to(p,'UTF8')),'hex')
$$;
CREATE FUNCTION cpbot_live.asset_url(p text) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(p ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/[A-Za-z0-9_./-]+\.jpg$'
 AND split_part(p,'/storage/v1/object/public/city-posters-media/',2) !~ '(^|/)\.\.?(/|$)'
 AND split_part(p,'/storage/v1/object/public/city-posters-media/',2) NOT LIKE '%//%',false)
$$;
-- Compatibility with existing approvedActivityCard(): same deterministic exact two Meta asset URLs.
CREATE FUNCTION cpbot_live.meta_revision(ev uuid, er text, mr text) RETURNS text LANGUAGE sql IMMUTABLE STRICT SET search_path='' AS $$
 SELECT 'social-003-cpbot-'||substr(cpbot_live.hash_text(cpbot_live.canonical(jsonb_build_array(ev,er,mr))),1,32)
$$;

-- Validate the C03 canonical manifest against the EXISTING nonpublic ready event and route.
-- Renderer receipt embeds actual caption text + exact asset URL for six channel specs; no mock.
-- Site binding includes cover/portrait; Meta pair uses existing relay exact paths and common caption.
CREATE FUNCTION cpbot_live.validate_manifest(p_event uuid,p_raw text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m jsonb; v public.city_posters_events%ROWTYPE; occ public.city_posters_occurrences%ROWTYPE; cfg cpbot_live.route_config%ROWTYPE;
 rr jsonb; sb jsonb; c jsonb; b jsonb; ch text; tg jsonb; seal jsonb; records jsonb:='{}'; t text; src text; selected jsonb; rev text;
 feed jsonb; story jsonb; common_caption text; rassets jsonb;
BEGIN
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND OR p_event IS NULL OR p_event::text LIKE '00000000-0000-4%' OR NOT coalesce(length(p_raw) BETWEEN 1 AND 100000,false) THEN RETURN NULL;END IF;
 m:=p_raw::jsonb; rr:=m->'render_receipt'; sb:=rr->'site_asset_binding'; rassets:=rr->'assets';
 IF NOT coalesce(cpbot_live.canonical(m)=p_raw AND m->'schema_version'='2'::jsonb AND m->>'canonical_event_uuid'=p_event::text
 AND m->>'event_revision' ~ '^[A-Za-z0-9_.:-]{1,100}$' AND m->>'media_revision' ~ '^[A-Za-z0-9_.:-]{1,100}$'
 AND m->>'rights_status'='verified' AND length(m->>'rights_evidence') BETWEEN 1 AND 2000 AND m->>'source_sha256' ~ '^[a-f0-9]{64}$'
 AND m->>'renderer_version'='3.3' AND rr->>'status'='verified' AND rr->'simulated'='false'::jsonb
 AND rr->>'source_sha256'=m->>'source_sha256' AND rr->>'renderer_version'='3.3'
 AND jsonb_typeof(rr->'actual_generation')='boolean' AND jsonb_typeof(m->'channels')='array' AND jsonb_array_length(m->'channels')=6
 AND jsonb_typeof(rassets)='array' AND jsonb_array_length(rassets)=6 AND jsonb_typeof(m->'selected_channels')='array'
 AND jsonb_array_length(m->'selected_channels') BETWEEN 1 AND 6
 AND jsonb_array_length(m->'six_localizations')=6,false) THEN RETURN NULL;END IF;
 selected:=m->'selected_channels';
 IF NOT(selected ? 'site') OR (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(selected) x)<>jsonb_array_length(selected)
 OR EXISTS(SELECT 1 FROM jsonb_array_elements_text(selected) x WHERE x NOT IN ('site','telegram','fb_feed','fb_story','ig_feed','ig_story'))
 THEN RETURN NULL; END IF;
 SELECT * INTO v FROM public.city_posters_events WHERE id=p_event AND status='ready' FOR UPDATE;
 IF NOT FOUND OR v.city_id<>cfg.city_id OR v.metadata ? 'cpbot_transport_v1' OR NOT cpbot_live.asset_url(v.hero_media_url)
 OR NOT cpbot_live.asset_url(v.metadata->>'hero_portrait_url') OR v.hero_media_url IS DISTINCT FROM sb->>'cover_url'
 OR v.metadata->>'hero_portrait_url' IS DISTINCT FROM sb->>'portrait_url'
 OR NOT coalesce(sb->>'portrait_sha256' ~ '^[a-f0-9]{64}$',false) THEN RETURN NULL;END IF;
 SELECT * INTO occ FROM public.city_posters_occurrences WHERE event_id=p_event AND status IN ('scheduled','postponed','rescheduled')
 AND coalesce(ends_at,starts_at+interval '3 hours')>clock_timestamp() ORDER BY starts_at LIMIT 1 FOR SHARE;
 IF NOT FOUND OR occ.starts_at IS DISTINCT FROM (m->>'starts_at')::timestamptz OR occ.ends_at IS DISTINCT FROM (m->>'ends_at')::timestamptz
 OR occ.timezone IS DISTINCT FROM m->>'timezone' OR NOT coalesce(occ.occurrence_url ~ '^https://[^[:space:]]+$',false)
 OR (SELECT count(*) FROM public.city_posters_event_translations tr WHERE tr.event_id=p_event AND tr.verified AND EXISTS
 (SELECT 1 FROM jsonb_array_elements(m->'six_localizations') z WHERE z->>'lang'=tr.language AND z->>'title'=tr.title AND z->>'description'=tr.description))<>6
 THEN RETURN NULL;END IF;
 rev:=cpbot_live.meta_revision(p_event,m->>'event_revision',m->>'media_revision');
 tg:=cfg.targets->'telegram_topics'->(v.metadata->>'telegram_topic_kind');
 IF jsonb_typeof(tg) IS DISTINCT FROM 'string' THEN RETURN NULL;END IF;
 FOREACH ch IN ARRAY ARRAY['site','telegram','fb_feed','fb_story','ig_feed','ig_story'] LOOP
  SELECT x INTO c FROM jsonb_array_elements(m->'channels') x WHERE x->>'channel'=ch;
  SELECT x INTO b FROM jsonb_array_elements(rassets) x WHERE x->>'channel'=ch;
  IF (SELECT count(*) FROM jsonb_array_elements(m->'channels') x WHERE x->>'channel'=ch)<>1 OR
     (SELECT count(*) FROM jsonb_array_elements(rassets) x WHERE x->>'channel'=ch)<>1 THEN RETURN NULL;END IF;
  t:=CASE WHEN ch='site' THEN 'site:'||v.city_id||'/'||v.canonical_slug WHEN ch='telegram' THEN (tg#>>'{}') ELSE cfg.targets->>ch END;
  IF NOT coalesce(t=c->>'target' AND t !~ '^fixture:' AND t ~ '^[A-Za-z0-9_:/.-]{1,255}$'
   AND c->'rights_verified'='true'::jsonb AND c->>'source_sha256'=m->>'source_sha256'
   AND c->>'asset_sha256' ~ '^[a-f0-9]{64}$' AND c->>'caption_sha256' ~ '^[a-f0-9]{64}$'
   AND c->>'asset_sha256'=b->>'asset_sha256' AND c->>'asset_id'=b->>'asset_id'
   AND c->'width'=b->'width' AND c->'height'=b->'height'
   AND cpbot_live.asset_url(b->>'asset_url') AND cpbot_live.hash_text(b->>'caption')=c->>'caption_sha256'
   AND length(b->>'caption') BETWEEN 1 AND CASE WHEN ch='telegram' THEN 1024 ELSE 2200 END,false) THEN RETURN NULL;END IF;
  IF ch='site' AND b->>'asset_url' IS DISTINCT FROM v.hero_media_url THEN RETURN NULL;END IF;
  IF ch='telegram' AND (NOT coalesce(t ~ '^telegram:-?[0-9]+:([0-9]+|none)$',false) OR c->'width'<>'1200'::jsonb OR c->'height'<>'900'::jsonb) THEN RETURN NULL;END IF;
  IF ch IN ('fb_feed','ig_feed') AND (c->'width'<>'1080'::jsonb OR c->'height'<>'1350'::jsonb) THEN RETURN NULL;END IF;
  IF ch IN ('fb_story','ig_story') AND (c->'width'<>'1080'::jsonb OR c->'height'<>'1920'::jsonb) THEN RETURN NULL;END IF;
  records:=records||jsonb_build_object(ch,b||jsonb_build_object('target',t));
 END LOOP;
 tg:=jsonb_build_object('chatId',split_part(tg#>>'{}',':',2)::bigint,'threadId',nullif(split_part(tg#>>'{}',':',3),'none')::bigint);
 IF (selected ?| ARRAY['fb_feed','fb_story','ig_feed','ig_story']) THEN
  -- Existing SOCIAL007 expects a common caption, one feed and one story asset. Use exact approved bytes or HOLD.
  -- Unselected rows still require valid existing feed/story paths to satisfy the shared relay's manifest check.
  IF cfg.city_id<>'olomouc' THEN RETURN NULL;END IF;
  -- SOCIAL007 source RPC checks these exact flat source paths; fail BEFORE owner approval
  -- instead of accepting a manifest that could publish Site but cannot enter the Meta relay.
  IF v.metadata->>'created_via'='admin_offer_creation' THEN
   IF v.hero_media_url !~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/offers/[A-Za-z0-9_-]+-4x3\.jpg$'
   OR v.metadata->>'hero_portrait_url' !~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/offers/[A-Za-z0-9_-]+-9x16\.jpg$' THEN RETURN NULL;END IF;
  ELSE
   IF v.hero_media_url !~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/afishi/olomouc/[A-Za-z0-9_-]+-4x3\.jpg$'
   OR v.metadata->>'hero_portrait_url' !~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/afishi/olomouc/[A-Za-z0-9_-]+-9x16\.jpg$' THEN RETURN NULL;END IF;
  END IF;
  feed:=CASE WHEN selected?'ig_feed' THEN records->'ig_feed' ELSE records->'fb_feed' END;
  story:=CASE WHEN selected?'ig_story' THEN records->'ig_story' ELSE records->'fb_story' END;
  src:='https://tygfsvjkznypilfyyvdc.supabase.co/storage/v1/object/public/city-posters-media/meta-social/olomouc/'||p_event::text||'/'||rev||'/';
  IF feed->>'asset_url' IS DISTINCT FROM src||'feed.jpg' OR story->>'asset_url' IS DISTINCT FROM src||'story.jpg' THEN RETURN NULL;END IF;
  SELECT records->x->>'caption' INTO common_caption FROM jsonb_array_elements_text(selected) x WHERE x IN ('fb_feed','fb_story','ig_feed','ig_story') LIMIT 1;
  IF NOT coalesce(common_caption IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM jsonb_array_elements_text(selected) x WHERE x IN ('fb_feed','fb_story','ig_feed','ig_story')
    AND (records->x->>'caption' IS DISTINCT FROM common_caption OR records->x->>'asset_sha256' IS DISTINCT FROM (CASE WHEN x LIKE '%_feed' THEN feed ELSE story END)->>'asset_sha256'
      OR records->x->>'asset_url' IS DISTINCT FROM (CASE WHEN x LIKE '%_feed' THEN feed ELSE story END)->>'asset_url')),false) THEN RETURN NULL;END IF;
 END IF;
 seal:=jsonb_build_object('site',jsonb_build_object('eventId',p_event::text,'cityId',v.city_id,'slug',v.canonical_slug,
  'startsAt',to_char(occ.starts_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),'endsAt',to_char(occ.ends_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
  'coverUrl',v.hero_media_url,'portraitUrl',v.metadata->>'hero_portrait_url','officialUrl',occ.occurrence_url,'timezone',occ.timezone),
  'kind',CASE WHEN v.metadata->>'created_via'='admin_offer_creation' THEN 'offer' ELSE 'event' END,
  'coverSha',records->'site'->>'asset_sha256','portraitSha',sb->>'portrait_sha256','manifestSha256',cpbot_live.hash_text(p_raw),
  'eventRevision',m->>'event_revision','mediaRevision',m->>'media_revision','siteCaption',records->'site'->>'caption',
  'caption',records->'telegram'->>'caption','telegramSha',records->'telegram'->>'asset_sha256','telegramAssetUrl',records->'telegram'->>'asset_url','telegram',tg,
  'meta',CASE WHEN common_caption IS NOT NULL THEN jsonb_build_object('revision',rev,'caption',common_caption,'feedSha',feed->>'asset_sha256','storySha',story->>'asset_sha256') ELSE NULL END);
 RETURN seal;
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range OR datetime_field_overflow OR invalid_parameter_value OR data_exception THEN RETURN NULL;
END $$;

-- C03 live staging: private ready card only, immutable bytes pinned before owner sees buttons.
CREATE FUNCTION cpbot_live.stage(p_event uuid,p_raw text,p_expires_ms bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; seal jsonb; m jsonb; q text:='cpbot-live:'||p_event::text; pkg jsonb; k text; a text; prev public.city_posters_queue%ROWTYPE; prevpkg jsonb; cv int:=1; pv int:=1; claim_rev text:='q1r1'; snapshot_new jsonb; outbox_new jsonb; history jsonb:='[]';
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND OR p_expires_ms <= extract(epoch from clock_timestamp())*1000 OR p_expires_ms>extract(epoch from clock_timestamp()+interval '24h')*1000 THEN RETURN jsonb_build_object('status','HOLD_CONFIG');END IF;
 SELECT * INTO prev FROM public.city_posters_queue WHERE queue_key=q FOR UPDATE;
 IF FOUND THEN
  prevpkg:=prev.snapshot->'items'->0->'approval_package_v2';
  IF prev.snapshot->'items'->0->>'state' IS DISTINCT FROM 'rejected' OR prevpkg->>'status' IS DISTINCT FROM 'rejected' THEN RETURN jsonb_build_object('status','HOLD_STAGE');END IF;
  cv:=prev.state_version+1;pv:=(prevpkg->>'version')::int+1;claim_rev:='q'||cv::text||'r1';
  history:=coalesce(prev.snapshot->'prior_approvals','[]'::jsonb)||jsonb_build_array(jsonb_build_object('approval_id',prevpkg->>'approval_id','manifest_sha256',prevpkg->>'manifest_sha256','version',prevpkg->'version','status','rejected'));
 END IF;
 seal:=cpbot_live.validate_manifest(p_event,p_raw);
 IF seal IS NULL OR EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=p_event) OR EXISTS(SELECT 1 FROM public.city_posters_telegram_publications WHERE event_id=p_event) OR EXISTS(SELECT 1 FROM public.int009_meta_social_relay WHERE event_id=p_event AND status NOT IN ('cancelled','removed','expired_verified')) THEN RETURN jsonb_build_object('status','HOLD_STAGE');END IF;
 m:=p_raw::jsonb; IF prevpkg IS NOT NULL AND prevpkg->'manifest'->>'event_revision'=m->>'event_revision' AND prevpkg->'manifest'->>'media_revision'=m->>'media_revision' THEN RETURN jsonb_build_object('status','HOLD_STALE_REVISION');END IF; IF p_expires_ms>extract(epoch from (m->>'ends_at')::timestamptz)*1000 THEN RETURN jsonb_build_object('status','HOLD_EXPIRY');END IF;
 k:=replace(gen_random_uuid()::text,'-','');a:=gen_random_uuid()::text;
 pkg:=jsonb_build_object('testOnly',false,'publicationAllowed',false,'manifest',m,'manifest_json',p_raw,'manifest_sha256',cpbot_live.hash_text(p_raw),'approval_id',a,'version',pv,'token',k,'status','awaiting_delivery','owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'approval_message_id',0,'expires_ms',p_expires_ms,'seal',seal);
 snapshot_new:=jsonb_build_object('queue_id',q,'snapshot_revision',claim_rev,'owner_chat_id',cfg.owner_id,'prior_approvals',history,'items',jsonb_build_array(jsonb_build_object('id',p_event::text,'event_id',p_event::text,'revision',m->>'event_revision','approved_revision',m->>'event_revision','state','ready','production_ready',true,'preflight_ok',true,'expires_ms',p_expires_ms,'approval_package_v2',pkg)));
 outbox_new:=jsonb_build_object('status','in_flight','action','publication_permission','card_id',p_event::text,'revision',m->>'event_revision','owner_chat_id',cfg.owner_id);
 IF prevpkg IS NULL THEN
  INSERT INTO public.city_posters_queue(queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id,receipt) VALUES(q,cv,claim_rev,snapshot_new,outbox_new,'[]',claim_rev,'{}');
 ELSE
  UPDATE public.city_posters_queue SET state_version=cv,snapshot_revision=claim_rev,snapshot=snapshot_new,outbox=outbox_new,claim_id=claim_rev,receipt='{}',updated_at=clock_timestamp() WHERE queue_key=q AND state_version=prev.state_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'CPBot restage CAS lost';END IF;
 END IF;
 -- Prevent old sweep and legacy publish entry points from racing this pending package. NOT a publication.
 UPDATE public.city_posters_events SET metadata=metadata||jsonb_build_object('cpbot_approval_pending_v1',true,'telegram_auto_publish',false) WHERE id=p_event AND status='ready';
 RETURN jsonb_build_object('status','STAGED','queue_key',q,'state_version',cv,'package_version',pv,'revision',claim_rev,'approval_id',a,'token',k,'owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'selected_channels',m->'selected_channels','manifest',m,'manifest_sha256',pkg->>'manifest_sha256');
END $$;

CREATE FUNCTION cpbot_live.bind_delivery(p_queue text,p_version integer,p_receipt jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.city_posters_queue%ROWTYPE; cfg cpbot_live.route_config%ROWTYPE; card jsonb; pkg jsonb;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=p_queue AND state_version=p_version FOR UPDATE;
 IF NOT FOUND OR cfg.enabled IS DISTINCT FROM true THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
 card:=q.snapshot->'items'->0;pkg:=card->'approval_package_v2';
 IF NOT coalesce(pkg->>'status'='awaiting_delivery' AND pkg->'testOnly'='false'::jsonb AND pkg->'owner_id'=to_jsonb(cfg.owner_id)
 AND pkg->'bot_id'=to_jsonb(cfg.bot_id) AND (pkg->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000
 AND q.outbox->>'status'='in_flight' AND p_receipt->'simulated'='false'::jsonb AND p_receipt->'actual_sent'='true'::jsonb
 AND p_receipt->'chat_id'=pkg->'owner_id' AND p_receipt->>'chat_type'='private' AND p_receipt->'bot_id'=pkg->'bot_id'
 AND p_receipt->>'message_id' ~ '^[1-9][0-9]{0,18}$' AND p_receipt->>'manifest_sha256'=pkg->>'manifest_sha256'
 AND p_receipt->>'approval_id'=pkg->>'approval_id' AND p_receipt->'package_version'=pkg->'version',false) THEN RETURN jsonb_build_object('status','HOLD_DELIVERY');END IF;
 pkg:=pkg||jsonb_build_object('status','pending','delivery_receipt',p_receipt,'approval_message_id',p_receipt->'message_id');
 UPDATE public.city_posters_queue SET state_version=state_version+1,snapshot=jsonb_set(snapshot,'{items,0,approval_package_v2}',pkg),outbox=outbox||jsonb_build_object('status','delivered','message_id',p_receipt->'message_id'),updated_at=clock_timestamp() WHERE queue_key=p_queue;
 RETURN jsonb_build_object('status','BOUND','queue_key',p_queue,'state_version',p_version+1);
END $$;

CREATE FUNCTION cpbot_live.owner_decision(p_queue text,p_version integer,p_update jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.city_posters_queue%ROWTYPE; cfg cpbot_live.route_config%ROWTYPE; card jsonb; pkg jsonb; m jsonb; cb jsonb; msg jsonb; cbid text; ev uuid; ch text; sp jsonb; a jsonb; specs jsonb:='{}'; seal jsonb; key text; newclaim text; newpkg jsonb; selected jsonb; hasmeta boolean; decision text; r text; toggle_ch text; next_selected jsonb; next_raw text; next_token text;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=p_queue AND state_version=p_version FOR UPDATE;
 IF NOT FOUND OR cfg.enabled IS DISTINCT FROM true THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
 card:=q.snapshot->'items'->0;pkg:=card->'approval_package_v2';m:=pkg->'manifest';ev:=(card->>'event_id')::uuid;selected:=m->'selected_channels';
 cb:=p_update->'callback_query';msg:=cb->'message';cbid:=cb->>'id';decision:=split_part(cb->>'data',':',2);
 IF NOT coalesce(pkg->>'status'='pending' AND pkg->'testOnly'='false'::jsonb AND q.outbox->>'status'='delivered' AND NOT(q.outbox?'owner_decision')
 AND pkg->'owner_id'=to_jsonb(cfg.owner_id) AND pkg->'bot_id'=to_jsonb(cfg.bot_id) AND (pkg->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000
 AND (decision IN ('a','n') OR decision ~ '^t[1-5]$') AND cb->>'data'='cp3:'||decision||':'||(pkg->>'token') AND cbid ~ '^[0-9]{6,32}$' AND NOT(q.used_keys?('callback:'||cbid))
 AND cb->'from'->'id'=pkg->'owner_id' AND cb->'from'->'is_bot'='false'::jsonb AND msg->'chat'->'id'=pkg->'owner_id' AND msg->'chat'->>'type'='private'
 AND msg->'from'->'id'=pkg->'bot_id' AND msg->'from'->'is_bot'='true'::jsonb AND msg->'message_id'=pkg->'approval_message_id' AND msg->'message_id'=q.outbox->'message_id',false)
 THEN RETURN jsonb_build_object('status','HOLD_CALLBACK');END IF;
 IF decision ~ '^t[1-5]$' THEN
  -- Channel selection is a versioned owner decision, NOT authorization.
  -- The Site prerequisite remains selected for a new hidden card.
  toggle_ch:=(ARRAY['site','telegram','fb_feed','fb_story','ig_feed','ig_story'])[substring(decision from 2)::int+1];
  IF selected?toggle_ch THEN
   SELECT jsonb_agg(x ORDER BY ord) INTO next_selected FROM unnest(ARRAY['site','telegram','fb_feed','fb_story','ig_feed','ig_story']) WITH ORDINALITY z(x,ord) WHERE selected?x AND x<>toggle_ch;
  ELSE
   SELECT jsonb_agg(x ORDER BY ord) INTO next_selected FROM unnest(ARRAY['site','telegram','fb_feed','fb_story','ig_feed','ig_story']) WITH ORDINALITY z(x,ord) WHERE selected?x OR x=toggle_ch;
  END IF;
  m:=jsonb_set(m,'{selected_channels}',next_selected);next_raw:=cpbot_live.canonical(m);seal:=cpbot_live.validate_manifest(ev,next_raw);
  IF seal IS NULL THEN RETURN jsonb_build_object('status','HOLD_SELECTION');END IF;
  next_token:=replace(gen_random_uuid()::text,'-','');
  newpkg:=(pkg-'delivery_receipt')||jsonb_build_object('manifest',m,'manifest_json',next_raw,'manifest_sha256',cpbot_live.hash_text(next_raw),
    'version',(pkg->>'version')::int+1,'status','awaiting_delivery','token',next_token,'approval_message_id',0,'seal',seal);
  UPDATE public.city_posters_queue SET state_version=state_version+1,snapshot=jsonb_set(snapshot,'{items,0,approval_package_v2}',newpkg),
   outbox=(outbox-'message_id')||jsonb_build_object('status','in_flight'),used_keys=used_keys||jsonb_build_array('callback:'||cbid),updated_at=clock_timestamp() WHERE queue_key=p_queue;
  RETURN jsonb_build_object('status','RESTAGED','queue_key',p_queue,'state_version',p_version+1,'package_version',newpkg->'version',
   'approval_id',newpkg->>'approval_id','token',next_token,'owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'selected_channels',next_selected,'manifest',m,'manifest_sha256',newpkg->>'manifest_sha256');
 END IF;
 IF decision='n' THEN
  UPDATE public.city_posters_queue SET state_version=state_version+1,snapshot=jsonb_set(jsonb_set(snapshot,'{items,0,state}','"rejected"'),'{items,0,approval_package_v2,status}','"rejected"'),
   outbox=outbox||jsonb_build_object('owner_decision','reject'),used_keys=used_keys||jsonb_build_array('callback:'||cbid),updated_at=clock_timestamp() WHERE queue_key=p_queue;
  RETURN jsonb_build_object('status','REJECTED');
 END IF;
 seal:=cpbot_live.validate_manifest(ev,pkg->>'manifest_json');
 IF seal IS NULL OR seal IS DISTINCT FROM pkg->'seal' THEN RETURN jsonb_build_object('status','HOLD_CHANGED');END IF;
 IF EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=ev) THEN RETURN jsonb_build_object('status','HOLD_DUPLICATE');END IF;
 newclaim:='q'||(p_version+1)::text||'r2';hasmeta:=selected ?| ARRAY['fb_feed','fb_story','ig_feed','ig_story'];
 FOR ch IN SELECT x FROM jsonb_array_elements_text(selected) x LOOP
  SELECT x INTO sp FROM jsonb_array_elements(m->'channels') x WHERE x->>'channel'=ch;
  specs:=specs||jsonb_build_object(ch,jsonb_build_object('target',sp->>'target','caption_sha256',sp->>'caption_sha256','asset_sha256',sp->>'asset_sha256'));
  key:=cpbot_live.hash_text(cpbot_live.canonical(jsonb_build_array(ev::text,ch,sp->>'target','create')));
  INSERT INTO public.city_posters_channel_journal(event_id,channel,target,queue_key,card_id,event_revision,media_revision,manifest_sha256,approval_id,caption_sha256,asset_sha256,publication_key)
  VALUES(ev,ch,sp->>'target',p_queue,card->>'id',m->>'event_revision',m->>'media_revision',pkg->>'manifest_sha256',pkg->>'approval_id',sp->>'caption_sha256',sp->>'asset_sha256',key);
 END LOOP;
 a:=jsonb_build_object('testOnly',false,'publicationAllowed',true,'owner_verified',true,'decision','approve','approval_id',pkg->>'approval_id','approval_revision',(pkg->>'version')::int+1,'event_revision',m->>'event_revision','media_revision',m->>'media_revision','manifest_sha256',pkg->>'manifest_sha256','owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'message_id',msg->'message_id','callback_id',cbid,'scopes',CASE WHEN hasmeta THEN '["site_group","meta"]'::jsonb ELSE '["site_group"]'::jsonb END,'selected_channels',selected,'channels',specs);
 newpkg:=pkg||jsonb_build_object('status','approved','version',(pkg->>'version')::int+1,'publicationAllowed',true);
 card:=card||jsonb_build_object('state','publishing','publication_claim',newclaim,'approval_package_v2',newpkg,'channel_approval_v2',a);
 UPDATE public.city_posters_queue SET state_version=p_version+1,snapshot_revision=newclaim,claim_id=newclaim,snapshot=jsonb_set(jsonb_set(snapshot,'{snapshot_revision}',to_jsonb(newclaim)),'{items,0}',card),
  outbox=outbox||jsonb_build_object('owner_decision','publish'),used_keys=used_keys||jsonb_build_array('callback:'||cbid),
  receipt=jsonb_build_object('result','approval_committed_live','simulated',false,'actual_publication',false,'manifest_sha256',pkg->>'manifest_sha256','approval_id',pkg->>'approval_id','event_id',ev,'selected_channels',selected,'callback_id',cbid),updated_at=clock_timestamp() WHERE queue_key=p_queue;
 UPDATE public.city_posters_events SET metadata=(metadata-'cpbot_approval_pending_v1')||jsonb_build_object('cpbot_transport_v1',seal,'telegram_auto_publish',false) WHERE id=ev AND status='ready';
 IF NOT FOUND THEN RAISE EXCEPTION 'CPBot event changed';END IF;
 RETURN jsonb_build_object('status','APPROVED','queue_key',p_queue,'state_version',p_version+1,'queue_claim',newclaim,'manifest_sha256',pkg->>'manifest_sha256','selected_channels',selected);
END $$;

-- C02 Site/Telegram dispatch: only from exact approved package + stable selected journal row.
CREATE FUNCTION cpbot_live.claim_channel(p_queue text,p_version integer,p_channel text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.city_posters_queue%ROWTYPE; j public.city_posters_channel_journal%ROWTYPE; card jsonb; pkg jsonb; a jsonb; ev uuid; tok uuid; wire jsonb; envelope jsonb; req text;
BEGIN
 IF session_user<>'cpbot_live_writer' OR p_channel NOT IN ('site','telegram') OR NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=p_queue AND state_version=p_version FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
 card:=q.snapshot->'items'->0;pkg:=card->'approval_package_v2';a:=card->'channel_approval_v2';ev:=(card->>'event_id')::uuid;
 IF NOT coalesce(card->>'state'='publishing' AND pkg->>'status'='approved' AND a->'owner_verified'='true'::jsonb AND a->'selected_channels'?p_channel AND q.receipt->>'result'='approval_committed_live'
 AND (pkg->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000,false) THEN RETURN jsonb_build_object('status','HOLD_APPROVAL');END IF;
 IF p_channel='telegram' AND NOT EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=ev AND channel='site' AND state='published_verified' AND manifest_sha256=pkg->>'manifest_sha256' AND approval_id=pkg->>'approval_id') THEN RETURN jsonb_build_object('status','HOLD_SITE');END IF;
 tok:=gen_random_uuid();
 UPDATE public.city_posters_channel_journal SET state='in_flight',version=version+2,attempt=attempt+1,claim_token=tok,lease_until=clock_timestamp()+interval '90 seconds',updated_at=clock_timestamp()
 WHERE event_id=ev AND channel=p_channel AND queue_key=p_queue AND manifest_sha256=pkg->>'manifest_sha256' AND approval_id=pkg->>'approval_id' AND state='authorized' AND version=1 AND attempt=0 RETURNING * INTO j;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_CAS');END IF;
 req:=gen_random_uuid()::text;
 envelope:=jsonb_build_object('schema_version',2,'request_id',req,'origin','afishi','operation','publish.channel','canonical_event_uuid',ev::text,'event_revision',j.event_revision,'media_revision',j.media_revision,'manifest_sha256',j.manifest_sha256,'approval_id',j.approval_id,'approval_revision',pkg->'version','queue_key',p_queue,'expected_queue_version',q.state_version,'queue_revision',q.snapshot_revision,'queue_claim',q.claim_id,'channel',p_channel,'target',j.target,'caption_sha256',j.caption_sha256,'asset_sha256',j.asset_sha256,'publication_key',j.publication_key,'expected_journal_version',j.version,'claim_token',tok::text,'testOnly',false,'publicationAllowed',true);
 wire:=jsonb_build_object('schema_version',2,'origin','afishi','service',CASE WHEN p_channel='site' THEN 'existing_goirl_site' ELSE 'existing_telegram' END,'operation','publish.channel','request_id',req,'canonical_manifest_json',pkg->>'manifest_json','service_envelope',envelope,'attempt',j.attempt,'testOnly',false,'publicationAllowed',true);
 RETURN jsonb_build_object('status','CLAIMED','wire_request',wire,'request_sha256',cpbot_live.hash_text(cpbot_live.canonical(wire)));
END $$;

-- Reuse the existing SOCIAL007 enqueue/Meta relay. Atomic cancellation of unselected placements
-- BEFORE COMMIT; no separate worker, API, provider call or alternate publication.
CREATE FUNCTION cpbot_live.enqueue_meta(p_queue text,p_version integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.city_posters_queue%ROWTYPE; card jsonb; pkg jsonb; a jsonb; seal jsonb; m jsonb; ev uuid; c jsonb; rev text; ap jsonb; kind text; expiry timestamptz; n int; selected jsonb; placements text[]; canonical_link text; target_map jsonb;
BEGIN
 IF session_user<>'cpbot_live_writer' OR NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=p_queue AND state_version=p_version FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
 card:=q.snapshot->'items'->0;pkg:=card->'approval_package_v2';a:=card->'channel_approval_v2';m:=pkg->'manifest';selected:=a->'selected_channels';ev:=(card->>'event_id')::uuid;seal:=pkg->'seal';
 IF NOT coalesce(card->>'state'='publishing' AND pkg->>'status'='approved' AND a->'scopes'?'meta' AND q.receipt->>'result'='approval_committed_live' AND (pkg->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000,false)
 OR NOT EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=ev AND channel='site' AND state='published_verified' AND manifest_sha256=pkg->>'manifest_sha256' AND approval_id=pkg->>'approval_id') THEN RETURN jsonb_build_object('status','HOLD_SITE_OR_META');END IF;
 IF NOT EXISTS(SELECT 1 FROM public.city_posters_events WHERE id=ev AND status='published' AND metadata->'cpbot_transport_v1'=seal AND metadata->'telegram_auto_publish'='false'::jsonb) THEN RETURN jsonb_build_object('status','HOLD_SEAL');END IF;
 SELECT array_agg(CASE x WHEN 'fb_feed' THEN 'facebook_feed' WHEN 'fb_story' THEN 'facebook_story' WHEN 'ig_feed' THEN 'instagram_feed' ELSE 'instagram_story' END ORDER BY x)
 INTO placements FROM jsonb_array_elements_text(selected) x WHERE x IN ('fb_feed','fb_story','ig_feed','ig_story');
 IF coalesce(cardinality(placements),0)=0 THEN RETURN jsonb_build_object('status','HOLD_SELECTION');END IF;
 rev:=seal->'meta'->>'revision'; kind:=CASE WHEN seal->>'kind'='offer' THEN 'offer' ELSE 'afisha' END;
 SELECT x.card INTO c FROM public.int009_social_007_city_posters(kind,ev) x;
 expiry:=(m->>'ends_at')::timestamptz;
 canonical_link:=CASE WHEN kind='offer' THEN 'https://go-irl.fun/offers?event='||(c->>'sourceSlug')||'&city=olomouc' ELSE 'https://go-irl.fun/city-posters?detail='||(c->>'sourceSlug') END;
 IF NOT coalesce(c->>'id'=ev::text AND c->>'sourceSlug'=seal->'site'->>'slug' AND c->>'legacyRetired'='true'
 AND c->>'sourceFingerprint' ~ '^[a-f0-9]{64}$' AND (c->>'expiresAt')::timestamptz=expiry
 AND rev=cpbot_live.meta_revision(ev,m->>'event_revision',m->>'media_revision')
 AND EXISTS(SELECT 1 FROM regexp_split_to_table(seal->'meta'->>'caption','[[:space:]]+') part WHERE part=canonical_link),false)
 THEN RETURN jsonb_build_object('status','HOLD_SOURCE');END IF;
 SELECT jsonb_object_agg(CASE x WHEN 'fb_feed' THEN 'facebook_feed' WHEN 'fb_story' THEN 'facebook_story' WHEN 'ig_feed' THEN 'instagram_feed' ELSE 'instagram_story' END,a->'channels'->x->>'target') INTO target_map
 FROM jsonb_array_elements_text(selected) x WHERE x IN ('fb_feed','fb_story','ig_feed','ig_story');
 -- Existing worker verifies actual bytes and the source again. Manifest carries CPBot provenance
 -- as immutable extra fields (legacy worker uses only known fields). Same approval for all four rows.
 ap:=jsonb_build_object('reviewKey','s0review-'||(pkg->>'approval_message_id'),'sourceKind',kind,'locale','cs','caption',seal->'meta'->>'caption',
  'sourceUpdatedAt',c->>'sourceUpdatedAt','sourceFingerprint',c->>'sourceFingerprint','sourceSlug',c->>'sourceSlug','occurrenceId',c->>'occurrenceId',
  'feedSha256',seal->'meta'->>'feedSha','storySha256',seal->'meta'->>'storySha','approvedAt',q.updated_at,'cpbot_manifest_sha256',pkg->>'manifest_sha256','cpbot_approval_id',pkg->>'approval_id','cpbot_selected_placements',to_jsonb(placements),'cpbot_target_map',target_map);
 IF EXISTS(SELECT 1 FROM public.int009_meta_social_relay WHERE event_id=ev AND revision=rev) OR
   (SELECT count(*) FROM public.city_posters_channel_journal WHERE event_id=ev AND channel IN ('fb_feed','fb_story','ig_feed','ig_story') AND state='authorized' AND version=1 AND manifest_sha256=pkg->>'manifest_sha256')<>cardinality(placements)
 THEN RETURN jsonb_build_object('status','HOLD_CAS');END IF;
 PERFORM * FROM public.int009_enqueue_social_007_city_poster(ev,rev,expiry,ap);
 IF (SELECT count(*) FROM public.int009_meta_social_relay WHERE event_id=ev AND revision=rev AND approval_manifest=ap AND status='queued' AND upload_id IS NULL AND provider_id IS NULL)<>4 THEN RAISE EXCEPTION 'C067 relay enqueue mismatch';END IF;
 UPDATE public.int009_meta_social_relay SET status='cancelled',updated_at=clock_timestamp() WHERE event_id=ev AND revision=rev AND NOT(placement=ANY(placements)) AND status='queued' AND upload_id IS NULL AND provider_id IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT;IF n<>4-cardinality(placements) THEN RAISE EXCEPTION 'C067 cancellation mismatch';END IF;
 UPDATE public.city_posters_channel_journal SET state='in_flight',version=version+2,attempt=1,claim_token=gen_random_uuid(),lease_until=clock_timestamp()+interval '15 minutes',
 receipt=jsonb_build_object('meta_relay_revision',rev,'meta_source_fingerprint',c->>'sourceFingerprint','transport_reservation',jsonb_build_object('request_sha256',cpbot_live.hash_text(cpbot_live.canonical(ap)))),updated_at=clock_timestamp()
 WHERE event_id=ev AND channel IN ('fb_feed','fb_story','ig_feed','ig_story') AND state='authorized' AND manifest_sha256=pkg->>'manifest_sha256';
 GET DIAGNOSTICS n=ROW_COUNT;IF n<>cardinality(placements) THEN RAISE EXCEPTION 'C067 journal mismatch';END IF;
 RETURN jsonb_build_object('status','ENQUEUED','event_id',ev,'revision',rev,'reviewKey',ap->>'reviewKey','selected',to_jsonb(placements),'externalSends',0);
END $$;

-- Only actual existing relay's independently verified published status is accepted; no invented provider ID, no resend.
CREATE FUNCTION cpbot_live.reconcile_meta(p_queue text,p_version integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.city_posters_queue%ROWTYPE; j public.city_posters_channel_journal%ROWTYPE; relay public.int009_meta_social_relay%ROWTYPE; ev uuid; target_placement text; n int:=0; pending int:=0;
BEGIN
 IF session_user<>'cpbot_live_writer' OR NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled) THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=p_queue AND state_version=p_version FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
 ev:=(q.snapshot->'items'->0->>'event_id')::uuid;
 FOR j IN SELECT * FROM public.city_posters_channel_journal WHERE queue_key=p_queue AND event_id=ev AND channel IN ('fb_feed','fb_story','ig_feed','ig_story') AND state IN ('in_flight','unknown') FOR UPDATE LOOP
  target_placement:=CASE j.channel WHEN 'fb_feed' THEN 'facebook_feed' WHEN 'fb_story' THEN 'facebook_story' WHEN 'ig_feed' THEN 'instagram_feed' ELSE 'instagram_story' END;
  SELECT * INTO relay FROM public.int009_meta_social_relay r WHERE r.event_id=ev AND r.revision=j.receipt->>'meta_relay_revision' AND r.placement=target_placement
  AND r.approval_manifest->>'cpbot_manifest_sha256'=j.manifest_sha256 AND r.approval_manifest->>'cpbot_approval_id'=j.approval_id
  AND r.approval_manifest->'cpbot_selected_placements'?target_placement AND r.approval_manifest->'cpbot_target_map'->>target_placement=j.target AND r.approval_manifest->>'sourceFingerprint'=j.receipt->>'meta_source_fingerprint' FOR SHARE;
  IF FOUND AND relay.status='published' AND relay.provider_id ~ '^[0-9]{5,30}(_[0-9]{5,30})?$' AND relay.published_at IS NOT NULL THEN
   UPDATE public.city_posters_channel_journal SET state='published_verified',version=version+1,lease_until=NULL,claim_token=NULL,receipt=receipt||jsonb_build_object('simulated',false,'actual_publication',true,'independent_readback',true,'proof','verified','provider_ref',relay.provider_id,'provider_placement',target_placement,'publication_key',j.publication_key,'manifest_sha256',j.manifest_sha256,'claim_token',j.claim_token::text,'attempt',j.attempt),updated_at=clock_timestamp()
   WHERE event_id=j.event_id AND channel=j.channel AND version=j.version AND claim_token=j.claim_token;
   IF FOUND THEN n:=n+1;END IF;
  ELSE
   IF j.state='in_flight' AND (NOT FOUND OR relay.status='needs_review' OR j.lease_until<=clock_timestamp()) THEN
    UPDATE public.city_posters_channel_journal SET state='unknown',version=version+1,lease_until=NULL,receipt=receipt||jsonb_build_object('proof','unknown','retry_allowed',false),updated_at=clock_timestamp() WHERE event_id=j.event_id AND channel=j.channel AND version=j.version AND claim_token=j.claim_token;
   END IF;
   pending:=pending+1;
  END IF;
 END LOOP;
 RETURN jsonb_build_object('status','READBACK','verified',n,'pending',pending,'retry_allowed',false);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA cpbot_live FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION cpbot_live.stage(uuid,text,bigint),cpbot_live.bind_delivery(text,integer,jsonb),cpbot_live.owner_decision(text,integer,jsonb),cpbot_live.claim_channel(text,integer,text),cpbot_live.enqueue_meta(text,integer),cpbot_live.reconcile_meta(text,integer) TO cpbot_live_writer;
-- Guard existing port remains callable ONLY by scoped edge role.
GRANT EXECUTE ON FUNCTION cpbot_live.port(text,jsonb,text,jsonb) TO cpbot_live_edge;
-- Use existing source materializer, only hidden ready records; any reused published or sealed record aborts the whole transaction.
-- Called exclusively by the existing authorized preparation path (verified owner/media).
CREATE FUNCTION cpbot_live.prepare_ready(p_candidate jsonb,p_city text,p_timezone text,p_locales jsonb,p_portrait text,p_topic_kind text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; d jsonb; r jsonb; ev uuid; v public.city_posters_events%ROWTYPE; l jsonb; occ public.city_posters_occurrences%ROWTYPE; topic text;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND OR p_city IS DISTINCT FROM cfg.city_id OR NOT coalesce(jsonb_typeof(p_candidate)='object' AND jsonb_typeof(p_locales)='array'
 AND jsonb_array_length(p_locales)=6 AND cpbot_live.asset_url(p_candidate->>'image_url') AND cpbot_live.asset_url(p_portrait)
 AND length(p_candidate->>'candidate_key') BETWEEN 1 AND 200 AND length(p_candidate->>'source_id') BETWEEN 1 AND 160
 AND length(p_candidate->>'ends_at') BETWEEN 10 AND 40,false)
 OR (SELECT count(DISTINCT x->>'lang') FROM jsonb_array_elements(p_locales) x)<>6
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_locales) x WHERE NOT coalesce(x->>'lang' IN ('cs','en','pl','ru','sk','uk') AND length(x->>'title') BETWEEN 1 AND 200 AND length(x->>'description') BETWEEN 1 AND 4000,false))
 THEN RETURN jsonb_build_object('status','HOLD_PREPARE');END IF;
 d:=public.city_posters_materialize_candidate(p_candidate,p_city,'cs',p_timezone,true);
 IF NOT coalesce(d->'ok'='true'::jsonb AND d->'dry_run'='true'::jsonb AND d->>'city_id'=p_city AND d->>'candidate_key'=p_candidate->>'candidate_key'
 AND (d->>'ends_at')::timestamptz>clock_timestamp() AND (d->>'starts_at')::timestamptz<(d->>'ends_at')::timestamptz,false)
 THEN RETURN jsonb_build_object('status','HOLD_DRY_RUN');END IF;
 topic:=coalesce(p_topic_kind,d->>'telegram_topic_kind');
 IF p_topic_kind IS NOT NULL AND d->>'telegram_topic_kind' IS DISTINCT FROM 'auto' AND p_topic_kind IS DISTINCT FROM d->>'telegram_topic_kind' THEN RETURN jsonb_build_object('status','HOLD_TOPIC');END IF;
 IF topic IS NULL OR topic='auto' OR NOT(coalesce(cfg.targets->'telegram_topics','{}')?topic) THEN RETURN jsonb_build_object('status','HOLD_TOPIC');END IF;
 r:=public.city_posters_materialize_candidate(p_candidate,p_city,'cs',p_timezone,false);
 IF NOT coalesce(r->'ok'='true'::jsonb AND r->'dry_run'='false'::jsonb AND r->>'city_id'=p_city AND r->>'status'='ready' AND r->'telegram_auto_publish'='false'::jsonb,false)
 THEN RAISE EXCEPTION 'CPBot hidden materializer mismatch';END IF;
 ev:=(r->>'event_id')::uuid;
 SELECT * INTO v FROM public.city_posters_events WHERE id=ev FOR UPDATE;
 IF NOT FOUND OR v.status<>'ready' OR v.city_id<>p_city OR v.metadata?'cpbot_transport_v1' OR v.hero_media_url IS DISTINCT FROM p_candidate->>'image_url'
 OR EXISTS(SELECT 1 FROM public.city_posters_queue WHERE queue_key='cpbot-live:'||ev::text AND snapshot->'items'->0->>'state' IS DISTINCT FROM 'rejected')
 OR EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=ev) THEN RAISE EXCEPTION 'CPBot existing card not writable';END IF;
 FOR l IN SELECT x FROM jsonb_array_elements(p_locales) x LOOP
  INSERT INTO public.city_posters_event_translations(event_id,language,title,description,source_kind,verified)
  VALUES(ev,l->>'lang',l->>'title',l->>'description','source',true)
  ON CONFLICT(event_id,language) DO UPDATE SET title=excluded.title,description=excluded.description,verified=true,source_kind='source';
 END LOOP;
 UPDATE public.city_posters_events SET metadata=metadata||jsonb_build_object('hero_portrait_url',p_portrait,'telegram_auto_publish',false,'telegram_topic_kind',topic),updated_at=clock_timestamp() WHERE id=ev AND status='ready';
 SELECT * INTO occ FROM public.city_posters_occurrences WHERE event_id=ev AND id=(r->>'occurrence_id')::uuid FOR SHARE;
 IF NOT FOUND OR occ.status<>'scheduled' OR occ.starts_at IS DISTINCT FROM (d->>'starts_at')::timestamptz OR occ.ends_at IS DISTINCT FROM (d->>'ends_at')::timestamptz OR occ.occurrence_url IS DISTINCT FROM p_candidate->>'official_url' THEN RAISE EXCEPTION 'CPBot materializer readback mismatch';END IF;
 RETURN jsonb_build_object('status','READY','event_id',ev,'canonical_slug',v.canonical_slug,'occurrence_id',occ.id,'site_cover',v.hero_media_url,'portrait',p_portrait,'telegram_auto_publish',false,'actual_publication',false);
END $$;

-- Sign only an exact, in-flight Site/TG envelope from C02 for existing Edge action.
-- The signer reads one named existing Vault secret and never returns its value.
CREATE FUNCTION cpbot_live.sign_channel(p_wire jsonb,p_digest text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e jsonb:=p_wire->'service_envelope'; j public.city_posters_channel_journal%ROWTYPE; q public.city_posters_queue%ROWTYPE; card jsonb; pkg jsonb; body text; ts text; secret text; n int;
BEGIN
 IF session_user<>'cpbot_live_writer' OR NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled)
 OR NOT coalesce(p_digest=cpbot_live.hash_text(cpbot_live.canonical(p_wire)) AND p_wire->'testOnly'='false'::jsonb AND p_wire->'publicationAllowed'='true'::jsonb
 AND p_wire->>'operation'='publish.channel' AND p_wire->>'origin'='afishi' AND length(p_wire::text)<120000 AND e->>'channel' IN ('site','telegram')
 AND e->'testOnly'='false'::jsonb AND e->'publicationAllowed'='true'::jsonb AND e->>'request_id'=p_wire->>'request_id',false)
 THEN RETURN jsonb_build_object('status','HOLD_SCOPE');END IF;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=e->>'queue_key' AND state_version=(e->>'expected_queue_version')::int AND snapshot_revision=e->>'queue_revision' AND claim_id=e->>'queue_claim' FOR SHARE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_QUEUE');END IF;
 card:=q.snapshot->'items'->0;pkg:=card->'approval_package_v2';
 SELECT * INTO j FROM public.city_posters_channel_journal WHERE queue_key=q.queue_key AND event_id=(e->>'canonical_event_uuid')::uuid AND channel=e->>'channel' AND
 state='in_flight' AND version=(e->>'expected_journal_version')::int AND attempt=(p_wire->>'attempt')::int AND claim_token=(e->>'claim_token')::uuid
 AND publication_key=e->>'publication_key' AND manifest_sha256=e->>'manifest_sha256' AND approval_id=e->>'approval_id' AND target=e->>'target'
 AND caption_sha256=e->>'caption_sha256' AND asset_sha256=e->>'asset_sha256' AND event_revision=e->>'event_revision' AND media_revision=e->>'media_revision'
 AND lease_until>clock_timestamp() AND NOT(receipt?'transport_reservation') FOR SHARE;
 IF NOT FOUND OR NOT coalesce(pkg->>'status'='approved' AND pkg->>'manifest_json'=p_wire->>'canonical_manifest_json'
 AND pkg->'version'=e->'approval_revision' AND pkg->>'manifest_sha256'=j.manifest_sha256,false) THEN RETURN jsonb_build_object('status','HOLD_CAS');END IF;
 SELECT count(*),max(decrypted_secret) INTO n,secret FROM vault.decrypted_secrets WHERE name='cpbot_live_hmac';
 IF n<>1 OR NOT coalesce(secret ~ '^[a-f0-9]{64}$',false) THEN RETURN jsonb_build_object('status','HOLD_CONFIG');END IF;
 body:=cpbot_live.canonical(jsonb_build_object('action','cpbot_live_channel_dispatch','wire_request',p_wire,'request_sha256',p_digest));
 ts:=floor(extract(epoch from clock_timestamp())*1000)::bigint::text;
 RETURN jsonb_build_object('status','SIGNED','raw',body,'timestamp',ts,'signature',encode(extensions.hmac(convert_to('cpbot-c065-live-v1'||chr(10)||ts||chr(10)||cpbot_live.hash_text(body),'UTF8'),convert_to(secret,'UTF8'),'sha256'),'hex'));
EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RETURN jsonb_build_object('status','HOLD_INVALID');
END $$;

-- Queue completion derived only from all selected actual journal receipts, never a mock or HTTP success.
CREATE FUNCTION cpbot_live.finalize_queue(p_queue text,p_version integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q public.city_posters_queue%ROWTYPE; c jsonb; a jsonb; ev uuid; n int; nr text;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=p_queue AND state_version=p_version FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
 c:=q.snapshot->'items'->0;a:=c->'channel_approval_v2';ev:=(c->>'event_id')::uuid;
 SELECT count(*) INTO n FROM public.city_posters_channel_journal WHERE queue_key=p_queue AND event_id=ev AND manifest_sha256=a->>'manifest_sha256' AND approval_id=a->>'approval_id'
 AND a->'selected_channels'?channel AND state='published_verified' AND receipt->'actual_publication'='true'::jsonb AND receipt->'independent_readback'='true'::jsonb;
 IF NOT coalesce(c->>'state'='publishing' AND n=jsonb_array_length(a->'selected_channels') AND n>0,false) THEN RETURN jsonb_build_object('status','HOLD_PENDING');END IF;
 nr:='q'||(p_version+1)::text||'done';
 UPDATE public.city_posters_queue SET state_version=p_version+1,snapshot_revision=nr,claim_id=nr,
 snapshot=jsonb_set(jsonb_set(snapshot,'{snapshot_revision}',to_jsonb(nr)),'{items,0,state}','"published_verified"'),receipt=receipt||jsonb_build_object('publication_complete',true,'verified_channels',n),updated_at=clock_timestamp() WHERE queue_key=p_queue;
 RETURN jsonb_build_object('status','COMPLETE','verified_channels',n,'state_version',p_version+1);
END $$;
REVOKE ALL ON FUNCTION cpbot_live.prepare_ready(jsonb,text,text,jsonb,text,text),cpbot_live.sign_channel(jsonb,text),cpbot_live.finalize_queue(text,integer) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;
GRANT EXECUTE ON FUNCTION cpbot_live.prepare_ready(jsonb,text,text,jsonb,text,text),cpbot_live.sign_channel(jsonb,text),cpbot_live.finalize_queue(text,integer) TO cpbot_live_writer;

-- Central GoIT Marketing router remains the sole Telegram update ingress.
-- Resolve exact current token under writer scope, without broad queue access.
CREATE FUNCTION cpbot_live.resolve_callback(p_update jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; cb jsonb:=p_update->'callback_query'; msg jsonb:=cb->'message'; tok text; q public.city_posters_queue%ROWTYPE; cnt int;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND OR NOT coalesce(cb->>'data' ~ '^cp3:(a|n|t[1-5]):[a-f0-9]{32}$' AND cb->'from'->'id'=to_jsonb(cfg.owner_id)
 AND cb->'from'->'is_bot'='false'::jsonb AND msg->'chat'->'id'=to_jsonb(cfg.owner_id) AND msg->'chat'->>'type'='private'
 AND msg->'from'->'id'=to_jsonb(cfg.bot_id) AND msg->'from'->'is_bot'='true'::jsonb,false) THEN RETURN jsonb_build_object('status','HOLD_ROUTE');END IF;
 tok:=split_part(cb->>'data',':',3);
 SELECT count(*) INTO cnt FROM public.city_posters_queue x WHERE x.queue_key LIKE 'cpbot-live:%' AND x.snapshot->'items'->0->'approval_package_v2'->>'token'=tok
 AND x.snapshot->'items'->0->'approval_package_v2'->>'status'='pending' AND x.outbox->'message_id'=msg->'message_id';
 IF cnt<>1 THEN RETURN jsonb_build_object('status','HOLD_LOOKUP');END IF;
 SELECT * INTO q FROM public.city_posters_queue x WHERE x.queue_key LIKE 'cpbot-live:%' AND x.snapshot->'items'->0->'approval_package_v2'->>'token'=tok
 AND x.snapshot->'items'->0->'approval_package_v2'->>'status'='pending' AND x.outbox->'message_id'=msg->'message_id';
 RETURN jsonb_build_object('status','FOUND','queue_key',q.queue_key,'state_version',q.state_version);
END $$;
-- Narrow periodic receipt reconciliation, not a publication trigger.
CREATE FUNCTION cpbot_live.pending_meta() RETURNS TABLE(queue_key text,state_version integer)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT q.queue_key,q.state_version FROM public.city_posters_queue q
 WHERE session_user='cpbot_live_writer' AND EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled)
 AND q.snapshot->'items'->0->>'state'='publishing' AND (EXISTS(
 SELECT 1 FROM public.city_posters_channel_journal j WHERE j.queue_key=q.queue_key AND j.channel IN ('fb_feed','fb_story','ig_feed','ig_story') AND j.state IN ('in_flight','unknown'))
 OR (EXISTS(SELECT 1 FROM public.city_posters_channel_journal j WHERE j.queue_key=q.queue_key)
 AND NOT EXISTS(SELECT 1 FROM public.city_posters_channel_journal j WHERE j.queue_key=q.queue_key AND j.state<>'published_verified')))
 ORDER BY q.updated_at,q.queue_key LIMIT 20
$$;
REVOKE ALL ON FUNCTION cpbot_live.resolve_callback(jsonb),cpbot_live.pending_meta() FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;
GRANT EXECUTE ON FUNCTION cpbot_live.resolve_callback(jsonb),cpbot_live.pending_meta() TO cpbot_live_writer;

COMMIT;
