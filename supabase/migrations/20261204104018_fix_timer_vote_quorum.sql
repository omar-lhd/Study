-- Timer proposals include the proposing moderator's pre-recorded yes vote.
-- Quorum must still be a strict majority of the entire connected electorate.
create or replace function public.propose_session_time_change(p_session_id uuid,p_delta_seconds integer)
returns uuid
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_s public.study_sessions%rowtype;
 v_electorate uuid[];
 v_total integer;
 v_required integer;
 v_new_duration integer;
 v_id uuid;
 v_now timestamptz;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_delta_seconds is null or p_delta_seconds=0 or p_delta_seconds not between -28800 and 28800 then
  raise exception 'INVALID_TIME_DELTA' using errcode='22023';
 end if;

 select * into v_s from public.study_sessions where id=p_session_id for update;
 if not found or v_s.status not in('active','paused') then raise exception 'SESSION_NOT_ACTIVE'; end if;
 if not private.is_session_moderator(p_session_id) then raise exception 'MODERATOR_REQUIRED' using errcode='42501'; end if;
 v_now:=clock_timestamp();

 v_new_duration:=v_s.planned_duration_seconds+p_delta_seconds;
 if v_new_duration not between 300 and 28800 then raise exception 'DURATION_OUT_OF_RANGE' using errcode='22023'; end if;

 select array_agg(p.user_id order by p.user_id) into v_electorate
 from public.study_session_participants p
 where p.session_id=p_session_id and p.attendance_state='present'
   and exists(select 1 from public.study_session_devices d
     where d.session_id=p_session_id and d.participant_id=p.id
       and d.connection_state='connected' and d.last_seen_at>v_now-interval '45 seconds');
 if not(v_user=any(coalesce(v_electorate,'{}'::uuid[]))) then
  raise exception 'PRESENCE_REQUIRED' using errcode='42501';
 end if;

 v_total:=coalesce(array_length(v_electorate,1),0);
 v_required:=case when v_total=0 then 0 else floor(v_total/2.0)::integer+1 end;

 with expired as (
  update public.study_session_time_change_requests
  set status='expired',resolved_at=v_now
  where session_id=p_session_id and status='pending' and expires_at<=v_now
  returning id
 )
 insert into public.study_session_events(session_id,actor_id,event_type,payload)
 select p_session_id,v_user,'session.time_change_expired',jsonb_build_object('request_id',id) from expired;

 if exists(select 1 from public.study_session_time_change_requests
   where session_id=p_session_id and status='pending' and expires_at>v_now) then
  raise exception 'TIME_CHANGE_PENDING' using errcode='P0001';
 end if;

 insert into public.study_session_time_change_requests(
  session_id,requested_by,delta_seconds,proposed_duration_seconds,electorate,yes_count,expires_at
 ) values(
  p_session_id,v_user,p_delta_seconds,v_new_duration,coalesce(v_electorate,'{}'::uuid[]),1,v_now+interval '60 seconds'
 ) returning id into v_id;

 insert into public.study_session_time_change_votes(request_id,voter_id,vote)
 values(v_id,v_user,'yes');

 insert into public.study_session_events(session_id,actor_id,event_type,payload)
 values(p_session_id,v_user,'session.time_change_requested',
   jsonb_build_object('request_id',v_id,'delta_seconds',p_delta_seconds,
     'proposed_duration_seconds',v_new_duration,'yes_count',1,'total',v_total,
     'required',v_required,'expires_in_seconds',60));

 if v_total=1 then
  update public.study_session_time_change_requests set status='approved',resolved_at=v_now where id=v_id;
  update public.study_sessions set planned_duration_seconds=v_new_duration,updated_at=v_now where id=p_session_id;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(p_session_id,v_user,'session.time_changed',
    jsonb_build_object('request_id',v_id,'delta_seconds',p_delta_seconds,
      'planned_duration_seconds',v_new_duration));
 end if;
 return v_id;
end;
$function$;
revoke all on function public.propose_session_time_change(uuid,integer) from public,anon;
grant execute on function public.propose_session_time_change(uuid,integer) to authenticated;

notify pgrst,'reload schema';
