-- Voting is a server-authorized state transition. A qualifying majority may pause
-- a session without impersonating a host/moderator. Lock order is session then
-- request, matching request creation and preventing lifecycle deadlocks.

create or replace function public.vote_session_pause(p_request_id uuid,p_vote text)
returns text
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_r public.study_session_pause_requests%rowtype;
 v_s public.study_sessions%rowtype;
 v_total integer;
 v_yes integer;
 v_no integer;
 v_now timestamptz;
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_vote not in('yes','no') then raise exception 'INVALID_VOTE' using errcode='22023'; end if;

 select * into v_r from public.study_session_pause_requests where id=p_request_id;
 if not found or v_r.status<>'pending' then raise exception 'VOTE_CLOSED'; end if;

 -- Lock the session before the request row (same order as request_session_pause).
 select * into v_s from public.study_sessions where id=v_r.session_id for update;
 select * into v_r from public.study_session_pause_requests where id=p_request_id for update;
 if not found or v_r.status<>'pending' then raise exception 'VOTE_CLOSED'; end if;
 v_now:=clock_timestamp();
 if v_r.expires_at<=v_now then
  update public.study_session_pause_requests set status='expired',resolved_at=v_now where id=p_request_id;
  return 'expired';
 end if;
 if v_s.id is null or v_s.status<>'active' then
  update public.study_session_pause_requests set status='canceled',resolved_at=v_now where id=p_request_id;
  return 'canceled';
 end if;
 if not(v_user=any(v_r.electorate)) then raise exception 'NOT_IN_ELECTORATE' using errcode='42501'; end if;

 insert into public.study_session_pause_votes(request_id,voter_id,vote)
 values(p_request_id,v_user,p_vote);
 select count(*) filter(where vote='yes'),count(*) filter(where vote='no')
 into v_yes,v_no
 from public.study_session_pause_votes where request_id=p_request_id;
 v_total:=coalesce(array_length(v_r.electorate,1),0);

 insert into public.study_session_events(session_id,actor_id,event_type,payload)
 values(v_r.session_id,v_user,'session.pause_vote',
   jsonb_build_object('request_id',p_request_id,'vote',p_vote,'yes_count',v_yes,'no_count',v_no,'electorate_size',v_total));

 if v_yes>floor(v_total/2.0) then
  update public.study_session_pause_requests
  set status='approved',yes_count=v_yes,no_count=v_no,resolved_at=v_now
  where id=p_request_id;
  update public.study_sessions
  set status='paused',
      accumulated_study_seconds=accumulated_study_seconds+
        greatest(0,floor(extract(epoch from(v_now-coalesce(running_since,v_now))))::integer),
      running_since=null,
      updated_at=v_now
  where id=v_r.session_id and status='active'
  returning * into v_s;
  if not found then
   update public.study_session_pause_requests set status='canceled',resolved_at=v_now where id=p_request_id;
   return 'canceled';
  end if;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(v_r.session_id,v_user,'session.pause',
    jsonb_build_object('status','paused','reason','majority_vote','request_id',p_request_id,
      'yes_count',v_yes,'no_count',v_no,'electorate_size',v_total));
  return 'approved';
 elsif v_no>floor(v_total/2.0) then
  update public.study_session_pause_requests
  set status='rejected',yes_count=v_yes,no_count=v_no,resolved_at=v_now
  where id=p_request_id;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(v_r.session_id,v_user,'session.pause_rejected',
    jsonb_build_object('request_id',p_request_id,'yes_count',v_yes,'no_count',v_no,'electorate_size',v_total));
  return 'rejected';
 end if;

 update public.study_session_pause_requests set yes_count=v_yes,no_count=v_no where id=p_request_id;
 return 'pending';
end;
$function$;

create or replace function public.vote_session_time_change(p_request_id uuid,p_vote text)
returns text
language plpgsql
security definer
set search_path=''
as $function$
declare
 v_user uuid:=auth.uid();
 v_r public.study_session_time_change_requests%rowtype;
 v_s public.study_sessions%rowtype;
 v_total integer;
 v_required integer;
 v_yes integer;
 v_no integer;
 v_now timestamptz:=clock_timestamp();
begin
 if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 if p_vote not in('yes','no') then raise exception 'INVALID_VOTE' using errcode='22023'; end if;

 select * into v_r from public.study_session_time_change_requests where id=p_request_id;
 if not found or v_r.status<>'pending' then raise exception 'VOTE_CLOSED'; end if;

 -- Serialize the session timer before changing the request or planned duration.
 select * into v_s from public.study_sessions where id=v_r.session_id for update;
 select * into v_r from public.study_session_time_change_requests where id=p_request_id for update;
 if not found or v_r.status<>'pending' then raise exception 'VOTE_CLOSED'; end if;
 v_now:=clock_timestamp();
 if v_r.expires_at<=v_now then
  update public.study_session_time_change_requests set status='expired',resolved_at=v_now where id=p_request_id;
  return 'expired';
 end if;
 if v_s.id is null or v_s.status not in('active','paused') then
  update public.study_session_time_change_requests set status='expired',resolved_at=v_now where id=p_request_id;
  return 'expired';
 end if;
 if not(v_user=any(v_r.electorate)) then raise exception 'NOT_IN_ELECTORATE' using errcode='42501'; end if;

 insert into public.study_session_time_change_votes(request_id,voter_id,vote)
 values(p_request_id,v_user,p_vote)
 on conflict(request_id,voter_id) do update set vote=excluded.vote,created_at=v_now;
 select count(*) filter(where vote='yes'),count(*) filter(where vote='no')
 into v_yes,v_no
 from public.study_session_time_change_votes where request_id=p_request_id;
 v_total:=coalesce(array_length(v_r.electorate,1),0);
 v_required:=case when v_total=0 then 0 else floor(v_total/2.0)::integer+1 end;

 insert into public.study_session_events(session_id,actor_id,event_type,payload)
 values(v_r.session_id,v_user,'session.time_change_vote',
   jsonb_build_object('request_id',p_request_id,'vote',p_vote,'yes_count',v_yes,
     'no_count',v_no,'total',v_total,'required',v_required));

 if v_required=0 or v_yes>=v_required then
  update public.study_session_time_change_requests
  set status='approved',yes_count=v_yes,no_count=v_no,resolved_at=v_now
  where id=p_request_id;
  update public.study_sessions
  set planned_duration_seconds=v_r.proposed_duration_seconds,updated_at=v_now
  where id=v_r.session_id and status in('active','paused')
  returning * into v_s;
  if not found then
   update public.study_session_time_change_requests set status='expired',resolved_at=v_now where id=p_request_id;
   return 'expired';
  end if;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(v_r.session_id,v_user,'session.time_changed',
    jsonb_build_object('request_id',p_request_id,'delta_seconds',v_r.delta_seconds,
      'planned_duration_seconds',v_s.planned_duration_seconds));
  return 'approved';
 elsif v_no>v_total-v_required then
  update public.study_session_time_change_requests
  set status='rejected',yes_count=v_yes,no_count=v_no,resolved_at=v_now
  where id=p_request_id;
  insert into public.study_session_events(session_id,actor_id,event_type,payload)
  values(v_r.session_id,v_user,'session.time_change_rejected',
    jsonb_build_object('request_id',p_request_id,'yes_count',v_yes,'no_count',v_no,'total',v_total));
  return 'rejected';
 end if;

 update public.study_session_time_change_requests set yes_count=v_yes,no_count=v_no where id=p_request_id;
 return 'pending';
end;
$function$;

revoke all on function public.vote_session_pause(uuid,text) from public,anon;
grant execute on function public.vote_session_pause(uuid,text) to authenticated;
revoke all on function public.vote_session_time_change(uuid,text) from public,anon;
grant execute on function public.vote_session_time_change(uuid,text) to authenticated;

notify pgrst,'reload schema';
