-- Server-owned completion pipeline for shared-session XP and 48-hour streaks.
-- It is intentionally dormant until the existing group_participation rule is
-- enabled with an explicit attendance threshold. No point values are seeded.

create or replace function private.record_member_streak_event(
  p_user_id uuid,
  p_source_event_type text,
  p_source_event_id uuid,
  p_qualified_at timestamptz,
  p_timezone text default 'UTC'
)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_streak public.member_streaks%rowtype;
  v_event_id uuid;
  v_next bigint;
  v_at timestamptz;
  v_timezone text:=coalesce(nullif(p_timezone,''),'UTC');
begin
  if p_user_id is null or p_source_event_type is null or p_source_event_id is null then
    raise exception 'STREAK_SOURCE_REQUIRED' using errcode='22023';
  end if;
  insert into public.member_streaks(user_id,current_streak,longest_streak,timezone,cycle_hours)
  values(p_user_id,0,0,v_timezone,48)
  on conflict(user_id) do nothing;

  select * into v_streak from public.member_streaks where user_id=p_user_id for update;
  if exists(
    select 1 from public.member_streak_events e
    where e.user_id=p_user_id
      and e.source_event_type=p_source_event_type
      and e.source_event_id=p_source_event_id
  ) then return; end if;

  v_at:=greatest(coalesce(p_qualified_at,now()),coalesce(v_streak.last_qualified_at,coalesce(p_qualified_at,now())));
  if v_streak.next_deadline_at is null or v_at>v_streak.next_deadline_at then
    v_next:=1;
  else
    v_next:=v_streak.current_streak+1;
  end if;

  insert into public.member_streak_events(
    user_id,source_event_type,source_event_id,qualified_at,cycle_number,timezone,grace_applied
  ) values(
    p_user_id,p_source_event_type,p_source_event_id,v_at,v_next,v_timezone,false
  )
  on conflict(user_id,source_event_type,source_event_id) do nothing
  returning id into v_event_id;
  if v_event_id is null then return; end if;

  update public.member_streaks
  set current_streak=v_next,
      longest_streak=greatest(longest_streak,v_next),
      last_qualified_at=v_at,
      next_deadline_at=v_at+interval '48 hours',
      timezone=v_timezone,
      cycle_hours=48,
      grace_hours=null,
      grace_state='none',
      last_source_event_type=p_source_event_type,
      last_source_event_id=p_source_event_id,
      updated_at=now()
  where user_id=p_user_id;
end;
$function$;

revoke all on function private.record_member_streak_event(uuid,text,uuid,timestamptz,text) from public,anon,authenticated;

create or replace function private.process_completed_group_session_progress()
returns trigger
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_rule public.progression_rule_configs%rowtype;
  v_min_seconds integer;
  v_track_streak boolean;
  v_event_at timestamptz;
  v_part record;
begin
  if new.status<>'completed' or old.status is not distinct from new.status then return new; end if;

  select * into v_rule
  from public.progression_rule_configs
  where rule_key='group_participation'
  for share;
  if not found or not v_rule.enabled then return new; end if;

  begin
    v_min_seconds:=nullif(v_rule.eligibility->>'min_attendance_seconds','')::integer;
  exception when others then
    return new;
  end;
  if v_min_seconds is null or v_min_seconds<1 then return new; end if;
  v_track_streak:=coalesce((v_rule.eligibility->>'track_streak')::boolean,false);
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

    if v_rule.points is not null and v_rule.points>0 then
      perform private.record_xp_reward(
        v_part.user_id,
        'group_participation',
        'study_session.completed',
        new.id,
        'Completed shared study session',
        new.id,
        null
      );
    end if;

    if v_track_streak then
      perform private.record_member_streak_event(
        v_part.user_id,
        'study_session.completed',
        new.id,
        v_event_at,
        'UTC'
      );
    end if;
  end loop;
  return new;
end;
$function$;

revoke all on function private.process_completed_group_session_progress() from public,anon,authenticated;
drop trigger if exists process_completed_group_session_progress on public.study_sessions;
create trigger process_completed_group_session_progress
after update of status on public.study_sessions
for each row
when (new.status='completed' and old.status is distinct from new.status)
execute function private.process_completed_group_session_progress();

-- An expired streak is inactive even if the row has not yet been touched by a
-- subsequent qualifying event. The next event will start a new 48-hour chain.
create or replace function public.get_my_progress_summary()
returns table(
  xp_total bigint,
  current_streak bigint,
  longest_streak bigint,
  next_deadline_at timestamptz,
  cycle_hours integer,
  achievements_count bigint
)
language plpgsql
stable
security definer
set search_path=''
as $function$
declare v_user uuid:=auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  return query
  select
    coalesce((select sum(x.points) from public.xp_ledger x where x.user_id=v_user),0)::bigint,
    coalesce((select case when s.next_deadline_at is not null and s.next_deadline_at<=now() then 0 else s.current_streak end
      from public.member_streaks s where s.user_id=v_user),0)::bigint,
    coalesce((select s.longest_streak from public.member_streaks s where s.user_id=v_user),0)::bigint,
    (select case when s.next_deadline_at is not null and s.next_deadline_at<=now() then null else s.next_deadline_at end
      from public.member_streaks s where s.user_id=v_user),
    48,
    coalesce((select count(*) from public.member_achievements a where a.user_id=v_user),0)::bigint;
end;
$function$;

revoke all on function public.get_my_progress_summary() from public,anon;
grant execute on function public.get_my_progress_summary() to authenticated;

notify pgrst,'reload schema';
