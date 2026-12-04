begin;

-- Shared focus pipeline for solo and group study. All time is derived from
-- server-owned state transitions/attendance intervals; clients never submit XP.
create table if not exists public.progression_weekly_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  quality_sessions integer not null default 0 check (quality_sessions >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.progression_weekly_counters enable row level security;
drop policy if exists progression_weekly_counters_self_read on public.progression_weekly_counters;
create policy progression_weekly_counters_self_read on public.progression_weekly_counters
  for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.progression_weekly_counters from anon,authenticated;
grant select on public.progression_weekly_counters to authenticated;

create table if not exists public.member_streak_cycles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cycle_index bigint not null check (cycle_index > 0),
  window_started_at timestamptz not null,
  window_ends_at timestamptz not null,
  focus_minutes integer not null default 0 check (focus_minutes between 0 and 2880),
  closed_at timestamptz,
  points_awarded integer not null default 0 check (points_awarded >= 0),
  created_at timestamptz not null default now(),
  unique(user_id,cycle_index),
  check(window_ends_at=window_started_at+interval '48 hours')
);
create unique index if not exists member_streak_cycles_one_open_per_user
  on public.member_streak_cycles(user_id) where closed_at is null;
create index if not exists member_streak_cycles_due_idx
  on public.member_streak_cycles(window_ends_at) where closed_at is null;
alter table public.member_streak_cycles enable row level security;
drop policy if exists member_streak_cycles_self_read on public.member_streak_cycles;
create policy member_streak_cycles_self_read on public.member_streak_cycles
  for select to authenticated using ((select auth.uid())=user_id);
revoke all on public.member_streak_cycles from anon,authenticated;
grant select on public.member_streak_cycles to authenticated;

-- Retryable outbox prevents XP calculation failures from rolling back a saved
-- study session. Source identities make retries safe.
create table if not exists public.progression_event_outbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_event_type text not null,
  source_event_id uuid not null,
  payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object'),
  attempts integer not null default 0 check(attempts>=0),
  last_error text,
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists progression_event_outbox_pending_idx
  on public.progression_event_outbox(created_at) where processed_at is null;
alter table public.progression_event_outbox enable row level security;
revoke all on public.progression_event_outbox from anon,authenticated;

-- The first migration created the event rules disabled until both trusted
-- solo and group sources were available. Both sources are now installed below.
update public.progression_rule_configs
set enabled=true, eligibility=eligibility || '{"daily_focus_cap_minutes":300,"daily_recurring_cap_xp":180,"study_day_starts_at":"04:00"}'::jsonb,
    version=version+1, updated_at=now()
where rule_key='focus_credit';
update public.progression_rule_configs
set enabled=true, eligibility=eligibility || '{"cycle_hours":48,"minimum_focus_minutes":20}'::jsonb,
    version=version+1, updated_at=now()
where rule_key='streak_cycle_completed';
update public.progression_rule_configs
set enabled=true, version=version+1, updated_at=now()
where rule_key in ('session_goal_met','quality_session');

create or replace function private.award_focus_credit(
  p_user_id uuid,p_source_event_type text,p_source_event_id uuid,
  p_credited_minutes integer,p_occurred_at timestamptz,p_session_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_counter public.progression_daily_counters%rowtype;
  v_timezone text:='UTC';
  v_day date;
  v_before integer;
  v_after integer;
  v_before_xp numeric;
  v_after_xp numeric;
  v_points integer;
  v_id uuid;
begin
  if p_user_id is null or p_source_event_type is null or p_source_event_id is null
     or p_credited_minutes is null or p_credited_minutes<=0 then return 0; end if;
  select case when exists(select 1 from pg_timezone_names where name=s.timezone) then s.timezone else 'UTC' end
  into v_timezone from public.member_streaks s where s.user_id=p_user_id;
  v_timezone:=coalesce(v_timezone,'UTC');
  v_day:=((coalesce(p_occurred_at,now()) at time zone v_timezone)-interval '4 hours')::date;

  insert into public.progression_daily_counters(user_id,study_day)
  values(p_user_id,v_day) on conflict(user_id,study_day) do nothing;
  select * into v_counter from public.progression_daily_counters
  where user_id=p_user_id and study_day=v_day for update;

  v_before:=v_counter.focus_minutes;
  v_after:=least(300,v_before+p_credited_minutes);
  v_before_xp:=0.8*least(v_before,60)+0.5*least(greatest(v_before-60,0),60)
    +0.3*least(greatest(v_before-120,0),60)+0.1*least(greatest(v_before-180,0),120);
  v_after_xp:=0.8*least(v_after,60)+0.5*least(greatest(v_after-60,0),60)
    +0.3*least(greatest(v_after-120,0),60)+0.1*least(greatest(v_after-180,0),120);
  v_points:=greatest(0,floor(v_after_xp)-floor(v_before_xp))::integer;

  select * into v_rule from public.progression_rule_configs where rule_key='focus_credit' for share;
  if not found or not v_rule.enabled then v_points:=0; end if;
  v_points:=least(v_points,greatest(0,180-v_counter.recurring_xp));

  if v_points>0 then
    insert into public.xp_ledger(
      user_id,points,category,source_event_type,source_event_id,session_id,
      reason,rule_key,rule_version,occurred_at
    ) values (
      p_user_id,v_points,'individual_study',p_source_event_type,p_source_event_id,p_session_id,
      'Focused study time','focus_credit',v_rule.version,coalesce(p_occurred_at,now())
    ) on conflict(user_id,source_event_type,source_event_id) do nothing returning id into v_id;
  end if;

  update public.progression_daily_counters
  set focus_minutes=v_after,
      recurring_xp=recurring_xp+case when v_id is null then 0 else v_points end,
      updated_at=now()
  where user_id=p_user_id and study_day=v_day;
  return case when v_id is null then 0 else v_points end;
end;
$function$;
revoke all on function private.award_focus_credit(uuid,text,uuid,integer,timestamptz,uuid) from public,anon,authenticated;

create or replace function private.close_expired_member_streak_cycles(p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_cycle public.member_streak_cycles%rowtype;
  v_streak public.member_streaks%rowtype;
  v_rule public.progression_rule_configs%rowtype;
  v_next bigint;
  v_points integer;
  v_closed integer:=0;
  v_next_id uuid;
begin
  select * into v_rule from public.progression_rule_configs where rule_key='streak_cycle_completed';
  loop
    select * into v_cycle
    from public.member_streak_cycles c
    where c.closed_at is null and c.window_ends_at<=now()
      and (p_user_id is null or c.user_id=p_user_id)
    order by c.window_ends_at
    limit 1 for update skip locked;
    exit when not found;

    insert into public.member_streaks(user_id,cycle_hours,timezone)
    values(v_cycle.user_id,48,'UTC') on conflict(user_id) do nothing;
    select * into v_streak from public.member_streaks where user_id=v_cycle.user_id for update;

    if v_cycle.focus_minutes>=20 then
      v_next:=v_streak.current_streak+1;
      v_points:=case v_next
        when 3 then 10 when 7 then 20 when 15 then 40 when 30 then 75
        when 60 then 120 when 120 then 200 when 180 then 300
        else case when v_next<5 then 4 when v_next<15 then 6 else 8 end end;
      update public.member_streak_cycles set closed_at=now(),points_awarded=v_points
      where id=v_cycle.id and closed_at is null;
      if found and v_rule.enabled and v_points>0 then
        insert into public.xp_ledger(
          user_id,points,category,source_event_type,source_event_id,reason,rule_key,rule_version,occurred_at
        ) values (
          v_cycle.user_id,v_points,'individual_study','streak.cycle.completed',v_cycle.id,
          'Completed 48-hour consistency cycle','streak_cycle_completed',v_rule.version,v_cycle.window_ends_at
        ) on conflict(user_id,source_event_type,source_event_id) do nothing;
      end if;
      update public.member_streaks
      set current_streak=v_next,longest_streak=greatest(longest_streak,v_next),
          last_qualified_at=v_cycle.window_ends_at,
          next_deadline_at=v_cycle.window_ends_at+interval '48 hours',
          cycle_hours=48,updated_at=now()
      where user_id=v_cycle.user_id;
      insert into public.member_streak_cycles(user_id,cycle_index,window_started_at,window_ends_at)
      values(v_cycle.user_id,v_cycle.cycle_index+1,v_cycle.window_ends_at,v_cycle.window_ends_at+interval '48 hours')
      on conflict(user_id,cycle_index) do nothing;
      perform private.evaluate_progression_achievements(v_cycle.user_id);
    else
      update public.member_streak_cycles set closed_at=now(),points_awarded=0
      where id=v_cycle.id and closed_at is null;
      update public.member_streaks
      set current_streak=0,next_deadline_at=null,cycle_hours=48,updated_at=now()
      where user_id=v_cycle.user_id;
    end if;
    v_closed:=v_closed+1;
  end loop;
  return v_closed;
end;
$function$;
revoke all on function private.close_expired_member_streak_cycles(uuid) from public,anon,authenticated;

create or replace function private.record_member_focus_activity(
  p_user_id uuid,p_source_event_type text,p_source_event_id uuid,
  p_qualified_at timestamptz,p_credited_minutes integer,p_session_id uuid default null
)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_cycle public.member_streak_cycles%rowtype;
  v_index bigint;
  v_at timestamptz:=coalesce(p_qualified_at,now());
  v_focus_enabled boolean:=false;
  v_streak_enabled boolean:=false;
begin
  if p_user_id is null or p_source_event_type is null or p_source_event_id is null
     or p_credited_minutes is null or p_credited_minutes<=0 then return; end if;
  select coalesce((select enabled from public.progression_rule_configs where rule_key='focus_credit'),false) into v_focus_enabled;
  select coalesce((select enabled from public.progression_rule_configs where rule_key='streak_cycle_completed'),false) into v_streak_enabled;
  if not v_focus_enabled and not v_streak_enabled then return; end if;
  if exists(select 1 from public.member_streak_events e where e.user_id=p_user_id
    and e.source_event_type=p_source_event_type and e.source_event_id=p_source_event_id) then return; end if;

  if v_streak_enabled then
    perform private.close_expired_member_streak_cycles(p_user_id);
    insert into public.member_streaks(user_id,cycle_hours,timezone)
    values(p_user_id,48,'UTC') on conflict(user_id) do nothing;

    select * into v_cycle from public.member_streak_cycles
    where user_id=p_user_id and closed_at is null for update;
    if not found then
      select coalesce(max(cycle_index),0)+1 into v_index
      from public.member_streak_cycles where user_id=p_user_id;
      insert into public.member_streak_cycles(user_id,cycle_index,window_started_at,window_ends_at,focus_minutes)
      values(p_user_id,v_index,v_at,v_at+interval '48 hours',p_credited_minutes)
      returning * into v_cycle;
    else
      update public.member_streak_cycles
      set focus_minutes=least(2880,focus_minutes+p_credited_minutes)
      where id=v_cycle.id returning * into v_cycle;
    end if;

    insert into public.member_streak_events(user_id,source_event_type,source_event_id,qualified_at,cycle_number,timezone,grace_applied)
    values(p_user_id,p_source_event_type,p_source_event_id,v_at,v_cycle.cycle_index,'UTC',false)
    on conflict(user_id,source_event_type,source_event_id) do nothing;

    update public.member_streaks
    set last_qualified_at=v_at,next_deadline_at=v_cycle.window_ends_at,cycle_hours=48,updated_at=now()
    where user_id=p_user_id;
  end if;

  if v_focus_enabled or v_streak_enabled then
    perform private.award_focus_credit(p_user_id,p_source_event_type,p_source_event_id,p_credited_minutes,v_at,p_session_id);
    perform private.evaluate_progression_achievements(p_user_id);
  end if;
end;
$function$;
revoke all on function private.record_member_focus_activity(uuid,text,uuid,timestamptz,integer,uuid) from public,anon,authenticated;

create or replace function private.award_session_completion_bonuses(
  p_user_id uuid,p_session_id uuid,p_actual_minutes integer,p_target_minutes integer,p_occurred_at timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_timezone text:='UTC';
  v_day date;
  v_week date;
  v_counter public.progression_daily_counters%rowtype;
  v_weekly public.progression_weekly_counters%rowtype;
  v_goal_rule public.progression_rule_configs%rowtype;
  v_quality_rule public.progression_rule_configs%rowtype;
  v_points integer;
  v_id uuid;
begin
  if p_user_id is null or p_session_id is null or p_actual_minutes is null or p_target_minutes is null then return; end if;
  select case when exists(select 1 from pg_timezone_names where name=s.timezone) then s.timezone else 'UTC' end
  into v_timezone from public.member_streaks s where s.user_id=p_user_id;
  v_timezone:=coalesce(v_timezone,'UTC');
  v_day:=((coalesce(p_occurred_at,now()) at time zone v_timezone)-interval '4 hours')::date;
  v_week:=date_trunc('week',((coalesce(p_occurred_at,now()) at time zone v_timezone)-interval '4 hours'))::date;

  insert into public.progression_daily_counters(user_id,study_day) values(p_user_id,v_day)
  on conflict(user_id,study_day) do nothing;
  select * into v_counter from public.progression_daily_counters
  where user_id=p_user_id and study_day=v_day for update;

  select * into v_goal_rule from public.progression_rule_configs where rule_key='session_goal_met' for share;
  if v_goal_rule.enabled and p_target_minutes>0
     and p_actual_minutes>=greatest(15,ceil(p_target_minutes*0.9)::integer)
     and v_counter.session_goal_count<3 then
    v_points:=case v_counter.session_goal_count when 0 then 6 when 1 then 4 else 2 end;
    v_points:=least(v_points,greatest(0,180-v_counter.recurring_xp));
    if v_points>0 then
      insert into public.xp_ledger(user_id,points,category,source_event_type,source_event_id,session_id,reason,rule_key,rule_version,occurred_at)
      values(p_user_id,v_points,'individual_study','session.goal.met',p_session_id,p_session_id,
        'Met declared study session goal','session_goal_met',v_goal_rule.version,coalesce(p_occurred_at,now()))
      on conflict(user_id,source_event_type,source_event_id) do nothing returning id into v_id;
      if v_id is not null then
        update public.progression_daily_counters set session_goal_count=session_goal_count+1,
          recurring_xp=recurring_xp+v_points,updated_at=now()
        where user_id=p_user_id and study_day=v_day;
      end if;
    end if;
  end if;

  select * into v_counter from public.progression_daily_counters
  where user_id=p_user_id and study_day=v_day for update;
  select * into v_quality_rule from public.progression_rule_configs where rule_key='quality_session' for share;
  if v_quality_rule.enabled and p_actual_minutes>=40 and v_counter.quality_sessions<2 then
    insert into public.progression_weekly_counters(user_id,week_start) values(p_user_id,v_week)
    on conflict(user_id,week_start) do nothing;
    select * into v_weekly from public.progression_weekly_counters
    where user_id=p_user_id and week_start=v_week for update;
    if v_weekly.quality_sessions<6 then
      v_points:=least(6,greatest(0,180-v_counter.recurring_xp));
      v_id:=null;
      if v_points>0 then
        insert into public.xp_ledger(user_id,points,category,source_event_type,source_event_id,session_id,reason,rule_key,rule_version,occurred_at)
        values(p_user_id,v_points,'individual_study','session.quality',p_session_id,p_session_id,
          'Completed a quality study session','quality_session',v_quality_rule.version,coalesce(p_occurred_at,now()))
        on conflict(user_id,source_event_type,source_event_id) do nothing returning id into v_id;
        if v_id is not null then
          update public.progression_daily_counters set quality_sessions=quality_sessions+1,
            recurring_xp=recurring_xp+v_points,updated_at=now()
          where user_id=p_user_id and study_day=v_day;
          update public.progression_weekly_counters set quality_sessions=quality_sessions+1,updated_at=now()
          where user_id=p_user_id and week_start=v_week;
          perform private.evaluate_progression_achievements(p_user_id);
        end if;
      end if;
    end if;
  end if;
end;
$function$;
revoke all on function private.award_session_completion_bonuses(uuid,uuid,integer,integer,timestamptz) from public,anon,authenticated;

-- Expand one-time achievements to meaningful focus, quality, streak and group milestones.
insert into public.achievement_definitions(achievement_key,title,description,eligibility,enabled)
values
 ('focus_10h','{"en":"Focused Starter","ar":"بداية مركزة"}'::jsonb,'{"en":"Accumulate 10 verified focus hours.","ar":"اجمع 10 ساعات تركيز موثقة."}'::jsonb,'{"metric":"focus_minutes_total","threshold":600,"xp":25}'::jsonb,true),
 ('focus_50h','{"en":"Deep Focus","ar":"تركيز عميق"}'::jsonb,'{"en":"Accumulate 50 verified focus hours.","ar":"اجمع 50 ساعة تركيز موثقة."}'::jsonb,'{"metric":"focus_minutes_total","threshold":3000,"xp":75}'::jsonb,true),
 ('focus_100h','{"en":"Century of Focus","ar":"مئة ساعة تركيز"}'::jsonb,'{"en":"Accumulate 100 verified focus hours.","ar":"اجمع 100 ساعة تركيز موثقة."}'::jsonb,'{"metric":"focus_minutes_total","threshold":6000,"xp":150}'::jsonb,true),
 ('streak_7_cycles','{"en":"Steady Rhythm","ar":"إيقاع ثابت"}'::jsonb,'{"en":"Complete 7 qualifying 48-hour cycles.","ar":"أكمل 7 دورات استمرارية مؤهلة."}'::jsonb,'{"metric":"streak_cycles","threshold":7,"xp":25}'::jsonb,true),
 ('streak_30_cycles','{"en":"Lasting Discipline","ar":"انضباط راسخ"}'::jsonb,'{"en":"Complete 30 qualifying 48-hour cycles.","ar":"أكمل 30 دورة استمرارية مؤهلة."}'::jsonb,'{"metric":"streak_cycles","threshold":30,"xp":75}'::jsonb,true),
 ('quality_10','{"en":"Quality Habit","ar":"عادة الإتقان"}'::jsonb,'{"en":"Complete 10 quality study sessions.","ar":"أكمل 10 جلسات مذاكرة عالية الجودة."}'::jsonb,'{"metric":"quality_sessions","threshold":10,"xp":25}'::jsonb,true),
 ('group_10','{"en":"Shared Momentum","ar":"تقدم مشترك"}'::jsonb,'{"en":"Complete 10 verified group study sessions.","ar":"أكمل 10 جلسات مذاكرة جماعية موثقة."}'::jsonb,'{"metric":"group_sessions","threshold":10,"xp":25}'::jsonb,true)
on conflict(achievement_key) do update
set title=excluded.title,description=excluded.description,eligibility=excluded.eligibility,enabled=true;

create or replace function private.evaluate_progression_achievements(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_definition public.achievement_definitions%rowtype;
  v_metric text;
  v_current bigint;
  v_threshold bigint;
  v_points integer;
  v_member_achievement_id uuid;
  v_rule_version integer;
begin
  if p_user_id is null then return; end if;
  select coalesce(version,1) into v_rule_version
  from public.progression_rule_configs where rule_key='achievement_awarded';

  for v_definition in
    select * from public.achievement_definitions where enabled=true
    order by achievement_key
  loop
    v_metric:=v_definition.eligibility->>'metric';
    v_threshold:=nullif(v_definition.eligibility->>'threshold','')::bigint;
    v_points:=nullif(v_definition.eligibility->>'xp','')::integer;
    if v_threshold is null or v_points is null or v_points<=0 then continue; end if;

    v_current:=case v_metric
      when 'tasks_completed' then (
        select count(*) from public.xp_ledger
        where user_id=p_user_id and source_event_type='planner.task.completed'
      )
      when 'focus_minutes_total' then (
        select coalesce(sum(focus_minutes),0) from public.progression_daily_counters where user_id=p_user_id
      )
      when 'quality_sessions' then (
        select count(*) from public.xp_ledger
        where user_id=p_user_id and source_event_type='session.quality'
      )
      when 'streak_cycles' then (
        select count(*) from public.member_streak_cycles
        where user_id=p_user_id and closed_at is not null and focus_minutes>=20
      )
      when 'group_sessions' then (
        select count(*) from public.xp_ledger
        where user_id=p_user_id and source_event_type='group.session.progress'
      )
      else 0 end;
    if v_current<v_threshold then continue; end if;

    insert into public.member_achievements(user_id,achievement_id,source_event_type,source_event_id,progress)
    values(p_user_id,v_definition.id,'achievement.threshold',gen_random_uuid(),
      jsonb_build_object('metric',v_metric,'value',v_current,'threshold',v_threshold))
    on conflict(user_id,achievement_id) do nothing
    returning id into v_member_achievement_id;

    if v_member_achievement_id is not null then
      insert into public.xp_ledger(
        user_id,points,category,source_event_type,source_event_id,reason,rule_key,rule_version,occurred_at
      ) values(
        p_user_id,v_points,'individual_study','achievement.awarded',v_member_achievement_id,
        'Achievement: '||v_definition.achievement_key,'achievement_awarded',coalesce(v_rule_version,1),now()
      ) on conflict(user_id,source_event_type,source_event_id) do nothing;
    end if;
    v_member_achievement_id:=null;
  end loop;
end;
$function$;
revoke all on function private.evaluate_progression_achievements(uuid) from public,anon,authenticated;

-- Server-authoritative state machine for personal sessions. Client timer values
-- are overwritten; only server-measured active intervals enter the XP outbox.
alter table public.personal_study_sessions
  add column if not exists server_status text,
  add column if not exists server_duration_seconds integer not null default 0,
  add column if not exists server_accumulated_seconds integer not null default 0,
  add column if not exists server_started_at timestamptz,
  add column if not exists server_running_since timestamptz,
  add column if not exists server_completed_at timestamptz;

update public.personal_study_sessions
set server_status=coalesce(session_data->>'status','scheduled'),
    server_duration_seconds=greatest(60,least(28800,coalesce((session_data->>'durationMinutes')::integer,60)*60)),
    server_accumulated_seconds=0,
    server_started_at=case when session_data->>'startedAt' is not null then now() else null end,
    server_running_since=case when session_data->>'status'='active' then now() else null end,
    server_completed_at=case when session_data->>'status' in ('completed','canceled') then now() else null end
where server_status is null;

alter table public.personal_study_sessions
  alter column server_status set not null,
  add constraint personal_study_sessions_server_status_check
    check(server_status in ('scheduled','active','paused','completed','canceled')),
  add constraint personal_study_sessions_server_duration_check
    check(server_duration_seconds between 60 and 28800),
  add constraint personal_study_sessions_server_accumulated_check
    check(server_accumulated_seconds between 0 and server_duration_seconds);

create or replace function private.track_personal_session_server_time()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_status text;
  v_old_seconds integer:=0;
  v_new_seconds integer:=0;
  v_delta_minutes integer:=0;
  v_duration integer;
  v_now timestamptz:=now();
  v_event_id uuid;
begin
  v_status:=new.session_data->>'status';
  if v_status not in ('scheduled','active','paused','completed','canceled') then
    raise exception 'PERSONAL_SESSION_STATUS_INVALID' using errcode='22023';
  end if;

  if tg_op='INSERT' then
    begin v_duration:=coalesce((new.session_data->>'durationMinutes')::integer,60)*60;
    exception when others then raise exception 'PERSONAL_SESSION_DURATION_INVALID' using errcode='22023'; end;
    if v_duration not between 60 and 28800 then raise exception 'PERSONAL_SESSION_DURATION_INVALID' using errcode='22023'; end if;
    if v_status='active' then
      perform 1 from public.profiles where id=new.user_id for update;
      if exists(select 1 from public.personal_study_sessions p where p.user_id=new.user_id and p.server_status='active' and p.session_id<>new.session_id)
         or exists(select 1 from public.study_session_participants p join public.study_sessions ss on ss.id=p.session_id
           where p.user_id=new.user_id and p.attendance_state='present' and ss.status='active') then
        raise exception 'FOCUS_SESSION_ALREADY_ACTIVE' using errcode='55000';
      end if;
    end if;
    new.server_duration_seconds:=v_duration;
    new.server_accumulated_seconds:=0;
    new.server_started_at:=null;
    new.server_running_since:=null;
    new.server_completed_at:=null;
    new.server_status:=v_status;
    if v_status='active' then
      new.server_started_at:=v_now; new.server_running_since:=v_now;
    elsif v_status in ('completed','canceled') then
      new.server_completed_at:=v_now;
    end if;
    if v_status not in ('completed','canceled') then
      new.session_data:=jsonb_set(new.session_data,'{accumulatedMs}','0'::jsonb,true);
      new.session_data:=jsonb_set(new.session_data,'{startedAt}',coalesce(to_jsonb((extract(epoch from new.server_started_at)*1000)::bigint),'null'::jsonb),true);
      new.session_data:=jsonb_set(new.session_data,'{runningSince}',coalesce(to_jsonb((extract(epoch from new.server_running_since)*1000)::bigint),'null'::jsonb),true);
    end if;
    return new;
  end if;

  new.user_id:=old.user_id;
  new.session_id:=old.session_id;
  new.created_at:=old.created_at;
  new.server_duration_seconds:=old.server_duration_seconds;
  v_old_seconds:=old.server_accumulated_seconds;
  v_new_seconds:=v_old_seconds;
  new.server_status:=old.server_status;
  new.server_accumulated_seconds:=old.server_accumulated_seconds;
  new.server_started_at:=old.server_started_at;
  new.server_running_since:=old.server_running_since;
  new.server_completed_at:=old.server_completed_at;

  if old.server_status in ('completed','canceled') and v_status<>old.server_status then
    raise exception 'PERSONAL_SESSION_TERMINAL' using errcode='55000';
  end if;

  if old.server_status<>'active' and v_status='active' then
    -- Serialize start/resume decisions per member and prevent concurrent personal
    -- timers or a personal timer overlapping an active shared study session.
    perform 1 from public.profiles where id=new.user_id for update;
    if exists(select 1 from public.personal_study_sessions p where p.user_id=new.user_id
      and p.server_status='active' and p.session_id<>new.session_id) then
      raise exception 'FOCUS_SESSION_ALREADY_ACTIVE' using errcode='55000';
    end if;
    if exists(select 1 from public.study_session_participants p
      join public.study_sessions s on s.id=p.session_id
      where p.user_id=new.user_id and p.attendance_state='present' and s.status='active') then
      raise exception 'FOCUS_SESSION_ALREADY_ACTIVE' using errcode='55000';
    end if;
  end if;

  if old.server_status='scheduled' and v_status='active' then
    new.server_status:='active';
    new.server_started_at:=v_now;
    new.server_running_since:=v_now;
  elsif old.server_status='scheduled' and v_status='canceled' then
    new.server_status:='canceled'; new.server_completed_at:=v_now; new.server_running_since:=null;
  elsif old.server_status='active' and v_status in ('paused','completed') then
    v_new_seconds:=least(old.server_duration_seconds,
      old.server_accumulated_seconds+greatest(0,floor(extract(epoch from(v_now-old.server_running_since)))::integer));
    v_delta_minutes:=greatest(0,floor(v_new_seconds/60.0)::integer-floor(v_old_seconds/60.0)::integer);
    new.server_accumulated_seconds:=v_new_seconds;
    new.server_status:=v_status;
    new.server_running_since:=null;
    if v_status='completed' then new.server_completed_at:=v_now; end if;
  elsif old.server_status='paused' and v_status='active' then
    new.server_status:='active'; new.server_running_since:=v_now;
  elsif old.server_status='paused' and v_status='completed' then
    new.server_status:='completed'; new.server_completed_at:=v_now; new.server_running_since:=null;
  elsif v_status=old.server_status then
    new.server_status:=old.server_status;
    new.server_accumulated_seconds:=old.server_accumulated_seconds;
    new.server_started_at:=old.server_started_at;
    new.server_running_since:=old.server_running_since;
    new.server_completed_at:=old.server_completed_at;
  else
    raise exception 'PERSONAL_SESSION_TRANSITION_INVALID' using errcode='55000';
  end if;

  if old.server_status not in ('completed','canceled') then
    new.session_data:=jsonb_set(new.session_data,'{status}',to_jsonb(new.server_status),true);
    new.session_data:=jsonb_set(new.session_data,'{durationMinutes}',to_jsonb(new.server_duration_seconds/60),true);
    new.session_data:=jsonb_set(new.session_data,'{accumulatedMs}',to_jsonb(new.server_accumulated_seconds::bigint*1000),true);
    new.session_data:=jsonb_set(new.session_data,'{startedAt}',coalesce(to_jsonb((extract(epoch from new.server_started_at)*1000)::bigint),'null'::jsonb),true);
    new.session_data:=jsonb_set(new.session_data,'{runningSince}',coalesce(to_jsonb((extract(epoch from new.server_running_since)*1000)::bigint),'null'::jsonb),true);
    new.session_data:=jsonb_set(new.session_data,'{endedAt}',coalesce(to_jsonb((extract(epoch from new.server_completed_at)*1000)::bigint),'null'::jsonb),true);
    new.session_data:=jsonb_set(new.session_data,'{updatedAt}',to_jsonb((extract(epoch from v_now)*1000)::bigint),true);
  else
    new.session_data:=old.session_data;
  end if;
  if v_delta_minutes>0 or (old.server_status in ('active','paused') and v_status='completed') then
    v_event_id:=gen_random_uuid();
    insert into public.progression_event_outbox(user_id,source_event_type,source_event_id,payload)
    values(new.user_id,'personal.session.progress',v_event_id,jsonb_build_object(
      'session_id',new.session_id,'credited_minutes',v_delta_minutes,
      'actual_minutes',floor(new.server_accumulated_seconds/60.0)::integer,
      'target_minutes',floor(new.server_duration_seconds/60.0)::integer,
      'session_completed',v_status='completed'
    )) on conflict(user_id,source_event_type,source_event_id) do nothing;
  end if;
  return new;
end;
$function$;
drop trigger if exists personal_study_sessions_server_time on public.personal_study_sessions;
create trigger personal_study_sessions_server_time
before insert or update on public.personal_study_sessions
for each row execute function private.track_personal_session_server_time();
revoke all on function private.track_personal_session_server_time() from public,anon,authenticated;

-- Prevent joining/resuming a shared session while a personal timer is running.
create or replace function private.prevent_group_personal_focus_overlap()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if new.attendance_state='present'
     and (tg_op='INSERT' or old.attendance_state is distinct from new.attendance_state) then
    perform 1 from public.profiles where id=new.user_id for update;
    if exists(select 1 from public.personal_study_sessions p
      where p.user_id=new.user_id and p.server_status='active')
       or exists(select 1 from public.study_session_participants other_p
         join public.study_sessions other_s on other_s.id=other_p.session_id
         where other_p.user_id=new.user_id and other_p.session_id<>new.session_id
           and other_p.attendance_state='present' and other_s.status='active') then
      raise exception 'FOCUS_SESSION_ALREADY_ACTIVE' using errcode='55000';
    end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists prevent_group_personal_focus_overlap on public.study_session_participants;
create trigger prevent_group_personal_focus_overlap
before insert or update of attendance_state on public.study_session_participants
for each row execute function private.prevent_group_personal_focus_overlap();
revoke all on function private.prevent_group_personal_focus_overlap() from public,anon,authenticated;

create or replace function private.prevent_group_resume_personal_focus_overlap()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user_id uuid;
begin
  if new.status='active' and old.status is distinct from new.status then
    for v_user_id in select p.user_id from public.study_session_participants p
      where p.session_id=new.id and p.attendance_state='present' loop
      perform 1 from public.profiles where id=v_user_id for update;
      if exists(select 1 from public.personal_study_sessions ps
        where ps.user_id=v_user_id and ps.server_status='active')
         or exists(select 1 from public.study_session_participants other_p
           join public.study_sessions other_s on other_s.id=other_p.session_id
           where other_p.user_id=v_user_id and other_p.session_id<>new.id
             and other_p.attendance_state='present' and other_s.status='active') then
        raise exception 'FOCUS_SESSION_ALREADY_ACTIVE' using errcode='55000';
      end if;
    end loop;
  end if;
  return new;
end;
$function$;
drop trigger if exists prevent_group_resume_personal_focus_overlap on public.study_sessions;
create trigger prevent_group_resume_personal_focus_overlap
before update of status on public.study_sessions
for each row execute function private.prevent_group_resume_personal_focus_overlap();
revoke all on function private.prevent_group_resume_personal_focus_overlap() from public,anon,authenticated;

-- Record server-owned active timer intervals for group sessions, then intersect
-- them with participant presence so paused or absent time is never credited.
create table if not exists public.study_session_focus_intervals (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.study_sessions(id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  created_at timestamptz not null default now(),
  check(ended_at>started_at)
);
create index if not exists study_session_focus_intervals_session_idx
  on public.study_session_focus_intervals(session_id,started_at,ended_at);
alter table public.study_session_focus_intervals enable row level security;
revoke all on public.study_session_focus_intervals from anon,authenticated;

create or replace function private.capture_group_focus_interval()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare v_end timestamptz;
begin
  if old.status='active' and old.running_since is not null
     and (new.status is distinct from old.status or new.running_since is distinct from old.running_since) then
    v_end:=coalesce(new.ended_at,now());
    if v_end>old.running_since then
      insert into public.study_session_focus_intervals(session_id,started_at,ended_at)
      values(old.id,old.running_since,v_end);
    end if;
  end if;
  return new;
end;
$function$;
drop trigger if exists study_sessions_capture_focus_interval on public.study_sessions;
create trigger study_sessions_capture_focus_interval
before update of status,running_since on public.study_sessions
for each row execute function private.capture_group_focus_interval();
revoke all on function private.capture_group_focus_interval() from public,anon,authenticated;

create or replace function private.enqueue_completed_group_focus_xp()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_event_at timestamptz:=coalesce(new.ended_at,now());
  v_part record;
begin
  if new.status<>'completed' or old.status is not distinct from new.status or new.session_type<>'group' then
    return new;
  end if;

  for v_part in
    select merged.user_id,
      floor(sum(extract(epoch from upper(merged.active_range)-lower(merged.active_range)))/60)::integer as credited_minutes
    from (
      select p.user_id, unnest(range_agg(tstzrange(
        greatest(i.joined_at,f.started_at),
        least(coalesce(i.left_at,v_event_at),f.ended_at),
        '[)'
      ))) as active_range
      from public.study_session_participants p
      join public.study_session_intervals i on i.participant_id=p.id and i.session_id=p.session_id
      join public.study_session_focus_intervals f on f.session_id=p.session_id
      where p.session_id=new.id
        and least(coalesce(i.left_at,v_event_at),f.ended_at)>greatest(i.joined_at,f.started_at)
      group by p.user_id
    ) merged
    group by merged.user_id
  loop
    if v_part.credited_minutes>0 then
      insert into public.progression_event_outbox(user_id,source_event_type,source_event_id,payload)
      values(v_part.user_id,'group.session.progress',new.id,jsonb_build_object(
        'session_id',new.id,'credited_minutes',v_part.credited_minutes,
        'actual_minutes',v_part.credited_minutes,
        'target_minutes',greatest(0,floor(new.planned_duration_seconds/60.0)::integer),
        'session_completed',true
      )) on conflict(user_id,source_event_type,source_event_id) do nothing;
    end if;
  end loop;
  return new;
end;
$function$;
drop trigger if exists study_sessions_enqueue_group_focus_xp on public.study_sessions;
create trigger study_sessions_enqueue_group_focus_xp
after update of status on public.study_sessions
for each row
when (new.status='completed' and old.status is distinct from new.status)
execute function private.enqueue_completed_group_focus_xp();
revoke all on function private.enqueue_completed_group_focus_xp() from public,anon,authenticated;

create or replace function private.process_progression_event_outbox()
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_event public.progression_event_outbox%rowtype;
  v_done integer:=0;
begin
  for v_event in
    select * from public.progression_event_outbox
    where processed_at is null
    order by created_at
    limit 100
    for update skip locked
  loop
    begin
      if coalesce((v_event.payload->>'credited_minutes')::integer,0)>0 then
        perform private.record_member_focus_activity(
          v_event.user_id,v_event.source_event_type,v_event.source_event_id,
          v_event.created_at,(v_event.payload->>'credited_minutes')::integer,
          nullif(v_event.payload->>'session_id','')::uuid
        );
      end if;
      if coalesce((v_event.payload->>'session_completed')::boolean,false) then
        perform private.award_session_completion_bonuses(
          v_event.user_id,
          nullif(v_event.payload->>'session_id','')::uuid,
          coalesce((v_event.payload->>'actual_minutes')::integer,0),
          coalesce((v_event.payload->>'target_minutes')::integer,0),
          v_event.created_at
        );
      end if;
      update public.progression_event_outbox
      set processed_at=now(),last_error=null
      where id=v_event.id;
      v_done:=v_done+1;
    exception when others then
      update public.progression_event_outbox
      set attempts=attempts+1,last_error=left(sqlerrm,500)
      where id=v_event.id;
    end;
  end loop;
  return v_done;
end;
$function$;
revoke all on function private.process_progression_event_outbox() from public,anon,authenticated;

-- Replace the legacy per-session streak increment. Streaks now advance only
-- when a full anchored 48-hour window closes with at least 20 focus minutes.
create or replace function private.process_completed_group_session_progress()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_min_seconds integer;
  v_event_at timestamptz;
  v_part record;
begin
  if new.status<>'completed' or old.status is not distinct from new.status then return new; end if;
  select * into v_rule from public.progression_rule_configs where rule_key='group_participation' for share;
  if not found or not v_rule.enabled then return new; end if;
  begin v_min_seconds:=nullif(v_rule.eligibility->>'min_attendance_seconds','')::integer;
  exception when others then return new; end;
  if v_min_seconds is null or v_min_seconds<1 then return new; end if;
  v_event_at:=coalesce(new.ended_at,now());

  for v_part in
    select p.user_id,
      coalesce(sum(greatest(0,floor(extract(epoch from(coalesce(i.left_at,v_event_at)-i.joined_at)))::integer)),0)::integer as attendance_seconds
    from public.study_session_participants p
    left join public.study_session_intervals i on i.session_id=p.session_id and i.participant_id=p.id
    where p.session_id=new.id group by p.user_id
  loop
    if v_part.attendance_seconds>=v_min_seconds and v_rule.points is not null and v_rule.points>0 then
      perform private.record_xp_reward(v_part.user_id,'group_participation','study_session.completed',
        new.id,'Completed shared study session',new.id,null);
    end if;
  end loop;
  return new;
end;
$function$;
revoke all on function private.process_completed_group_session_progress() from public,anon,authenticated;

-- Close completed 48-hour windows and retry pending XP outbox rows every minute.
do $schedule$
declare v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname='nafas-xp-streak-closer';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('nafas-xp-streak-closer','* * * * *','select private.close_expired_member_streak_cycles(null);');
  select jobid into v_job_id from cron.job where jobname='nafas-xp-outbox-worker';
  if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
  perform cron.schedule('nafas-xp-outbox-worker','* * * * *','select private.process_progression_event_outbox();');
end
$schedule$;

notify pgrst,'reload schema';
commit;
