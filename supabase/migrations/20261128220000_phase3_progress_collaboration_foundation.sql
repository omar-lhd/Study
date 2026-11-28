begin;

-- Phase 3: append-only collaborative whiteboard operations, auditable XP and progression,
-- 48-hour streak state, teams/challenges, achievements and private study bonds.
-- Reward values and eligibility stay disabled until the product owner approves the rules.

-- WHITEBOARD: stable client operation identity + immutable server ordering.
alter table public.study_session_whiteboard_elements
  add column if not exists client_event_id uuid;

create unique index if not exists study_session_whiteboard_elements_client_event_uidx
  on public.study_session_whiteboard_elements(session_id,client_event_id)
  where client_event_id is not null;

create table if not exists public.study_session_whiteboard_operations (
  sequence_id bigint generated always as identity primary key,
  operation_id uuid not null default gen_random_uuid(),
  session_id uuid not null references public.study_sessions(id) on delete cascade,
  page_index integer not null check(page_index between 0 and 49),
  element_id uuid,
  actor_id uuid references auth.users(id) on delete set null,
  client_event_id uuid not null,
  operation_type text not null check(operation_type in ('insert','update','delete')),
  payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=220000),
  created_at timestamptz not null default now(),
  unique(session_id,client_event_id),
  unique(operation_id)
);
create index if not exists study_session_whiteboard_operations_cursor_idx
  on public.study_session_whiteboard_operations(session_id,page_index,sequence_id);

create or replace function private.log_whiteboard_operation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_session uuid;
  v_page integer;
  v_element uuid;
  v_actor uuid;
  v_client_event uuid;
  v_type text;
  v_payload jsonb;
begin
  if tg_op='DELETE' then
    v_session:=old.session_id;
    v_page:=old.page_index;
    v_element:=old.id;
    v_actor:=auth.uid();
    v_client_event:=coalesce(old.client_event_id,gen_random_uuid());
    v_type:='delete';
    v_payload:=jsonb_build_object('element_id',old.id);
  elsif tg_op='UPDATE' then
    v_session:=new.session_id;
    v_page:=new.page_index;
    v_element:=new.id;
    v_actor:=auth.uid();
    v_client_event:=coalesce(new.client_event_id,gen_random_uuid());
    v_type:='update';
    v_payload:=jsonb_build_object('element_type',new.element_type,'data',new.data,'updated_at',new.updated_at);
  else
    v_session:=new.session_id;
    v_page:=new.page_index;
    v_element:=new.id;
    v_actor:=coalesce(auth.uid(),new.created_by);
    v_client_event:=coalesce(new.client_event_id,gen_random_uuid());
    v_type:='insert';
    v_payload:=jsonb_build_object('element_type',new.element_type,'data',new.data,'created_by',new.created_by);
  end if;

  insert into public.study_session_whiteboard_operations(
    session_id,page_index,element_id,actor_id,client_event_id,operation_type,payload
  ) values(v_session,v_page,v_element,v_actor,v_client_event,v_type,v_payload)
  on conflict(session_id,client_event_id) do nothing;
  return new;
end;
$function$;

drop trigger if exists study_session_whiteboard_operation_log on public.study_session_whiteboard_elements;
create trigger study_session_whiteboard_operation_log
after insert or update or delete on public.study_session_whiteboard_elements
for each row execute function private.log_whiteboard_operation();

-- Legacy writes without an operation id remain readable but are not part of the operation history.
-- All Phase 3 client inserts must provide one stable client_event_id per pointer gesture.
alter table public.study_session_whiteboard_elements
  alter column client_event_id set not null;

alter table public.study_session_whiteboard_operations enable row level security;
drop policy if exists study_session_whiteboard_operations_select on public.study_session_whiteboard_operations;
create policy study_session_whiteboard_operations_select
on public.study_session_whiteboard_operations for select to authenticated
using(private.is_session_participant(session_id));
revoke all on public.study_session_whiteboard_operations from anon,authenticated;
grant select on public.study_session_whiteboard_operations to authenticated;
revoke all on function private.log_whiteboard_operation() from public,anon,authenticated;

-- SESSION FILES: private uploads scoped to a present session participant.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
 'study-session-files','study-session-files',false,52428800,
 array['application/pdf','text/plain','text/markdown','image/jpeg','image/png','image/webp',
       'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
       'application/vnd.openxmlformats-officedocument.presentationml.presentation',
       'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
)
on conflict(id) do update set public=false,file_size_limit=52428800,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists study_session_files_private_select on storage.objects;
create policy study_session_files_private_select on storage.objects
for select to authenticated
using(
 bucket_id='study-session-files'
 and split_part(name,'/',1) ~* '^[0-9a-f-]{36}
create table if not exists public.progression_rule_configs (
  rule_key text primary key,
  category text not null check(category in ('individual_study','shared_study','group_participation','helping')),
  enabled boolean not null default false,
  points integer check(points is null or points>=0),
  eligibility jsonb not null default '{}'::jsonb check(jsonb_typeof(eligibility)='object'),
  version integer not null default 1 check(version>0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.progression_rule_configs(rule_key,category,enabled,points,eligibility)
values
 ('individual_study','individual_study',false,null,'{"decision_required":"qualifying_activity_and_points"}'::jsonb),
 ('shared_study','shared_study',false,null,'{"decision_required":"qualifying_activity_and_points"}'::jsonb),
 ('group_participation','group_participation',false,null,'{"decision_required":"meaningful_participation_and_points"}'::jsonb),
 ('helping','helping',false,null,'{"decision_required":"helping_signal_and_points"}'::jsonb)
on conflict(rule_key) do nothing;

create table if not exists public.xp_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null check(points>0),
  category text not null check(category in ('individual_study','shared_study','group_participation','helping')),
  source_event_type text not null,
  source_event_id uuid not null,
  source_contribution_id uuid,
  session_id uuid references public.study_sessions(id) on delete set null,
  reason text not null,
  rule_key text not null references public.progression_rule_configs(rule_key),
  rule_version integer not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists xp_ledger_user_time_idx on public.xp_ledger(user_id,occurred_at desc);
create index if not exists xp_ledger_category_time_idx on public.xp_ledger(category,occurred_at desc);
create index if not exists xp_ledger_session_idx on public.xp_ledger(session_id) where session_id is not null;
alter table public.xp_ledger enable row level security;
drop policy if exists xp_ledger_self_read on public.xp_ledger;
create policy xp_ledger_self_read on public.xp_ledger for select to authenticated using((select auth.uid())=user_id);
revoke all on public.xp_ledger from anon,authenticated;
grant select on public.xp_ledger to authenticated;

-- Server-only reward insertion. Callers cannot select points or totals; source identity is idempotent.
create or replace function private.record_xp_reward(
  p_user_id uuid,p_rule_key text,p_source_event_type text,p_source_event_id uuid,
  p_reason text,p_session_id uuid default null,p_source_contribution_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_id uuid;
begin
  if p_user_id is null or p_rule_key is null or p_source_event_type is null
     or p_source_event_id is null or nullif(btrim(p_reason),'') is null then
    raise exception 'XP_REWARD_SOURCE_REQUIRED' using errcode='22023';
  end if;
  select * into v_rule from public.progression_rule_configs where rule_key=p_rule_key for share;
  if not found or not v_rule.enabled or v_rule.points is null or v_rule.points=0 then
    raise exception 'XP_RULE_NOT_CONFIGURED' using errcode='55000';
  end if;
  insert into public.xp_ledger(
    user_id,points,category,source_event_type,source_event_id,source_contribution_id,
    session_id,reason,rule_key,rule_version
  ) values(
    p_user_id,v_rule.points,v_rule.category,p_source_event_type,p_source_event_id,
    p_source_contribution_id,p_session_id,btrim(p_reason),v_rule.rule_key,v_rule.version
  )
  on conflict(user_id,source_event_type,source_event_id) do nothing
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function private.record_xp_reward(uuid,text,text,uuid,text,uuid,uuid) from public,anon,authenticated;

-- PUBLIC PROGRESS PREFS are per capability; private academic details are not a leaderboard source.
-- Keep visibility owner-controlled. Column grants are explicit; generic profile UPDATE
-- grants intentionally do not include this privacy configuration.
alter table public.profiles
  add column if not exists progress_visibility jsonb not null default
    '{"overall_level":true,"xp_summary":true,"leaderboards":true,"streak":false,"achievements":true,"study_bonds":false,"teams":true,"subject_progress":false}'::jsonb
    check(jsonb_typeof(progress_visibility)='object');
grant select(progress_visibility) on public.profiles to authenticated;
grant update(progress_visibility) on public.profiles to authenticated;

-- ACHIEVEMENT DEFINITIONS and unique awards (eligibility evaluation is server-owned).
create table if not exists public.achievement_definitions (
  id uuid primary key default gen_random_uuid(),
  achievement_key text not null unique,
  title jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  eligibility jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(jsonb_typeof(title)='object' and jsonb_typeof(description)='object' and jsonb_typeof(eligibility)='object')
);
create table if not exists public.member_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievement_definitions(id) on delete cascade,
  source_event_type text,
  source_event_id uuid,
  awarded_at timestamptz not null default now(),
  progress jsonb not null default '{}'::jsonb,
  unique(user_id,achievement_id),
  unique(user_id,source_event_type,source_event_id)
);
alter table public.achievement_definitions enable row level security;
alter table public.member_achievements enable row level security;
drop policy if exists achievement_definitions_public_read on public.achievement_definitions;
create policy achievement_definitions_public_read on public.achievement_definitions for select to authenticated using(enabled=true);
drop policy if exists member_achievements_self_read on public.member_achievements;
create policy member_achievements_self_read on public.member_achievements for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_achievements from anon,authenticated;
grant select on public.achievement_definitions,public.member_achievements to authenticated;

-- SUBJECT PROGRESS uses audited ledger rows only; no client-submitted scores.
create table if not exists public.member_subject_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_key text not null,
  xp_total bigint not null default 0 check(xp_total>=0),
  level integer not null default 0 check(level>=0),
  updated_at timestamptz not null default now(),
  primary key(user_id,subject_key)
);
alter table public.member_subject_progress enable row level security;
drop policy if exists member_subject_progress_self_read on public.member_subject_progress;
create policy member_subject_progress_self_read on public.member_subject_progress for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_subject_progress from anon,authenticated;
grant select on public.member_subject_progress to authenticated;

-- 48-HOUR BASE STREAK. Grace is NULL and no activity qualifies until rule config is approved.
create table if not exists public.member_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_streak bigint not null default 0 check(current_streak>=0),
  longest_streak bigint not null default 0 check(longest_streak>=0),
  last_qualified_at timestamptz,
  next_deadline_at timestamptz,
  timezone text not null default 'UTC',
  cycle_hours integer not null default 48 check(cycle_hours=48),
  grace_hours integer,
  grace_state text not null default 'none' check(grace_state in ('none','eligible','used','expired')),
  last_source_event_type text,
  last_source_event_id uuid,
  updated_at timestamptz not null default now(),
  check(grace_hours is null or grace_hours>=0)
);
create table if not exists public.member_streak_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_event_type text not null,
  source_event_id uuid not null,
  qualified_at timestamptz not null default now(),
  cycle_number bigint not null,
  timezone text not null,
  grace_applied boolean not null default false,
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists member_streak_events_user_time_idx on public.member_streak_events(user_id,qualified_at desc);
alter table public.member_streaks enable row level security;
alter table public.member_streak_events enable row level security;
drop policy if exists member_streak_self_read on public.member_streaks;
create policy member_streak_self_read on public.member_streaks for select to authenticated using((select auth.uid())=user_id);
drop policy if exists member_streak_events_self_read on public.member_streak_events;
create policy member_streak_events_self_read on public.member_streak_events for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_streaks,public.member_streak_events from anon,authenticated;
grant select on public.member_streaks,public.member_streak_events to authenticated;

-- STUDY TEAMS and CHALLENGES are scoped to participants, with creator/manager ownership.
create table if not exists public.study_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check(char_length(btrim(name)) between 2 and 60),
  description text not null default '' check(char_length(description)<=600),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.study_team_members (
  team_id uuid not null references public.study_teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'member' check(member_role in ('owner','moderator','member')),
  joined_at timestamptz not null default now(),
  primary key(team_id,user_id)
);
create table if not exists public.study_challenges (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.study_teams(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check(char_length(btrim(title)) between 2 and 100),
  description text not null default '' check(char_length(description)<=1000),
  goal_config jsonb not null default '{}'::jsonb check(jsonb_typeof(goal_config)='object'),
  scoring_config jsonb not null default '{}'::jsonb check(jsonb_typeof(scoring_config)='object'),
  reward_config jsonb not null default '{"points":null,"requires_approval":true}'::jsonb,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check(status in ('draft','active','completed','canceled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
create table if not exists public.study_challenge_participants (
  challenge_id uuid not null references public.study_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  progress jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  primary key(challenge_id,user_id)
);
alter table public.study_teams enable row level security;
alter table public.study_team_members enable row level security;
alter table public.study_challenges enable row level security;
alter table public.study_challenge_participants enable row level security;
create index if not exists study_team_members_user_idx on public.study_team_members(user_id,joined_at desc);
create index if not exists study_challenges_team_time_idx on public.study_challenges(team_id,starts_at,ends_at);

create or replace function private.is_study_team_member(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.study_team_members m where m.team_id=p_team_id and m.user_id=(select auth.uid()))
$function$;
create or replace function private.is_study_team_manager(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.study_team_members m where m.team_id=p_team_id and m.user_id=(select auth.uid()) and m.member_role in ('owner','moderator'))
$function$;
revoke all on function private.is_study_team_member(uuid),private.is_study_team_manager(uuid) from public,anon,authenticated;

drop policy if exists study_team_members_read on public.study_team_members;
create policy study_team_members_read on public.study_team_members for select to authenticated using(private.is_study_team_member(team_id));
drop policy if exists study_teams_member_read on public.study_teams;
create policy study_teams_member_read on public.study_teams for select to authenticated using(private.is_study_team_member(id));
drop policy if exists study_teams_creator_insert on public.study_teams;
create policy study_teams_creator_insert on public.study_teams for insert to authenticated with check(created_by=(select auth.uid()));
drop policy if exists study_teams_manager_update on public.study_teams;
create policy study_teams_manager_update on public.study_teams for update to authenticated using(private.is_study_team_manager(id)) with check(private.is_study_team_manager(id));
drop policy if exists study_teams_owner_delete on public.study_teams;
create policy study_teams_owner_delete on public.study_teams for delete to authenticated using(exists(select 1 from public.study_team_members m where m.team_id=id and m.user_id=(select auth.uid()) and m.member_role='owner'));
drop policy if exists study_team_members_self_join on public.study_team_members;
create policy study_team_members_self_join on public.study_team_members for insert to authenticated with check(user_id=(select auth.uid()) and member_role='member');
drop policy if exists study_team_members_self_leave on public.study_team_members;
create policy study_team_members_self_leave on public.study_team_members for delete to authenticated using(user_id=(select auth.uid()) or private.is_study_team_manager(team_id));
drop policy if exists study_challenges_team_read on public.study_challenges;
create policy study_challenges_team_read on public.study_challenges for select to authenticated using(team_id is not null and private.is_study_team_member(team_id));
drop policy if exists study_challenges_creator_insert on public.study_challenges;
create policy study_challenges_creator_insert on public.study_challenges for insert to authenticated with check(created_by=(select auth.uid()) and (team_id is null or private.is_study_team_manager(team_id)));
drop policy if exists study_challenges_manager_update on public.study_challenges;
create policy study_challenges_manager_update on public.study_challenges for update to authenticated using(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id))) with check(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id)));
drop policy if exists study_challenge_participant_read on public.study_challenge_participants;
create policy study_challenge_participant_read on public.study_challenge_participants for select to authenticated using(user_id=(select auth.uid()) or exists(select 1 from public.study_challenges c where c.id=challenge_id and c.team_id is not null and private.is_study_team_member(c.team_id)));
drop policy if exists study_challenge_join_self on public.study_challenge_participants;
create policy study_challenge_join_self on public.study_challenge_participants for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists study_challenge_progress_update on public.study_challenge_participants;
create policy study_challenge_progress_update on public.study_challenge_participants for update to authenticated using(false) with check(false);
revoke all on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants from anon,authenticated;
grant select,insert,update,delete on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants to authenticated;

-- PRIVATE STUDY BONDS: paired members, configured 48h cadence, opt-in public sharing.
create table if not exists public.study_bonds (
  id uuid primary key default gen_random_uuid(),
  member_low uuid not null references auth.users(id) on delete cascade,
  member_high uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','active','paused','ended')),
  level integer not null default 0 check(level>=0),
  xp_total bigint not null default 0 check(xp_total>=0),
  cycle_hours integer not null default 48 check(cycle_hours=48),
  next_deadline_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_by uuid references auth.users(id) on delete set null,
  ended_at timestamptz,
  check(member_low<member_high),
  unique(member_low,member_high)
);
create table if not exists public.study_bond_members (
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  accepted_at timestamptz,
  left_at timestamptz,
  primary key(bond_id,user_id)
);
create table if not exists public.study_bond_missions (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  mission_key text not null,
  title jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  goal_config jsonb not null default '{}'::jsonb,
  reward_points integer,
  enabled boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  unique(bond_id,mission_key),
  check(reward_points is null or reward_points>=0)
);
create table if not exists public.study_bond_events (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  source_event_type text not null,
  source_event_id uuid not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(bond_id,source_event_type,source_event_id)
);
alter table public.study_bonds enable row level security;
alter table public.study_bond_members enable row level security;
alter table public.study_bond_missions enable row level security;
alter table public.study_bond_events enable row level security;
drop policy if exists study_bonds_member_read on public.study_bonds;
create policy study_bonds_member_read on public.study_bonds for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=id and m.user_id=(select auth.uid()) and m.left_at is null));
drop policy if exists study_bond_members_self_read on public.study_bond_members;
create policy study_bond_members_self_read on public.study_bond_members for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists study_bond_missions_member_read on public.study_bond_missions;
create policy study_bond_missions_member_read on public.study_bond_missions for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=study_bond_missions.bond_id and m.user_id=(select auth.uid()) and m.left_at is null));
drop policy if exists study_bond_events_member_read on public.study_bond_events;
create policy study_bond_events_member_read on public.study_bond_events for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=study_bond_events.bond_id and m.user_id=(select auth.uid()) and m.left_at is null));
revoke all on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events from anon,authenticated;
grant select on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events to authenticated;

-- Explicit no-write client posture for challenge progress and bond progression.
-- Dedicated authenticated RPCs will be added in the feature implementation layer.
grant insert,update,delete on public.study_bond_members,public.study_bond_missions,public.study_bond_events,public.member_achievements,public.member_subject_progress,public.member_streaks,public.member_streak_events,public.xp_ledger,public.progression_rule_configs to service_role;

notify pgrst,'reload schema';
commit;

 and private.is_session_participant(split_part(name,'/',1)::uuid)
);
drop policy if exists study_session_files_private_insert on storage.objects;
create policy study_session_files_private_insert on storage.objects
for insert to authenticated
with check(
 bucket_id='study-session-files'
 and split_part(name,'/',1) ~* '^[0-9a-f-]{36}
create table if not exists public.progression_rule_configs (
  rule_key text primary key,
  category text not null check(category in ('individual_study','shared_study','group_participation','helping')),
  enabled boolean not null default false,
  points integer check(points is null or points>=0),
  eligibility jsonb not null default '{}'::jsonb check(jsonb_typeof(eligibility)='object'),
  version integer not null default 1 check(version>0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.progression_rule_configs(rule_key,category,enabled,points,eligibility)
values
 ('individual_study','individual_study',false,null,'{"decision_required":"qualifying_activity_and_points"}'::jsonb),
 ('shared_study','shared_study',false,null,'{"decision_required":"qualifying_activity_and_points"}'::jsonb),
 ('group_participation','group_participation',false,null,'{"decision_required":"meaningful_participation_and_points"}'::jsonb),
 ('helping','helping',false,null,'{"decision_required":"helping_signal_and_points"}'::jsonb)
on conflict(rule_key) do nothing;

create table if not exists public.xp_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null check(points>0),
  category text not null check(category in ('individual_study','shared_study','group_participation','helping')),
  source_event_type text not null,
  source_event_id uuid not null,
  source_contribution_id uuid,
  session_id uuid references public.study_sessions(id) on delete set null,
  reason text not null,
  rule_key text not null references public.progression_rule_configs(rule_key),
  rule_version integer not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists xp_ledger_user_time_idx on public.xp_ledger(user_id,occurred_at desc);
create index if not exists xp_ledger_category_time_idx on public.xp_ledger(category,occurred_at desc);
create index if not exists xp_ledger_session_idx on public.xp_ledger(session_id) where session_id is not null;
alter table public.xp_ledger enable row level security;
drop policy if exists xp_ledger_self_read on public.xp_ledger;
create policy xp_ledger_self_read on public.xp_ledger for select to authenticated using((select auth.uid())=user_id);
revoke all on public.xp_ledger from anon,authenticated;
grant select on public.xp_ledger to authenticated;

-- Server-only reward insertion. Callers cannot select points or totals; source identity is idempotent.
create or replace function private.record_xp_reward(
  p_user_id uuid,p_rule_key text,p_source_event_type text,p_source_event_id uuid,
  p_reason text,p_session_id uuid default null,p_source_contribution_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_id uuid;
begin
  if p_user_id is null or p_rule_key is null or p_source_event_type is null
     or p_source_event_id is null or nullif(btrim(p_reason),'') is null then
    raise exception 'XP_REWARD_SOURCE_REQUIRED' using errcode='22023';
  end if;
  select * into v_rule from public.progression_rule_configs where rule_key=p_rule_key for share;
  if not found or not v_rule.enabled or v_rule.points is null or v_rule.points=0 then
    raise exception 'XP_RULE_NOT_CONFIGURED' using errcode='55000';
  end if;
  insert into public.xp_ledger(
    user_id,points,category,source_event_type,source_event_id,source_contribution_id,
    session_id,reason,rule_key,rule_version
  ) values(
    p_user_id,v_rule.points,v_rule.category,p_source_event_type,p_source_event_id,
    p_source_contribution_id,p_session_id,btrim(p_reason),v_rule.rule_key,v_rule.version
  )
  on conflict(user_id,source_event_type,source_event_id) do nothing
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function private.record_xp_reward(uuid,text,text,uuid,text,uuid,uuid) from public,anon,authenticated;

-- PUBLIC PROGRESS PREFS are per capability; private academic details are not a leaderboard source.
-- Keep visibility owner-controlled. Column grants are explicit; generic profile UPDATE
-- grants intentionally do not include this privacy configuration.
alter table public.profiles
  add column if not exists progress_visibility jsonb not null default
    '{"overall_level":true,"xp_summary":true,"leaderboards":true,"streak":false,"achievements":true,"study_bonds":false,"teams":true,"subject_progress":false}'::jsonb
    check(jsonb_typeof(progress_visibility)='object');
grant select(progress_visibility) on public.profiles to authenticated;
grant update(progress_visibility) on public.profiles to authenticated;

-- ACHIEVEMENT DEFINITIONS and unique awards (eligibility evaluation is server-owned).
create table if not exists public.achievement_definitions (
  id uuid primary key default gen_random_uuid(),
  achievement_key text not null unique,
  title jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  eligibility jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(jsonb_typeof(title)='object' and jsonb_typeof(description)='object' and jsonb_typeof(eligibility)='object')
);
create table if not exists public.member_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievement_definitions(id) on delete cascade,
  source_event_type text,
  source_event_id uuid,
  awarded_at timestamptz not null default now(),
  progress jsonb not null default '{}'::jsonb,
  unique(user_id,achievement_id),
  unique(user_id,source_event_type,source_event_id)
);
alter table public.achievement_definitions enable row level security;
alter table public.member_achievements enable row level security;
drop policy if exists achievement_definitions_public_read on public.achievement_definitions;
create policy achievement_definitions_public_read on public.achievement_definitions for select to authenticated using(enabled=true);
drop policy if exists member_achievements_self_read on public.member_achievements;
create policy member_achievements_self_read on public.member_achievements for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_achievements from anon,authenticated;
grant select on public.achievement_definitions,public.member_achievements to authenticated;

-- SUBJECT PROGRESS uses audited ledger rows only; no client-submitted scores.
create table if not exists public.member_subject_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_key text not null,
  xp_total bigint not null default 0 check(xp_total>=0),
  level integer not null default 0 check(level>=0),
  updated_at timestamptz not null default now(),
  primary key(user_id,subject_key)
);
alter table public.member_subject_progress enable row level security;
drop policy if exists member_subject_progress_self_read on public.member_subject_progress;
create policy member_subject_progress_self_read on public.member_subject_progress for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_subject_progress from anon,authenticated;
grant select on public.member_subject_progress to authenticated;

-- 48-HOUR BASE STREAK. Grace is NULL and no activity qualifies until rule config is approved.
create table if not exists public.member_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_streak bigint not null default 0 check(current_streak>=0),
  longest_streak bigint not null default 0 check(longest_streak>=0),
  last_qualified_at timestamptz,
  next_deadline_at timestamptz,
  timezone text not null default 'UTC',
  cycle_hours integer not null default 48 check(cycle_hours=48),
  grace_hours integer,
  grace_state text not null default 'none' check(grace_state in ('none','eligible','used','expired')),
  last_source_event_type text,
  last_source_event_id uuid,
  updated_at timestamptz not null default now(),
  check(grace_hours is null or grace_hours>=0)
);
create table if not exists public.member_streak_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_event_type text not null,
  source_event_id uuid not null,
  qualified_at timestamptz not null default now(),
  cycle_number bigint not null,
  timezone text not null,
  grace_applied boolean not null default false,
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists member_streak_events_user_time_idx on public.member_streak_events(user_id,qualified_at desc);
alter table public.member_streaks enable row level security;
alter table public.member_streak_events enable row level security;
drop policy if exists member_streak_self_read on public.member_streaks;
create policy member_streak_self_read on public.member_streaks for select to authenticated using((select auth.uid())=user_id);
drop policy if exists member_streak_events_self_read on public.member_streak_events;
create policy member_streak_events_self_read on public.member_streak_events for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_streaks,public.member_streak_events from anon,authenticated;
grant select on public.member_streaks,public.member_streak_events to authenticated;

-- STUDY TEAMS and CHALLENGES are scoped to participants, with creator/manager ownership.
create table if not exists public.study_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check(char_length(btrim(name)) between 2 and 60),
  description text not null default '' check(char_length(description)<=600),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.study_team_members (
  team_id uuid not null references public.study_teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'member' check(member_role in ('owner','moderator','member')),
  joined_at timestamptz not null default now(),
  primary key(team_id,user_id)
);
create table if not exists public.study_challenges (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.study_teams(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check(char_length(btrim(title)) between 2 and 100),
  description text not null default '' check(char_length(description)<=1000),
  goal_config jsonb not null default '{}'::jsonb check(jsonb_typeof(goal_config)='object'),
  scoring_config jsonb not null default '{}'::jsonb check(jsonb_typeof(scoring_config)='object'),
  reward_config jsonb not null default '{"points":null,"requires_approval":true}'::jsonb,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check(status in ('draft','active','completed','canceled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
create table if not exists public.study_challenge_participants (
  challenge_id uuid not null references public.study_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  progress jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  primary key(challenge_id,user_id)
);
alter table public.study_teams enable row level security;
alter table public.study_team_members enable row level security;
alter table public.study_challenges enable row level security;
alter table public.study_challenge_participants enable row level security;
create index if not exists study_team_members_user_idx on public.study_team_members(user_id,joined_at desc);
create index if not exists study_challenges_team_time_idx on public.study_challenges(team_id,starts_at,ends_at);

create or replace function private.is_study_team_member(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.study_team_members m where m.team_id=p_team_id and m.user_id=(select auth.uid()))
$function$;
create or replace function private.is_study_team_manager(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.study_team_members m where m.team_id=p_team_id and m.user_id=(select auth.uid()) and m.member_role in ('owner','moderator'))
$function$;
revoke all on function private.is_study_team_member(uuid),private.is_study_team_manager(uuid) from public,anon,authenticated;

drop policy if exists study_team_members_read on public.study_team_members;
create policy study_team_members_read on public.study_team_members for select to authenticated using(private.is_study_team_member(team_id));
drop policy if exists study_teams_member_read on public.study_teams;
create policy study_teams_member_read on public.study_teams for select to authenticated using(private.is_study_team_member(id));
drop policy if exists study_teams_creator_insert on public.study_teams;
create policy study_teams_creator_insert on public.study_teams for insert to authenticated with check(created_by=(select auth.uid()));
drop policy if exists study_teams_manager_update on public.study_teams;
create policy study_teams_manager_update on public.study_teams for update to authenticated using(private.is_study_team_manager(id)) with check(private.is_study_team_manager(id));
drop policy if exists study_teams_owner_delete on public.study_teams;
create policy study_teams_owner_delete on public.study_teams for delete to authenticated using(exists(select 1 from public.study_team_members m where m.team_id=id and m.user_id=(select auth.uid()) and m.member_role='owner'));
drop policy if exists study_team_members_self_join on public.study_team_members;
create policy study_team_members_self_join on public.study_team_members for insert to authenticated with check(user_id=(select auth.uid()) and member_role='member');
drop policy if exists study_team_members_self_leave on public.study_team_members;
create policy study_team_members_self_leave on public.study_team_members for delete to authenticated using(user_id=(select auth.uid()) or private.is_study_team_manager(team_id));
drop policy if exists study_challenges_team_read on public.study_challenges;
create policy study_challenges_team_read on public.study_challenges for select to authenticated using(team_id is not null and private.is_study_team_member(team_id));
drop policy if exists study_challenges_creator_insert on public.study_challenges;
create policy study_challenges_creator_insert on public.study_challenges for insert to authenticated with check(created_by=(select auth.uid()) and (team_id is null or private.is_study_team_manager(team_id)));
drop policy if exists study_challenges_manager_update on public.study_challenges;
create policy study_challenges_manager_update on public.study_challenges for update to authenticated using(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id))) with check(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id)));
drop policy if exists study_challenge_participant_read on public.study_challenge_participants;
create policy study_challenge_participant_read on public.study_challenge_participants for select to authenticated using(user_id=(select auth.uid()) or exists(select 1 from public.study_challenges c where c.id=challenge_id and c.team_id is not null and private.is_study_team_member(c.team_id)));
drop policy if exists study_challenge_join_self on public.study_challenge_participants;
create policy study_challenge_join_self on public.study_challenge_participants for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists study_challenge_progress_update on public.study_challenge_participants;
create policy study_challenge_progress_update on public.study_challenge_participants for update to authenticated using(false) with check(false);
revoke all on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants from anon,authenticated;
grant select,insert,update,delete on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants to authenticated;

-- PRIVATE STUDY BONDS: paired members, configured 48h cadence, opt-in public sharing.
create table if not exists public.study_bonds (
  id uuid primary key default gen_random_uuid(),
  member_low uuid not null references auth.users(id) on delete cascade,
  member_high uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','active','paused','ended')),
  level integer not null default 0 check(level>=0),
  xp_total bigint not null default 0 check(xp_total>=0),
  cycle_hours integer not null default 48 check(cycle_hours=48),
  next_deadline_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_by uuid references auth.users(id) on delete set null,
  ended_at timestamptz,
  check(member_low<member_high),
  unique(member_low,member_high)
);
create table if not exists public.study_bond_members (
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  accepted_at timestamptz,
  left_at timestamptz,
  primary key(bond_id,user_id)
);
create table if not exists public.study_bond_missions (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  mission_key text not null,
  title jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  goal_config jsonb not null default '{}'::jsonb,
  reward_points integer,
  enabled boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  unique(bond_id,mission_key),
  check(reward_points is null or reward_points>=0)
);
create table if not exists public.study_bond_events (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  source_event_type text not null,
  source_event_id uuid not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(bond_id,source_event_type,source_event_id)
);
alter table public.study_bonds enable row level security;
alter table public.study_bond_members enable row level security;
alter table public.study_bond_missions enable row level security;
alter table public.study_bond_events enable row level security;
drop policy if exists study_bonds_member_read on public.study_bonds;
create policy study_bonds_member_read on public.study_bonds for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=id and m.user_id=(select auth.uid()) and m.left_at is null));
drop policy if exists study_bond_members_self_read on public.study_bond_members;
create policy study_bond_members_self_read on public.study_bond_members for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists study_bond_missions_member_read on public.study_bond_missions;
create policy study_bond_missions_member_read on public.study_bond_missions for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=study_bond_missions.bond_id and m.user_id=(select auth.uid()) and m.left_at is null));
drop policy if exists study_bond_events_member_read on public.study_bond_events;
create policy study_bond_events_member_read on public.study_bond_events for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=study_bond_events.bond_id and m.user_id=(select auth.uid()) and m.left_at is null));
revoke all on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events from anon,authenticated;
grant select on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events to authenticated;

-- Explicit no-write client posture for challenge progress and bond progression.
-- Dedicated authenticated RPCs will be added in the feature implementation layer.
grant insert,update,delete on public.study_bond_members,public.study_bond_missions,public.study_bond_events,public.member_achievements,public.member_subject_progress,public.member_streaks,public.member_streak_events,public.xp_ledger,public.progression_rule_configs to service_role;

notify pgrst,'reload schema';
commit;

 and split_part(name,'/',2)=(select auth.uid())::text
 and private.is_present_session_participant(split_part(name,'/',1)::uuid)
);
drop policy if exists study_session_files_private_delete on storage.objects;
create policy study_session_files_private_delete on storage.objects
for delete to authenticated
using(
 bucket_id='study-session-files'
 and split_part(name,'/',2)=(select auth.uid())::text
 and private.is_present_session_participant(split_part(name,'/',1)::uuid)
);

-- PROGRESSION RULES: no active weights until they are explicitly decided.
create table if not exists public.progression_rule_configs (
  rule_key text primary key,
  category text not null check(category in ('individual_study','shared_study','group_participation','helping')),
  enabled boolean not null default false,
  points integer check(points is null or points>=0),
  eligibility jsonb not null default '{}'::jsonb check(jsonb_typeof(eligibility)='object'),
  version integer not null default 1 check(version>0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.progression_rule_configs(rule_key,category,enabled,points,eligibility)
values
 ('individual_study','individual_study',false,null,'{"decision_required":"qualifying_activity_and_points"}'::jsonb),
 ('shared_study','shared_study',false,null,'{"decision_required":"qualifying_activity_and_points"}'::jsonb),
 ('group_participation','group_participation',false,null,'{"decision_required":"meaningful_participation_and_points"}'::jsonb),
 ('helping','helping',false,null,'{"decision_required":"helping_signal_and_points"}'::jsonb)
on conflict(rule_key) do nothing;

create table if not exists public.xp_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  points integer not null check(points>0),
  category text not null check(category in ('individual_study','shared_study','group_participation','helping')),
  source_event_type text not null,
  source_event_id uuid not null,
  source_contribution_id uuid,
  session_id uuid references public.study_sessions(id) on delete set null,
  reason text not null,
  rule_key text not null references public.progression_rule_configs(rule_key),
  rule_version integer not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists xp_ledger_user_time_idx on public.xp_ledger(user_id,occurred_at desc);
create index if not exists xp_ledger_category_time_idx on public.xp_ledger(category,occurred_at desc);
create index if not exists xp_ledger_session_idx on public.xp_ledger(session_id) where session_id is not null;
alter table public.xp_ledger enable row level security;
drop policy if exists xp_ledger_self_read on public.xp_ledger;
create policy xp_ledger_self_read on public.xp_ledger for select to authenticated using((select auth.uid())=user_id);
revoke all on public.xp_ledger from anon,authenticated;
grant select on public.xp_ledger to authenticated;

-- Server-only reward insertion. Callers cannot select points or totals; source identity is idempotent.
create or replace function private.record_xp_reward(
  p_user_id uuid,p_rule_key text,p_source_event_type text,p_source_event_id uuid,
  p_reason text,p_session_id uuid default null,p_source_contribution_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_id uuid;
begin
  if p_user_id is null or p_rule_key is null or p_source_event_type is null
     or p_source_event_id is null or nullif(btrim(p_reason),'') is null then
    raise exception 'XP_REWARD_SOURCE_REQUIRED' using errcode='22023';
  end if;
  select * into v_rule from public.progression_rule_configs where rule_key=p_rule_key for share;
  if not found or not v_rule.enabled or v_rule.points is null or v_rule.points=0 then
    raise exception 'XP_RULE_NOT_CONFIGURED' using errcode='55000';
  end if;
  insert into public.xp_ledger(
    user_id,points,category,source_event_type,source_event_id,source_contribution_id,
    session_id,reason,rule_key,rule_version
  ) values(
    p_user_id,v_rule.points,v_rule.category,p_source_event_type,p_source_event_id,
    p_source_contribution_id,p_session_id,btrim(p_reason),v_rule.rule_key,v_rule.version
  )
  on conflict(user_id,source_event_type,source_event_id) do nothing
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function private.record_xp_reward(uuid,text,text,uuid,text,uuid,uuid) from public,anon,authenticated;

-- PUBLIC PROGRESS PREFS are per capability; private academic details are not a leaderboard source.
-- Keep visibility owner-controlled. Column grants are explicit; generic profile UPDATE
-- grants intentionally do not include this privacy configuration.
alter table public.profiles
  add column if not exists progress_visibility jsonb not null default
    '{"overall_level":true,"xp_summary":true,"leaderboards":true,"streak":false,"achievements":true,"study_bonds":false,"teams":true,"subject_progress":false}'::jsonb
    check(jsonb_typeof(progress_visibility)='object');
grant select(progress_visibility) on public.profiles to authenticated;
grant update(progress_visibility) on public.profiles to authenticated;

-- ACHIEVEMENT DEFINITIONS and unique awards (eligibility evaluation is server-owned).
create table if not exists public.achievement_definitions (
  id uuid primary key default gen_random_uuid(),
  achievement_key text not null unique,
  title jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  eligibility jsonb not null default '{}'::jsonb,
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(jsonb_typeof(title)='object' and jsonb_typeof(description)='object' and jsonb_typeof(eligibility)='object')
);
create table if not exists public.member_achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_id uuid not null references public.achievement_definitions(id) on delete cascade,
  source_event_type text,
  source_event_id uuid,
  awarded_at timestamptz not null default now(),
  progress jsonb not null default '{}'::jsonb,
  unique(user_id,achievement_id),
  unique(user_id,source_event_type,source_event_id)
);
alter table public.achievement_definitions enable row level security;
alter table public.member_achievements enable row level security;
drop policy if exists achievement_definitions_public_read on public.achievement_definitions;
create policy achievement_definitions_public_read on public.achievement_definitions for select to authenticated using(enabled=true);
drop policy if exists member_achievements_self_read on public.member_achievements;
create policy member_achievements_self_read on public.member_achievements for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_achievements from anon,authenticated;
grant select on public.achievement_definitions,public.member_achievements to authenticated;

-- SUBJECT PROGRESS uses audited ledger rows only; no client-submitted scores.
create table if not exists public.member_subject_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_key text not null,
  xp_total bigint not null default 0 check(xp_total>=0),
  level integer not null default 0 check(level>=0),
  updated_at timestamptz not null default now(),
  primary key(user_id,subject_key)
);
alter table public.member_subject_progress enable row level security;
drop policy if exists member_subject_progress_self_read on public.member_subject_progress;
create policy member_subject_progress_self_read on public.member_subject_progress for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_subject_progress from anon,authenticated;
grant select on public.member_subject_progress to authenticated;

-- 48-HOUR BASE STREAK. Grace is NULL and no activity qualifies until rule config is approved.
create table if not exists public.member_streaks (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_streak bigint not null default 0 check(current_streak>=0),
  longest_streak bigint not null default 0 check(longest_streak>=0),
  last_qualified_at timestamptz,
  next_deadline_at timestamptz,
  timezone text not null default 'UTC',
  cycle_hours integer not null default 48 check(cycle_hours=48),
  grace_hours integer,
  grace_state text not null default 'none' check(grace_state in ('none','eligible','used','expired')),
  last_source_event_type text,
  last_source_event_id uuid,
  updated_at timestamptz not null default now(),
  check(grace_hours is null or grace_hours>=0)
);
create table if not exists public.member_streak_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_event_type text not null,
  source_event_id uuid not null,
  qualified_at timestamptz not null default now(),
  cycle_number bigint not null,
  timezone text not null,
  grace_applied boolean not null default false,
  unique(user_id,source_event_type,source_event_id)
);
create index if not exists member_streak_events_user_time_idx on public.member_streak_events(user_id,qualified_at desc);
alter table public.member_streaks enable row level security;
alter table public.member_streak_events enable row level security;
drop policy if exists member_streak_self_read on public.member_streaks;
create policy member_streak_self_read on public.member_streaks for select to authenticated using((select auth.uid())=user_id);
drop policy if exists member_streak_events_self_read on public.member_streak_events;
create policy member_streak_events_self_read on public.member_streak_events for select to authenticated using((select auth.uid())=user_id);
revoke all on public.member_streaks,public.member_streak_events from anon,authenticated;
grant select on public.member_streaks,public.member_streak_events to authenticated;

-- STUDY TEAMS and CHALLENGES are scoped to participants, with creator/manager ownership.
create table if not exists public.study_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check(char_length(btrim(name)) between 2 and 60),
  description text not null default '' check(char_length(description)<=600),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.study_team_members (
  team_id uuid not null references public.study_teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'member' check(member_role in ('owner','moderator','member')),
  joined_at timestamptz not null default now(),
  primary key(team_id,user_id)
);
create table if not exists public.study_challenges (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.study_teams(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  title text not null check(char_length(btrim(title)) between 2 and 100),
  description text not null default '' check(char_length(description)<=1000),
  goal_config jsonb not null default '{}'::jsonb check(jsonb_typeof(goal_config)='object'),
  scoring_config jsonb not null default '{}'::jsonb check(jsonb_typeof(scoring_config)='object'),
  reward_config jsonb not null default '{"points":null,"requires_approval":true}'::jsonb,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check(status in ('draft','active','completed','canceled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
create table if not exists public.study_challenge_participants (
  challenge_id uuid not null references public.study_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  progress jsonb not null default '{}'::jsonb,
  completed_at timestamptz,
  primary key(challenge_id,user_id)
);
alter table public.study_teams enable row level security;
alter table public.study_team_members enable row level security;
alter table public.study_challenges enable row level security;
alter table public.study_challenge_participants enable row level security;
create index if not exists study_team_members_user_idx on public.study_team_members(user_id,joined_at desc);
create index if not exists study_challenges_team_time_idx on public.study_challenges(team_id,starts_at,ends_at);

create or replace function private.is_study_team_member(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.study_team_members m where m.team_id=p_team_id and m.user_id=(select auth.uid()))
$function$;
create or replace function private.is_study_team_manager(p_team_id uuid)
returns boolean
language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.study_team_members m where m.team_id=p_team_id and m.user_id=(select auth.uid()) and m.member_role in ('owner','moderator'))
$function$;
revoke all on function private.is_study_team_member(uuid),private.is_study_team_manager(uuid) from public,anon,authenticated;

drop policy if exists study_team_members_read on public.study_team_members;
create policy study_team_members_read on public.study_team_members for select to authenticated using(private.is_study_team_member(team_id));
drop policy if exists study_teams_member_read on public.study_teams;
create policy study_teams_member_read on public.study_teams for select to authenticated using(private.is_study_team_member(id));
drop policy if exists study_teams_creator_insert on public.study_teams;
create policy study_teams_creator_insert on public.study_teams for insert to authenticated with check(created_by=(select auth.uid()));
drop policy if exists study_teams_manager_update on public.study_teams;
create policy study_teams_manager_update on public.study_teams for update to authenticated using(private.is_study_team_manager(id)) with check(private.is_study_team_manager(id));
drop policy if exists study_teams_owner_delete on public.study_teams;
create policy study_teams_owner_delete on public.study_teams for delete to authenticated using(exists(select 1 from public.study_team_members m where m.team_id=id and m.user_id=(select auth.uid()) and m.member_role='owner'));
drop policy if exists study_team_members_self_join on public.study_team_members;
create policy study_team_members_self_join on public.study_team_members for insert to authenticated with check(user_id=(select auth.uid()) and member_role='member');
drop policy if exists study_team_members_self_leave on public.study_team_members;
create policy study_team_members_self_leave on public.study_team_members for delete to authenticated using(user_id=(select auth.uid()) or private.is_study_team_manager(team_id));
drop policy if exists study_challenges_team_read on public.study_challenges;
create policy study_challenges_team_read on public.study_challenges for select to authenticated using(team_id is not null and private.is_study_team_member(team_id));
drop policy if exists study_challenges_creator_insert on public.study_challenges;
create policy study_challenges_creator_insert on public.study_challenges for insert to authenticated with check(created_by=(select auth.uid()) and (team_id is null or private.is_study_team_manager(team_id)));
drop policy if exists study_challenges_manager_update on public.study_challenges;
create policy study_challenges_manager_update on public.study_challenges for update to authenticated using(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id))) with check(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id)));
drop policy if exists study_challenge_participant_read on public.study_challenge_participants;
create policy study_challenge_participant_read on public.study_challenge_participants for select to authenticated using(user_id=(select auth.uid()) or exists(select 1 from public.study_challenges c where c.id=challenge_id and c.team_id is not null and private.is_study_team_member(c.team_id)));
drop policy if exists study_challenge_join_self on public.study_challenge_participants;
create policy study_challenge_join_self on public.study_challenge_participants for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists study_challenge_progress_update on public.study_challenge_participants;
create policy study_challenge_progress_update on public.study_challenge_participants for update to authenticated using(false) with check(false);
revoke all on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants from anon,authenticated;
grant select,insert,update,delete on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants to authenticated;

-- PRIVATE STUDY BONDS: paired members, configured 48h cadence, opt-in public sharing.
create table if not exists public.study_bonds (
  id uuid primary key default gen_random_uuid(),
  member_low uuid not null references auth.users(id) on delete cascade,
  member_high uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check(status in ('pending','active','paused','ended')),
  level integer not null default 0 check(level>=0),
  xp_total bigint not null default 0 check(xp_total>=0),
  cycle_hours integer not null default 48 check(cycle_hours=48),
  next_deadline_at timestamptz,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_by uuid references auth.users(id) on delete set null,
  ended_at timestamptz,
  check(member_low<member_high),
  unique(member_low,member_high)
);
create table if not exists public.study_bond_members (
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  accepted_at timestamptz,
  left_at timestamptz,
  primary key(bond_id,user_id)
);
create table if not exists public.study_bond_missions (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  mission_key text not null,
  title jsonb not null default '{}'::jsonb,
  description jsonb not null default '{}'::jsonb,
  goal_config jsonb not null default '{}'::jsonb,
  reward_points integer,
  enabled boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  unique(bond_id,mission_key),
  check(reward_points is null or reward_points>=0)
);
create table if not exists public.study_bond_events (
  id uuid primary key default gen_random_uuid(),
  bond_id uuid not null references public.study_bonds(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  source_event_type text not null,
  source_event_id uuid not null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(bond_id,source_event_type,source_event_id)
);
alter table public.study_bonds enable row level security;
alter table public.study_bond_members enable row level security;
alter table public.study_bond_missions enable row level security;
alter table public.study_bond_events enable row level security;
drop policy if exists study_bonds_member_read on public.study_bonds;
create policy study_bonds_member_read on public.study_bonds for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=id and m.user_id=(select auth.uid()) and m.left_at is null));
drop policy if exists study_bond_members_self_read on public.study_bond_members;
create policy study_bond_members_self_read on public.study_bond_members for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists study_bond_missions_member_read on public.study_bond_missions;
create policy study_bond_missions_member_read on public.study_bond_missions for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=study_bond_missions.bond_id and m.user_id=(select auth.uid()) and m.left_at is null));
drop policy if exists study_bond_events_member_read on public.study_bond_events;
create policy study_bond_events_member_read on public.study_bond_events for select to authenticated
using(exists(select 1 from public.study_bond_members m where m.bond_id=study_bond_events.bond_id and m.user_id=(select auth.uid()) and m.left_at is null));
revoke all on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events from anon,authenticated;
grant select on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events to authenticated;

-- Explicit no-write client posture for challenge progress and bond progression.
-- Dedicated authenticated RPCs will be added in the feature implementation layer.
grant insert,update,delete on public.study_bond_members,public.study_bond_missions,public.study_bond_events,public.member_achievements,public.member_subject_progress,public.member_streaks,public.member_streak_events,public.xp_ledger,public.progression_rule_configs to service_role;

notify pgrst,'reload schema';
commit;
