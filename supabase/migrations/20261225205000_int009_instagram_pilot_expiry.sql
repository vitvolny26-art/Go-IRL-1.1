-- Only the existing pilot ledger: no public grants, no outbound calls.
alter table public.int009_instagram_pilot_publications
  add column expires_at timestamptz,
  add column removed_at timestamptz;
update public.int009_instagram_pilot_publications p
set expires_at = o.ends_at
from public.city_posters_occurrences o
where p.event_id = '3bc82571-fad6-43eb-9420-c8ca4e76d903'::uuid
  and o.id = '40cf95d5-0c48-42ab-a6f2-76a5130bbf2a'::uuid
  and o.event_id = p.event_id;
update public.int009_instagram_pilot_publications
set expires_at = '2026-12-27 18:00:00 Europe/Prague'::timestamptz
where event_id = '7fe44af4-a238-4e95-9abc-883d05cd5dff'::uuid;
alter table public.int009_instagram_pilot_publications
  alter column expires_at set not null,
  add constraint int009_instagram_removed_after_publish check (removed_at is null or (status = 'published' and removed_at >= published_at));
create index int009_instagram_pilot_due_idx on public.int009_instagram_pilot_publications(expires_at) where status = 'published' and removed_at is null;
