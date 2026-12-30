begin;

-- Russian titles are searched in Kyiv instead of Moscow. Rows already stored for Moscow stay valid.
do $$
declare
  market_constraint text;
begin
  select conname into strict market_constraint
  from pg_constraint
  where conrelid = 'public.cinema_weekly_localization_search_results'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%Bratislava%';

  execute format(
    'alter table public.cinema_weekly_localization_search_results drop constraint %I',
    market_constraint
  );
end
$$;

alter table public.cinema_weekly_localization_search_results
  add constraint cinema_weekly_localization_search_results_market_check
  check ((locale, capital, country_code) in (
    ('ru','Kyiv','UA'),
    ('ru','Moscow','RU'),
    ('uk','Kyiv','UA'),
    ('cs','Prague','CZ'),
    ('en','London','GB'),
    ('pl','Warsaw','PL'),
    ('sk','Bratislava','SK')
  ));

commit;
