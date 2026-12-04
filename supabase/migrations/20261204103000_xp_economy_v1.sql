begin;

-- Nafas XP Economy v1 foundation.
-- This migration is additive and deliberately keeps all reward rules disabled.
-- It is intended for the repository migration chain and MUST NOT be applied to
-- the hosted project until the pending migration chain is reconciled and tested.

alter table public.academic_planner_items
  add column if not exists estimated_minutes integer;

alter table public.academic_planner_items
  drop constraint if exists academic_planner_items_estimated_minutes_check;
alter table public.academic_planner_items
  add constraint academic_planner_items_estimated_minutes_check
  check (estimated_minutes is null or estimated_minutes between 1 and 600);

-- One serialized row per member and local study day. This is the transaction
-- lock used by all recurring award processors to enforce caps under concurrency.
create table if not exists public.progression_daily_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  study_day date not null,
  focus_minutes integer not null default 0 check (focus_minutes between 0 and 300),
  recurring_xp integer not null default 0 check (recurring_xp between 0 and 180),
  task_xp integer not null default 0 check (task_xp between 0 and 40),
  task_count integer not null default 0 check (task_count >= 0),
  quick_task_count integer not null default 0 check (quick_task_count >= 0),
  task_budget_minutes numeric(10,2) not null default 0 check (task_budget_minutes >= 0),
  quality_sessions integer not null default 0 check (quality_sessions >= 0),
  session_goal_count integer not null default 0 check (session_goal_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, study_day)
);
alter table public.progression_daily_counters enable row level security;
drop policy if exists progression_daily_counters_self_read on public.progression_daily_counters;
create policy progression_daily_counters_self_read
  on public.progression_daily_counters for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.progression_daily_counters from anon, authenticated;
grant select on public.progression_daily_counters to authenticated;

-- Signed corrections are separate from the positive-only append-only reward ledger.
create table if not exists public.xp_ledger_adjustments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  delta_points integer not null check (delta_points <> 0),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  source_ledger_id uuid references public.xp_ledger(id) on delete set null,
  actor_id uuid references auth.users(id) on delete set null,
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index if not exists xp_ledger_adjustments_user_time_idx
  on public.xp_ledger_adjustments(user_id, created_at desc);
alter table public.xp_ledger_adjustments enable row level security;
drop policy if exists xp_ledger_adjustments_self_read on public.xp_ledger_adjustments;
create policy xp_ledger_adjustments_self_read
  on public.xp_ledger_adjustments for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.xp_ledger_adjustments from anon, authenticated;
grant select on public.xp_ledger_adjustments to authenticated;

-- Event-specific rules are data-driven but dormant. Points are computed by
-- trusted source processors, never accepted from a client.
insert into public.progression_rule_configs(rule_key, category, enabled, points, eligibility)
values
 ('focus_credit', 'individual_study', false, null, '{"daily_focus_cap_minutes":300,"daily_recurring_cap_xp":180}'::jsonb),
 ('task_completed', 'individual_study', true, null, '{"daily_task_cap_xp":40,"quick_task_cap":3,"requires_estimated_minutes":true}'::jsonb),
 ('session_goal_met', 'individual_study', false, null, '{"daily_max":3,"minimum_credited_minutes":15}'::jsonb),
 ('quality_session', 'individual_study', false, null, '{"minimum_credited_minutes":40,"daily_max":2,"weekly_max":6}'::jsonb),
 ('streak_cycle_completed', 'individual_study', false, null, '{"cycle_hours":48,"minimum_focus_minutes":20}'::jsonb),
 ('achievement_awarded', 'individual_study', true, null, '{"one_time":true}'::jsonb)
on conflict (rule_key) do nothing;

-- The server, not the browser, owns completion timestamps. Reopening and
-- completing again never changes the original estimate or creates another award.
create or replace function private.enforce_planner_completion_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    new.created_at := coalesce(new.created_at, now());
    if new.status = 'completed' then
      new.completed_at := now();
    else
      new.completed_at := null;
    end if;
    return new;
  end if;

  new.id := old.id;
  new.user_id := old.user_id;
  new.created_at := old.created_at;

  if old.status = 'completed' and new.status = 'completed' then
    new.completed_at := old.completed_at;
    new.estimated_minutes := old.estimated_minutes;
  elsif new.status = 'completed' and old.status is distinct from 'completed' then
    new.completed_at := now();
  else
    new.completed_at := null;
  end if;

  return new;
end;
$function$;

drop trigger if exists academic_planner_items_completion_timestamp on public.academic_planner_items;
create trigger academic_planner_items_completion_timestamp
before insert or update of status, completed_at, estimated_minutes
on public.academic_planner_items
for each row execute function private.enforce_planner_completion_timestamp();
revoke all on function private.enforce_planner_completion_timestamp() from public, anon, authenticated;

-- Task XP is granted only when the rule is explicitly enabled by a trusted
-- operator. All amounts, daily budgets and idempotency are calculated here.
create or replace function private.award_planner_task_xp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_counter public.progression_daily_counters%rowtype;
  v_timezone text := 'UTC';
  v_study_day date;
  v_est integer;
  v_base numeric;
  v_dwell numeric := 1;
  v_budget_available numeric;
  v_budget_consumed numeric := 0;
  v_taper numeric := 1;
  v_points integer := 0;
  v_task_index integer;
  v_elapsed numeric;
  v_ledger_id uuid;
begin
  if tg_op <> 'UPDATE' or new.status <> 'completed' or new.item_type not in ('task','homework') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'completed' then
    return new;
  end if;
  if new.estimated_minutes is null then
    return new;
  end if;
  if exists (
    select 1 from public.xp_ledger
    where user_id = new.user_id
      and source_event_type = 'planner.task.completed'
      and source_event_id = new.id
  ) then
    return new;
  end if;

  select * into v_rule
  from public.progression_rule_configs
  where rule_key = 'task_completed'
  for share;
  if not found or not v_rule.enabled then
    return new;
  end if;

  select case
    when exists(select 1 from pg_timezone_names where name = s.timezone) then s.timezone
    else 'UTC'
  end
  into v_timezone
  from public.member_streaks s
  where s.user_id = new.user_id;
  v_timezone := coalesce(v_timezone, 'UTC');
  v_study_day := ((now() at time zone v_timezone) - interval '4 hours')::date;

  insert into public.progression_daily_counters(user_id, study_day)
  values (new.user_id, v_study_day)
  on conflict (user_id, study_day) do nothing;

  select * into v_counter
  from public.progression_daily_counters
  where user_id = new.user_id and study_day = v_study_day
  for update;

  v_est := new.estimated_minutes;
  if v_est < 10 then
    if v_counter.quick_task_count >= 3 then
      update public.progression_daily_counters
      set quick_task_count = quick_task_count + 1, updated_at = now()
      where user_id = new.user_id and study_day = v_study_day;
      return new;
    end if;
    v_base := 1;
    update public.progression_daily_counters
    set quick_task_count = quick_task_count + 1, updated_at = now()
    where user_id = new.user_id and study_day = v_study_day;
  else
    v_task_index := v_counter.task_count + 1;
    v_base := case
      when v_est < 25 then 3
      when v_est < 50 then 7
      when v_est < 90 then 12
      else 18
    end;
    v_taper := case when v_task_index <= 5 then 1 when v_task_index <= 8 then 0.5 else 0 end;
    v_elapsed := greatest(0, extract(epoch from (now() - new.created_at)) / 60.0);
    v_dwell := least(1, v_elapsed / (0.25 * v_est));
    v_budget_available := greatest(0, 90 + 1.5 * v_counter.focus_minutes - v_counter.task_budget_minutes);
    v_budget_consumed := least(v_budget_available, v_est);
    if v_est > 0 then
      v_base := v_base * least(1, v_budget_available / v_est) * v_dwell * v_taper;
    end if;
    update public.progression_daily_counters
    set task_count = task_count + 1,
        task_budget_minutes = task_budget_minutes + v_budget_consumed,
        updated_at = now()
    where user_id = new.user_id and study_day = v_study_day;
  end if;

  v_points := greatest(0, round(v_base)::integer);
  v_points := least(v_points, greatest(0, 40 - v_counter.task_xp));
  v_points := least(v_points, greatest(0, 180 - v_counter.recurring_xp));
  if v_points <= 0 then
    return new;
  end if;

  insert into public.xp_ledger(
    user_id, points, category, source_event_type, source_event_id,
    session_id, reason, rule_key, rule_version, occurred_at
  ) values (
    new.user_id, v_points, 'individual_study', 'planner.task.completed', new.id,
    null, 'Completed: ' || left(new.title, 150), 'task_completed', v_rule.version, now()
  )
  on conflict (user_id, source_event_type, source_event_id) do nothing
  returning id into v_ledger_id;

  if v_ledger_id is not null then
    perform private.evaluate_progression_achievements(new.user_id);
    update public.progression_daily_counters
    set task_xp = task_xp + v_points,
        recurring_xp = recurring_xp + v_points,
        updated_at = now()
    where user_id = new.user_id and study_day = v_study_day;
  end if;
  return new;
end;
$function$;

drop trigger if exists academic_planner_items_award_xp on public.academic_planner_items;
create trigger academic_planner_items_award_xp
after update of status
on public.academic_planner_items
for each row execute function private.award_planner_task_xp();
revoke all on function private.award_planner_task_xp() from public, anon, authenticated;

-- The first enabled achievement family is tied only to paid, server-verified
-- task completions. Other families remain disabled until their event sources exist.
insert into public.achievement_definitions(achievement_key,title,description,eligibility,enabled)
values
 ('tasks_25','{"en":"Task Builder","ar":"منجز المهام"}'::jsonb,'{"en":"Complete 25 eligible tasks.","ar":"أكمل 25 مهمة مؤهلة."}'::jsonb,'{"metric":"tasks_completed","threshold":25,"xp":15}'::jsonb,true),
 ('tasks_100','{"en":"Consistent Finisher","ar":"إنجاز مستمر"}'::jsonb,'{"en":"Complete 100 eligible tasks.","ar":"أكمل 100 مهمة مؤهلة."}'::jsonb,'{"metric":"tasks_completed","threshold":100,"xp":40}'::jsonb,true),
 ('tasks_250','{"en":"Task Expert","ar":"خبير المهام"}'::jsonb,'{"en":"Complete 250 eligible tasks.","ar":"أكمل 250 مهمة مؤهلة."}'::jsonb,'{"metric":"tasks_completed","threshold":250,"xp":80}'::jsonb,true),
 ('tasks_500','{"en":"Task Master","ar":"سيد المهام"}'::jsonb,'{"en":"Complete 500 eligible tasks.","ar":"أكمل 500 مهمة مؤهلة."}'::jsonb,'{"metric":"tasks_completed","threshold":500,"xp":150}'::jsonb,true)
on conflict (achievement_key) do update
set title=excluded.title, description=excluded.description, eligibility=excluded.eligibility, enabled=true;

create or replace function private.evaluate_progression_achievements(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_definition public.achievement_definitions%rowtype;
  v_completed bigint;
  v_threshold bigint;
  v_points integer;
  v_member_achievement_id uuid;
  v_rule_version integer;
begin
  if p_user_id is null then return; end if;
  select count(*) into v_completed
  from public.xp_ledger
  where user_id=p_user_id and source_event_type='planner.task.completed';

  select version into v_rule_version
  from public.progression_rule_configs
  where rule_key='achievement_awarded';

  for v_definition in
    select * from public.achievement_definitions
    where enabled=true and eligibility->>'metric'='tasks_completed'
    order by (eligibility->>'threshold')::bigint
  loop
    v_threshold := nullif(v_definition.eligibility->>'threshold','')::bigint;
    v_points := nullif(v_definition.eligibility->>'xp','')::integer;
    if v_threshold is null or v_points is null or v_points<=0 or v_completed<v_threshold then
      continue;
    end if;

    insert into public.member_achievements(user_id,achievement_id,source_event_type,source_event_id,progress)
    values(p_user_id,v_definition.id,'achievement.threshold',gen_random_uuid(),jsonb_build_object('metric',v_completed,'threshold',v_threshold))
    on conflict(user_id,achievement_id) do nothing
    returning id into v_member_achievement_id;

    if v_member_achievement_id is not null then
      insert into public.xp_ledger(
        user_id,points,category,source_event_type,source_event_id,reason,rule_key,rule_version,occurred_at
      ) values (
        p_user_id,v_points,'individual_study','achievement.awarded',v_member_achievement_id,
        'Achievement: ' || v_definition.achievement_key,'achievement_awarded',coalesce(v_rule_version,1),now()
      )
      on conflict(user_id,source_event_type,source_event_id) do nothing;
    end if;
    v_member_achievement_id := null;
  end loop;
end;
$function$;
revoke all on function private.evaluate_progression_achievements(uuid) from public,anon,authenticated;

-- Level calculations are server-owned and use the exact simulation-tested curve.
create or replace function private.get_progression_level(p_xp bigint)
returns table(
  level integer,
  rank text,
  xp_into_level bigint,
  xp_for_next_level bigint,
  progress_percent integer,
  summit_stars bigint
)
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_remaining numeric := greatest(coalesce(p_xp,0),0);
  v_level integer := 1;
  v_cost numeric;
  v_rank text;
  v_next numeric;
begin
  while v_level < 50 loop
    v_cost := round((85 + 12 * power(v_level::numeric, 1.5)) / 5) * 5;
    if v_remaining < v_cost then exit; end if;
    v_remaining := v_remaining - v_cost;
    v_level := v_level + 1;
  end loop;

  v_rank := case
    when v_level <= 5 then 'Spark'
    when v_level <= 12 then 'Rhythm'
    when v_level <= 20 then 'Focus'
    when v_level <= 30 then 'Flow'
    when v_level <= 40 then 'Depth'
    when v_level <= 49 then 'Mastery'
    else 'Summit'
  end;

  if v_level < 50 then
    v_next := round((85 + 12 * power(v_level::numeric, 1.5)) / 5) * 5;
    return query select v_level, v_rank, floor(v_remaining)::bigint, v_next::bigint,
      least(100, floor(100 * v_remaining / nullif(v_next,0))::integer), 0::bigint;
  else
    return query select 50, v_rank, floor(v_remaining)::bigint, 5000::bigint,
      least(100, floor(100 * v_remaining / 5000)::integer), floor(v_remaining / 5000)::bigint;
  end if;
end;
$function$;
revoke all on function private.get_progression_level(bigint) from public, anon, authenticated;

-- Extend the private, auth-scoped summary without accepting a caller-supplied user id.
drop function if exists public.get_my_progress_summary();
create function public.get_my_progress_summary()
returns table(
  xp_total bigint,
  current_streak bigint,
  longest_streak bigint,
  next_deadline_at timestamptz,
  cycle_hours integer,
  achievements_count bigint,
  level integer,
  rank text,
  xp_into_level bigint,
  xp_for_next_level bigint,
  level_progress_percent integer,
  summit_stars bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_xp bigint;
  v_level record;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select (
    coalesce((select sum(x.points) from public.xp_ledger x where x.user_id=v_user),0)
    + coalesce((select sum(a.delta_points) from public.xp_ledger_adjustments a where a.user_id=v_user),0)
  )::bigint into v_xp;
  select * into v_level from private.get_progression_level(v_xp);
  return query
  select v_xp,
    coalesce((select case when s.next_deadline_at is not null and s.next_deadline_at<=now() then 0 else s.current_streak end
      from public.member_streaks s where s.user_id=v_user),0)::bigint,
    coalesce((select s.longest_streak from public.member_streaks s where s.user_id=v_user),0)::bigint,
    (select case when s.next_deadline_at is not null and s.next_deadline_at<=now() then null else s.next_deadline_at end
      from public.member_streaks s where s.user_id=v_user),
    48,
    coalesce((select count(*) from public.member_achievements a where a.user_id=v_user),0)::bigint,
    v_level.level, v_level.rank, v_level.xp_into_level, v_level.xp_for_next_level,
    v_level.progress_percent, v_level.summit_stars;
end;
$function$;
revoke all on function public.get_my_progress_summary() from public, anon;
grant execute on function public.get_my_progress_summary() to authenticated;

notify pgrst, 'reload schema';
commit;
