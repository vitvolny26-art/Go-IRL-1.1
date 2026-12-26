-- Extend the existing profession domain without writing master/profile data.
-- Preserve live function bodies, roles, grants, auth and optimistic concurrency.
-- The exact original marker is required; refuse unexpected parallel changes.
do $migration$
declare
  old_def text;
  new_def text;
  target regprocedure;
  marker text;
  replacement text;
  constraints text;
  entry record;
begin
  select pg_get_constraintdef(oid) into constraints from pg_constraint
    where conrelid='public.beauty_professional_services'::regclass
      and conname='beauty_professional_services_specialization_check';
  if constraints is distinct from 'CHECK ((specialization = ANY (ARRAY[''nails''::text, ''barber''::text, ''massage''::text])))' then
    raise exception 'Unexpected existing Beauty profession constraint: %', constraints;
  end if;
  for entry in select * from (values
    ('public.save_my_beauty_profile_v3(text,text,text,text,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,timestamptz)', 'v_specialization not in (''nails'', ''barber'')'),
    ('public.go_irl_admin_save_beauty_workspace(uuid,jsonb,timestamptz,text)', 'v_specialization not in (''nails'',''barber'')'),
    ('public.go_irl_prepare_beauty_master_onboarding(text,text,jsonb,timestamptz)', 'p_approved_payload ->> ''profession'' not in (''nails'',''barber'')')
  ) as f(signature,old_marker)
  loop
    target := to_regprocedure(entry.signature);
    if target is null then raise exception 'Missing expected function %', entry.signature; end if;
    old_def := pg_get_functiondef(target);
    marker := entry.old_marker;
    if (length(old_def)-length(replace(old_def,marker,'')))/length(marker) <> 1 then
      raise exception 'Unexpected Beauty profession validator in %', entry.signature;
    end if;
    replacement := replace(replace(marker, '''nails'', ''barber''', '''nails'', ''barber'', ''massage'', ''hairdresser'''), '''nails'',''barber''', '''nails'',''barber'',''massage'',''hairdresser''');
    new_def := replace(old_def,marker,replacement);
    execute new_def;
  end loop;
  alter table public.beauty_professional_services drop constraint beauty_professional_services_specialization_check;
  alter table public.beauty_professional_services add constraint beauty_professional_services_specialization_check
    check (specialization in ('nails','barber','massage','hairdresser'));
end;
$migration$;
