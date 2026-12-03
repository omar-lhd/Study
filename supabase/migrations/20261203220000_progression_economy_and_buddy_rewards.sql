begin;

-- Nafas progression economy v1.
-- Group attendance: 15 XP per completed session with >=15 verified minutes,
-- capped at 3 awards per rolling 24 hours (45 XP maximum/day).
-- The 48-hour streak is based on the same verified qualifying attendance.
-- Solo rewards remain disabled until solo start/pause/end timestamps are
-- server-authoritative; a client-supplied elapsed duration is not trusted.

update public.progression_rule_configs
set enabled=true,
    points=15,
    eligibility='{"min_attendance_seconds":900,"track_streak":true,"daily_cap":3,"cap_window_hours":24}'::jsonb,
    version=version+1,
    updated_at=now()
where rule_key='group_participation';

-- Replace the dormant group completion processor with a capped, idempotent rule.
create or replace function private.process_completed_group_session_progress()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_min_seconds integer;
  v_daily_cap integer;
  v_window_hours integer;
  v_track_streak boolean;
  v_event_at timestamptz;
  v_awards integer;
  v_part record;
begin
  if new.status<>'completed' or old.status is not distinct from new.status then return new; end if;
  select * into v_rule from public.progression_rule_configs where rule_key='group_participation' for share;
  if not found or not v_rule.enabled then return new; end if;

  v_min_seconds:=coalesce(nullif(v_rule.eligibility->>'min_attendance_seconds','')::integer,900);
  v_daily_cap:=coalesce(nullif(v_rule.eligibility->>'daily_cap','')::integer,3);
  v_window_hours:=coalesce(nullif(v_rule.eligibility->>'cap_window_hours','')::integer,24);
  v_track_streak:=coalesce((v_rule.eligibility->>'track_streak')::boolean,false);
  if v_min_seconds<1 or v_daily_cap<1 or v_window_hours<1 then return new; end if;
  v_event_at:=coalesce(new.ended_at,now());

  for v_part in
    select p.user_id,
      coalesce(sum(greatest(0,floor(extract(epoch from(coalesce(i.left_at,v_event_at)-i.joined_at)))::integer)),0)::integer as attendance_seconds
    from public.study_session_participants p
    left join public.study_session_intervals i
      on i.session_id=p.session_id and i.participant_id=p.id
    where p.session_id=new.id
    group by p.user_id
  loop
    if v_part.attendance_seconds<v_min_seconds then continue; end if;

    select count(*)::integer into v_awards
    from public.xp_ledger x
    where x.user_id=v_part.user_id
      and x.category='group_participation'
      and x.occurred_at>=clock_timestamp()-make_interval(hours=>v_window_hours);

    if v_rule.points is not null and v_rule.points>0 and v_awards<v_daily_cap then
      perform private.record_xp_reward(
        v_part.user_id,'group_participation','study_session.completed',new.id,
        'Verified shared study session (15+ minutes)',new.id,null
      );
    end if;

    if v_track_streak then
      perform private.record_member_streak_event(
        v_part.user_id,'study_session.completed',new.id,v_event_at,'UTC'
      );
    end if;
  end loop;
  return new;
end;
$function$;
revoke all on function private.process_completed_group_session_progress() from public,anon,authenticated;

-- Shared levels use deterministic thresholds. Level 1 starts at zero XP.
create or replace function public.get_progression_level(p_xp bigint)
returns integer
language sql immutable
set search_path=''
as $function$
  select case
    when coalesce(p_xp,0)>=3200 then 10
    when coalesce(p_xp,0)>=2500 then 9
    when coalesce(p_xp,0)>=1900 then 8
    when coalesce(p_xp,0)>=1400 then 7
    when coalesce(p_xp,0)>=1000 then 6
    when coalesce(p_xp,0)>=700 then 5
    when coalesce(p_xp,0)>=450 then 4
    when coalesce(p_xp,0)>=250 then 3
    when coalesce(p_xp,0)>=100 then 2
    else 1
  end
$function$;
revoke all on function public.get_progression_level(bigint) from public,anon;
grant execute on function public.get_progression_level(bigint) to authenticated;

-- Achievements are server-awarded from the append-only ledger and 48-hour streak events.
insert into public.achievement_definitions(achievement_key,title,description,eligibility,enabled)
values
 ('first_shared_session','{"en":"First shared session","ar":"أول جلسة جماعية"}','{"en":"Complete your first verified shared study session.","ar":"أكمل أول جلسة مذاكرة جماعية موثقة."}','{"group_sessions":1}'::jsonb,true),
 ('ten_shared_sessions','{"en":"Study regular","ar":"مواظب على المذاكرة"}','{"en":"Complete ten verified shared study sessions.","ar":"أكمل عشر جلسات مذاكرة جماعية موثقة."}','{"group_sessions":10}'::jsonb,true),
 ('five_hundred_xp','{"en":"Five hundred XP","ar":"٥٠٠ نقطة خبرة"}','{"en":"Earn 500 lifetime XP.","ar":"اجمع ٥٠٠ نقطة خبرة إجمالية."}','{"lifetime_xp":500}'::jsonb,true),
 ('seven_cycle_streak','{"en":"Seven-cycle streak","ar":"تتابع سبع دورات"}','{"en":"Reach seven consecutive 48-hour study cycles.","ar":"حقق سبع دورات مذاكرة متتالية، مدة كل منها ٤٨ ساعة."}','{"streak_cycles":7}'::jsonb,true)
on conflict(achievement_key) do update
set title=excluded.title,description=excluded.description,eligibility=excluded.eligibility,enabled=true,updated_at=now();

create or replace function private.award_progression_achievements_from_xp()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_total bigint;
  v_sessions bigint;
  v_achievement record;
begin
  select coalesce(sum(points),0) into v_total from public.xp_ledger where user_id=new.user_id;
  select count(*) into v_sessions from public.xp_ledger
  where user_id=new.user_id and category='group_participation';

  for v_achievement in
    select id,achievement_key from public.achievement_definitions where enabled=true
      and ((achievement_key='first_shared_session' and v_sessions>=1)
        or (achievement_key='ten_shared_sessions' and v_sessions>=10)
        or (achievement_key='five_hundred_xp' and v_total>=500))
  loop
    insert into public.member_achievements(user_id,achievement_id,source_event_type,source_event_id,progress)
    values(new.user_id,v_achievement.id,'achievement_awarded',v_achievement.id,
      jsonb_build_object('xp_total',v_total,'group_sessions',v_sessions))
    on conflict(user_id,achievement_id) do nothing;
  end loop;
  return new;
end;
$function$;
revoke all on function private.award_progression_achievements_from_xp() from public,anon,authenticated;
drop trigger if exists award_progression_achievements_from_xp on public.xp_ledger;
create trigger award_progression_achievements_from_xp
after insert on public.xp_ledger
for each row execute function private.award_progression_achievements_from_xp();

create or replace function private.award_progression_streak_achievement()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare v_achievement uuid;
begin
  if new.cycle_number<7 then return new; end if;
  select id into v_achievement from public.achievement_definitions
  where achievement_key='seven_cycle_streak' and enabled=true;
  if v_achievement is not null then
    insert into public.member_achievements(user_id,achievement_id,source_event_type,source_event_id,progress)
    values(new.user_id,v_achievement,'achievement_awarded',v_achievement,
      jsonb_build_object('streak_cycles',new.cycle_number))
    on conflict(user_id,achievement_id) do nothing;
  end if;
  return new;
end;
$function$;
revoke all on function private.award_progression_streak_achievement() from public,anon,authenticated;
drop trigger if exists award_progression_streak_achievement on public.member_streak_events;
create trigger award_progression_streak_achievement
after insert on public.member_streak_events
for each row execute function private.award_progression_streak_achievement();

-- Redeemable profile cosmetics. XP remains lifetime-earned; available balance
-- is lifetime XP less the cost of one-time reward claims.
create table if not exists public.progression_reward_catalog (
  reward_key text primary key,
  reward_type text not null check(reward_type in ('profile_title','profile_badge')),
  title jsonb not null check(jsonb_typeof(title)='object'),
  description jsonb not null check(jsonb_typeof(description)='object'),
  cost_xp integer not null check(cost_xp>0),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.member_reward_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_key text not null references public.progression_reward_catalog(reward_key),
  cost_xp integer not null check(cost_xp>0),
  claimed_at timestamptz not null default now(),
  unique(user_id,reward_key)
);
alter table public.progression_reward_catalog enable row level security;
alter table public.member_reward_claims enable row level security;
drop policy if exists progression_reward_catalog_enabled_read on public.progression_reward_catalog;
create policy progression_reward_catalog_enabled_read on public.progression_reward_catalog
for select to authenticated using(enabled=true);
drop policy if exists member_reward_claims_self_read on public.member_reward_claims;
create policy member_reward_claims_self_read on public.member_reward_claims
for select to authenticated using(user_id=(select auth.uid()));
revoke all on public.progression_reward_catalog,public.member_reward_claims from anon,authenticated;
grant select on public.progression_reward_catalog,public.member_reward_claims to authenticated;

insert into public.progression_reward_catalog(reward_key,reward_type,title,description,cost_xp,enabled)
values
 ('focused_title','profile_title','{"en":"Focused","ar":"مركّز"}','{"en":"A profile title earned through steady study.","ar":"لقب للملف الشخصي يُكتسب بالمواظبة على المذاكرة."}',150,true),
 ('scholar_badge','profile_badge','{"en":"Scholar","ar":"باحث"}','{"en":"A profile badge for committed learners.","ar":"شارة للمتعلمين الملتزمين."}',300,true),
 ('bookworm_badge','profile_badge','{"en":"Bookworm","ar":"محب الكتب"}','{"en":"A badge for sustained learning effort.","ar":"شارة للاستمرار في التعلم."}',500,true)
on conflict(reward_key) do update
set reward_type=excluded.reward_type,title=excluded.title,description=excluded.description,cost_xp=excluded.cost_xp,enabled=true;

alter table public.profiles
  add column if not exists equipped_progression_reward text
  references public.progression_reward_catalog(reward_key) on delete set null;
grant select(equipped_progression_reward) on public.profiles to authenticated;

create or replace function public.claim_progression_reward(p_reward_key text)
returns public.member_reward_claims
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_reward public.progression_reward_catalog%rowtype;
  v_claim public.member_reward_claims%rowtype;
  v_earned bigint;
  v_spent bigint;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_reward_key is null then raise exception 'REWARD_NOT_FOUND' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext(v_user::text));
  select * into v_reward from public.progression_reward_catalog
  where reward_key=p_reward_key and enabled=true for update;
  if not found then raise exception 'REWARD_NOT_FOUND'; end if;
  if exists(select 1 from public.member_reward_claims where user_id=v_user and reward_key=p_reward_key) then
    raise exception 'REWARD_ALREADY_CLAIMED';
  end if;
  select coalesce(sum(points),0) into v_earned from public.xp_ledger where user_id=v_user;
  select coalesce(sum(cost_xp),0) into v_spent from public.member_reward_claims where user_id=v_user;
  if v_earned-v_spent<v_reward.cost_xp then raise exception 'INSUFFICIENT_XP'; end if;
  insert into public.member_reward_claims(user_id,reward_key,cost_xp)
  values(v_user,p_reward_key,v_reward.cost_xp) returning * into v_claim;
  return v_claim;
end;
$function$;
revoke all on function public.claim_progression_reward(text) from public,anon;
grant execute on function public.claim_progression_reward(text) to authenticated;

create or replace function public.equip_progression_reward(p_reward_key text)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare v_user uuid:=auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_reward_key is not null and not exists(
    select 1 from public.member_reward_claims where user_id=v_user and reward_key=p_reward_key
  ) then raise exception 'REWARD_NOT_OWNED' using errcode='42501'; end if;
  update public.profiles set equipped_progression_reward=p_reward_key where id=v_user;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
end;
$function$;
revoke all on function public.equip_progression_reward(text) from public,anon;
grant execute on function public.equip_progression_reward(text) to authenticated;

-- Study Buddy / Study Bond earns 10 shared XP when both members attend at least
-- 15 minutes of the same completed group session. Milestone upgrades are durable.
create table if not exists public.study_bond_upgrades (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  upgrade_key text not null,
  unlocked_at timestamptz not null default now(),
  unique(bond_id,upgrade_key)
);
alter table public.study_bond_upgrades enable row level security;
drop policy if exists study_bond_upgrades_pair_read on public.study_bond_upgrades;
create policy study_bond_upgrades_pair_read on public.study_bond_upgrades
for select to authenticated using(private.is_study_bond_member(bond_id));
revoke all on public.study_bond_upgrades from anon,authenticated;
grant select on public.study_bond_upgrades to authenticated;

alter table public.study_bond_missions
  add column if not exists progress jsonb not null default '{}'::jsonb,
  add column if not exists completed_at timestamptz;

create or replace function private.study_bond_level_for_xp(p_xp bigint)
returns integer language sql immutable set search_path=''
as $function$
  select case when coalesce(p_xp,0)>=1000 then 6
    when coalesce(p_xp,0)>=700 then 5
    when coalesce(p_xp,0)>=450 then 4
    when coalesce(p_xp,0)>=250 then 3
    when coalesce(p_xp,0)>=100 then 2 else 1 end
$function$;
revoke all on function private.study_bond_level_for_xp(bigint) from public,anon,authenticated;

create or replace function private.seed_study_bond_missions()
returns trigger language plpgsql security definer set search_path=''
as $function$
begin
  if new.status='active' and old.status is distinct from new.status then
    insert into public.study_bond_missions(bond_id,mission_key,title,description,goal_config,reward_points,enabled)
    values
      (new.id,'first_joint_session','{"en":"First session together","ar":"أول جلسة معًا"}','{"en":"Complete one qualifying session together.","ar":"أكملا جلسة واحدة مستوفية للشروط معًا."}','{"metric":"joint_sessions","target_count":1}',null,true),
      (new.id,'five_joint_sessions','{"en":"Study team","ar":"فريق مذاكرة"}','{"en":"Complete five qualifying sessions together.","ar":"أكملا خمس جلسات مستوفية للشروط معًا."}','{"metric":"joint_sessions","target_count":5}',null,true),
      (new.id,'ten_joint_sessions','{"en":"Study partners","ar":"رفيقا مذاكرة"}','{"en":"Complete ten qualifying sessions together.","ar":"أكملا عشر جلسات مستوفية للشروط معًا."}','{"metric":"joint_sessions","target_count":10}',null,true)
    on conflict(bond_id,mission_key) do nothing;
  end if;
  return new;
end;
$function$;
revoke all on function private.seed_study_bond_missions() from public,anon,authenticated;
drop trigger if exists seed_study_bond_missions on public.study_bonds;
create trigger seed_study_bond_missions
after update of status on public.study_bonds
for each row execute function private.seed_study_bond_missions();

create or replace function private.process_study_bond_session_progress()
returns trigger
language plpgsql security definer set search_path=''
as $function$
declare
  v_bond record;
  v_low_seconds integer;
  v_high_seconds integer;
  v_event uuid;
  v_new_xp bigint;
  v_new_level integer;
  v_mission record;
  v_target integer;
  v_current integer;
  v_next integer;
begin
  if new.status<>'completed' or old.status is not distinct from new.status then return new; end if;

  for v_bond in select id,member_low,member_high,xp_total,level
    from public.study_bonds where status='active'
  loop
    select coalesce(sum(greatest(0,floor(extract(epoch from(coalesce(i.left_at,coalesce(new.ended_at,now()))-i.joined_at)))::integer)),0)::integer
      into v_low_seconds
    from public.study_session_participants p
    left join public.study_session_intervals i on i.session_id=p.session_id and i.participant_id=p.id
    where p.session_id=new.id and p.user_id=v_bond.member_low;
    if v_low_seconds<900 then continue; end if;

    select coalesce(sum(greatest(0,floor(extract(epoch from(coalesce(i.left_at,coalesce(new.ended_at,now()))-i.joined_at)))::integer)),0)::integer
      into v_high_seconds
    from public.study_session_participants p
    left join public.study_session_intervals i on i.session_id=p.session_id and i.participant_id=p.id
    where p.session_id=new.id and p.user_id=v_bond.member_high;
    if v_high_seconds<900 then continue; end if;

    insert into public.study_bond_events(bond_id,actor_id,source_event_type,source_event_id,event_type,payload)
    values(v_bond.id,null,'joint_study_session',new.id,'bond.session_completed',
      jsonb_build_object('session_id',new.id,'xp_awarded',10,'member_low_seconds',v_low_seconds,'member_high_seconds',v_high_seconds))
    on conflict(bond_id,source_event_type,source_event_id) do nothing
    returning id into v_event;
    if v_event is null then continue; end if;

    v_new_xp:=v_bond.xp_total+10;
    v_new_level:=private.study_bond_level_for_xp(v_new_xp);
    update public.study_bonds set xp_total=v_new_xp,level=v_new_level,updated_at=now() where id=v_bond.id;

    for v_mission in select id,goal_config,progress,completed_at from public.study_bond_missions
      where bond_id=v_bond.id and enabled=true
    loop
      if v_mission.completed_at is not null then continue; end if;
      v_target:=coalesce(nullif(v_mission.goal_config->>'target_count','')::integer,0);
      v_current:=coalesce(nullif(v_mission.progress->>'joint_sessions','')::integer,0);
      if v_target<1 then continue; end if;
      v_next:=least(v_target,v_current+1);
      update public.study_bond_missions
      set progress=jsonb_build_object('joint_sessions',v_next,'target_count',v_target,'last_session_id',new.id),
          completed_at=case when v_next>=v_target then now() else null end
      where id=v_mission.id;
    end loop;

    if v_new_level>v_bond.level then
      insert into public.study_bond_upgrades(bond_id,upgrade_key)
      select v_bond.id,upgrade_key
      from (values ('bond_level_2',2),('shared_focus_theme',3),('buddy_milestone_badge',5)) as upgrades(upgrade_key,required_level)
      where v_new_level>=required_level
      on conflict(bond_id,upgrade_key) do nothing;

      insert into public.in_app_notifications(recipient_id,actor_id,notification_type,payload)
      select member_id,null,'study_bond_level_up',jsonb_build_object('bond_id',v_bond.id,'level',v_new_level,'xp_total',v_new_xp)
      from (values(v_bond.member_low),(v_bond.member_high)) as members(member_id);
    end if;
  end loop;
  return new;
end;
$function$;
revoke all on function private.process_study_bond_session_progress() from public,anon,authenticated;
drop trigger if exists process_study_bond_session_progress on public.study_sessions;
create trigger process_study_bond_session_progress
after update of status on public.study_sessions
for each row when (new.status='completed' and old.status is distinct from new.status)
execute function private.process_study_bond_session_progress();

-- Achievement and bond-level notifications are persisted, never broadcast publicly.
alter table public.in_app_notifications
  drop constraint if exists in_app_notifications_notification_type_check;
alter table public.in_app_notifications
  add constraint in_app_notifications_notification_type_check
  check(notification_type = any(array[
    'private_message','group_message','group_member_added','story_reaction',
    'study_session_started','study_session_created','study_session_invitation',
    'study_challenge_completed','study_progress_earned','study_goal_completed',
    'study_achievement_earned','study_bond_level_up'
  ]::text[]));

create or replace function private.notify_progression_achievement()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare v_key text;
begin
  select achievement_key into v_key from public.achievement_definitions where id=new.achievement_id;
  insert into public.in_app_notifications(recipient_id,actor_id,notification_type,payload)
  values(new.user_id,new.user_id,'study_achievement_earned',
    jsonb_build_object('achievement_key',v_key,'achievement_id',new.achievement_id));
  return new;
end;
$function$;
revoke all on function private.notify_progression_achievement() from public,anon,authenticated;
drop trigger if exists notify_progression_achievement on public.member_achievements;
create trigger notify_progression_achievement
after insert on public.member_achievements
for each row execute function private.notify_progression_achievement();

notify pgrst,'reload schema';
commit;
