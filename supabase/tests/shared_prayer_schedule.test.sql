begin;
select plan(9);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('70000000-0000-4000-8000-000000000001','authenticated','authenticated','prayer-host@example.test','',now(),'{}','{}',now(),now()),
('70000000-0000-4000-8000-000000000002','authenticated','authenticated','prayer-member@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by) values('70000000-0000-4000-8000-000000000010','Prayer scheduler test group','70000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role) values
('70000000-0000-4000-8000-000000000010','70000000-0000-4000-8000-000000000001','owner'),
('70000000-0000-4000-8000-000000000010','70000000-0000-4000-8000-000000000002','member');
insert into public.study_sessions(id,group_id,created_by,host_id,title,session_type,status,access_type,planned_duration_seconds,started_at,running_since,accumulated_study_seconds)
values('70000000-0000-4000-8000-000000000020','70000000-0000-4000-8000-000000000010',
'70000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001',
'Prayer schedule test','group','active','group',3600,now()-interval '2 minutes',now()-interval '2 minutes',0);
insert into public.study_session_participants(session_id,user_id,participant_role,attendance_state)
values('70000000-0000-4000-8000-000000000020','70000000-0000-4000-8000-000000000001','host','present');

set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.set_study_session_prayer_schedule(
'70000000-0000-4000-8000-000000000020'::uuid,'Africa/Cairo',
jsonb_build_array(jsonb_build_object('prayer_name','Dhuhr','prayer_at',(now()+interval '1 hour')::text)))$$,
'the host persists upcoming prayer times on the server');
select set_config('test.prayer_session_id','70000000-0000-4000-8000-000000000020',true);
select is((select count(*)::integer from public.study_session_prayer_schedules where session_id=current_setting('test.prayer_session_id')::uuid),1,'the prayer schedule persists independently of the host browser');

select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"70000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.set_study_session_prayer_schedule(current_setting('test.prayer_session_id')::uuid,'Africa/Cairo','[]'::jsonb)$$,
'42501','SESSION_HOST_REQUIRED','a non-host participant cannot change the prayer schedule');

reset role;
update public.study_session_prayer_schedules set prayer_at=now()-interval '1 minute'
where session_id='70000000-0000-4000-8000-000000000020';
select is(public.apply_due_session_prayer_pauses(),1,'the server scheduler applies a due pause with no connected host');
select is((select status from public.study_sessions where id='70000000-0000-4000-8000-000000000020'),'paused','the shared session is paused');
select ok((select accumulated_study_seconds>0 and running_since is null from public.study_sessions where id='70000000-0000-4000-8000-000000000020'),'the server freezes elapsed timer time');
select is((select count(*)::integer from public.study_session_events where session_id='70000000-0000-4000-8000-000000000020' and event_type='session.prayer_pause'),1,'a prayer-pause event is persisted');
select ok((select applied_at is not null from public.study_session_prayer_schedules where session_id='70000000-0000-4000-8000-000000000020'),'the schedule is consumed once');
select is(public.apply_due_session_prayer_pauses(),0,'retries do not duplicate a prayer pause');
select * from finish();
rollback;
