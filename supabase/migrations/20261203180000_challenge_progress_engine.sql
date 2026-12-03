-- Challenges track verified shared-session attendance; reward scoring stays disabled.
create table if not exists public.study_challenge_progress_events (
  challenge_id uuid not null references public.study_challenges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null references public.study_sessions(id) on delete cascade,
  metric text not null check(metric in ('sessions','shared_study_minutes')),
  metric_value integer not null check(metric_value>0),
  created_at timestamptz not null default now(),
  primary key(challenge_id,user_id,session_id)
);
alter table public.study_challenge_progress_events enable row level security;
revoke all on public.study_challenge_progress_events from public,anon,authenticated;

create or replace function public.create_study_challenge(
 p_team_id uuid,p_title text,p_description text,p_goal_config jsonb,p_scoring_config jsonb,
 p_reward_config jsonb,p_starts_at timestamptz,p_ends_at timestamptz
) returns public.study_challenges
language plpgsql security definer set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_challenge public.study_challenges%rowtype;
 v_metric text;
 v_target integer;
 v_reward jsonb:=coalesce(p_reward_config,'{"points":null,"requires_approval":true}'::jsonb);
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_title is null or char_length(btrim(p_title)) not between 2 and 100
   or char_length(coalesce(p_description,''))>1000
   or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at
   or jsonb_typeof(coalesce(p_goal_config,'{}'::jsonb))<>'object'
   or jsonb_typeof(coalesce(p_scoring_config,'{}'::jsonb))<>'object'
   or jsonb_typeof(v_reward)<>'object' then
  raise exception 'CHALLENGE_DETAILS_INVALID' using errcode='22023';
 end if;
 v_metric:=p_goal_config->>'metric';
 begin
  if v_metric='sessions' then
    v_target:=(p_goal_config->>'target_count')::integer;
    if v_target is null or v_target not between 1 and 10000 then raise exception 'invalid'; end if;
  elsif v_metric='shared_study_minutes' then
    v_target:=(p_goal_config->>'target_minutes')::integer;
    if v_target is null or v_target not between 1 and 100000 then raise exception 'invalid'; end if;
  else
    raise exception 'invalid';
  end if;
 exception when others then
  raise exception 'CHALLENGE_GOAL_INVALID' using errcode='22023';
 end;
 if coalesce(p_scoring_config,'{}'::jsonb)<>'{}'::jsonb then
  raise exception 'CHALLENGE_SCORING_NOT_CONFIGURED' using errcode='22023';
 end if;
 if coalesce(v_reward->>'points','null')<>'null'
   or coalesce(v_reward->>'requires_approval','false')<>'true' then
  raise exception 'CHALLENGE_REWARD_NOT_APPROVED' using errcode='22023';
 end if;
 if p_team_id is not null and not private.is_study_team_manager(p_team_id) then
  raise exception 'TEAM_MANAGER_REQUIRED' using errcode='42501';
 end if;

 insert into public.study_challenges(
  team_id,created_by,title,description,goal_config,scoring_config,reward_config,starts_at,ends_at,status
 ) values(
  p_team_id,v_user,btrim(p_title),btrim(coalesce(p_description,'')),p_goal_config,'{}'::jsonb,
  '{"points":null,"requires_approval":true}'::jsonb,p_starts_at,p_ends_at,
  case when p_starts_at<=now() then 'active' else 'draft' end
 ) returning * into v_challenge;

 -- The creator participates in both personal and team challenges immediately.
 insert into public.study_challenge_participants(challenge_id,user_id)
 values(v_challenge.id,v_user)
 on conflict(challenge_id,user_id) do nothing;
 return v_challenge;
end;
$function$;
revoke all on function public.create_study_challenge(uuid,text,text,jsonb,jsonb,jsonb,timestamptz,timestamptz) from public,anon;
grant execute on function public.create_study_challenge(uuid,text,text,jsonb,jsonb,jsonb,timestamptz,timestamptz) to authenticated;

create or replace function private.apply_completed_session_challenge_progress()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_event_at timestamptz:=coalesce(new.ended_at,now());
 v_part record;
 v_challenge record;
 v_metric text;
 v_progress_key text;
 v_target integer;
 v_delta integer;
 v_current integer;
 v_next integer;
 v_inserted integer;
 v_progress jsonb;
begin
 if new.status<>'completed' or old.status is not distinct from new.status then return new; end if;

 for v_part in
  select p.user_id,
    coalesce(sum(greatest(0,floor(extract(epoch from(coalesce(i.left_at,v_event_at)-i.joined_at)))::integer)),0)::integer as attendance_seconds
  from public.study_session_participants p
  left join public.study_session_intervals i
    on i.session_id=p.session_id and i.participant_id=p.id
  where p.session_id=new.id
  group by p.user_id
 loop
  if v_part.attendance_seconds<=0 then continue; end if;

  for v_challenge in
   select c.id,c.goal_config,cp.progress,cp.completed_at,cp.joined_at
   from public.study_challenge_participants cp
   join public.study_challenges c on c.id=cp.challenge_id
   where cp.user_id=v_part.user_id
     and cp.joined_at<=v_event_at
     and c.status in ('draft','active')
     and c.starts_at<=v_event_at and c.ends_at>v_event_at
   for update of cp
  loop
   if v_challenge.completed_at is not null then continue; end if;
   v_metric:=v_challenge.goal_config->>'metric';
   begin
    if v_metric='sessions' then
     v_target:=nullif(v_challenge.goal_config->>'target_count','')::integer;
     v_delta:=1;
     v_progress_key:='sessions_completed';
    elsif v_metric='shared_study_minutes' then
     v_target:=nullif(v_challenge.goal_config->>'target_minutes','')::integer*60;
     v_delta:=v_part.attendance_seconds;
     v_progress_key:='seconds_completed';
    else
     continue;
    end if;
   exception when others then
    continue;
   end;
   if v_target is null or v_target<1 then continue; end if;

   insert into public.study_challenge_progress_events(challenge_id,user_id,session_id,metric,metric_value)
   values(v_challenge.id,v_part.user_id,new.id,v_metric,v_delta)
   on conflict(challenge_id,user_id,session_id) do nothing
   returning 1 into v_inserted;
   if v_inserted is null then continue; end if;

   v_current:=coalesce(nullif(v_challenge.progress->>v_progress_key,'')::integer,0);
   v_next:=least(v_target,v_current+v_delta);
   if v_metric='sessions' then
    v_progress:=coalesce(v_challenge.progress,'{}'::jsonb)||
      jsonb_build_object('metric',v_metric,'sessions_completed',v_next,
        'target_count',v_target,'last_session_id',new.id);
   else
    v_progress:=coalesce(v_challenge.progress,'{}'::jsonb)||
      jsonb_build_object('metric',v_metric,'seconds_completed',v_next,
        'target_minutes',v_target/60,'last_session_id',new.id);
   end if;
   update public.study_challenge_participants
   set progress=v_progress,
       completed_at=case when v_next>=v_target then coalesce(completed_at,v_event_at) else completed_at end
   where challenge_id=v_challenge.id and user_id=v_part.user_id;
   v_inserted:=null;
  end loop;
 end loop;
 return new;
end;
$function$;

revoke all on function private.apply_completed_session_challenge_progress() from public,anon,authenticated;
drop trigger if exists apply_completed_session_challenge_progress on public.study_sessions;
create trigger apply_completed_session_challenge_progress
after update of status on public.study_sessions
for each row
when (new.status='completed' and old.status is distinct from new.status)
execute function private.apply_completed_session_challenge_progress();

create or replace function public.advance_study_challenge_lifecycle()
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_count integer:=0;
 v_changed integer:=0;
begin
 update public.study_challenges
 set status='active',updated_at=now()
 where status='draft' and starts_at<=now() and ends_at>now();
 get diagnostics v_changed=row_count;
 v_count:=v_count+v_changed;
 update public.study_challenges
 set status='completed',updated_at=now()
 where status in ('draft','active') and ends_at<=now();
 get diagnostics v_changed=row_count;
 return v_count+v_changed;
end;
$function$;
revoke all on function public.advance_study_challenge_lifecycle() from public,anon,authenticated;

do $schedule$
declare v_job_id bigint;
begin
 select jobid into v_job_id from cron.job where jobname='study-challenge-lifecycle';
 if v_job_id is not null then perform cron.unschedule(v_job_id); end if;
 perform cron.schedule('study-challenge-lifecycle','* * * * *','select public.advance_study_challenge_lifecycle();');
end;
$schedule$;

do $publication$
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='study_challenge_participants') then
   alter publication supabase_realtime add table public.study_challenge_participants;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='study_challenges') then
   alter publication supabase_realtime add table public.study_challenges;
  end if;
 end if;
end;
$publication$;


-- Persist user-facing notifications when verified challenge or XP progress is earned.
alter table public.in_app_notifications
  drop constraint if exists in_app_notifications_notification_type_check;
alter table public.in_app_notifications
  add constraint in_app_notifications_notification_type_check
  check (notification_type = any (array[
    'private_message','group_message','group_member_added','story_reaction',
    'study_session_started','study_session_created','study_session_invitation',
    'study_challenge_completed','study_progress_earned','study_goal_completed'
  ]::text[]));

create or replace function private.notify_study_challenge_completed()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare v_title text;
begin
  if new.completed_at is null or old.completed_at is not null then return new; end if;
  select title into v_title from public.study_challenges where id=new.challenge_id;
  insert into public.in_app_notifications(recipient_id,actor_id,notification_type,payload)
  select new.user_id,new.user_id,'study_challenge_completed',
    jsonb_build_object('challenge_id',new.challenge_id,'title',coalesce(v_title,'Study challenge'))
  where not exists (
    select 1 from public.in_app_notifications n
    where n.recipient_id=new.user_id
      and n.notification_type='study_challenge_completed'
      and n.payload->>'challenge_id'=new.challenge_id::text
  );
  return new;
end;
$function$;
revoke all on function private.notify_study_challenge_completed() from public,anon,authenticated;
drop trigger if exists notify_study_challenge_completed on public.study_challenge_participants;
create trigger notify_study_challenge_completed
after update of completed_at on public.study_challenge_participants
for each row when (new.completed_at is not null and old.completed_at is null)
execute function private.notify_study_challenge_completed();

create or replace function private.notify_study_progress_earned()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if new.points<=0 then return new; end if;
  insert into public.in_app_notifications(recipient_id,actor_id,notification_type,payload)
  values(new.user_id,new.user_id,'study_progress_earned',jsonb_build_object(
    'points',new.points,'category',new.category,'session_id',new.session_id,
    'source_event_type',new.source_event_type,'source_event_id',new.source_event_id
  ));
  return new;
end;
$function$;
revoke all on function private.notify_study_progress_earned() from public,anon,authenticated;
drop trigger if exists notify_study_progress_earned on public.xp_ledger;
create trigger notify_study_progress_earned
after insert on public.xp_ledger
for each row execute function private.notify_study_progress_earned();


create or replace function private.notify_academic_study_goal_completed()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
begin
  if new.completed_at is null then return new; end if;
  if tg_op='UPDATE' and old.completed_at is not null then return new; end if;
  insert into public.in_app_notifications(recipient_id,actor_id,notification_type,payload)
  select new.user_id,new.user_id,'study_goal_completed',
    jsonb_build_object('goal_id',new.id,'title',new.title)
  where not exists (
    select 1 from public.in_app_notifications n
    where n.recipient_id=new.user_id
      and n.notification_type='study_goal_completed'
      and n.payload->>'goal_id'=new.id::text
  );
  return new;
end;
$function$;
revoke all on function private.notify_academic_study_goal_completed() from public,anon,authenticated;
drop trigger if exists notify_academic_study_goal_completed on public.academic_study_goals;
create trigger notify_academic_study_goal_completed
after insert or update on public.academic_study_goals
for each row execute function private.notify_academic_study_goal_completed();


-- Keep the existing authorization predicates but evaluate auth.uid() once per
-- statement rather than once per row. This is a performance-only RLS rewrite.
drop policy if exists study_session_notification_preferences_select on public.study_session_notification_preferences;
create policy study_session_notification_preferences_select on public.study_session_notification_preferences
for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists study_session_notification_preferences_insert on public.study_session_notification_preferences;
create policy study_session_notification_preferences_insert on public.study_session_notification_preferences
for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists study_session_notification_preferences_update on public.study_session_notification_preferences;
create policy study_session_notification_preferences_update on public.study_session_notification_preferences
for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

drop policy if exists study_session_whiteboard_elements_insert on public.study_session_whiteboard_elements;
create policy study_session_whiteboard_elements_insert on public.study_session_whiteboard_elements
for insert to authenticated
with check(private.is_present_session_participant(session_id) and created_by=(select auth.uid()));
drop policy if exists study_session_whiteboard_elements_update on public.study_session_whiteboard_elements;
create policy study_session_whiteboard_elements_update on public.study_session_whiteboard_elements
for update to authenticated
using(private.is_present_session_participant(session_id) and (created_by=(select auth.uid()) or private.is_session_moderator(session_id)))
with check(private.is_present_session_participant(session_id) and (created_by=(select auth.uid()) or private.is_session_moderator(session_id)));
drop policy if exists study_session_whiteboard_elements_delete on public.study_session_whiteboard_elements;
create policy study_session_whiteboard_elements_delete on public.study_session_whiteboard_elements
for delete to authenticated
using(private.is_present_session_participant(session_id) and (created_by=(select auth.uid()) or private.is_session_moderator(session_id)));

drop policy if exists study_session_whiteboard_pages_insert on public.study_session_whiteboard_pages;
create policy study_session_whiteboard_pages_insert on public.study_session_whiteboard_pages
for insert to authenticated
with check(private.is_present_session_participant(session_id) and updated_by=(select auth.uid()));
drop policy if exists study_session_whiteboard_pages_update on public.study_session_whiteboard_pages;
create policy study_session_whiteboard_pages_update on public.study_session_whiteboard_pages
for update to authenticated
using(private.is_present_session_participant(session_id))
with check(private.is_present_session_participant(session_id) and updated_by=(select auth.uid()));


-- The snapshot reads clock_timestamp() for elapsed-time and presence values,
-- so it must be VOLATILE rather than claiming statement-stable semantics.
create or replace function public.get_study_session_snapshot(p_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_session public.study_sessions%rowtype;
  v_seconds bigint;
  v_pid uuid;
  v_is_present boolean;
  v_is_allowed boolean:=false;
  v_now timestamptz:=clock_timestamp();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  select * into v_session from public.study_sessions where id=p_session_id;
  if not found then raise exception 'SESSION_NOT_FOUND' using errcode='P0002'; end if;

  select p.id,p.attendance_state='present'
  into v_pid,v_is_present
  from public.study_session_participants p
  where p.session_id=p_session_id and p.user_id=v_user;

  if v_pid is not null then
    v_is_allowed:=true;
  elsif v_session.access_type='group' then
    v_is_allowed:=exists(select 1 from public.group_members gm where gm.group_id=v_session.group_id and gm.user_id=v_user);
  end if;

  if not v_is_allowed then raise exception 'SESSION_NOT_FOUND_OR_FORBIDDEN' using errcode='42501'; end if;

  v_seconds:=v_session.accumulated_study_seconds;
  if v_session.status='active' and v_session.running_since is not null then
    v_seconds:=v_seconds+greatest(0,floor(extract(epoch from(v_now-v_session.running_since)))::bigint);
  end if;

  return jsonb_build_object(
    'id',v_session.id,'title',v_session.title,'subject',v_session.subject,'subject_color',v_session.subject_color,
    'session_type',v_session.session_type,'status',v_session.status,'access_type',v_session.access_type,
    'starts_at',v_session.starts_at,'started_at',v_session.started_at,'ended_at',v_session.ended_at,
    'planned_duration_seconds',v_session.planned_duration_seconds,'accumulated_study_seconds',v_seconds,
    'running_since',v_session.running_since,'server_now',v_now,'host_id',v_session.host_id,
    'participant_id',v_pid,'is_present',coalesce(v_is_present,false),'allow_audio',v_session.allow_audio,
    'speaker_seat_count',(select count(*) from public.study_session_speaker_seats where session_id=p_session_id),
    'participant_count',(select count(*) from public.study_session_participants p where p.session_id=p_session_id and p.attendance_state='present'
      and exists(select 1 from public.study_session_devices d where d.session_id=p_session_id and d.participant_id=p.id and d.connection_state='connected' and d.last_seen_at>v_now-interval '45 seconds'))
  );
end;
$function$;


-- A database insert is only "sent". A recipient becomes "delivered" after
-- their authenticated client actually loads the message.
create or replace function private.on_message_inserted()
returns trigger
language plpgsql
security definer
set search_path=pg_catalog, public, private
as $function$
declare v_kind text;
begin
  update public.conversations set last_message_at=new.created_at,updated_at=now()
  where id=new.conversation_id;
  select kind into v_kind from public.conversations where id=new.conversation_id;

  insert into public.message_receipts(message_id,user_id,delivered_at)
  select new.id,cm.user_id,null
  from public.conversation_members cm
  where cm.conversation_id=new.conversation_id and cm.user_id<>new.sender_id
  on conflict(message_id,user_id) do nothing;

  insert into public.in_app_notifications(recipient_id,actor_id,notification_type,payload)
  select cm.user_id,new.sender_id,
    case when v_kind='direct' then 'private_message' else 'group_message' end,
    jsonb_build_object('conversation_id',new.conversation_id,'message_id',new.id)
  from public.conversation_members cm
  where cm.conversation_id=new.conversation_id
    and cm.user_id<>new.sender_id and not cm.muted;
  return new;
end;
$function$;
revoke all on function private.on_message_inserted() from public,anon,authenticated;

create or replace function public.mark_messages_delivered(p_message_ids uuid[])
returns integer
language plpgsql
security definer
set search_path=pg_catalog, public, private
as $function$
declare
  v_user uuid:=auth.uid();
  v_count integer:=0;
begin
  if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if coalesce(cardinality(p_message_ids),0)=0 then return 0; end if;
  if cardinality(p_message_ids)>500 then raise exception 'Too many messages' using errcode='22023'; end if;

  insert into public.message_receipts(message_id,user_id,delivered_at)
  select distinct m.id,v_user,now()
  from public.messages m
  where m.id=any(p_message_ids)
    and m.sender_id<>v_user
    and private.is_conversation_member(m.conversation_id)
  on conflict(message_id,user_id)
  do update set delivered_at=coalesce(public.message_receipts.delivered_at,excluded.delivered_at);

  get diagnostics v_count=row_count;
  return v_count;
end;
$function$;
revoke all on function public.mark_messages_delivered(uuid[]) from public,anon;
grant execute on function public.mark_messages_delivered(uuid[]) to authenticated;

notify pgrst,'reload schema';
