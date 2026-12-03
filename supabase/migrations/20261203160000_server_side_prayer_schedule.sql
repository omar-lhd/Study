create extension if not exists pg_cron with schema pg_catalog;

create table if not exists public.study_session_prayer_schedules (
  session_id uuid not null references public.study_sessions(id) on delete cascade,
  prayer_name text not null check(prayer_name in ('Fajr','Dhuhr','Asr','Maghrib','Isha')),
  prayer_at timestamptz not null,
  timezone text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  primary key(session_id,prayer_at)
);
create index if not exists study_session_prayer_due_idx
  on public.study_session_prayer_schedules(prayer_at) where applied_at is null;

alter table public.study_session_prayer_schedules enable row level security;
drop policy if exists study_session_prayer_schedule_read_participants on public.study_session_prayer_schedules;
create policy study_session_prayer_schedule_read_participants
on public.study_session_prayer_schedules for select to authenticated
using(private.is_session_participant(session_id));
revoke all on public.study_session_prayer_schedules from anon,authenticated;
grant select on public.study_session_prayer_schedules to authenticated;

create or replace function public.set_study_session_prayer_schedule(
  p_session_id uuid,p_timezone text,p_entries jsonb
)
returns integer language plpgsql security definer set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_entry jsonb;
  v_name text;
  v_at timestamptz;
  v_count integer:=0;
  v_status text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_session_id is null or p_entries is null or jsonb_typeof(p_entries)<>'array' then
    raise exception 'PRAYER_SCHEDULE_INVALID' using errcode='22023';
  end if;
  if jsonb_array_length(p_entries)>10 then raise exception 'PRAYER_SCHEDULE_INVALID' using errcode='22023'; end if;
  if p_timezone is null or not exists(select 1 from pg_catalog.pg_timezone_names z where z.name=p_timezone) then
    raise exception 'PRAYER_TIMEZONE_INVALID' using errcode='22023';
  end if;
  select s.status into v_status from public.study_sessions s
  where s.id=p_session_id and s.host_id=v_user for update;
  if not found then raise exception 'SESSION_HOST_REQUIRED' using errcode='42501'; end if;
  if v_status not in ('active','paused') then raise exception 'SESSION_NOT_ACTIVE' using errcode='22023'; end if;
  if not exists(select 1 from public.study_session_participants p
    where p.session_id=p_session_id and p.user_id=v_user and p.participant_role='host') then
    raise exception 'SESSION_HOST_REQUIRED' using errcode='42501';
  end if;

  for v_entry in select value from jsonb_array_elements(p_entries) loop
    v_name:=v_entry->>'prayer_name';
    if v_name is null or v_name not in ('Fajr','Dhuhr','Asr','Maghrib','Isha') then
      raise exception 'PRAYER_NAME_INVALID' using errcode='22023';
    end if;
    begin
      v_at:=(v_entry->>'prayer_at')::timestamptz;
    exception when others then
      raise exception 'PRAYER_TIME_INVALID' using errcode='22023';
    end;
    if v_at is null or v_at<=now() or v_at>now()+interval '48 hours' then
      raise exception 'PRAYER_TIME_OUT_OF_RANGE' using errcode='22023';
    end if;
  end loop;

  -- Keep due rows for the cron worker; only replace future, unapplied rows.
  delete from public.study_session_prayer_schedules
  where session_id=p_session_id and applied_at is null and prayer_at>now();
  for v_entry in select value from jsonb_array_elements(p_entries) loop
    v_name:=v_entry->>'prayer_name';
    v_at:=(v_entry->>'prayer_at')::timestamptz;
    insert into public.study_session_prayer_schedules(session_id,prayer_name,prayer_at,timezone,created_by)
    values(p_session_id,v_name,v_at,p_timezone,v_user)
    on conflict(session_id,prayer_at) do update set
      prayer_name=excluded.prayer_name,timezone=excluded.timezone,
      created_by=excluded.created_by,created_at=now(),applied_at=null;
    v_count:=v_count+1;
  end loop;
  return v_count;
end;
$function$;

create or replace function public.apply_due_session_prayer_pauses()
returns integer language plpgsql security definer set search_path=''
as $function$
declare
  v_now timestamptz:=now();
  v_row record;
  v_applied integer:=0;
begin
  for v_row in
    select ps.session_id,ps.prayer_name,ps.prayer_at,ps.timezone,
      s.status,s.running_since
    from public.study_session_prayer_schedules ps
    join public.study_sessions s on s.id=ps.session_id
    where ps.applied_at is null and ps.prayer_at<=v_now
    order by ps.prayer_at,ps.session_id
    for update of ps,s skip locked
  loop
    if v_row.status='active' then
      update public.study_sessions
      set status='paused',
          accumulated_study_seconds=accumulated_study_seconds+
            greatest(0,floor(extract(epoch from(v_now-running_since)))::integer),
          running_since=null,updated_at=v_now
      where id=v_row.session_id and status='active';
      if found then
        insert into public.study_session_events(session_id,actor_id,event_type,payload,occurred_at)
        values(v_row.session_id,null,'session.prayer_pause',
          jsonb_build_object('prayer_name',v_row.prayer_name,'prayer_at',v_row.prayer_at,
            'timezone',v_row.timezone,'source','server_schedule'),v_now);
        v_applied:=v_applied+1;
      end if;
    end if;
    update public.study_session_prayer_schedules set applied_at=v_now
    where session_id=v_row.session_id and prayer_at=v_row.prayer_at and applied_at is null;
  end loop;
  return v_applied;
end;
$function$;

create or replace function private.clear_completed_session_prayer_schedule()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if new.status in ('completed','canceled') and old.status is distinct from new.status then
    delete from public.study_session_prayer_schedules where session_id=new.id and applied_at is null;
  end if;
  return new;
end;
$function$;

drop trigger if exists clear_completed_session_prayer_schedule on public.study_sessions;
create trigger clear_completed_session_prayer_schedule
after update of status on public.study_sessions
for each row execute function private.clear_completed_session_prayer_schedule();

revoke all on function private.clear_completed_session_prayer_schedule() from public,anon,authenticated;
revoke all on function public.set_study_session_prayer_schedule(uuid,text,jsonb) from public,anon;
grant execute on function public.set_study_session_prayer_schedule(uuid,text,jsonb) to authenticated;
revoke all on function public.apply_due_session_prayer_pauses() from public,anon,authenticated;

do $schedule$
declare v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname='study-session-prayer-pause';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('study-session-prayer-pause','* * * * *','select public.apply_due_session_prayer_pauses();');
end;
$schedule$;

do $publication$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='study_session_prayer_schedules') then
    alter publication supabase_realtime add table public.study_session_prayer_schedules;
  end if;
end;
$publication$;

notify pgrst,'reload schema';
