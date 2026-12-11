import {URL} from 'node:url';
import {log as logCheck} from 'node:console';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const migration=await readFile(new URL('../../../supabase/migrations/20261209164000_sr_owner_approval_intents.sql',import.meta.url),'utf8');
const upgrade=await readFile(new URL('../../../supabase/migrations/20261211080000_sr_current_cycle_approval.sql',import.meta.url),'utf8');
const base=`
create role anon; create role authenticated; create role service_role bypassrls;
create table public.cinema_catalog_movies (
 id uuid primary key, city_id text not null, selection_week_start date not null,
 selection_week_end date not null, rank integer not null, imdb_id text, updated_at timestamptz not null,
 readiness jsonb not null, publication_state text not null, approved_by text, approved_at timestamptz,
 published_event_id uuid, published_at timestamptz, unique(city_id,selection_week_start,rank)
);
create table public.cinema_sr_publication_attempts (
 catalog_movie_id uuid primary key, rank smallint not null, status text not null,
 source_run_id text not null, week_key text not null, catalog_event_id uuid,
 telegram_chat_id bigint, telegram_message_id bigint, independent_receipt text
);
grant select,update on public.cinema_catalog_movies to service_role;
grant select on public.cinema_sr_publication_attempts to service_role;
`;
const counts=[];
const actor=12345678,other=87654321,msg=111,from='2026-12-10',to='2026-12-23',run='kino-weekly-olomouc-2026-12-09T07:17:30.070Z';
const op='select public.cinema_sr_';
const movie=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const wk=from+'..'+to;
const proof=JSON.stringify({ready:true,identity_review_required:false,source_identity_verified:true,source_snapshot_run_id:run,verified_source_run_id:run});
const revision='2026-12-09T07:19:00.000123Z';
const assertReject=async(fn,pattern,label)=>{await assert.rejects(fn,pattern);counts.push(label);};
const setup=async(testClock)=>{
  const db=new PGlite();
  await db.exec(base);
  await db.exec(testClock?migration.replaceAll('clock_timestamp()',"current_setting('test.clock')::timestamptz"):migration);
  await db.exec(testClock?upgrade.replaceAll('clock_timestamp()', "current_setting('test.clock')::timestamptz"):upgrade);
  for(let n=1;n<=10;n++) await db.query("insert into public.cinema_catalog_movies values($1,'olomouc',$2,$3,$4,null,$5,$6,'ready',null,null,null,null)",[movie(n),from,to,n,revision,proof]);
  const q=(s,p)=>db.query(s,p);
  const one=async(s,p)=>(await q(s,p)).rows[0]?.v;
  const clock=async(ts)=>{await db.query("select set_config('test.clock',$1,false)",[ts]);};
  const man=async(lo,hi)=>(await q('select id,rank,updated_at::text from public.cinema_catalog_movies where rank between $1 and $2 order by rank',[lo,hi])).rows;
  const issue=async(scope='top7',m,owner=actor,chat=actor)=>one(op+'create_owner_approval_intent($1,$2,$3,$4,$5,$6,$7) v',[from,to,run,scope,owner,chat,JSON.stringify(m??await man(scope==='top7'?1:Number(scope),scope==='top7'?7:Number(scope)))]);
  const bind=(id,chat=actor,message=msg)=>one(op+'bind_owner_approval_message($1,$2,$3) v',[id,chat,message]);
  const claim=(id,owner=actor,chat=actor,message=msg)=>one(op+'claim_owner_approval_intent($1,$2,$3,$4) v',[id,owner,chat,message]);
  const num=()=>one("select count(*)::int v from public.cinema_catalog_movies where publication_state='approved'");
  return {db,q,one,clock,man,issue,bind,claim,num};
};
// Parse and install the exact production SQL before exercising the controlled-clock copy.
const exact=await setup(false);
assert.equal(await exact.num(),0); counts.push('Exact migration: no initial approvals');
await exact.db.close();
const x=await setup(true);
await x.clock('2026-12-09T12:00:00Z');
const id=await x.issue();assert.ok(id);assert.equal(await x.issue(),null);counts.push('One prompt per cohort/scope');
await assertReject(()=>x.claim(id),/wrong_message/,'Unbound message denied');
assert.equal(await x.bind(id,other,msg),false);
assert.equal(await x.bind(id),true);assert.equal(await x.bind(id),true);
assert.equal(await x.bind(id,actor,222),false);counts.push('No binding to another chat or message');
await assertReject(()=>x.claim(id,other),/wrong_message/,'Wrong owner');
await assertReject(()=>x.claim(id,actor,other),/wrong_message/,'Wrong chat');
await assertReject(()=>x.claim(id,actor,actor,222),/wrong_message/,'Wrong message');
await assertReject(()=>x.claim(id),/outside_current_cycle/,'Wednesday cannot publish');
await x.clock('2026-12-09T23:05:00Z');
await x.q("update public.cinema_catalog_movies set updated_at='2026-12-09T07:20:00Z' where rank=3");
await assertReject(()=>x.claim(id),/stale_manifest/,'One changed film rolls back seven approvals');
assert.equal(await x.num(),0);
assert.equal(await x.one('select consumed_at v from public.cinema_sr_owner_approval_intents where id=$1',[id]),null);
await x.q('update public.cinema_catalog_movies set updated_at=$1 where rank=3',[revision]);
const both=await Promise.allSettled([x.claim(id),x.claim(id)]);
const won=both.filter(a=>a.status==='fulfilled'); assert.equal(won.length,1);
assert.match(String(both.find(a=>a.status==='rejected').reason),/already_consumed/);
assert.deepEqual(won[0].value.people.map(r=>r.rank),[1,2,3,4,5,6,7]);
assert.equal(await x.num(),7); counts.push('Two callback requests: exactly one claim, ranks 1 to 7');
await assertReject(()=>x.issue('8'),/previous_publication_not_verified/,'No rank 8 prompt before both receipts');
async function confirm(rank) {
 const event=movie(rank+20);
 await x.q("update public.cinema_catalog_movies set publication_state='published',published_at=now(),published_event_id=$1 where rank=$2",[event,rank]);
 await x.q("insert into public.cinema_sr_publication_attempts values($1,$2,'succeeded',$3,$4,$5,-100000111,$6,'catalog_and_telegram_readback')",[movie(rank),rank,run,wk,event,rank+100]);
}
for(let i=1;i<=7;i++)await confirm(i);
const id8=await x.issue('8');assert.ok(id8);assert.equal(await x.bind(id8,actor,118),true);
await x.q("update public.cinema_sr_publication_attempts set independent_receipt=null where rank=7");
await assertReject(()=>x.claim(id8,actor,actor,118),/previous_publication_not_verified/,'Rechecks receipt at click');
await x.q("update public.cinema_sr_publication_attempts set independent_receipt='catalog_and_telegram_readback' where rank=7");
const res8=await x.claim(id8,actor,actor,118);
assert.deepEqual(res8.people.map(r=>r.rank),[8]);counts.push('Rank 8 alone after seven verified publications');
for(const k of [9,10]){
 await assertReject(()=>x.issue(String(k)),/previous_publication_not_verified/,'No early rank '+k);
 await confirm(k-1);
 const next=await x.issue(String(k));assert.ok(next);assert.equal(await x.bind(next,actor,100+k),true);
 const result=await x.claim(next,actor,actor,100+k);
 assert.deepEqual(result.people.map(y=>y.rank),[k]);counts.push('Rank '+k+' alone, in order');
}
await x.q('set role anon');
await assertReject(()=>x.claim(id),/permission denied/,'Public role cannot claim');
await x.q('reset role');
await x.db.close();
const y=await setup(true);
await y.clock('2026-12-09T12:00:00Z');
const expired=await y.issue();await y.bind(expired);
await y.clock('2026-12-10T23:00:00Z');
await assertReject(()=>y.claim(expired),/outside_current_cycle/,'Next Prague day rejects old button');
assert.equal(await y.num(),0);
await y.db.close();
const friday=await setup(true);
await friday.clock('2026-12-11T07:00:00Z');
const fresh=await friday.issue();
assert.ok(fresh); await friday.bind(fresh);
assert.equal((await friday.claim(fresh)).people.length,7);
counts.push('Fresh Friday approval with real same-chat binding succeeds');
await friday.db.close();
const stale=await setup(true);
await stale.clock('2026-12-17T06:00:00Z');
const staleId=await stale.issue(); await stale.bind(staleId);
await stale.q("insert into public.cinema_catalog_movies select gen_random_uuid(),city_id,'2026-12-17','2026-12-30',rank,imdb_id,updated_at,readiness,publication_state,approved_by,approved_at,published_event_id,published_at from public.cinema_catalog_movies");
await assertReject(()=>stale.claim(staleId),/outside_current_cycle/,'Newer verified ten supersede a bound old button');
await assertReject(()=>stale.issue(),/invalid_request/,'Newer verified ten block issuing an old button');
assert.equal(await stale.num(),0);
await stale.db.close();
logCheck(counts.map(label=>'PASS '+label).join('\n'));
logCheck('TOTAL '+counts.length);
