begin;
select plan(15);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('80000000-0000-4000-8000-000000000001','authenticated','authenticated','session-host@example.test','',now(),'{}','{}',now(),now()),
('80000000-0000-4000-8000-000000000002','authenticated','authenticated','session-member@example.test','',now(),'{}','{}',now(),now()),
('80000000-0000-4000-8000-000000000003','authenticated','authenticated','session-outsider@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('80000000-0000-4000-8000-000000000010','Session lifecycle test group','80000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role) values
('80000000-0000-4000-8000-000000000010','80000000-0000-4000-8000-000000000001','owner'),
('80000000-0000-4000-8000-000000000010','80000000-0000-4000-8000-000000000002','member');

set local role authenticated;
select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"80000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_study_session('80000000-0000-4000-8000-000000000010'::uuid,'Shared focus'::text,'Mathematics'::text,null::text,'Lifecycle test'::text,'group'::text,'scheduled'::text,'group'::text,(now()+interval '1 hour')::timestamptz,3600::integer,'{}'::uuid[],'{}'::text[])$$,
 'an approved group member can create a group session'
);
select set_config('test.session_id',(select id::text from public.study_sessions order by created_at desc limit 1),true);
select lives_ok(
 $$select public.join_study_session(current_setting('test.session_id')::uuid,'host-device-00001')$$,
 'the host joins and opens an attendance interval'
);
select lives_ok(
 $$select public.set_study_session_state(current_setting('test.session_id')::uuid,'start')$$,
 'the host can start the scheduled session'
);

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"80000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok(
 $$select public.join_study_session(current_setting('test.session_id')::uuid,'member-device-0001')$$,
 'an eligible group member can join the group session'
);
select is(
 (select attendance_state from public.study_session_participants where session_id=current_setting('test.session_id')::uuid and user_id=auth.uid()),
 'present',
 'participant attendance is persisted'
);
select throws_ok(
 $$select public.set_study_session_state(current_setting('test.session_id')::uuid,'pause')$$,
 '42501','MODERATOR_REQUIRED',
 'a regular participant cannot change the shared timer state'
);
select lives_ok(
 $$select public.leave_study_session(current_setting('test.session_id')::uuid,'member-device-0001')$$,
 'a participant can leave and close their attendance interval'
);
select is(
 (select count(*)::integer from public.study_session_intervals i join public.study_session_participants p on p.id=i.participant_id where i.session_id=current_setting('test.session_id')::uuid and p.user_id=auth.uid() and i.left_at is not null),
 1,
 'leaving closes the first attendance interval'
);
select lives_ok(
 $$select public.join_study_session(current_setting('test.session_id')::uuid,'member-device-0001')$$,
 'a returning participant can reconnect'
);
select is(
 (select count(*)::integer from public.study_session_intervals i join public.study_session_participants p on p.id=i.participant_id where i.session_id=current_setting('test.session_id')::uuid and p.user_id=auth.uid()),
 2,
 'reconnection preserves the first interval and opens a second interval'
);

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"80000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok(
 $$select public.join_study_session(current_setting('test.session_id')::uuid,'outsider-device-0001')$$,
 '42501','NOT_COMMUNITY_MEMBER',
 'an unrelated account cannot join by knowing the session UUID'
);
select is((select count(*)::integer from public.study_sessions where id=current_setting('test.session_id')::uuid),0,'an unrelated account cannot discover the private group session');

select set_config('request.jwt.claim.sub','80000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"80000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.set_study_session_state(current_setting('test.session_id')::uuid,'complete')$$,
 'the host can complete the session'
);
select is((select status from public.study_sessions where id=current_setting('test.session_id')::uuid),'completed','the completed state persists');
select is((select count(*)::integer from public.study_session_events where session_id=current_setting('test.session_id')::uuid and event_type='session.complete'),1,'the lifecycle event is persisted');

select * from finish();
rollback;
