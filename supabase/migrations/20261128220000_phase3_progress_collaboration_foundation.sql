begin;

-- Phase 3: append-only collaborative whiteboard operations, auditable XP and progression,
-- 48-hour streak state, teams/challenges, achievements and private study bonds.
-- Reward values and eligibility stay disabled until the product owner approves the rules.

-- WHITEBOARD: stable client operation identity + immutable server ordering.
alter table public.study_session_whiteboard_elements
  add column if not exists client_event_id uuid;
update public.study_session_whiteboard_elements
  set client_event_id=gen_random_uuid()
  where client_event_id is null;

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
    v_client_event:=gen_random_uuid();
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
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

drop trigger if exists study_session_whiteboard_operation_log on public.study_session_whiteboard_elements;
create trigger study_session_whiteboard_operation_log
after insert or update or delete on public.study_session_whiteboard_elements
for each row execute function private.log_whiteboard_operation();

-- Legacy writes without an operation id remain readable but are not part of the operation history.
-- All Phase 3 client inserts must provide one stable client_event_id per pointer gesture.
update public.study_session_whiteboard_elements set client_event_id=gen_random_uuid() where client_event_id is null;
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
 and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$'
 and private.is_session_participant(split_part(name,'/',1)::uuid)
);
drop policy if exists study_session_files_private_insert on storage.objects;
create policy study_session_files_private_insert on storage.objects
for insert to authenticated
with check(
 bucket_id='study-session-files'
 and split_part(name,'/',1) ~* '^[0-9a-f-]{36}$'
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

-- The file metadata row follows the same session access boundary as the Storage object.
alter table public.study_session_files enable row level security;
drop policy if exists study_session_files_select on public.study_session_files;
create policy study_session_files_select on public.study_session_files
for select to authenticated using(private.is_session_participant(session_id));
drop policy if exists study_session_files_insert on public.study_session_files;
create policy study_session_files_insert on public.study_session_files
for insert to authenticated with check(
 uploader_id=(select auth.uid())
 and private.is_present_session_participant(session_id)
);
drop policy if exists study_session_files_delete on public.study_session_files;
create policy study_session_files_delete on public.study_session_files
for delete to authenticated using(
 (uploader_id=(select auth.uid()) or private.is_session_moderator(session_id))
 and private.is_session_participant(session_id)
);
revoke all on public.study_session_files from anon;
grant select,insert,delete on public.study_session_files to authenticated;

-- Private shared notes, questions and answers. Direct author spoofing is prevented.
create or replace function public.add_shared_study_session_note(
  p_session_id uuid,p_body text,p_note_kind text default 'note'
) returns public.study_session_notes
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid := auth.uid();
  v_note public.study_session_notes%rowtype;
  v_session_status text;
  v_group_id uuid;
  v_member_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 10000 then
    raise exception 'NOTE_BODY_INVALID' using errcode='22023';
  end if;
  if p_note_kind is null or p_note_kind not in ('note','question','answer','resource') then
    raise exception 'NOTE_KIND_INVALID' using errcode='22023';
  end if;
  if not private.is_present_session_participant(p_session_id) then
    raise exception 'SESSION_PARTICIPANT_REQUIRED' using errcode='42501';
  end if;
  select status,group_id into v_session_status,v_group_id
  from public.study_sessions where id=p_session_id for update;
  if v_session_status is null or v_session_status not in ('active','paused') then
    raise exception 'SESSION_NOT_OPEN_FOR_CONTRIBUTIONS';
  end if;
  insert into public.study_session_notes(session_id,author_id,body,note_kind)
  values(p_session_id,v_user,btrim(p_body),p_note_kind)
  returning * into v_note;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(p_session_id,v_user,'collaboration.note_added',jsonb_build_object('note_id',v_note.id,'note_kind',p_note_kind));
  return v_note;
end;
$function$;
revoke all on function public.add_shared_study_session_note(uuid,text,text) from public,anon;
grant execute on function public.add_shared_study_session_note(uuid,text,text) to authenticated;

-- SESSION NOTES + GOALS: immutable contributor attribution and RPC-guarded completion.
alter table public.study_session_goals
  add column if not exists contribution_event_id uuid;
create unique index if not exists study_session_goals_contribution_event_uidx
  on public.study_session_goals(session_id,contribution_event_id)
  where contribution_event_id is not null;

create or replace function public.set_shared_study_session_goal_completion(
  p_goal_id uuid,p_completed boolean
) returns public.study_session_goals
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid := auth.uid();
  v_goal public.study_session_goals%rowtype;
  v_session uuid;
  v_session_status text;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_goal from public.study_session_goals where id=p_goal_id for update;
  if not found then raise exception 'GOAL_NOT_FOUND'; end if;
  v_session:=v_goal.session_id;
  if not private.is_present_session_participant(v_session) then
    raise exception 'SESSION_PARTICIPANT_REQUIRED' using errcode='42501';
  end if;
  select status into v_session_status from public.study_sessions where id=v_session for update;
  if v_session_status is distinct from 'active' and v_session_status is distinct from 'paused' then
    raise exception 'SESSION_NOT_OPEN_FOR_CONTRIBUTIONS';
  end if;
  update public.study_session_goals
  set completed=p_completed,
      completed_by=case when p_completed then v_user else null end,
      completed_at=case when p_completed then now() else null end,
      updated_at=now()
  where id=p_goal_id
  returning * into v_goal;
  if p_completed then
    insert into public.study_session_events(session_id,actor_id,event_type,payload)
    values(v_session,v_user,'goal.completed',jsonb_build_object('goal_id',p_goal_id,'contributor_id',v_user));
  else
    insert into public.study_session_events(session_id,actor_id,event_type,payload)
    values(v_session,v_user,'goal.reopened',jsonb_build_object('goal_id',p_goal_id));
  end if;
  return v_goal;
end;
$function$;
revoke all on function public.set_shared_study_session_goal_completion(uuid,boolean) from public,anon;
grant execute on function public.set_shared_study_session_goal_completion(uuid,boolean) to authenticated;

-- PROGRESSION RULES: no active weights until they are explicitly decided.
create or replace function private.create_shared_study_session_goal(
  p_session_id uuid,p_text text
) returns public.study_session_goals
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid := auth.uid();
  v_goal public.study_session_goals%rowtype;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_text is null or char_length(btrim(p_text)) not between 1 and 300 then
    raise exception 'GOAL_TEXT_INVALID' using errcode='22023';
  end if;
  if not private.is_present_session_participant(p_session_id) then
    raise exception 'SESSION_PARTICIPANT_REQUIRED' using errcode='42501';
  end if;
  insert into public.study_session_goals(session_id,text,created_by)
  values(p_session_id,btrim(p_text),v_user)
  returning * into v_goal;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(p_session_id,v_user,'goal.created',jsonb_build_object('goal_id',v_goal.id,'created_by',v_user));
  return v_goal;
end;
$function$;
revoke all on function private.create_shared_study_session_goal(uuid,text) from public,anon,authenticated;

create or replace function public.create_shared_study_session_goal(p_session_id uuid,p_text text)
returns public.study_session_goals
language plpgsql
security definer
set search_path=''
as $function$
declare v_goal public.study_session_goals%rowtype;
begin
  v_goal:=private.create_shared_study_session_goal(p_session_id,p_text);
  return v_goal;
end;
$function$;
revoke all on function public.create_shared_study_session_goal(uuid,text) from public,anon;
grant execute on function public.create_shared_study_session_goal(uuid,text) to authenticated;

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
grant execute on function private.record_xp_reward(uuid,text,text,uuid,text,uuid,uuid) to service_role;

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
drop policy if exists study_team_members_self_leave on public.study_team_members;
drop policy if exists study_team_members_manager_remove on public.study_team_members;
drop policy if exists study_challenges_team_read on public.study_challenges;
create policy study_challenges_team_read on public.study_challenges for select to authenticated using(team_id is not null and private.is_study_team_member(team_id));
drop policy if exists study_challenges_creator_insert on public.study_challenges;
create policy study_challenges_creator_insert on public.study_challenges for insert to authenticated with check(created_by=(select auth.uid()) and (team_id is null or private.is_study_team_manager(team_id)));
drop policy if exists study_challenges_manager_update on public.study_challenges;
create policy study_challenges_manager_update on public.study_challenges for update to authenticated using(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id))) with check(created_by=(select auth.uid()) or (team_id is not null and private.is_study_team_manager(team_id)));
drop policy if exists study_challenge_participant_read on public.study_challenge_participants;
create policy study_challenge_participant_read on public.study_challenge_participants for select to authenticated using(user_id=(select auth.uid()) or exists(select 1 from public.study_challenges c where c.id=challenge_id and c.team_id is not null and private.is_study_team_member(c.team_id)));
drop policy if exists study_challenge_join_self on public.study_challenge_participants;
drop policy if exists study_challenge_progress_update on public.study_challenge_participants;
revoke all on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants from anon,authenticated;
grant select on public.study_teams,public.study_team_members,public.study_challenges,public.study_challenge_participants to authenticated;

-- STUDY BONDS: explicit pair invite/accept/leave lifecycle, with pair-bound access.
-- Study Bond state is private to the pair; accepted member rows and read access are
-- created only by the two authenticated lifecycle functions.
create or replace function private.is_study_bond_member(p_bond_id uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select exists(
  select 1 from public.study_bond_members m
  where m.bond_id=p_bond_id and m.user_id=(select auth.uid())
    and m.accepted_at is not null and m.left_at is null
 )
$function$;
revoke all on function private.is_study_bond_member(uuid) from public,anon,authenticated;

drop policy if exists study_bonds_member_read on public.study_bonds;
create policy study_bonds_member_read on public.study_bonds for select to authenticated
using(private.is_study_bond_member(id));
drop policy if exists study_bond_members_self_read on public.study_bond_members;
create policy study_bond_members_self_read on public.study_bond_members for select to authenticated
using(user_id=(select auth.uid()) or private.is_study_bond_member(bond_id));
drop policy if exists study_bond_missions_member_read on public.study_bond_missions;
create policy study_bond_missions_member_read on public.study_bond_missions for select to authenticated
using(private.is_study_bond_member(bond_id));
drop policy if exists study_bond_events_member_read on public.study_bond_events;
create policy study_bond_events_member_read on public.study_bond_events for select to authenticated
using(private.is_study_bond_member(bond_id));
revoke all on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events from anon,authenticated;
grant select on public.study_bonds,public.study_bond_members,public.study_bond_missions,public.study_bond_events to authenticated;

create or replace function public.create_study_bond(p_partner_id uuid)
returns public.study_bonds
language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_low uuid;
 v_high uuid;
 v_bond public.study_bonds%rowtype;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_partner_id is null or p_partner_id=v_user then raise exception 'INVALID_BOND_PARTNER' using errcode='22023'; end if;
 v_low:=least(v_user,p_partner_id);v_high:=greatest(v_user,p_partner_id);
 insert into public.study_bonds(member_low,member_high,status,created_by,cycle_hours)
 values(v_low,v_high,'pending',v_user,48)
 on conflict(member_low,member_high) do nothing;
 select * into v_bond from public.study_bonds where member_low=v_low and member_high=v_high for update;
 if v_bond.status='ended' then raise exception 'BOND_ALREADY_ENDED'; end if;
 if v_bond.created_by<>v_user and v_bond.status='pending' then
  return v_bond;
 end if;
 insert into public.study_bond_members(bond_id,user_id) values(v_bond.id,v_user)
 on conflict(bond_id,user_id) do update set left_at=null;
 insert into public.study_bond_events(bond_id,actor_id,source_event_type,source_event_id,event_type,payload)
 values(v_bond.id,v_user,'bond.invited',v_bond.id,'bond.invited',jsonb_build_object('partner_id',p_partner_id))
 on conflict(bond_id,source_event_type,source_event_id) do nothing;
 return v_bond;
end;
$function$;
revoke all on function public.create_study_bond(uuid) from public,anon;
grant execute on function public.create_study_bond(uuid) to authenticated;

create or replace function public.accept_study_bond(p_bond_id uuid)
returns public.study_bonds language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_bond public.study_bonds%rowtype;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 select * into v_bond from public.study_bonds where id=p_bond_id for update;
 if not found or v_bond.status<>'pending' or v_bond.created_by=v_user
    or v_user not in (v_bond.member_low,v_bond.member_high) then
  raise exception 'BOND_INVITE_NOT_AVAILABLE' using errcode='42501';
 end if;
 if not exists(select 1 from public.study_bond_members where bond_id=p_bond_id and user_id=v_bond.created_by and accepted_at is null and left_at is null) then
  raise exception 'BOND_INVITE_NOT_AVAILABLE';
 end if;
 insert into public.study_bond_members(bond_id,user_id,accepted_at) values(p_bond_id,v_user,now())
 on conflict(bond_id,user_id) do update set accepted_at=now(),left_at=null;
 update public.study_bond_members set accepted_at=now() where bond_id=p_bond_id and user_id=v_bond.created_by;
 update public.study_bonds set status='active',updated_at=now(),next_deadline_at=now()+interval '48 hours'
 where id=p_bond_id returning * into v_bond;
 insert into public.study_bond_events(bond_id,actor_id,source_event_type,source_event_id,event_type)
 values(p_bond_id,v_user,'bond.accepted',p_bond_id,'bond.accepted')
 on conflict(bond_id,source_event_type,source_event_id) do nothing;
 return v_bond;
end;
$function$;
revoke all on function public.accept_study_bond(uuid) from public,anon;
grant execute on function public.accept_study_bond(uuid) to authenticated;

create or replace function public.leave_study_bond(p_bond_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 update public.study_bond_members set left_at=now()
 where bond_id=p_bond_id and user_id=v_user and left_at is null;
 if not found then raise exception 'BOND_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
 update public.study_bonds set status='ended',ended_by=v_user,ended_at=now(),updated_at=now()
 where id=p_bond_id and status<>'ended'
   and exists(select 1 from public.study_bond_members m where m.bond_id=p_bond_id and m.user_id=v_user);
end;
$function$;
revoke all on function public.leave_study_bond(uuid) from public,anon;
grant execute on function public.leave_study_bond(uuid) to authenticated;

-- TEAM AND CHALLENGE LIFECYCLE: creator/member permissions enforced in server functions.
create or replace function public.create_study_team(p_name text,p_description text default '')
returns public.study_teams
language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_team public.study_teams%rowtype;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_name is null or char_length(btrim(p_name)) not between 2 and 60 or char_length(coalesce(p_description,''))>600 then
  raise exception 'TEAM_DETAILS_INVALID' using errcode='22023';
 end if;
 insert into public.study_teams(name,description,created_by) values(btrim(p_name),btrim(coalesce(p_description,'')),v_user) returning * into v_team;
 insert into public.study_team_members(team_id,user_id,member_role) values(v_team.id,v_user,'owner');
 return v_team;
end;
$function$;
revoke all on function public.create_study_team(text,text) from public,anon;
grant execute on function public.create_study_team(text,text) to authenticated;

-- Membership tracks prior exits for safe rejoining and history.
alter table public.study_team_members add column if not exists left_at timestamptz;

create or replace function public.join_study_team(p_team_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if not exists(select 1 from public.study_teams where id=p_team_id) then raise exception 'TEAM_NOT_FOUND'; end if;
 insert into public.study_team_members(team_id,user_id,member_role,left_at) values(p_team_id,v_user,'member',null)
 on conflict(team_id,user_id) do update set left_at=null where public.study_team_members.member_role<>'owner';
end;
$function$;
create or replace function public.leave_study_team(p_team_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if exists(select 1 from public.study_team_members where team_id=p_team_id and user_id=v_user and member_role='owner' and left_at is null) then
  raise exception 'TEAM_OWNER_CANNOT_LEAVE_WITHOUT_TRANSFER';
 end if;
 update public.study_team_members set left_at=now()
 where team_id=p_team_id and user_id=v_user and left_at is null;
end;
$function$;
revoke all on function public.join_study_team(uuid),public.leave_study_team(uuid) from public,anon;
grant execute on function public.join_study_team(uuid),public.leave_study_team(uuid) to authenticated;

create or replace function private.is_study_challenge_member(p_challenge_id uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
 select exists(
  select 1 from public.study_challenge_participants p
  where p.challenge_id=p_challenge_id and p.user_id=(select auth.uid())
 )
$function$;
revoke all on function private.is_study_challenge_member(uuid) from public,anon,authenticated;

drop policy if exists study_challenges_team_read on public.study_challenges;
create policy study_challenges_team_read on public.study_challenges for select to authenticated
using(
 (team_id is not null and private.is_study_team_member(team_id))
 or (team_id is null and (created_by=(select auth.uid()) or private.is_study_challenge_member(id)))
);

drop policy if exists study_challenge_participant_read on public.study_challenge_participants;
create policy study_challenge_participant_read on public.study_challenge_participants for select to authenticated
using(
 user_id=(select auth.uid())
 or (exists(select 1 from public.study_challenges c where c.id=challenge_id and c.team_id is not null and private.is_study_team_member(c.team_id)))
 or private.is_study_challenge_member(challenge_id)
);

create or replace function public.create_study_challenge(
 p_team_id uuid,p_title text,p_description text,p_goal_config jsonb,p_scoring_config jsonb,
 p_reward_config jsonb,p_starts_at timestamptz,p_ends_at timestamptz
) returns public.study_challenges
language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_challenge public.study_challenges%rowtype;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 2 and 100
   or char_length(coalesce(p_description,''))>1000 or p_starts_at is null or p_ends_at<=p_starts_at
   or jsonb_typeof(coalesce(p_goal_config,'{}'::jsonb))<>'object'
   or jsonb_typeof(coalesce(p_scoring_config,'{}'::jsonb))<>'object'
   or jsonb_typeof(coalesce(p_reward_config,'{}'::jsonb))<>'object' then
  raise exception 'CHALLENGE_DETAILS_INVALID' using errcode='22023';
 end if;
 if p_team_id is not null and not private.is_study_team_manager(p_team_id) then
  raise exception 'TEAM_MANAGER_REQUIRED' using errcode='42501';
 end if;
 insert into public.study_challenges(team_id,created_by,title,description,goal_config,scoring_config,reward_config,starts_at,ends_at,status)
 values(p_team_id,v_user,btrim(p_title),btrim(coalesce(p_description,'')),coalesce(p_goal_config,'{}'::jsonb),
        coalesce(p_scoring_config,'{}'::jsonb),coalesce(p_reward_config,'{"points":null,"requires_approval":true}'::jsonb),
        p_starts_at,p_ends_at,case when p_starts_at<=now() then 'active' else 'draft' end)
 returning * into v_challenge;
 if p_team_id is not null then
  insert into public.study_challenge_participants(challenge_id,user_id) values(v_challenge.id,v_user);
 end if;
 return v_challenge;
end;
$function$;
revoke all on function public.create_study_challenge(uuid,text,text,jsonb,jsonb,jsonb,timestamptz,timestamptz) from public,anon;
grant execute on function public.create_study_challenge(uuid,text,text,jsonb,jsonb,jsonb,timestamptz,timestamptz) to authenticated;

create or replace function public.join_study_challenge(p_challenge_id uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare v_user uuid:=auth.uid(); v_challenge public.study_challenges%rowtype;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 select * into v_challenge from public.study_challenges where id=p_challenge_id for update;
 if not found then raise exception 'CHALLENGE_NOT_FOUND'; end if;
 if v_challenge.status not in ('active','draft') or v_challenge.ends_at<=now() then
  raise exception 'CHALLENGE_CLOSED';
 end if;
 if v_challenge.team_id is not null and not private.is_study_team_member(v_challenge.team_id) then
  raise exception 'TEAM_MEMBERSHIP_REQUIRED' using errcode='42501';
 end if;
 if v_challenge.team_id is null and v_challenge.created_by<>v_user then
  raise exception 'PRIVATE_CHALLENGE_NOT_AVAILABLE' using errcode='42501';
 end if;
 insert into public.study_challenge_participants(challenge_id,user_id)
 values(p_challenge_id,v_user) on conflict(challenge_id,user_id) do nothing;
end;
$function$;
revoke all on function public.join_study_challenge(uuid) from public,anon;
grant execute on function public.join_study_challenge(uuid) to authenticated;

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
-- Pair members are restricted by the parent bond's two member UUIDs; no cross-bond invite rows are accepted.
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

do $publication$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='study_session_whiteboard_operations') then
  alter publication supabase_realtime add table public.study_session_whiteboard_operations;
 end if;
end;
$publication$;

notify pgrst,'reload schema';
commit;
