-- SOCIAL008 cinema: read only existing public release; use verified social-media assets, never assume rights.
begin;
create function public.int009_social_008_cinema(p_event_id uuid default null)
returns table(card jsonb) language sql stable security invoker set search_path='' set timezone='UTC' as $$
with latest as (
 select max(w.selection_week_start) as week_start from (
   select m.selection_week_start from public.cinema_catalog_movies m
   where m.city_id='olomouc' and m.publication_state='published' and m.readiness @> '{"ready":true}'
   group by m.selection_week_start having count(distinct m.rank)=10 and count(distinct m.published_event_id)=10
 ) w
), source_rows as (
 select m.id as catalog_id,m.published_event_id as id,coalesce(o.id,m.id) as public_movie_id,
   greatest(m.updated_at,e.updated_at,coalesce(o.updated_at,m.updated_at),s.last_updated) as updated_at,
   m.selection_week_start,m.selection_week_end,s.expires_at,s.last_screening_date,s.screenings_hash,
   s.venue,m.readiness->'social_media' as media,
   coalesce(o.translations,m.translations) as translations,
   coalesce(o.poster_url,m.poster_url) as poster_url
 from public.cinema_catalog_movies m join latest l on l.week_start=m.selection_week_start
 join public.city_posters_events e on e.id=m.published_event_id
 left join public.cinema_sr_carried_cards k on k.current_catalog_id=m.id and k.event_id=e.id
 left join public.cinema_catalog_movies o on o.id=k.original_catalog_id
 cross join lateral (
   select max(s1.ends_at) as expires_at,max((s1.starts_at at time zone 'Europe/Prague')::date) as last_screening_date,
     max(s1.updated_at) as last_updated,
     encode(sha256(convert_to(jsonb_agg(to_jsonb(s1) order by s1.id)::text,'UTF8')),'hex') as screenings_hash,
     case when count(distinct s1.cinema_name)=1 then min(s1.cinema_name)||', '||coalesce(nullif(min(s1.cinema_address),''),'Olomouc')
          else 'Kina, Olomouc' end as venue
   from public.cinema_catalog_screenings s1
   where s1.catalog_movie_id=m.id
   having count(*)>0 and count(*) filter(where s1.starts_at>now())>0
    and bool_and(s1.venue_timezone='Europe/Prague' and (s1.starts_at at time zone 'Europe/Prague')::date between m.selection_week_start and m.selection_week_end
      and s1.ends_at is not null and s1.ends_at>s1.starts_at and length(btrim(s1.cinema_name)) between 1 and 42
      and coalesce(s1.source_url,'') ~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]*$')
 ) s
 where m.city_id='olomouc' and m.publication_state='published' and m.published_at is not null
   and m.readiness @> '{"ready":true,"source_identity_verified":true}'
   and coalesce(m.readiness->>'identity_review_required','false')='false'
   and coalesce(m.readiness->>'verified_source_run_id','')<>''
   and (now() at time zone 'Europe/Prague')::date between m.selection_week_start and m.selection_week_end
   and s.expires_at>now() and length(s.venue)<=70
   and e.status='published' and e.published_at is not null and e.city_id='olomouc' and e.vertical='cinema'
   and e.metadata->'cinemaCatalog'->>'catalogMovieId'=coalesce(o.id,m.id)::text
   and e.metadata->'cinemaCatalog'->>'sourceMovieKey'=coalesce(o.source_movie_key,m.source_movie_key)
   and (k.current_catalog_id is null or (o.id is not null and o.city_id=m.city_id and o.publication_state='published' and o.published_event_id=e.id and o.imdb_id=m.imdb_id))
   and m.readiness->'social_media'->>'rights_verified'='true'
   and coalesce(m.readiness->'social_media'->>'rights_evidence_url','') ~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]*$'
   and m.readiness->'social_media'->>'source_poster_url'=coalesce(o.poster_url,m.poster_url)
   and (m.readiness->'social_media'->>'feed_image_url') ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/cinema/olomouc/[a-zA-Z0-9_-]+-4x3\.jpg$'
   and (m.readiness->'social_media'->>'story_image_url') ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/cinema/olomouc/[a-zA-Z0-9_-]+-9x16\.jpg$'
   and not exists(select 1 from unnest(array['cs','en','ru','uk','pl','sk']) lang
     where coalesce(length(btrim(coalesce(o.translations,m.translations)->lang->>'title')),0) not between 1 and 70
     or coalesce(length(btrim(coalesce(o.translations,m.translations)->lang->>'description')),0) not between 1 and 600)
   and (p_event_id is null or m.published_event_id=p_event_id)
), cards as (
 select jsonb_build_object('id',id,'kind','movie','category','cinema','status','published','cityId','olomouc','city','Olomouc',
   'sourceSlug',public_movie_id::text,'occurrenceId',catalog_id,'catalogId',catalog_id,'publicMovieId',public_movie_id,
   'sourceUpdatedAt',updated_at,'expiresAt',expires_at,'startsAt',selection_week_start,
   'screeningsHash',screenings_hash,'rightsEvidenceUrl',media->>'rights_evidence_url','sourcePosterUrl',poster_url,
   'feedImage',media->>'feed_image_url','storyImage',media->>'story_image_url','venue',venue,
   'dateTime','do '||to_char(last_screening_date,'DD.MM.YYYY'),'price','Cena dle kina','locale','cs','translations',translations) as c,id
 from source_rows
)
select c||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(c::text,'UTF8')),'hex'),
 'legacyRetired',not exists(select 1 from public.int009_meta_pilot_placements p where p.event_id=cards.id and p.status not in ('removed','expired_verified')))
 from cards order by (c->>'expiresAt')::timestamptz,id;
$$;
revoke all on function public.int009_social_008_cinema(uuid) from public,anon,authenticated;
grant execute on function public.int009_social_008_cinema(uuid) to service_role;
create function public.int009_enqueue_social_008_cinema(p_event_id uuid,p_revision text,p_expires_at timestamptz,p_manifest jsonb)
returns table(placement text,status text) language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare c jsonb; canonical text;
begin
 if p_event_id is null or p_revision is null or p_revision !~ '^social-003-[a-z0-9-]{8,48}$' or
 p_expires_at is null or p_expires_at<=now() or jsonb_typeof(p_manifest) is distinct from 'object' or
 coalesce(p_manifest->>'sourceKind','') <>'movie' or coalesce(p_manifest->>'reviewKey','') !~ '^s0review-[0-9]{1,20}$' or
 coalesce(p_manifest->>'locale','') not in ('ru','uk','cs','en','pl','sk') or
 coalesce(p_manifest->>'feedSha256','') !~ '^[a-f0-9]{64}$' or coalesce(p_manifest->>'storySha256','') !~ '^[a-f0-9]{64}$' or
 coalesce(p_manifest->>'sourceFingerprint','') !~ '^[a-f0-9]{64}$' or
 length(coalesce(p_manifest->>'caption','')) not between 1 and 2200 or p_manifest->>'approvedAt' is null or
 (p_manifest->>'approvedAt')::timestamptz > now()+interval '1 minute' or (p_manifest->>'approvedAt')::timestamptz <= now()-interval '1 day'
 then raise exception 'social_008_cinema_invalid_approval'; end if;
 perform 1 from public.city_posters_events e where e.id=p_event_id for update;
 if not found then raise exception 'social_008_cinema_source_missing'; end if;
 perform 1 from public.cinema_catalog_movies m where m.published_event_id=p_event_id for update;
 perform 1 from public.cinema_catalog_screenings s join public.cinema_catalog_movies m on m.id=s.catalog_movie_id where m.published_event_id=p_event_id for share of s;
 select x.card into c from public.int009_social_008_cinema(p_event_id) x;
 if c is null or c->>'sourceFingerprint' is distinct from p_manifest->>'sourceFingerprint' or
 c->>'sourceSlug' is distinct from p_manifest->>'sourceSlug' or c->>'occurrenceId' is distinct from p_manifest->>'occurrenceId' or
 (c->>'sourceUpdatedAt')::timestamptz is distinct from (p_manifest->>'sourceUpdatedAt')::timestamptz or
 (c->>'expiresAt')::timestamptz is distinct from p_expires_at
 then raise exception 'social_008_cinema_source_changed_or_expiry_mismatch'; end if;
 canonical:='https://go-irl.fun/city-posters?movie='||(c->>'sourceSlug')||'&city=olomouc';
 if not exists(select 1 from regexp_split_to_table(p_manifest->>'caption','[[:space:]]+') part where part=canonical)
 then raise exception 'social_008_cinema_canonical_link_required'; end if;
 if c->>'legacyRetired' is distinct from 'true' then raise exception 'social_008_cinema_legacy_publication_active'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision and
 (r.approval_manifest is distinct from p_manifest or r.event_expires_at<>p_expires_at))
 then raise exception 'social_008_cinema_revision_conflict'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision<>p_revision and
 r.status not in ('removed','expired_verified','cancelled'))
 then raise exception 'social_008_cinema_previous_revision_active'; end if;
 insert into public.int009_meta_social_relay(event_id,revision,placement,event_expires_at,expires_at,approval_manifest)
 select p_event_id,p_revision,x,p_expires_at,p_expires_at,p_manifest from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x
 on conflict do nothing;
 return query select r.placement,r.status from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision order by r.placement;
end;$$;
revoke all on function public.int009_enqueue_social_008_cinema(uuid,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.int009_enqueue_social_008_cinema(uuid,text,timestamptz,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
