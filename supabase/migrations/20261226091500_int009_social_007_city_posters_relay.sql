-- SOCIAL007: verified offers and additional Afisha categories reuse the existing Meta relay/expiry ledger.
create function public.int009_social_007_city_posters(p_kind text,p_event_id uuid default null)
returns table(card jsonb) language sql stable security invoker set search_path='' set timezone='UTC' as $$

with source_rows as (
 select e.id,e.canonical_slug,e.vertical,e.subcategory,e.updated_at,e.hero_media_url,
        e.metadata->>'hero_portrait_url' as story_image,e.metadata->>'price_conditions' as price_conditions,o.metadata->>'all_day' as all_day,o.id as occurrence_id,
        o.starts_at,o.ends_at,o.occurrence_url,o.updated_at as occurrence_updated_at,
        v.canonical_name,v.address,v.updated_at as venue_updated_at,t.translations,t.last_translation_at
 from public.city_posters_events e
 join public.city_posters_occurrences o on o.event_id=e.id
 join public.city_posters_venues v on v.id=o.venue_id and v.id=e.primary_venue_id
 join lateral (
   select jsonb_object_agg(tr.language,jsonb_build_object('title',tr.title,'description',tr.description)) as translations,
          max(tr.updated_at) as last_translation_at
   from public.city_posters_event_translations tr
   where tr.event_id=e.id and tr.language in ('ru','uk','cs','en','pl','sk') and tr.verified
     and length(btrim(tr.title)) between 1 and 70 and length(btrim(tr.description)) between 1 and 600
   having count(*)=6 and count(distinct tr.language)=6
 ) t on true
 where e.city_id='olomouc' and e.status='published' and e.source_confidence>=95
   and ((p_kind='offer' and e.vertical='city_special' and e.subcategory='offer' and e.source_confidence=100
         and e.metadata->>'afishi022_vertical'='offers' and e.metadata->>'period_defined'='true'
         and e.metadata->>'period_start_defined'='true' and e.metadata->>'official_url'=o.occurrence_url
         and length(btrim(e.metadata->>'price_conditions')) between 1 and 600)
     or (p_kind='afisha' and e.vertical in ('concerts','festivals','theatre','comedy','family','education','nightlife','other','sport','city_special')
         and (e.vertical<>'city_special' or e.subcategory is distinct from 'offer')
         and (e.vertical<>'sport' or (e.metadata->>'adult_competition_verified'='true'
           and not exists(select 1 from public.city_posters_event_translations st where st.event_id=e.id and st.title ~* '(junio|youth|dorost|mládež|u[ -]?(1[0-9]|20|21|23)([^[:alnum:]]|$)|юниор|юніор|дитяч|детск|юнац)')))))
   and not exists(select 1 from public.activities a where a.id=e.id)
   and e.canonical_slug ~ '^[a-z0-9][a-z0-9-]{1,119}$'
   and o.status='scheduled' and o.timezone='Europe/Prague' and o.ends_at>now()
   and o.starts_at<o.ends_at and (p_kind<>'offer' or (o.metadata->>'all_day'='true' and o.starts_at<=now()))
   and o.occurrence_url ~ '^https://[a-zA-Z0-9.-]+/[^[:space:]]*$'
   and v.city_id='olomouc' and v.active and length(btrim(v.canonical_name)) between 1 and 42
   and length(v.canonical_name||', '||v.address)<=70

   and ((p_kind='offer' and e.hero_media_url ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/offers/[a-zA-Z0-9_-]+-4x3\.jpg$'
         and (e.metadata->>'hero_portrait_url') ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/offers/[a-zA-Z0-9_-]+-9x16\.jpg$')
     or (p_kind='afisha' and e.hero_media_url ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/afishi/olomouc/[a-zA-Z0-9_-]+-4x3\.jpg$'
         and (e.metadata->>'hero_portrait_url') ~ '^https://tygfsvjkznypilfyyvdc\.supabase\.co/storage/v1/object/public/city-posters-media/afishi/olomouc/[a-zA-Z0-9_-]+-9x16\.jpg$'))
   and (select count(*) from public.city_posters_occurrences o2 where o2.event_id=e.id and o2.status='scheduled' and o2.ends_at>now())=1
   and (p_event_id is null or e.id=p_event_id)
), cards as (
 select jsonb_build_object(
   'id',id,'kind',p_kind,'category',vertical,'subcategory',subcategory,'status','published','cityId','olomouc','city','Olomouc',
   'priceConditions',case when p_kind='offer' then price_conditions else null end,'sourceSlug',canonical_slug,'occurrenceId',occurrence_id,'sourceUrl',occurrence_url,
   'sourceUpdatedAt',greatest(updated_at,occurrence_updated_at,venue_updated_at,last_translation_at),
   'expiresAt',ends_at,'startsAt',starts_at,'feedImage',hero_media_url,'storyImage',story_image,
   'venue',canonical_name||', '||address,'dateTime',case when all_day='true' then 'do '||to_char((ends_at-interval '1 microsecond') at time zone 'Europe/Prague','DD.MM.YYYY') else to_char(starts_at at time zone 'Europe/Prague','DD.MM.YYYY • HH24:MI') end,
   'price',case when p_kind='offer' then 'Podmínky v popisu' else 'Cena dle pořadatele' end,'locale','cs','translations',translations
 ) as card,id from source_rows
)
select cards.card||jsonb_build_object('sourceFingerprint',encode(sha256(convert_to(cards.card::text,'UTF8')),'hex'),
 'legacyRetired',not exists(select 1 from public.int009_meta_pilot_placements p where p.event_id=cards.id and p.status not in ('removed','expired_verified'))) as card
 from cards order by (cards.card->>'expiresAt')::timestamptz,id
$$;
revoke all on function public.int009_social_007_city_posters(text,uuid) from public,anon,authenticated;
grant execute on function public.int009_social_007_city_posters(text,uuid) to service_role;

create function public.int009_enqueue_social_007_city_poster(p_event_id uuid,p_revision text,p_expires_at timestamptz,p_manifest jsonb)
returns table(placement text,status text) language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare c jsonb; canonical text;
begin
 if p_event_id is null or p_revision is null or p_revision !~ '^social-003-[a-z0-9-]{8,48}$' or
 p_expires_at is null or p_expires_at<=now() or jsonb_typeof(p_manifest) is distinct from 'object' or
 coalesce(p_manifest->>'sourceKind','') not in ('offer','afisha') or coalesce(p_manifest->>'reviewKey','') !~ '^s0review-[0-9]{1,20}$' or
 coalesce(p_manifest->>'locale','') not in ('ru','uk','cs','en','pl','sk') or
 coalesce(p_manifest->>'feedSha256','') !~ '^[a-f0-9]{64}$' or coalesce(p_manifest->>'storySha256','') !~ '^[a-f0-9]{64}$' or
 coalesce(p_manifest->>'sourceFingerprint','') !~ '^[a-f0-9]{64}$' or
 length(coalesce(p_manifest->>'caption','')) not between 1 and 2200 or p_manifest->>'approvedAt' is null or
 (p_manifest->>'approvedAt')::timestamptz > now()+interval '1 minute' or (p_manifest->>'approvedAt')::timestamptz <= now()-interval '1 day'
 then raise exception 'social_007_invalid_approval'; end if;
 perform 1 from public.city_posters_events e where e.id=p_event_id for update;
 if not found then raise exception 'social_007_source_missing'; end if;
 perform 1 from public.city_posters_occurrences o where o.event_id=p_event_id for update;
 perform 1 from public.city_posters_event_translations t where t.event_id=p_event_id for update;
 perform 1 from public.city_posters_venues v where exists(select 1 from public.city_posters_events e where e.id=p_event_id and e.primary_venue_id=v.id) for share;
 select x.card into c from public.int009_social_007_city_posters(p_manifest->>'sourceKind',p_event_id) x;
 if c is null or c->>'sourceFingerprint' is distinct from p_manifest->>'sourceFingerprint' or
 c->>'sourceSlug' is distinct from p_manifest->>'sourceSlug' or c->>'occurrenceId' is distinct from p_manifest->>'occurrenceId' or
 (c->>'sourceUpdatedAt')::timestamptz is distinct from (p_manifest->>'sourceUpdatedAt')::timestamptz or
 (c->>'expiresAt')::timestamptz is distinct from p_expires_at
 then raise exception 'social_007_source_changed_or_expiry_mismatch'; end if;
 canonical:=case when p_manifest->>'sourceKind'='offer' then 'https://go-irl.fun/offers?event='||(c->>'sourceSlug')||'&city=olomouc' else 'https://go-irl.fun/city-posters?detail='||(c->>'sourceSlug') end;
 if not exists(select 1 from regexp_split_to_table(p_manifest->>'caption','[[:space:]]+') part where part=canonical)
 then raise exception 'social_007_canonical_link_required'; end if;
 if c->>'legacyRetired' is distinct from 'true' then raise exception 'social_007_legacy_publication_active'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision and
 (r.approval_manifest is distinct from p_manifest or r.event_expires_at<>p_expires_at))
 then raise exception 'social_007_revision_conflict'; end if;
 if exists(select 1 from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision<>p_revision and
 r.status not in ('removed','expired_verified','cancelled'))
 then raise exception 'social_007_previous_revision_active'; end if;
 insert into public.int009_meta_social_relay(event_id,revision,placement,event_expires_at,expires_at,approval_manifest)
 select p_event_id,p_revision,x,p_expires_at,p_expires_at,p_manifest from unnest(array['facebook_feed','instagram_feed','facebook_story','instagram_story']) x
 on conflict do nothing;
 return query select r.placement,r.status from public.int009_meta_social_relay r where r.event_id=p_event_id and r.revision=p_revision order by r.placement;
end;$$;
revoke all on function public.int009_enqueue_social_007_city_poster(uuid,text,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.int009_enqueue_social_007_city_poster(uuid,text,timestamptz,jsonb) to service_role;
