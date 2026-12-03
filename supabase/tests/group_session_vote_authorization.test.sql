begin;
select plan(30);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('d0000000-0000-4000-8000-000000000001','authenticated','authenticated','vote-host@example.test','',now(),'{}','{}',now(),now()),
('d0000000-0000-4000-8000-000000000002','authenticated','authenticated','vote-member-b@example.test','',now(),'{}','{}',now(),now()),
('d0000000-0000-4000-8000-000000000003','authenticated','authenticated','vote-member-c@example.test','',now(),'{}','{}',now(),now()),
('d0000000-0000-4000-8000-000000000004','authenticated','authenticated','vote-member-d@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('d0000000-0000-4000-8000-000000000010','Session voting test group','d0000000-0000-4000-8000-000000000001');
insert into public.study_sessions(id,group_id,created_by,host_id,title,session_type,status,access_type,planned_duration_seconds,started_at,running_since,accumulated_study_seconds)
values
('d0000000-0000-4000-8000-000000000020','d0000000-0000-4000-8000-000000000010','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','Pause majority','group','active','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('d0000000-0000-4000-8000-000000000021','d0000000-0000-4000-8000-000000000010','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','Pause rejection','group','active','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('d0000000-0000-4000-8000-000000000022','d0000000-0000-4000-8000-000000000010','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','Pause expiry','group','active','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('d0000000-0000-4000-8000-000000000023','d0000000-0000-4000-8000-000000000010','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','Timer approval','group','active','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('d0000000-0000-4000-8000-000000000024','d0000000-0000-4000-8000-000000000010','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','Timer rejection','group','active','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('d0000000-0000-4000-8000-000000000025','d0000000-0000-4000-8000-000000000010','d0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','Timer expiry','group','active','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0);

insert into public.study_session_participants(id,session_id,user_id,participant_role,attendance_state)
values
('d1000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000020','d0000000-0000-4000-8000-000000000001','host','present'),
('d1000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000020','d0000000-0000-4000-8000-000000000002','member','present'),
('d1000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000020','d0000000-0000-4000-8000-000000000003','member','present'),
('d2000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000021','d0000000-0000-4000-8000-000000000001','host','present'),
('d2000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000021','d0000000-0000-4000-8000-000000000002','member','present'),
('d2000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000021','d0000000-0000-4000-8000-000000000003','member','present'),
('d3000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000022','d0000000-0000-4000-8000-000000000001','host','present'),
('d3000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000022','d0000000-0000-4000-8000-000000000002','member','present'),
('d3000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000022','d0000000-0000-4000-8000-000000000003','member','present'),
('d4000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000023','d0000000-0000-4000-8000-000000000001','host','present'),
('d4000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000023','d0000000-0000-4000-8000-000000000002','member','present'),
('d4000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000023','d0000000-0000-4000-8000-000000000003','member','present'),
('d4000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000023','d0000000-0000-4000-8000-000000000004','member','present'),
('d5000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000024','d0000000-0000-4000-8000-000000000001','host','present'),
('d5000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000024','d0000000-0000-4000-8000-000000000002','member','present'),
('d5000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000024','d0000000-0000-4000-8000-000000000003','member','present'),
('d5000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000024','d0000000-0000-4000-8000-000000000004','member','present'),
('d6000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000025','d0000000-0000-4000-8000-000000000001','host','present'),
('d6000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000025','d0000000-0000-4000-8000-000000000002','member','present'),
('d6000000-0000-4000-8000-000000000003','d0000000-0000-4000-8000-000000000025','d0000000-0000-4000-8000-000000000003','member','present'),
('d6000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000025','d0000000-0000-4000-8000-000000000004','member','present');

insert into public.study_session_devices(session_id,participant_id,device_id,connection_state,last_seen_at)
values
('d0000000-0000-4000-8000-000000000020','d1000000-0000-4000-8000-000000000001','pause-A-0001','connected',now()),
('d0000000-0000-4000-8000-000000000020','d1000000-0000-4000-8000-000000000002','pause-B-0001','connected',now()),
('d0000000-0000-4000-8000-000000000020','d1000000-0000-4000-8000-000000000003','pause-C-0001','connected',now()),
('d0000000-0000-4000-8000-000000000021','d2000000-0000-4000-8000-000000000001','pause-A-0002','connected',now()),
('d0000000-0000-4000-8000-000000000021','d2000000-0000-4000-8000-000000000002','pause-B-0002','connected',now()),
('d0000000-0000-4000-8000-000000000021','d2000000-0000-4000-8000-000000000003','pause-C-0002','connected',now()),
('d0000000-0000-4000-8000-000000000022','d3000000-0000-4000-8000-000000000001','pause-A-0003','connected',now()),
('d0000000-0000-4000-8000-000000000022','d3000000-0000-4000-8000-000000000002','pause-B-0003','connected',now()),
('d0000000-0000-4000-8000-000000000022','d3000000-0000-4000-8000-000000000003','pause-C-0003','connected',now()),
('d0000000-0000-4000-8000-000000000023','d4000000-0000-4000-8000-000000000001','timer-A-0001','connected',now()),
('d0000000-0000-4000-8000-000000000023','d4000000-0000-4000-8000-000000000002','timer-B-0001','connected',now()),
('d0000000-0000-4000-8000-000000000023','d4000000-0000-4000-8000-000000000003','timer-C-0001','connected',now()),
('d0000000-0000-4000-8000-000000000023','d4000000-0000-4000-8000-000000000004','timer-D-0001','connected',now()),
('d0000000-0000-4000-8000-000000000024','d5000000-0000-4000-8000-000000000001','timer-A-0002','connected',now()),
('d0000000-0000-4000-8000-000000000024','d5000000-0000-4000-8000-000000000002','timer-B-0002','connected',now()),
('d0000000-0000-4000-8000-000000000024','d5000000-0000-4000-8000-000000000003','timer-C-0002','connected',now()),
('d0000000-0000-4000-8000-000000000024','d5000000-0000-4000-8000-000000000004','timer-D-0002','connected',now()),
('d0000000-0000-4000-8000-000000000025','d6000000-0000-4000-8000-000000000001','timer-A-0003','connected',now()),
('d0000000-0000-4000-8000-000000000025','d6000000-0000-4000-8000-000000000002','timer-B-0003','connected',now()),
('d0000000-0000-4000-8000-000000000025','d6000000-0000-4000-8000-000000000003','timer-C-0003','connected',now()),
('d0000000-0000-4000-8000-000000000025','d6000000-0000-4000-8000-000000000004','timer-D-0003','connected',now());

set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($q$select public.request_session_pause('d0000000-0000-4000-8000-000000000020')$q$,'a connected member can open a pause vote');
reset role;
select set_config('test.pause1',(select id::text from public.study_session_pause_requests where session_id='d0000000-0000-4000-8000-000000000020' order by created_at desc limit 1),true);
set local role authenticated;

select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.vote_session_pause(current_setting('test.pause1')::uuid,'yes'),'pending','one of three yes votes is not a majority');
select throws_ok($q$select public.vote_session_pause(current_setting('test.pause1')::uuid,'yes')$q$,'23505',null,'a member cannot submit a second pause vote');

reset role;
insert into public.study_session_participants(id,session_id,user_id,participant_role,attendance_state)
values('d1000000-0000-4000-8000-000000000004','d0000000-0000-4000-8000-000000000020','d0000000-0000-4000-8000-000000000004','member','present');
insert into public.study_session_devices(session_id,participant_id,device_id,connection_state,last_seen_at)
values('d0000000-0000-4000-8000-000000000020','d1000000-0000-4000-8000-000000000004','pause-D-0001','connected',now());
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok($q$select public.vote_session_pause(current_setting('test.pause1')::uuid,'yes')$q$,'42501','NOT_IN_ELECTORATE','a late joiner cannot vote outside the snapshotted electorate');

select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is(public.vote_session_pause(current_setting('test.pause1')::uuid,'yes'),'approved','a second of three yes votes applies the pause without host impersonation');
reset role;
select is((select status from public.study_sessions where id='d0000000-0000-4000-8000-000000000020'),'paused','the majority vote pauses the shared timer');
select ok((select status='approved' and yes_count=2 and no_count=0 from public.study_session_pause_requests where id=current_setting('test.pause1')::uuid),'the pause request stores its resolved vote counts');
select ok(exists(select 1 from public.study_session_events where session_id='d0000000-0000-4000-8000-000000000020' and event_type='session.pause' and payload->>'reason'='majority_vote' and actor_id='d0000000-0000-4000-8000-000000000003'),'the pause event records the majority-vote cause and final voter');
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok($q$select public.vote_session_pause(current_setting('test.pause1')::uuid,'yes')$q$,'P0001','VOTE_CLOSED','a resolved pause request cannot accept further votes');

select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($q$select public.request_session_pause('d0000000-0000-4000-8000-000000000021')$q$,'a second session can open an independent pause vote');
reset role;
select set_config('test.pause2',(select id::text from public.study_session_pause_requests where session_id='d0000000-0000-4000-8000-000000000021' order by created_at desc limit 1),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($q$select public.set_study_session_state('d0000000-0000-4000-8000-000000000021','pause')$q$,'42501','MODERATOR_REQUIRED','ordinary members cannot bypass the majority vote with direct pause control');
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(public.vote_session_pause(current_setting('test.pause2')::uuid,'no'),'pending','one no vote does not reject a three-member electorate');
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.vote_session_pause(current_setting('test.pause2')::uuid,'no'),'rejected','two no votes reject a three-member electorate');
reset role;
select is((select status from public.study_sessions where id='d0000000-0000-4000-8000-000000000021'),'active','a rejected pause vote leaves the timer running');

set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($q$select public.request_session_pause('d0000000-0000-4000-8000-000000000022')$q$,'a third session can open a pause request');
reset role;
select set_config('test.pause3',(select id::text from public.study_session_pause_requests where session_id='d0000000-0000-4000-8000-000000000022' order by created_at desc limit 1),true);
reset role;
update public.study_session_pause_requests set expires_at=clock_timestamp()-interval '1 second' where id=current_setting('test.pause3')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(public.vote_session_pause(current_setting('test.pause3')::uuid,'yes'),'expired','an expired pause request cannot change session state');
reset role;
select is((select status from public.study_sessions where id='d0000000-0000-4000-8000-000000000022'),'active','an expired pause request leaves the timer unchanged');

set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($q$select public.propose_session_time_change('d0000000-0000-4000-8000-000000000023',600)$q$,'a moderator can propose a bounded timer change');
reset role;
select set_config('test.time1',(select id::text from public.study_session_time_change_requests where session_id='d0000000-0000-4000-8000-000000000023' order by created_at desc limit 1),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.vote_session_time_change(current_setting('test.time1')::uuid,'no'),'pending','one no vote cannot block a three-voter timer proposal');
select is(public.vote_session_time_change(current_setting('test.time1')::uuid,'yes'),'pending','a voter can revise their timer vote before resolution');
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is(public.vote_session_time_change(current_setting('test.time1')::uuid,'yes'),'approved','a strict majority approves the timer change');
reset role;
select is((select planned_duration_seconds from public.study_sessions where id='d0000000-0000-4000-8000-000000000023'),4200,'the approved timer change persists the proposed duration');
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok($q$select public.vote_session_time_change(current_setting('test.time1')::uuid,'yes')$q$,'P0001','VOTE_CLOSED','a resolved timer proposal cannot accept further votes');

select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($q$select public.propose_session_time_change('d0000000-0000-4000-8000-000000000024',600)$q$,'a second timer proposal can be opened');
reset role;
select set_config('test.time2',(select id::text from public.study_session_time_change_requests where session_id='d0000000-0000-4000-8000-000000000024' order by created_at desc limit 1),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.vote_session_time_change(current_setting('test.time2')::uuid,'no'),'pending','the first no vote leaves the timer proposal open');
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is(public.vote_session_time_change(current_setting('test.time2')::uuid,'no'),'rejected','a blocking majority rejects the timer proposal');
reset role;
select is((select planned_duration_seconds from public.study_sessions where id='d0000000-0000-4000-8000-000000000024'),3600,'a rejected timer proposal does not alter the duration');

set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($q$select public.propose_session_time_change('d0000000-0000-4000-8000-000000000025',600)$q$,'a third timer proposal can be opened');
reset role;
select set_config('test.time3',(select id::text from public.study_session_time_change_requests where session_id='d0000000-0000-4000-8000-000000000025' order by created_at desc limit 1),true);
reset role;
update public.study_session_time_change_requests set expires_at=clock_timestamp()-interval '1 second' where id=current_setting('test.time3')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.vote_session_time_change(current_setting('test.time3')::uuid,'yes'),'expired','an expired timer proposal cannot be applied');
reset role;
select is((select planned_duration_seconds from public.study_sessions where id='d0000000-0000-4000-8000-000000000025'),3600,'an expired timer proposal leaves the planned duration unchanged');

select * from finish();
rollback;
