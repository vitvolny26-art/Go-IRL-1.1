begin;
do $kind$
declare d text;
begin
 select pg_get_constraintdef(oid) into d from pg_constraint where conrelid='public.event_notifications'::regclass and conname='event_notifications_kind_check';
 if d is null then raise exception 'notification_kind_constraint_missing'; end if;
 if position('activity.coach_interest' in d)=0 then
   if position('activity.organizer_join_alert' in d)=0 then raise exception 'notification_kind_constraint_changed'; end if;
   d := replace(d, '''activity.organizer_join_alert''', '''activity.organizer_join_alert'', ''activity.coach_interest''');
   alter table public.event_notifications drop constraint event_notifications_kind_check;
   execute 'alter table public.event_notifications add constraint event_notifications_kind_check ' || d;
 end if;
end;
$kind$;
create or replace function public.go_irl_queue_coach_interest()
returns trigger language plpgsql security definer set search_path = '' as $fn$
declare a public.activities%rowtype;
begin
 if new.request_type <> 'participant_interest' or new.status <> 'pending' then return new; end if;
 if tg_op = 'UPDATE' and old.status = 'pending' then return new; end if;
 select * into a from public.activities where id=new.activity_id;
 if not found or a.organizer_key = new.requester_user_key then return new; end if;
 if not exists (select 1 from public.activity_members m where m.activity_id=new.activity_id and m.user_key=new.requester_user_key and m.status='joined') then return new; end if;
 insert into public.event_notifications(user_key,activity_id,kind,payload,delivery_key)
 values(a.organizer_key,new.activity_id,'activity.coach_interest',public.go_irl_event_snapshot(a)||jsonb_build_object('deliveryMode','private_dm'),'coach-interest:'||new.activity_id::text||':'||new.requester_user_key)
 on conflict(delivery_key) do nothing;
 return new;
end;
$fn$;
revoke execute on function public.go_irl_queue_coach_interest() from public, anon, authenticated;
drop trigger if exists coach_requests_queue_interest on public.coach_requests;
create trigger coach_requests_queue_interest after insert or update of status on public.coach_requests for each row execute function public.go_irl_queue_coach_interest();
-- Reuse the existing private Telegram claim policy.
do $claim$
declare d text; n text;
begin
 select pg_get_functiondef('public.go_irl_claim_event_notifications(text[],integer,integer)'::regprocedure) into d;
 if position('activity.coach_interest' in d)=0 then
 n := replace(d, 'notification.kind = ''activity.organizer_join_alert''', 'notification.kind in (''activity.organizer_join_alert'', ''activity.coach_interest'')');
 n := regexp_replace(n, '(''post_event.participant_confirmation'',[[:space:]]*''activity.organizer_join_alert'')', '\1, ''activity.coach_interest''', 'g');
 if n not like '%notification.kind in (''activity.organizer_join_alert'', ''activity.coach_interest'')%' then raise exception 'private_telegram_guard_missing'; end if;
 if n=d then raise exception 'notification_claim_contract_changed'; end if;
 execute n;
 end if;
end;
$claim$;
notify pgrst, 'reload schema';
commit;
