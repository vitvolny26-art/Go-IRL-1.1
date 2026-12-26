-- Private draft price semantics, additive; no existing row rewrite.
begin;
alter table public.beauty_professional_services add column price_kind text check (price_kind in ('fixed','from'));
comment on column public.beauty_professional_services.price_kind is 'Private review qualifier. NULL preserves legacy pricing; explicit from is draft-only until booking quote semantics are released.';
do $patch$
declare v_sql text;
begin
  if md5(pg_get_functiondef('public.save_my_beauty_profile_v4(text,text,text,text,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,timestamptz)'::regprocedure))<>'26d6c50ca4462702f09250d4537a0b3b' then raise exception 'Unexpected price-kind v4 wrapper';end if;
  v_sql:=pg_get_functiondef('public.save_my_beauty_profile_v3(text,text,text,text,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,timestamptz)'::regprocedure);
  if md5(v_sql)<>'513e8d91673996e6b789ae41e69d49f8' then raise exception 'Unexpected price-kind base: public.save_my_beauty_profile_v3(text,text,text,text,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,text,timestamptz)';end if;
  if (length(v_sql)-length(replace(v_sql,$r$price_czk, buffer_minutes, currency, active, sort_order, archived
    ) values ($r$,'')))/length($r$price_czk, buffer_minutes, currency, active, sort_order, archived
    ) values ($r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$price_czk, buffer_minutes, currency, active, sort_order, archived
    ) values ($r$,$r$price_czk, price_kind, buffer_minutes, currency, active, sort_order, archived
    ) values ($r$);
  if (length(v_sql)-length(replace(v_sql,$r$v_price, v_buffer, 'CZK', v_active, v_index, false$r$,'')))/length($r$v_price, v_buffer, 'CZK', v_active, v_index, false$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$v_price, v_buffer, 'CZK', v_active, v_index, false$r$,$r$v_price, v_item ->> 'price_kind', v_buffer, 'CZK', v_active, v_index, false$r$);
  if (length(v_sql)-length(replace(v_sql,$r$price_czk = excluded.price_czk,
      buffer_minutes$r$,'')))/length($r$price_czk = excluded.price_czk,
      buffer_minutes$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$price_czk = excluded.price_czk,
      buffer_minutes$r$,$r$price_czk = excluded.price_czk,
      price_kind = coalesce(excluded.price_kind, beauty_professional_services.price_kind),
      buffer_minutes$r$);
  execute v_sql;
  v_sql:=pg_get_functiondef('public.get_my_beauty_profile_v3()'::regprocedure);
  if md5(v_sql)<>'3f585f10defb79f3e217f9a7321e9d14' then raise exception 'Unexpected price-kind base: public.get_my_beauty_profile_v3()';end if;
  if (length(v_sql)-length(replace(v_sql,$r$'price_czk', service.price_czk,$r$,'')))/length($r$'price_czk', service.price_czk,$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$'price_czk', service.price_czk,$r$,$r$'price_czk', service.price_czk,
          'price_kind', service.price_kind,$r$);
  execute v_sql;
  v_sql:=pg_get_functiondef('public.go_irl_admin_get_beauty_workspace(uuid,text)'::regprocedure);
  if md5(v_sql)<>'668b1a6e458cdb1e97d41e8ae04da4e6' then raise exception 'Unexpected price-kind base: public.go_irl_admin_get_beauty_workspace(uuid,text)';end if;
  if (length(v_sql)-length(replace(v_sql,$r$'price_czk',service.price_czk,'buffer_minutes'$r$,'')))/length($r$'price_czk',service.price_czk,'buffer_minutes'$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$'price_czk',service.price_czk,'buffer_minutes'$r$,$r$'price_czk',service.price_czk,'price_kind',service.price_kind,'buffer_minutes'$r$);
  execute v_sql;
  v_sql:=pg_get_functiondef('public.go_irl_admin_save_beauty_workspace(uuid,jsonb,timestamptz,text)'::regprocedure);
  if md5(v_sql)<>'7909fb911414a021f9362a603b6fc3de' then raise exception 'Unexpected price-kind base: public.go_irl_admin_save_beauty_workspace(uuid,jsonb,timestamptz,text)';end if;
  if (length(v_sql)-length(replace(v_sql,$r$duration_minutes,price_czk,buffer_minutes,currency,active,sort_order,archived) values$r$,'')))/length($r$duration_minutes,price_czk,buffer_minutes,currency,active,sort_order,archived) values$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$duration_minutes,price_czk,buffer_minutes,currency,active,sort_order,archived) values$r$,$r$duration_minutes,price_czk,price_kind,buffer_minutes,currency,active,sort_order,archived) values$r$);
  if (length(v_sql)-length(replace(v_sql,$r$v_duration,v_price,v_buffer,'CZK',v_active,v_index,false)$r$,'')))/length($r$v_duration,v_price,v_buffer,'CZK',v_active,v_index,false)$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$v_duration,v_price,v_buffer,'CZK',v_active,v_index,false)$r$,$r$v_duration,v_price,v_item->>'price_kind',v_buffer,'CZK',v_active,v_index,false)$r$);
  if (length(v_sql)-length(replace(v_sql,$r$price_czk=excluded.price_czk,buffer_minutes$r$,'')))/length($r$price_czk=excluded.price_czk,buffer_minutes$r$)<>1 then raise exception 'price-kind marker mismatch';end if;
  v_sql:=replace(v_sql,$r$price_czk=excluded.price_czk,buffer_minutes$r$,$r$price_czk=excluded.price_czk,price_kind=coalesce(excluded.price_kind,beauty_professional_services.price_kind),buffer_minutes$r$);
  execute v_sql;
end $patch$;

-- Fail closed for every writer, including legacy clients, until the public quote contract is ready.
create function public.go_irl_guard_beauty_draft_price_profile() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
begin
  if new.publication_state='published' and exists(select 1 from public.beauty_professional_services s where s.profile_id=new.id and s.active and not s.archived and s.price_kind='from') then
    raise exception 'beauty_starting_price_publication_not_ready' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function public.go_irl_guard_beauty_draft_price_profile() from public,anon,authenticated;
create trigger beauty_draft_price_profile_guard before insert or update of publication_state on public.beauty_professional_profiles for each row execute function public.go_irl_guard_beauty_draft_price_profile();
create function public.go_irl_guard_beauty_draft_price_service() returns trigger language plpgsql security definer set search_path=pg_catalog,public as $$
declare v_state text;
begin
  if new.price_kind='from' and new.active and not new.archived then
    select p.publication_state into v_state from public.beauty_professional_profiles p where p.id=new.profile_id for share;
    if v_state='published' then raise exception 'beauty_starting_price_publication_not_ready' using errcode='22023';end if;
  end if;
  return new;
end $$;
revoke all on function public.go_irl_guard_beauty_draft_price_service() from public,anon,authenticated;
create trigger beauty_draft_price_service_guard before insert or update of price_kind,active,archived,profile_id on public.beauty_professional_services for each row execute function public.go_irl_guard_beauty_draft_price_service();
create function public.go_irl_beauty_draft_price_contract() returns integer language sql stable set search_path=pg_catalog as $$ select 1 $$;
revoke all on function public.go_irl_beauty_draft_price_contract() from public,anon;
grant execute on function public.go_irl_beauty_draft_price_contract() to authenticated;
commit;
