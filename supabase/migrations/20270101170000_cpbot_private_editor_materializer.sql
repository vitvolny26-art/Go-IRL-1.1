-- CPBot000 C093: private reserve/editor and protected POST receipt.
-- No role login, configuration, secrets, public write, provider, or deployment is enabled.
BEGIN;
CREATE FUNCTION cpbot_live.reserve_private(q jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $reserve$
DECLARE c jsonb:=q->'candidate'; s jsonb:=q->'selected'; e jsonb:=q->'source_evidence'; d jsonb; r jsonb; ev public.city_posters_events%ROWTYPE; oc public.city_posters_occurrences%ROWTYPE; rec public.city_posters_source_records%ROWTYPE; h text; eh text; marker jsonb; uid uuid; reused boolean:=false; cfg cpbot_live.route_config%ROWTYPE;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND OR cfg.city_id IS DISTINCT FROM s->>'city_id' OR cfg.city_id<>'olomouc' THEN RETURN jsonb_build_object('status','HOLD_CONFIG');END IF;
 IF NOT coalesce(q->>'status'='EDITOR_RESERVE_PRIVATE_REQUEST' AND q->>'function'='cpbot_live.reserve_private'
 AND q->'publication_authorized'='false'::jsonb AND q->'generation_authorized'='false'::jsonb
 AND jsonb_typeof(c)='object' AND length(c::text)<16000 AND length(e::text)<16000
 AND length(c->>'candidate_key') BETWEEN 1 AND 200 AND c->>'candidate_key'=s->>'candidate_key' AND c->>'proposal_key'=s->>'proposal_key'
 AND length(c->>'source_id') BETWEEN 1 AND 160 AND c->>'content_hash'=s->>'content_hash' AND s->>'content_fingerprint'~'^[a-f0-9]{64}$'
 AND s->>'selection_token'~'^[a-f0-9]{32}$' AND c->>'vertical' IN ('city_events','sport') AND c->>'image_url'=''
 AND e->>'status'='VERIFIED_ORGANIZER_FACTS' AND e->>'candidate_key'=c->>'candidate_key' AND e->>'content_fingerprint'=s->>'content_fingerprint'
 AND c->>'title'=s->>'title' AND e->>'title'=c->>'title' AND e->>'description_cs'=c->>'description'
 AND e->>'organizer_page'=c->>'official_url' AND e->>'organizer_page'~'^https://[^[:space:]]+$'
 AND e->>'original_url'~'^https://[^[:space:]]+$' AND e->>'rights_status'='UNVERIFIED'
 AND (c->>'starts_at')::timestamptz=(s->>'starts_at')::timestamptz AND e->>'starts_at'=c->>'starts_at'
 AND (e->>'ends_at')::timestamptz=(c->>'ends_at')::timestamptz
 AND (c->>'starts_at')::timestamptz<(c->>'ends_at')::timestamptz AND (c->>'ends_at')::timestamptz>clock_timestamp(),false)
 THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_SCOPE');END IF;
 h:=cpbot_live.hash_text(cpbot_live.canonical(c));eh:=cpbot_live.hash_text(cpbot_live.canonical(e));
 -- Same identity lock as the existing AFISHI022 materializer. No parallel creator.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('afishi022|'||(c->>'source_id')||'|'||(c->>'candidate_key'),0));
 SELECT sr.* INTO rec FROM public.city_posters_source_records sr JOIN public.city_posters_sources so ON so.id=sr.source_id
 WHERE so.source_key=c->>'source_id' AND sr.entity_type='event' AND sr.external_id=c->>'candidate_key' FOR UPDATE OF sr;
 IF FOUND THEN
  IF rec.match_status<>'matched' OR rec.event_id IS NULL THEN RETURN jsonb_build_object('status','HOLD_EXISTING_IDENTITY');END IF;
  SELECT * INTO ev FROM public.city_posters_events WHERE id=rec.event_id FOR UPDATE;
  IF NOT FOUND OR ev.status<>'needs_review' OR ev.city_id<>cfg.city_id OR ev.published_at IS NOT NULL OR ev.hero_media_url IS NOT NULL OR ev.metadata?'cpbot_transport_v1'
   OR ev.metadata->'cpbot_approval_pending_v1' IS DISTINCT FROM 'true'::jsonb OR ev.metadata->'telegram_auto_publish' IS DISTINCT FROM 'false'::jsonb
   OR ev.metadata->'cpbot_private_reservation_v1'->>'candidate_sha256' IS DISTINCT FROM h OR ev.metadata->'cpbot_private_reservation_v1'->>'evidence_sha256' IS DISTINCT FROM eh
   OR ev.metadata->'cpbot_private_reservation_v1'->>'content_fingerprint' IS DISTINCT FROM s->>'content_fingerprint'
   OR EXISTS(SELECT 1 FROM public.city_posters_queue WHERE queue_key='cpbot-live:'||ev.id::text)
   OR EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=ev.id)
   THEN RETURN jsonb_build_object('status','HOLD_EXISTING_OR_CHANGED');END IF;
  uid:=ev.id;reused:=true;
 ELSE
  IF s->>'canonical_event_id' IS NOT NULL THEN RETURN jsonb_build_object('status','HOLD_CANONICAL_MISMATCH');END IF;
  d:=public.city_posters_materialize_candidate(c,cfg.city_id,'cs','Europe/Prague',true);
  IF NOT coalesce(d->'ok'='true'::jsonb AND d->'dry_run'='true'::jsonb AND d->>'candidate_key'=c->>'candidate_key' AND d->>'city_id'=cfg.city_id AND d->>'family'=c->>'vertical'
   AND (d->>'starts_at')::timestamptz=(c->>'starts_at')::timestamptz AND (d->>'ends_at')::timestamptz=(c->>'ends_at')::timestamptz,false)
  THEN RETURN jsonb_build_object('status','HOLD_MATERIALIZER_DRY_RUN');END IF;
  r:=public.city_posters_materialize_candidate(c,cfg.city_id,'cs','Europe/Prague',false);
  IF NOT coalesce(r->'ok'='true'::jsonb AND r->'dry_run'='false'::jsonb AND r->>'status'='ready' AND r->'event_reused'='false'::jsonb AND r->'telegram_auto_publish'='false'::jsonb,false)
   THEN RAISE EXCEPTION 'PRIVATE_MATERIALIZER_WRITE_MISMATCH';END IF;
  uid:=(r->>'event_id')::uuid;
  marker:=jsonb_build_object('candidate_sha256',h,'evidence_sha256',eh,'content_fingerprint',s->>'content_fingerprint','source_key',c->>'source_id','candidate_key',c->>'candidate_key','rights_status','UNVERIFIED','source_page',e->>'organizer_page','source_url',e->>'original_url','starts_at',c->>'starts_at','ends_at',c->>'ends_at','event_revision','afishi-'||substr(h,1,20)||'-'||substr(eh,1,12));
  UPDATE public.city_posters_events SET status='needs_review',metadata=metadata||jsonb_build_object('cpbot_private_reservation_v1',marker,'cpbot_approval_pending_v1',true,'telegram_auto_publish',false),updated_at=clock_timestamp()
  WHERE id=uid AND status='ready' AND published_at IS NULL AND hero_media_url IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'PRIVATE_RESERVATION_HOLD';END IF;
 END IF;
 IF s->>'canonical_event_id' IS NOT NULL AND s->>'canonical_event_id'<>uid::text THEN RETURN jsonb_build_object('status','HOLD_CANONICAL_MISMATCH');END IF;
 SELECT * INTO ev FROM public.city_posters_events WHERE id=uid FOR SHARE;
 SELECT occurrence.* INTO oc FROM public.city_posters_occurrences occurrence
 JOIN public.city_posters_source_records sr ON sr.occurrence_id=occurrence.id JOIN public.city_posters_sources so ON so.id=sr.source_id
 WHERE occurrence.event_id=uid AND so.source_key=c->>'source_id' AND sr.entity_type='occurrence' AND sr.external_id=(c->>'candidate_key')||':occurrence' AND sr.match_status='matched';
 IF NOT FOUND OR ev.status<>'needs_review' OR ev.published_at IS NOT NULL OR ev.hero_media_url IS NOT NULL OR ev.metadata->'cpbot_approval_pending_v1' IS DISTINCT FROM 'true'::jsonb
  OR oc.status<>'scheduled' OR oc.starts_at IS DISTINCT FROM (c->>'starts_at')::timestamptz OR oc.ends_at IS DISTINCT FROM (c->>'ends_at')::timestamptz OR oc.occurrence_url IS DISTINCT FROM c->>'official_url'
  OR NOT EXISTS(SELECT 1 FROM public.city_posters_event_translations WHERE event_id=uid AND language='cs' AND title=c->>'title' AND description=c->>'description' AND verified)
  THEN RAISE EXCEPTION 'PRIVATE_RESERVATION_READBACK';END IF;
 RETURN jsonb_build_object('status','PRIVATE_RESERVED','event_id',uid,'occurrence_id',oc.id,'canonical_slug',ev.canonical_slug,'candidate_sha256',h,'evidence_sha256',eh,'content_fingerprint',s->>'content_fingerprint','event_status',ev.status,'event_reused',reused,'rights_status','UNVERIFIED','has_public_media',false,'telegram_auto_publish',false,'actual_publication',false,'publication_authorized',false,'delivery_authorized',false);
EXCEPTION WHEN data_exception OR invalid_parameter_value THEN RETURN jsonb_build_object('status','HOLD_INVALID');END
$reserve$;
REVOKE ALL ON FUNCTION cpbot_live.reserve_private(jsonb) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;
REVOKE ALL ON FUNCTION cpbot_live.reserve_private(jsonb) FROM cpbot_live_writer;


CREATE FUNCTION cpbot_live.editor_apply(p_event uuid,p_version integer,p_action text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; q public.city_posters_queue%ROWTYPE; k text:='cpbot-live:'||p_event::text; e jsonb; m jsonb; prev jsonb; u jsonb; msg jsonb; cb jsonb; token text; cv int; sr text; snap jsonb; action_key text; note text; kind text; oldm jsonb; sel jsonb; ch text; ret jsonb; reserved jsonb;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE'); END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_CONFIG'); END IF;
 SELECT metadata->'cpbot_private_reservation_v1' INTO reserved FROM public.city_posters_events
 WHERE id=p_event AND city_id=cfg.city_id AND status='needs_review' AND published_at IS NULL AND hero_media_url IS NULL
 AND metadata->'cpbot_approval_pending_v1'='true'::jsonb AND metadata->'telegram_auto_publish'='false'::jsonb
 AND NOT(metadata?'cpbot_transport_v1') FOR SHARE;
 IF NOT FOUND OR reserved IS NULL THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_RESERVATION');END IF;
 SELECT * INTO q FROM public.city_posters_queue WHERE queue_key=k FOR UPDATE;
 IF FOUND THEN
   IF p_version<>q.state_version THEN RETURN jsonb_build_object('status','HOLD_VERSION');END IF;
   e:=q.snapshot->'editor_v1';
   IF e IS NULL OR q.snapshot->'items'->0 ? 'approval_package_v2' OR q.outbox->>'action'<>'private_editor' THEN RETURN jsonb_build_object('status','HOLD_OTHER_AUTHORITY');END IF;
   IF (e->>'expires_ms')::bigint<=extract(epoch from clock_timestamp())*1000 THEN RETURN jsonb_build_object('status','HOLD_EXPIRED'); END IF;
 ELSE
   IF p_action<>'stage' OR p_version<>0 THEN RETURN jsonb_build_object('status','HOLD_MISSING');END IF;
 END IF;
 IF p_action IN ('stage','replace') THEN
   IF p_action='stage' AND e IS NOT NULL OR p_action='replace' AND e->>'status' IS DISTINCT FROM 'revision_requested' THEN RETURN jsonb_build_object('status','HOLD_STAGE'); END IF;
   m:=p->'manifest';
   IF NOT coalesce(m->>'source_page'=reserved->>'source_page' AND m->>'source_url'=reserved->>'source_url'
      AND (m->>'starts_at')::timestamptz=(reserved->>'starts_at')::timestamptz
      AND (m->>'ends_at')::timestamptz=(reserved->>'ends_at')::timestamptz
      AND (p_action='replace' OR m->>'event_revision'=reserved->>'event_revision'),false)
   THEN RETURN jsonb_build_object('status','HOLD_RESERVATION_MISMATCH');END IF;
   IF NOT coalesce(m->>'schema_version'='CPBOT_PRIVATE_REFERENCE_PREVIEW_V2' AND m->>'canonical_event_uuid'=p_event::text AND m->>'rights_status'='UNVERIFIED'
   AND m->'testOnly'='true'::jsonb AND m->'publicationAllowed'='false'::jsonb AND m->'actual_publication'='false'::jsonb
   AND m->'publication_authorized'='false'::jsonb AND m->>'media_standard'='AFISHI_3SRC_4OUT_V1' AND m->>'event_revision'~'^[[:alnum:]_.:-]{1,100}$'
   AND m->>'source_sha256'~'^[a-f0-9]{64}$' AND m->>'registry_sha256'~'^[a-f0-9]{64}$' AND m->>'media_revision'~'^afishi-v2-[a-f0-9]{32}$'
   AND m->>'source_page'~'^https://' AND m->>'source_url'~'^https://' AND m->>'timezone'='Europe/Prague'
   AND (m->>'starts_at')::timestamptz < (m->>'ends_at')::timestamptz
   AND p->>'manifest_sha256'=cpbot_live.hash_text(cpbot_live.canonical(m)) AND length(m::text)<120000
   AND (p->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000 AND (p->>'expires_ms')::bigint<=extract(epoch from clock_timestamp()+interval '24h')*1000
   AND (p->>'expires_ms')::bigint<=extract(epoch from (m->>'ends_at')::timestamptz)*1000
   AND jsonb_array_length(m->'six_localizations')=6 AND jsonb_array_length(m->'channels')=6,false) THEN RETURN jsonb_build_object('status','HOLD_MANIFEST'); END IF;
   IF EXISTS(SELECT 1 FROM unnest(ARRAY['cs','en','pl','ru','sk','uk']) l WHERE (SELECT count(*) FROM jsonb_array_elements(m->'six_localizations') x WHERE x->>'lang'=l AND length(trim(x->>'title')) BETWEEN 1 AND 500 AND length(trim(x->>'description')) BETWEEN 1 AND 10000)<>1)
   OR EXISTS(SELECT 1 FROM (VALUES ('site',1200,900),('telegram',1080,1080),('fb_feed',1080,1350),('ig_feed',1080,1350),('fb_story',1080,1920),('ig_story',1080,1920)) z(ch,w,h)
    WHERE (SELECT count(*) FROM jsonb_array_elements(m->'channels') x WHERE x->>'channel'=z.ch AND x->>'width'=z.w::text AND x->>'height'=z.h::text AND x->>'sha256'~'^[a-f0-9]{64}$' AND x->>'source_sha256'=m->>'source_sha256' AND x->>'private_drive_file_id'~'^[A-Za-z0-9_-]{10,150}$' AND x->>'caption_sha256'=cpbot_live.hash_text(x->>'caption'))<>1) THEN RETURN jsonb_build_object('status','HOLD_CHANNELS');END IF;
   IF p_action='replace' THEN
     oldm:=e->'manifest';
     IF m->>'event_revision'=oldm->>'event_revision' OR EXISTS(SELECT 1 FROM unnest(ARRAY['canonical_event_uuid','source_sha256','source_page','source_url','starts_at','ends_at','timezone']) x WHERE m->x IS DISTINCT FROM oldm->x) THEN RETURN jsonb_build_object('status','HOLD_FACTS'); END IF;
     IF e->>'correction_kind'='visual' AND (m->>'media_revision'=oldm->>'media_revision' OR m->'six_localizations' IS DISTINCT FROM oldm->'six_localizations' OR EXISTS(SELECT 1 FROM jsonb_array_elements(m->'channels') a JOIN jsonb_array_elements(oldm->'channels') b ON a->>'channel'=b->>'channel' WHERE a->>'caption_sha256' IS DISTINCT FROM b->>'caption_sha256')) THEN RETURN jsonb_build_object('status','HOLD_VISUAL_CHANGED_FACTS');END IF;
     IF e->>'correction_kind'='text' AND (m->>'media_revision' IS DISTINCT FROM oldm->>'media_revision' OR EXISTS(SELECT 1 FROM jsonb_array_elements(m->'channels') a JOIN jsonb_array_elements(oldm->'channels') b ON a->>'channel'=b->>'channel' WHERE (a-'caption'-'caption_sha256') IS DISTINCT FROM (b-'caption'-'caption_sha256'))) THEN RETURN jsonb_build_object('status','HOLD_TEXT_CHANGED_MEDIA');END IF;
     IF e->>'correction_kind'='facts_review' THEN RETURN jsonb_build_object('status','HOLD_FACTS_SOURCE_REVIEW'); END IF;
   END IF;
   token:=replace(gen_random_uuid()::text,'-','');
   sel:=coalesce(e->'selected_channels','["site","telegram","fb_feed","fb_story","ig_feed","ig_story"]'::jsonb);
   prev:=coalesce(e->'history','[]')||CASE WHEN e IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(jsonb_build_object('revision',e->'manifest'->>'event_revision','sha',e->>'manifest_sha256','status',e->>'status','note',e->>'note')) END;
   e:=jsonb_build_object('status','awaiting_delivery','manifest',m,'manifest_sha256',p->>'manifest_sha256','selected_channels',sel,'token',token,'owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'message_id',0,'expires_ms',p->'expires_ms','history',prev,'publication_authorized',false);
 ELSIF p_action='bind' THEN
   IF NOT coalesce(e->>'status'='awaiting_delivery' AND p->>'manifest_sha256'=e->>'manifest_sha256' AND p->>'token'=e->>'token' AND p->'chat_id'=to_jsonb(cfg.owner_id) AND p->>'chat_type'='private' AND p->'bot_id'=to_jsonb(cfg.bot_id) AND p->>'message_id'~'^[1-9][0-9]{0,18}$' AND p->'actual_sent'='true'::jsonb AND e->'delivery_claim'->>'status'='claimed' AND p->>'claim_token'=e->'delivery_claim'->>'claim_token' AND p->>'plan_sha256'=e->'delivery_claim'->>'plan_sha256' AND p->>'receipt_sha256'~'^[a-f0-9]{64}$',false) THEN RETURN jsonb_build_object('status','HOLD_DELIVERY');END IF;
   e:=e||jsonb_build_object('status','pending','message_id',p->'message_id','delivery_claim',(e->'delivery_claim')||jsonb_build_object('status','bound','receipt_sha256',p->>'receipt_sha256','control_message_id',p->'message_id'));
 ELSIF p_action='callback' THEN
   cb:=p->'callback_query';msg:=cb->'message';action_key:='cb:'||(cb->>'id');
   IF NOT coalesce(e->>'status'='pending' AND cb->>'id'~'^[0-9]{6,40}$' AND NOT(q.used_keys?action_key) AND cb->'from'->'id'=to_jsonb(cfg.owner_id) AND cb->'from'->'is_bot'='false'::jsonb AND msg->'chat'->'id'=to_jsonb(cfg.owner_id) AND msg->'chat'->>'type'='private' AND msg->'from'->'id'=to_jsonb(cfg.bot_id) AND msg->'from'->'is_bot'='true'::jsonb AND msg->'message_id'=e->'message_id' AND cb->>'data'~'^cpe:(e|v|n|t[1-5]):[a-f0-9]{32}$' AND split_part(cb->>'data',':',3)=e->>'token',false) THEN RETURN jsonb_build_object('status','HOLD_CALLBACK');END IF;
   kind:=split_part(cb->>'data',':',2);
   IF kind='e' THEN e:=e||jsonb_build_object('status','awaiting_revision_reply','token',NULL,'edit_requested',true);
   ELSIF kind='v' THEN e:=e||jsonb_build_object('status','private_reviewed','token',NULL);
   ELSIF kind='n' THEN e:=e||jsonb_build_object('status','rejected','token',NULL);
   ELSE
    ch:=(ARRAY['site','telegram','fb_feed','fb_story','ig_feed','ig_story'])[substring(kind from 2)::int+1];sel:=e->'selected_channels';
    -- canonical array order and no implicit Meta approval
    SELECT jsonb_agg(x ORDER BY ord) INTO sel FROM unnest(ARRAY['site','telegram','fb_feed','fb_story','ig_feed','ig_story']) WITH ORDINALITY z(x,ord)
     WHERE CASE WHEN e->'selected_channels'?ch THEN e->'selected_channels'?x AND x<>ch ELSE e->'selected_channels'?x OR x=ch END;
    e:=(e-'delivery_claim')||jsonb_build_object('status','awaiting_delivery','selected_channels',sel,'token',replace(gen_random_uuid()::text,'-',''),'message_id',0);
   END IF;
 ELSIF p_action IN ('resolve_reply','reply') THEN
   u:=p->'update';msg:=u->'message';action_key:='msg:'||(msg->>'message_id');
   IF NOT coalesce(e->>'status'='awaiting_revision_reply' AND msg->'from'->'id'=to_jsonb(cfg.owner_id) AND msg->'from'->'is_bot'='false'::jsonb AND msg->'chat'->'id'=to_jsonb(cfg.owner_id) AND msg->'chat'->>'type'='private' AND msg->'reply_to_message'->'from'->'id'=to_jsonb(cfg.bot_id) AND msg->'reply_to_message'->'message_id'=e->'message_id' AND msg->>'message_id'~'^[1-9][0-9]{0,18}$' AND NOT(q.used_keys?action_key) AND (msg?'text' OR msg->'voice'?'file_id'),false) THEN RETURN jsonb_build_object('status','HOLD_REPLY');END IF;
   IF p_action='resolve_reply' THEN RETURN jsonb_build_object('status','REPLY_RESOLVED','state_version',q.state_version,'event_id',p_event,'message_id',msg->'message_id','source',CASE WHEN msg?'voice' THEN 'voice' ELSE 'text' END); END IF;
   note:=trim(p->>'note');
   kind:=CASE WHEN note ~* '(дат[ауые]|цен(а|у|ы|е|ой|ник)([^а-яё]|$)|стоимост|адрес|время|скидк|расписан|перенос|отмен|price|date|čas|cena|datum)' THEN 'facts_review'
              WHEN note ~* '(хор|забор|центр|композиц|кадр|фон|цвет|свет|постер|картин|изображ|размер|полос|визуал|облож|crop|poster|image|background)' THEN 'visual' ELSE 'text' END;
   IF p->>'kind' IS DISTINCT FROM kind THEN RETURN jsonb_build_object('status','HOLD_NOTE_KIND');END IF;
   IF NOT coalesce(length(note) BETWEEN 1 AND 600 AND (kind IN ('visual','text','facts_review')) AND (CASE WHEN msg?'voice' THEN p->>'transcript_source'='verified_voice' AND p->>'transcript_message_id'=msg->>'message_id' ELSE note=trim(msg->>'text') END),false) THEN RETURN jsonb_build_object('status','HOLD_NOTE');END IF;
   e:=e||jsonb_build_object('status','revision_requested','note',note,'correction_kind',kind,'reply_message_id',msg->'message_id','source',CASE WHEN msg?'voice' THEN 'voice' ELSE 'text' END);
 ELSE RETURN jsonb_build_object('status','HOLD_ACTION');END IF;
 cv:=coalesce(q.state_version,0)+1;sr:='ed'||cv::text;snap:=jsonb_build_object('queue_id',k,'snapshot_revision',sr,'owner_chat_id',cfg.owner_id,'editor_v1',e,'items',jsonb_build_array(jsonb_build_object('id',p_event::text,'event_id',p_event::text,'state','editing','revision',e->'manifest'->>'event_revision','production_ready',false,'preflight_ok',false)));
 IF q.queue_key IS NULL THEN
  INSERT INTO public.city_posters_queue(queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id,receipt) VALUES(k,cv,sr,snap,jsonb_build_object('action','private_editor','status',e->>'status'),'[]',sr,'{}');
 ELSE
  UPDATE public.city_posters_queue SET state_version=cv,snapshot_revision=sr,snapshot=snap,outbox=jsonb_build_object('action','private_editor','status',e->>'status'),used_keys=CASE WHEN action_key IS NULL THEN used_keys ELSE used_keys||jsonb_build_array(action_key) END,claim_id=sr,updated_at=clock_timestamp() WHERE queue_key=k AND state_version=p_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'EDITOR_CAS_LOST';END IF;
 END IF;
 RETURN jsonb_build_object('status',upper(e->>'status'),'queue_key',k,'state_version',cv,'editor',e,'publication_authorized',false);
EXCEPTION WHEN data_exception OR invalid_parameter_value THEN RETURN jsonb_build_object('status','HOLD_INVALID'); END $$;
REVOKE ALL ON FUNCTION cpbot_live.editor_apply(uuid,integer,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;
REVOKE ALL ON FUNCTION cpbot_live.editor_apply(uuid,integer,text,jsonb) FROM cpbot_live_writer;
-- Resolve only exact current private editor token/message, no broad queue access.
CREATE FUNCTION cpbot_live.editor_resolve(u jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; cb jsonb:=u->'callback_query'; msg jsonb; e jsonb; q public.city_posters_queue%ROWTYPE; n integer;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE'); END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_CONFIG');END IF;
 IF cb IS NOT NULL THEN
  msg:=cb->'message';
  IF NOT coalesce(cb->>'data'~'^cpe:(e|v|n|t[1-5]):[a-f0-9]{32}$' AND cb->>'id'~'^[0-9]{6,40}$' AND cb->'from'->'id'=to_jsonb(cfg.owner_id) AND cb->'from'->'is_bot'='false'::jsonb AND msg->'chat'->'id'=to_jsonb(cfg.owner_id) AND msg->'chat'->>'type'='private' AND msg->'from'->'id'=to_jsonb(cfg.bot_id) AND msg->'from'->'is_bot'='true'::jsonb,false) THEN RETURN jsonb_build_object('status','HOLD_ROUTE');END IF;
  SELECT count(*) INTO n FROM public.city_posters_queue x WHERE x.queue_key LIKE 'cpbot-live:%' AND x.outbox->>'action'='private_editor' AND x.snapshot->'editor_v1'->>'status'='pending' AND x.snapshot->'editor_v1'->>'token'=split_part(cb->>'data',':',3) AND x.snapshot->'editor_v1'->'message_id'=msg->'message_id';
  IF n<>1 THEN RETURN jsonb_build_object('status','HOLD_LOOKUP');END IF;
  SELECT * INTO q FROM public.city_posters_queue x WHERE x.queue_key LIKE 'cpbot-live:%' AND x.outbox->>'action'='private_editor' AND x.snapshot->'editor_v1'->>'status'='pending' AND x.snapshot->'editor_v1'->>'token'=split_part(cb->>'data',':',3) AND x.snapshot->'editor_v1'->'message_id'=msg->'message_id';
 ELSE
  msg:=u->'message';
  IF NOT coalesce(msg->'from'->'id'=to_jsonb(cfg.owner_id) AND msg->'from'->'is_bot'='false'::jsonb AND msg->'chat'->'id'=to_jsonb(cfg.owner_id) AND msg->'chat'->>'type'='private' AND msg->'reply_to_message'->'from'->'id'=to_jsonb(cfg.bot_id) AND (msg?'text' OR msg->'voice'?'file_id'),false) THEN RETURN jsonb_build_object('status','HOLD_ROUTE');END IF;
  SELECT count(*) INTO n FROM public.city_posters_queue x WHERE x.queue_key LIKE 'cpbot-live:%' AND x.outbox->>'action'='private_editor' AND x.snapshot->'editor_v1'->>'status'='awaiting_revision_reply' AND x.snapshot->'editor_v1'->'message_id'=msg->'reply_to_message'->'message_id';
  IF n<>1 THEN RETURN jsonb_build_object('status','HOLD_LOOKUP');END IF;
  SELECT * INTO q FROM public.city_posters_queue x WHERE x.queue_key LIKE 'cpbot-live:%' AND x.outbox->>'action'='private_editor' AND x.snapshot->'editor_v1'->>'status'='awaiting_revision_reply' AND x.snapshot->'editor_v1'->'message_id'=msg->'reply_to_message'->'message_id';
 END IF;
 e:=q.snapshot->'editor_v1';IF (e->>'expires_ms')::bigint<=extract(epoch from clock_timestamp())*1000 THEN RETURN jsonb_build_object('status','HOLD_EXPIRED');END IF;
 RETURN jsonb_build_object('status','FOUND','event_id',e->'manifest'->>'canonical_event_uuid','state_version',q.state_version,'action',CASE WHEN cb IS NULL THEN 'resolve_reply' ELSE 'callback' END);
END $$;
REVOKE ALL ON FUNCTION cpbot_live.editor_resolve(jsonb) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge;
REVOKE ALL ON FUNCTION cpbot_live.editor_resolve(jsonb) FROM cpbot_live_writer;


CREATE OR REPLACE FUNCTION cpbot_live.stage(p_event uuid,p_raw text,p_expires_ms bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; seal jsonb; m jsonb; q text:='cpbot-live:'||p_event::text; pkg jsonb; k text; a text; prev public.city_posters_queue%ROWTYPE; prevpkg jsonb; cv int:=1; pv int:=1; claim_rev text:='q1r1'; snapshot_new jsonb; outbox_new jsonb; history jsonb:='[]'; ed jsonb; em jsonb;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled;
 IF NOT FOUND OR p_expires_ms <= extract(epoch from clock_timestamp())*1000 OR p_expires_ms>extract(epoch from clock_timestamp()+interval '24h')*1000 THEN RETURN jsonb_build_object('status','HOLD_CONFIG');END IF;
 SELECT * INTO prev FROM public.city_posters_queue WHERE queue_key=q FOR UPDATE;
 IF NOT FOUND AND EXISTS(SELECT 1 FROM public.city_posters_events WHERE id=p_event AND metadata?'cpbot_private_reservation_v1') THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_REVIEW_REQUIRED');END IF;
 IF FOUND THEN
  prevpkg:=prev.snapshot->'items'->0->'approval_package_v2';
  ed:=prev.snapshot->'editor_v1';
  IF ed IS NOT NULL THEN
   IF ed->>'status' IS DISTINCT FROM 'private_reviewed' OR prev.outbox->>'action' IS DISTINCT FROM 'private_editor' OR prevpkg IS NOT NULL OR ed->'publication_authorized' IS DISTINCT FROM 'false'::jsonb OR (ed->>'expires_ms')::bigint<=extract(epoch from clock_timestamp())*1000 THEN RETURN jsonb_build_object('status','HOLD_EDITOR');END IF;
   cv:=prev.state_version+1;claim_rev:='q'||cv::text||'r1';
  ELSE
   IF prev.snapshot->'items'->0->>'state' IS DISTINCT FROM 'rejected' OR prevpkg->>'status' IS DISTINCT FROM 'rejected' THEN RETURN jsonb_build_object('status','HOLD_STAGE');END IF;
   cv:=prev.state_version+1;pv:=(prevpkg->>'version')::int+1;claim_rev:='q'||cv::text||'r1';
   history:=coalesce(prev.snapshot->'prior_approvals','[]'::jsonb)||jsonb_build_array(jsonb_build_object('approval_id',prevpkg->>'approval_id','manifest_sha256',prevpkg->>'manifest_sha256','version',prevpkg->'version','status','rejected'));
  END IF;
 END IF;
 seal:=cpbot_live.validate_manifest(p_event,p_raw);
 IF seal IS NULL OR EXISTS(SELECT 1 FROM public.city_posters_channel_journal WHERE event_id=p_event) OR EXISTS(SELECT 1 FROM public.city_posters_telegram_publications WHERE event_id=p_event) OR EXISTS(SELECT 1 FROM public.int009_meta_social_relay WHERE event_id=p_event AND status NOT IN ('cancelled','removed','expired_verified')) THEN RETURN jsonb_build_object('status','HOLD_STAGE');END IF;
 m:=p_raw::jsonb;
 IF ed IS NOT NULL THEN
  em:=ed->'manifest';
  IF EXISTS(SELECT 1 FROM unnest(ARRAY['canonical_event_uuid','event_revision','media_revision','source_sha256','starts_at','ends_at','timezone','six_localizations']) x WHERE m->x IS DISTINCT FROM em->x)
  OR m->'selected_channels' IS DISTINCT FROM ed->'selected_channels'
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(em->'channels') AS oldasset(value) WHERE (SELECT count(*) FROM jsonb_array_elements(m->'channels') AS newasset(value) WHERE newasset.value->>'channel'=oldasset.value->>'channel' AND newasset.value->>'asset_sha256'=oldasset.value->>'sha256' AND newasset.value->>'caption_sha256'=oldasset.value->>'caption_sha256')<>1)
  THEN RETURN jsonb_build_object('status','HOLD_EDITOR_MANIFEST');END IF;
 END IF;
 IF prevpkg IS NOT NULL AND prevpkg->'manifest'->>'event_revision'=m->>'event_revision' AND prevpkg->'manifest'->>'media_revision'=m->>'media_revision' THEN RETURN jsonb_build_object('status','HOLD_STALE_REVISION');END IF; IF p_expires_ms>extract(epoch from (m->>'ends_at')::timestamptz)*1000 THEN RETURN jsonb_build_object('status','HOLD_EXPIRY');END IF;
 k:=replace(gen_random_uuid()::text,'-','');a:=gen_random_uuid()::text;
 pkg:=jsonb_build_object('testOnly',false,'publicationAllowed',false,'manifest',m,'manifest_json',p_raw,'manifest_sha256',cpbot_live.hash_text(p_raw),'approval_id',a,'version',pv,'token',k,'status','awaiting_delivery','owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'approval_message_id',0,'expires_ms',p_expires_ms,'seal',seal);
 snapshot_new:=jsonb_build_object('queue_id',q,'snapshot_revision',claim_rev,'owner_chat_id',cfg.owner_id,'prior_approvals',history,'items',jsonb_build_array(jsonb_build_object('id',p_event::text,'event_id',p_event::text,'revision',m->>'event_revision','approved_revision',m->>'event_revision','state','ready','production_ready',true,'preflight_ok',true,'expires_ms',p_expires_ms,'approval_package_v2',pkg)));
 IF ed IS NOT NULL THEN snapshot_new:=snapshot_new||jsonb_build_object('private_editor_evidence',ed);END IF;
 outbox_new:=jsonb_build_object('status','in_flight','action','publication_permission','card_id',p_event::text,'revision',m->>'event_revision','owner_chat_id',cfg.owner_id);
 IF prev.queue_key IS NULL THEN
  INSERT INTO public.city_posters_queue(queue_key,state_version,snapshot_revision,snapshot,outbox,used_keys,claim_id,receipt) VALUES(q,cv,claim_rev,snapshot_new,outbox_new,'[]',claim_rev,'{}');
 ELSE
  UPDATE public.city_posters_queue SET state_version=cv,snapshot_revision=claim_rev,snapshot=snapshot_new,outbox=outbox_new,claim_id=claim_rev,receipt='{}',updated_at=clock_timestamp() WHERE queue_key=q AND state_version=prev.state_version;
  IF NOT FOUND THEN RAISE EXCEPTION 'CPBot restage CAS lost';END IF;
 END IF;
 -- Prevent old sweep and legacy publish entry points from racing this pending package. NOT a publication.
 UPDATE public.city_posters_events SET metadata=metadata||jsonb_build_object('cpbot_approval_pending_v1',true,'telegram_auto_publish',false) WHERE id=p_event AND status='ready';
 RETURN jsonb_build_object('status','STAGED','queue_key',q,'state_version',cv,'package_version',pv,'revision',claim_rev,'approval_id',a,'token',k,'owner_id',cfg.owner_id,'bot_id',cfg.bot_id,'selected_channels',m->'selected_channels','manifest',m,'manifest_sha256',pkg->>'manifest_sha256');
END $$;


-- Private POST delivery is a single durable claim. Unknown send outcome stays claimed:
-- no repeated send, no timeout reset, no publication permission.
CREATE FUNCTION cpbot_live.claim_private_delivery(q jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; v public.city_posters_queue%ROWTYPE; e jsonb; p jsonb:=q->'plan'; m jsonb; k text; rev text; claim text; cv int;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled AND targets->'private_editor_v1'='true'::jsonb AND targets->'private_editor_delivery_v1'='true'::jsonb;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_DELIVERY_CONFIG');END IF;
 IF NOT coalesce(q->'publication_authorized'='false'::jsonb AND p->>'kind'='EDITOR_PRIVATE_POST_DELIVERY_V1' AND p->'publication_authorized'='false'::jsonb AND p->'delivery_authorized'='false'::jsonb
  AND q->>'plan_sha256'=cpbot_live.hash_text(cpbot_live.canonical(p)) AND length(p::text)<40000
  AND p->'chat_id'=to_jsonb(cfg.owner_id) AND p->'bot_id'=to_jsonb(cfg.bot_id) AND p->>'bot_username'='go_irl_master_bot' AND p->>'chat_type'='private'
  AND p->>'event_id'~'^[0-9a-f-]{36}$' AND p->>'state_version'~'^[1-9][0-9]{0,8}$'
  AND p->>'token'~'^[a-f0-9]{32}$' AND p->>'text' LIKE 'CPBot • Предпросмотр%' AND length(p->>'text') BETWEEN 1 AND 4000
  AND jsonb_typeof(p->'images')='array' AND jsonb_array_length(p->'images')=4 AND jsonb_typeof(p->'inline_keyboard')='array',false) THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_PLAN');END IF;
 k:='cpbot-live:'||(p->>'event_id');
 SELECT * INTO v FROM public.city_posters_queue WHERE queue_key=k FOR UPDATE;
 e:=v.snapshot->'editor_v1';m:=e->'manifest';
 IF NOT FOUND OR NOT coalesce(v.state_version=(p->>'state_version')::int AND v.outbox->>'action'='private_editor' AND e->>'status'='awaiting_delivery'
  AND e->>'manifest_sha256'=p->>'manifest_sha256' AND e->>'token'=p->>'token' AND m->>'event_revision'=p->>'preview_revision'
  AND (e->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000 AND NOT(e?'delivery_claim'),false) THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_DELIVERY_CAS');END IF;
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['site','telegram','fb_feed','fb_story']) z(role)
 WHERE (SELECT count(*) FROM jsonb_array_elements(p->'images') x JOIN jsonb_array_elements(m->'channels') y ON y->>'channel'=x->>'channel'
 WHERE x->>'channel'=z.role AND x->>'file_id'=y->>'private_drive_file_id' AND x->>'sha256'=y->>'sha256' AND x->'width'=y->'width' AND x->'height'=y->'height')<>1)
 OR (SELECT count(*) FROM jsonb_array_elements(p->'inline_keyboard') a CROSS JOIN LATERAL jsonb_array_elements(a) b)<>8
 OR EXISTS(SELECT 1 FROM unnest(ARRAY['t1','t2','t3','t4','t5','e','v','n']) z(op)
 WHERE (SELECT count(*) FROM jsonb_array_elements(p->'inline_keyboard') a CROSS JOIN LATERAL jsonb_array_elements(a) b WHERE b->>'callback_data'='cpe:'||z.op||':'||(e->>'token') AND length(b->>'text') BETWEEN 1 AND 100)<>1)
 THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_PLAN_ASSETS');END IF;
 claim:=replace(gen_random_uuid()::text,'-','');cv:=v.state_version+1;rev:='ed'||cv::text;
 e:=e||jsonb_build_object('delivery_claim',jsonb_build_object('status','claimed','claim_token',claim,'plan_sha256',q->>'plan_sha256','plan',p));
 UPDATE public.city_posters_queue SET state_version=cv,snapshot_revision=rev,claim_id=rev,
 snapshot=jsonb_set(jsonb_set(snapshot,'{snapshot_revision}',to_jsonb(rev)),'{editor_v1}',e),updated_at=clock_timestamp()
 WHERE queue_key=k AND state_version=v.state_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'PRIVATE_DELIVERY_CAS_LOST';END IF;
 RETURN jsonb_build_object('status','PRIVATE_DELIVERY_CLAIMED','event_id',p->>'event_id','state_version',cv,'claim_token',claim,'plan_sha256',q->>'plan_sha256','plan',p,'publication_authorized',false,'delivery_authorized',true);
EXCEPTION WHEN data_exception OR invalid_parameter_value THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_PLAN');END $$;

CREATE FUNCTION cpbot_live.bind_private_delivery(q jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; v public.city_posters_queue%ROWTYPE; e jsonb; cl jsonb; p jsonb; r jsonb:=q->'receipt'; ctl jsonb; k text;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled AND targets->'private_editor_v1'='true'::jsonb AND targets->'private_editor_delivery_v1'='true'::jsonb;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_DELIVERY_CONFIG');END IF;
 IF NOT coalesce(q->'publication_authorized'='false'::jsonb AND q->'testOnly'='false'::jsonb AND q->>'event_id'~'^[0-9a-f-]{36}$'
 AND q->>'state_version'~'^[1-9][0-9]{0,8}$' AND q->>'claim_token'~'^[a-f0-9]{32}$' AND length(r::text)<40000,false) THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_RECEIPT');END IF;
 k:='cpbot-live:'||(q->>'event_id');
 SELECT * INTO v FROM public.city_posters_queue WHERE queue_key=k FOR UPDATE;
 e:=v.snapshot->'editor_v1';cl:=e->'delivery_claim';p:=cl->'plan';ctl:=r->'control_message';
 IF NOT FOUND OR NOT coalesce(v.state_version=(q->>'state_version')::int AND e->>'status'='awaiting_delivery' AND cl->>'status'='claimed'
 AND cl->>'claim_token'=q->>'claim_token' AND cl->>'plan_sha256'=q->>'plan_sha256' AND r->>'plan_sha256'=cl->>'plan_sha256'
 AND (e->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000
 AND r->'actual_message_sent'='true'::jsonb AND r->'actual_publication'='false'::jsonb AND r->'private_media_byte_readback_verified'='true'::jsonb
 AND r->>'chat_type'='private' AND r->'chat_id'=to_jsonb(cfg.owner_id) AND r->'bot_id'=to_jsonb(cfg.bot_id) AND r->>'bot_username'=p->>'bot_username'
 AND r->>'manifest_sha256'=e->>'manifest_sha256' AND r->>'token'=e->>'token'
 AND ctl->'chat_id'=to_jsonb(cfg.owner_id) AND ctl->'bot_id'=to_jsonb(cfg.bot_id) AND ctl->>'message_id'~'^[1-9][0-9]{0,18}$'
 AND ctl->>'text'=p->>'text' AND ctl->'inline_keyboard'=p->'inline_keyboard'
 AND jsonb_typeof(r->'media_receipts')='array' AND jsonb_array_length(r->'media_receipts')=4,false) THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_RECEIPT_CAS');END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'images') a WHERE (SELECT count(*) FROM jsonb_array_elements(r->'media_receipts') b
 WHERE b->>'channel'=a->>'channel' AND b->>'sha256'=a->>'sha256' AND b->'chat_id'=to_jsonb(cfg.owner_id) AND b->'bot_id'=to_jsonb(cfg.bot_id)
 AND b->>'message_id'~'^[1-9][0-9]{0,18}$' AND b->>'message_id'<>ctl->>'message_id')<>1)
 OR (SELECT count(DISTINCT b->>'message_id') FROM jsonb_array_elements(r->'media_receipts') b)<>4 THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_RECEIPT_ASSETS');END IF;
 RETURN cpbot_live.editor_apply((q->>'event_id')::uuid,v.state_version,'bind',jsonb_build_object('manifest_sha256',e->>'manifest_sha256','token',e->>'token','chat_id',cfg.owner_id,'chat_type','private','bot_id',cfg.bot_id,'message_id',ctl->'message_id','actual_sent',true,'claim_token',cl->>'claim_token','plan_sha256',cl->>'plan_sha256','receipt_sha256',cpbot_live.hash_text(cpbot_live.canonical(r))));
EXCEPTION WHEN data_exception OR invalid_parameter_value THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_RECEIPT');END $$;

-- Existing public renderer/rights authority remains the only route to publication staging.
-- The hidden ready transition and stage are one transaction; failed full validator rolls back.
CREATE FUNCTION cpbot_live.prepare_reviewed_and_stage(p_event uuid,p_raw text,p_expires_ms bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE cfg cpbot_live.route_config%ROWTYPE; v public.city_posters_queue%ROWTYPE; ev public.city_posters_events%ROWTYPE; e jsonb; m jsonb; em jsonb; auth jsonb; rr jsonb; a jsonb; result jsonb;
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 SELECT * INTO cfg FROM cpbot_live.route_config WHERE singleton AND enabled AND targets->'private_editor_v1'='true'::jsonb;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','HOLD_CONFIG');END IF;
 SELECT * INTO v FROM public.city_posters_queue WHERE queue_key='cpbot-live:'||p_event::text FOR UPDATE;
 e:=v.snapshot->'editor_v1';em:=e->'manifest';
 IF NOT FOUND OR NOT coalesce(v.outbox->>'action'='private_editor' AND e->>'status'='private_reviewed' AND e->'publication_authorized'='false'::jsonb
  AND (e->>'expires_ms')::bigint>extract(epoch from clock_timestamp())*1000,false) THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_REVIEW');END IF;
 SELECT * INTO ev FROM public.city_posters_events WHERE id=p_event AND city_id=cfg.city_id AND status='needs_review' FOR UPDATE;
 IF NOT FOUND OR ev.published_at IS NOT NULL OR ev.hero_media_url IS NOT NULL OR NOT(ev.metadata?'cpbot_private_reservation_v1') OR ev.metadata?'cpbot_transport_v1'
  OR ev.metadata->'cpbot_approval_pending_v1' IS DISTINCT FROM 'true'::jsonb THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_RESERVATION');END IF;
 m:=p_raw::jsonb;rr:=m->'render_receipt';auth:=ev.metadata->'cpbot_reference_authority_v1';
 IF NOT coalesce(length(p_raw) BETWEEN 1 AND 100000 AND p_raw=cpbot_live.canonical(m) AND m->>'rights_status'='verified' AND auth->>'status'='verified'
 AND auth->>'scope'='adapt_and_publish' AND auth->>'approved_by'=cfg.owner_id::text AND auth->>'receipt_sha256'=cpbot_live.hash_text(cpbot_live.canonical(rr))
 AND auth->>'event_revision'=em->>'event_revision' AND auth->>'media_revision'=em->>'media_revision'
 AND auth->>'source_sha256'=em->>'source_sha256' AND auth->>'rights_evidence'=m->>'rights_evidence'
 AND m->'selected_channels'=e->'selected_channels' AND m->'six_localizations'=em->'six_localizations'
 AND m->>'canonical_event_uuid'=p_event::text AND m->>'event_revision'=em->>'event_revision' AND m->>'media_revision'=em->>'media_revision'
 AND m->>'source_sha256'=em->>'source_sha256' AND ((m->'selected_channels') <@ (auth->'rights_channels'))
 AND cpbot_live.asset_url(rr->'site_asset_binding'->>'cover_url') AND cpbot_live.asset_url(rr->'site_asset_binding'->>'portrait_url'),false) THEN RETURN jsonb_build_object('status','HOLD_PUBLIC_RIGHTS_OR_RECEIPT');END IF;
 FOR a IN SELECT x FROM jsonb_array_elements(em->'six_localizations') x LOOP
  INSERT INTO public.city_posters_event_translations(event_id,language,title,description,source_kind,verified)
  VALUES(p_event,a->>'lang',a->>'title',a->>'description','source',true)
  ON CONFLICT(event_id,language) DO UPDATE SET title=excluded.title,description=excluded.description,source_kind='source',verified=true;
 END LOOP;
 UPDATE public.city_posters_events SET status='ready',hero_media_url=rr->'site_asset_binding'->>'cover_url',metadata=metadata||jsonb_build_object('hero_portrait_url',rr->'site_asset_binding'->>'portrait_url','telegram_auto_publish',false),updated_at=clock_timestamp() WHERE id=p_event AND status='needs_review';
 IF NOT FOUND THEN RAISE EXCEPTION 'PRIVATE_READY_CAS_LOST';END IF;
 result:=cpbot_live.stage(p_event,p_raw,p_expires_ms);
 IF result->>'status' IS DISTINCT FROM 'STAGED' THEN RAISE EXCEPTION 'PRIVATE_STAGE_FULL_VALIDATOR_HOLD';END IF;
 RETURN result;
END $$;

-- Single least-privilege private editor SQL port. No caller-supplied receipt can
-- use the raw bind operation. Existing writer remains NOLOGIN until owner cutover.
CREATE FUNCTION cpbot_live.editor_port(q jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r jsonb; s text:=q->>'status'; a text:=q->>'action';
BEGIN
 IF session_user<>'cpbot_live_writer' THEN RETURN jsonb_build_object('status','HOLD_ROLE');END IF;
 IF NOT EXISTS(SELECT 1 FROM cpbot_live.route_config WHERE singleton AND enabled AND targets->'private_editor_v1'='true'::jsonb)
 OR NOT coalesce(length(q::text) BETWEEN 1 AND 160000 AND q->'publication_authorized'='false'::jsonb,false) THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_EDITOR_CONFIG');END IF;
 IF s='EDITOR_RESERVE_PRIVATE_REQUEST' AND q->>'function'='cpbot_live.reserve_private' THEN
  r:=cpbot_live.reserve_private(q);
  RETURN jsonb_build_object('status','EDITOR_PRIVATE_SQL_TRUSTED_RESULT','request',q,'response',r,'publication_authorized',false);
 ELSIF s='EDITOR_RESOLVE_REQUEST' AND q->>'function'='cpbot_live.editor_resolve' THEN r:=cpbot_live.editor_resolve(q->'update');
 ELSIF s IN ('EDITOR_STAGE_REQUEST','EDITOR_APPLY_REQUEST') AND q->>'function'='cpbot_live.editor_apply' AND a IN ('stage','replace','callback','resolve_reply','reply')
 AND q->>'event_id'~'^[0-9a-f-]{36}$' AND q->>'state_version'~'^[0-9]{1,9}$' THEN
  r:=cpbot_live.editor_apply((q->>'event_id')::uuid,(q->>'state_version')::int,a,q->'payload');
 ELSIF s='EDITOR_PRIVATE_DELIVERY_CLAIM_REQUEST' THEN r:=cpbot_live.claim_private_delivery(q);
 ELSIF s='EDITOR_PRIVATE_DELIVERY_RECEIPT_REQUEST' THEN r:=cpbot_live.bind_private_delivery(q);
 ELSE r:=jsonb_build_object('status','HOLD_PRIVATE_EDITOR_OPERATION');END IF;
 RETURN jsonb_build_object('status','EDITOR_SQL_TRUSTED_RESULT','request',q,'response',r,'publication_authorized',false);
EXCEPTION WHEN data_exception OR invalid_parameter_value THEN RETURN jsonb_build_object('status','HOLD_PRIVATE_EDITOR_INPUT');END $$;
REVOKE ALL ON FUNCTION cpbot_live.claim_private_delivery(jsonb),cpbot_live.bind_private_delivery(jsonb),cpbot_live.editor_port(jsonb),cpbot_live.prepare_reviewed_and_stage(uuid,text,bigint) FROM PUBLIC,anon,authenticated,service_role,cpbot_live_edge,cpbot_live_writer;
GRANT EXECUTE ON FUNCTION cpbot_live.editor_port(jsonb),cpbot_live.prepare_reviewed_and_stage(uuid,text,bigint) TO cpbot_live_writer;
COMMIT;
