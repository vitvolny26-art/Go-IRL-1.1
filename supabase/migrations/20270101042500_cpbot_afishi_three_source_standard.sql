-- CPBot000 C08.1: owner-approved three-source AFISHI standard; exact crop and revision binding.
BEGIN;
CREATE OR REPLACE FUNCTION cpbot_live.validate_manifest(p_event uuid,p_raw text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE m jsonb; v public.city_posters_events%ROWTYPE; occ public.city_posters_occurrences%ROWTYPE; cfg cpbot_live.route_config%ROWTYPE;
 rr jsonb; sb jsonb; c jsonb; b jsonb; ch text; tg jsonb; seal jsonb; records jsonb:='{}'; t text; src text; selected jsonb; rev text;
 feed jsonb; story jsonb; common_caption text; rassets jsonb; auth jsonb; ref jsonb; rv jsonb; role_name text; raw_bbox jsonb; txt_bbox jsonb; x1 numeric; y1 numeric; x2 numeric; y2 numeric; canonical_link text; der jsonb; side integer; ib jsonb; tf jsonb; ff jsonb;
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
 -- C07.7: protected per-event media authority. Only trusted admin/approved authority
 -- may persist this record after rights, official-source evidence and byte readback.
 -- The scoped writer and Edge roles have no raw UPDATE privilege on events.
 auth:=v.metadata->'cpbot_reference_authority_v1'; ref:=rr->'reference_proof_v1';
 IF NOT coalesce(jsonb_typeof(auth)='object' AND auth->>'status'='verified'
 AND auth->>'event_revision'=m->>'event_revision' AND auth->>'media_revision'=m->>'media_revision'
 AND auth->>'source_sha256'=m->>'source_sha256' AND auth->>'rights_evidence'=m->>'rights_evidence'
 AND auth->>'scope'='adapt_and_publish' AND auth->>'approved_by'=cfg.owner_id::text
 AND (auth->>'confirmed_at')::timestamptz<=clock_timestamp()
 AND auth->>'receipt_sha256'=cpbot_live.hash_text(cpbot_live.canonical(rr))
 AND jsonb_typeof(auth->'rights_channels')='array' AND (selected <@ (auth->'rights_channels'))
 AND auth->>'source_kind'='organizer_official' AND ref->>'source_kind'='organizer_official'
 AND auth->>'source_page'=ref->>'source_page' AND auth->>'source_url'=ref->>'source_url'
 AND ref->>'source_page'=m->>'provenance' AND ref->>'source_page' ~ '^https://[^[:space:]]+$'
 AND ref->>'source_url' ~ '^https://[^[:space:]]+$' AND ref->>'source_sha256'=m->>'source_sha256'
 AND ref->>'mode'='reference_guided' AND ref->'independent_storage_readback'='true'::jsonb
 AND jsonb_typeof(ref->'variants')='object',false) THEN RETURN NULL;END IF;
 -- Three compositions only. Telegram and Feed derive from the same square bytes.
 der:=ref->'derivation'; ib:=der->'important_bbox';
 IF NOT coalesce(ref->>'media_standard'='AFISHI_3SRC_4OUT_V1'
 AND der->>'standard'='AFISHI_3SRC_4OUT_V1' AND der->>'method'='center_crop_10_each_v1'
 AND jsonb_typeof(der->'source_width')='number'
 AND der->'source_width'=der->'source_height'
 AND (der->>'source_width')::numeric=trunc((der->>'source_width')::numeric)
 AND (der->>'source_width')::integer BETWEEN 1350 AND 6000
 AND mod((der->>'source_width')::integer,10)=0
 AND der->'safe_left_pct'='15'::jsonb AND der->'safe_right_pct'='15'::jsonb
 AND der->'physical_outputs'='4'::jsonb AND der->'actual_generation_count'='0'::jsonb
 AND rr->'actual_generation'='false'::jsonb
 AND der->>'parent_square_sha256' ~ '^[a-f0-9]{64}$'
 AND der->>'parent_square_sha256'=der->'source_hashes'->>'square'
 AND der->'source_hashes'->>'cover'=ref->'variants'->'cover'->>'sha256'
 AND der->'source_hashes'->>'story'=ref->'variants'->'story'->>'sha256'
 AND der->>'telegram_sha256'=ref->'variants'->'telegram'->>'sha256'
 AND der->>'feed_sha256'=ref->'variants'->'feed'->>'sha256'
 AND jsonb_typeof(ib)='array' AND jsonb_array_length(ib)=4,false) THEN RETURN NULL;END IF;
 side:=(der->>'source_width')::integer;
 IF NOT coalesce(der->'crop_x'=to_jsonb(side/10) AND der->'crop_y'='0'::jsonb
 AND der->'crop_width'=to_jsonb(side*8/10) AND der->'crop_height'=to_jsonb(side)
 AND (ib->>0)::numeric>=0.15 AND (ib->>2)::numeric<=0.85
 AND (ib->>1)::numeric>=0 AND (ib->>3)::numeric<=1
 AND (ib->>2)::numeric>(ib->>0)::numeric AND (ib->>3)::numeric>(ib->>1)::numeric
 AND m->>'media_revision'='afishi-v2-'||substr(cpbot_live.hash_text(cpbot_live.canonical(jsonb_build_array(
 der->'source_hashes'->>'cover',der->'source_hashes'->>'square',der->'source_hashes'->>'story',der->>'method',side))),1,32),false)
 THEN RETURN NULL;END IF;
 tf:=ref->'variants'->'telegram'->'focal_bbox';ff:=ref->'variants'->'feed'->'focal_bbox';
 IF NOT coalesce(abs((ff->>0)::numeric-((tf->>0)::numeric-0.1)/0.8)<0.000001
 AND abs((ff->>2)::numeric-((tf->>2)::numeric-0.1)/0.8)<0.000001
 AND (ff->>1)::numeric=(tf->>1)::numeric AND (ff->>3)::numeric=(tf->>3)::numeric,false) THEN RETURN NULL;END IF;
 FOREACH role_name IN ARRAY ARRAY['cover','telegram','feed','story'] LOOP
  rv:=ref->'variants'->role_name;raw_bbox:=rv->'focal_bbox';
  IF NOT coalesce(rv->>'sha256' ~ '^[a-f0-9]{64}$' AND rv->>'source_sha256'=m->>'source_sha256'
   AND rv->'full_bleed'='true'::jsonb AND rv->'no_padding'='true'::jsonb
   AND rv->'no_added_goirl_logo'='true'::jsonb AND rv->'visual_fidelity'='true'::jsonb
   AND rv->'exact_text'='true'::jsonb AND jsonb_typeof(raw_bbox)='array'
   AND jsonb_array_length(raw_bbox)=4,false) THEN RETURN NULL;END IF;
  x1:=(raw_bbox->>0)::numeric;y1:=(raw_bbox->>1)::numeric;x2:=(raw_bbox->>2)::numeric;y2:=(raw_bbox->>3)::numeric;
  IF NOT coalesce(x1>=0 AND y1>=0 AND x2<=1 AND y2<=1 AND x2>x1 AND y2>y1
   AND (x2-x1)*(y2-y1)>=0.15 AND (x1+x2)/2 BETWEEN 0.4 AND 0.6
   AND (y1+y2)/2 BETWEEN 0.4 AND 0.6,false) THEN RETURN NULL;END IF;
  IF role_name='story' THEN
   txt_bbox:=rv->'story_text_bbox';
   IF NOT coalesce(jsonb_typeof(txt_bbox)='array' AND jsonb_array_length(txt_bbox)=4,false) THEN RETURN NULL;END IF;
   x1:=(txt_bbox->>0)::numeric;y1:=(txt_bbox->>1)::numeric;x2:=(txt_bbox->>2)::numeric;y2:=(txt_bbox->>3)::numeric;
   IF NOT coalesce(x1>=0.06 AND y1>=0.14 AND x2<=0.94 AND y2<=0.80 AND x2>x1 AND y2>y1,false) THEN RETURN NULL;END IF;
  END IF;
 END LOOP;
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
  IF ch='telegram' AND (NOT coalesce(t ~ '^telegram:-?[0-9]+:([0-9]+|none)$',false) OR c->'width'<>'1080'::jsonb OR c->'height'<>'1080'::jsonb) THEN RETURN NULL;END IF;
  IF ch IN ('fb_feed','ig_feed') AND (c->'width'<>'1080'::jsonb OR c->'height'<>'1350'::jsonb) THEN RETURN NULL;END IF;
  IF ch IN ('fb_story','ig_story') AND (c->'width'<>'1080'::jsonb OR c->'height'<>'1920'::jsonb) THEN RETURN NULL;END IF;
  records:=records||jsonb_build_object(ch,b||jsonb_build_object('target',t));
 END LOOP;
 -- Site and Telegram have distinct approved files. Both Meta feeds and stories share exact bytes; portrait shares the story.
 IF NOT coalesce(records->'site'->>'asset_sha256'=ref->'variants'->'cover'->>'sha256'
 AND records->'telegram'->>'asset_sha256'=ref->'variants'->'telegram'->>'sha256'
 AND records->'telegram'->>'asset_sha256'<>records->'site'->>'asset_sha256'
 AND records->'telegram'->>'asset_url'<>records->'site'->>'asset_url'
 AND records->'site'->'width'='1200'::jsonb AND records->'site'->'height'='900'::jsonb
 AND records->'fb_feed'->>'asset_sha256'=ref->'variants'->'feed'->>'sha256'
 AND records->'ig_feed'->>'asset_sha256'=records->'fb_feed'->>'asset_sha256'
 AND records->'fb_story'->>'asset_sha256'=ref->'variants'->'story'->>'sha256'
 AND records->'ig_story'->>'asset_sha256'=records->'fb_story'->>'asset_sha256'
 AND sb->>'portrait_sha256'=ref->'variants'->'story'->>'sha256',false) THEN RETURN NULL;END IF;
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
  canonical_link:=CASE WHEN v.metadata->>'created_via'='admin_offer_creation' THEN 'https://go-irl.fun/offers?event='||v.canonical_slug||'&city=olomouc' ELSE 'https://go-irl.fun/city-posters?detail='||v.canonical_slug END;
  IF NOT EXISTS(SELECT 1 FROM regexp_split_to_table(common_caption,'[[:space:]]+') AS url_part WHERE url_part=canonical_link) THEN RETURN NULL;END IF;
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

COMMIT;
