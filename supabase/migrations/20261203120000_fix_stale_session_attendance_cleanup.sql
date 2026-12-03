-- Repair stale shared-session attendance as one serialized lifecycle transition.
-- A disconnected participant must not retain an open attendance interval or audio seat.
create or replace function public.cleanup_stale_study_session_presence(p_session_id uuid)
returns integer
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_changed integer:=0;
  v_now timestamptz:=clock_timestamp();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;

  -- Match join/leave lock order to serialize presence transitions per session.
  perform 1 from public.study_sessions where id=p_session_id for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if not private.is_session_participant(p_session_id) then
    raise exception 'NOT_SESSION_PARTICIPANT' using errcode='42501';
  end if;

  update public.study_session_devices
  set connection_state='disconnected'
  where session_id=p_session_id
    and connection_state in ('connected','reconnecting')
    and last_seen_at<=v_now-interval '45 seconds';

  with changed as (
    update public.study_session_participants p
    set attendance_state='left',
        last_left_at=v_now,
        whiteboard_open=false,
        updated_at=v_now
    where p.session_id=p_session_id
      and p.attendance_state='present'
      and not exists(
        select 1 from public.study_session_devices d
        where d.session_id=p_session_id
          and d.participant_id=p.id
          and d.connection_state='connected'
          and d.last_seen_at>v_now-interval '45 seconds'
      )
    returning p.id,p.user_id
  )
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  select p_session_id,v_user,'participant.left',
    jsonb_build_object('participant_id',id,'user_id',user_id,'reason','connection_timeout')
  from changed;

  get diagnostics v_changed=row_count;

  -- Close any orphaned attendance interval for participants no longer connected.
  update public.study_session_intervals i
  set left_at=coalesce(i.left_at,v_now)
  from public.study_session_participants p
  where i.session_id=p_session_id
    and i.participant_id=p.id
    and i.left_at is null
    and p.attendance_state='left'
    and not exists(
      select 1 from public.study_session_devices d
      where d.session_id=p_session_id
        and d.participant_id=p.id
        and d.connection_state='connected'
        and d.last_seen_at>v_now-interval '45 seconds'
    );

  delete from public.study_session_speaker_seats ss
  using public.study_session_participants p
  where ss.session_id=p_session_id
    and ss.participant_id=p.id
    and p.attendance_state='left'
    and not exists(
      select 1 from public.study_session_devices d
      where d.session_id=p_session_id
        and d.participant_id=p.id
        and d.connection_state='connected'
        and d.last_seen_at>v_now-interval '45 seconds'
    );

  return v_changed;
end;
$function$;

revoke all on function public.cleanup_stale_study_session_presence(uuid) from public,anon;
grant execute on function public.cleanup_stale_study_session_presence(uuid) to authenticated;
notify pgrst,'reload schema';
