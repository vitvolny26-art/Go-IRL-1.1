-- Kino000(SR) / release candidate only. Separate production migration approval required.
-- Preserve historical attempts. Index creation intentionally fails rather than remove prior duplicates.
alter table public.cinema_sr_publication_attempts
  drop constraint cinema_sr_publication_attempts_rank_check,
  add constraint cinema_sr_publication_attempts_rank_check check (rank between 1 and 10);

create unique index cinema_sr_publication_attempts_catalog_movie_uidx
  on public.cinema_sr_publication_attempts (catalog_movie_id);
