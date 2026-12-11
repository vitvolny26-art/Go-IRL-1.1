import {URL} from 'node:url';
import {log as logCheck} from 'node:console';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
const db=new PGlite();
await db.exec(`
create table public.cinema_catalog_movies(id uuid primary key,city_id text,selection_week_start date,rank int,readiness jsonb,publication_state text,published_event_id uuid,translations jsonb,canonical_title text,original_title text,release_year int,duration_minutes int,age_rating text,imdb_rating numeric,poster_url text,description text);
create table public.cinema_catalog_screenings(id uuid primary key,catalog_movie_id uuid,cinema_key text,cinema_name text,cinema_address text,venue_timezone text,starts_at timestamptz,ends_at timestamptz,audio_language text,subtitle_languages jsonb,version_type text,format text,auditorium text,screening_tags jsonb,ticket_url text,source_url text);
`);
const file=await readFile(new URL('../../../supabase/migrations/20261211080100_sr_olomouc_complete_catalog.sql',import.meta.url),'utf8');
await db.exec(file);
async function seed(city,week,num) {
  await db.query("insert into public.cinema_catalog_movies (id,city_id,selection_week_start,rank,readiness,publication_state,published_event_id,canonical_title) select gen_random_uuid(),$1,$2,g,'{\"ready\":true}','published',gen_random_uuid(),'Test '||g from generate_series(1,$3::int) g",[city,week,num]);
  await db.query("insert into public.cinema_catalog_screenings (id,catalog_movie_id,cinema_key,venue_timezone,starts_at) select gen_random_uuid(),id,'venue','Europe/Prague',selection_week_start+interval '2 hours' from public.cinema_catalog_movies where city_id=$1 and selection_week_start=$2",[city,week]);
}
async function shown(city) {
  const x=await db.query("select count(*)::int as count,min(last_screening_date)::text as day from public.city_posters_cinema_screening_periods($1)",[city]);
  const y=await db.query("select count(*)::int as count,min(local_date)::text as day from public.city_posters_cinema_catalog($1,'ru',800)",[city]);
  assert.deepEqual(x.rows[0],y.rows[0]);
  return x.rows[0];
}
await seed('olomouc','2099-12-03',10); await seed('olomouc','2099-12-10',5);
assert.deepEqual(await shown('olomouc'),{count:10,day:'2099-12-03'});
await db.exec("update public.cinema_catalog_movies set publication_state='ready' where city_id='olomouc' and selection_week_start='2099-12-10'");
await seed('olomouc','2099-12-11',10);
await db.exec("update public.cinema_catalog_movies m set published_event_id=(select published_event_id from public.cinema_catalog_movies where city_id='olomouc' and selection_week_start='2099-12-11' and rank=1) where m.city_id='olomouc' and m.selection_week_start='2099-12-11' and rank=2");
assert.deepEqual(await shown('olomouc'),{count:10,day:'2099-12-03'});
await db.exec("update public.cinema_catalog_movies set published_event_id=gen_random_uuid() where city_id='olomouc' and selection_week_start='2099-12-11' and rank=2");
assert.deepEqual(await shown('olomouc'),{count:10,day:'2099-12-11'});
await seed('brno','2099-12-03',10); await seed('brno','2099-12-10',2);
assert.deepEqual(await shown('brno'),{count:2,day:'2099-12-10'});
await db.close();
logCheck('PASS both public readers: keep prior full Olomouc, reject duplicate event IDs, switch only on 10, maintain Brno behavior');
