begin;
select plan(15);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('e0000000-0000-4000-8000-000000000001','authenticated','authenticated','seat-host@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000002','authenticated','authenticated','seat-requester-b@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000003','authenticated','authenticated','seat-requester-c@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000004','authenticated','authenticated','seat-speaker-d@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000005','authenticated','authenticated','seat-speaker-e@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000006','authenticated','authenticated','seat-speaker-f@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000007','authenticated','authenticated','seat-speaker-g@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000008','authenticated','authenticated','seat-speaker-h@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000009','authenticated','authenticated','seat-member-i@example.test','',now(),'{}','{}',now(),now()),
('e0000000-0000-4000-8000-000000000010','authenticated','authenticated','seat-member-j@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('e0000000-0000-4000-8000-000000000020','Speaker seat test group','e0000000-0000-4000-8000-000000000001');
insert into public.study_sessions(id,group_id,created_by,host_id,title,session_type,status,access_type,planned_duration_seconds,started_at,running_since,accumulated_study_seconds)
values('e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000020','e0000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001','Speaker seat lifecycle','group','active','group',3600,now(),now(),0);
insert into public.study_session_participants(id,session_id,user_id,participant_role,attendance_state)
values
('e1000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000001','host','present'),
('e1000000-0000-4000-8000-000000000002','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000002','member','present'),
('e1000000-0000-4000-8000-000000000003','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000003','member','present'),
('e1000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000004','member','present'),
('e1000000-0000-4000-8000-000000000005','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000005','member','present'),
('e1000000-0000-4000-8000-000000000006','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000006','member','present'),
('e1000000-0000-4000-8000-000000000007','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000007','member','present'),
('e1000000-0000-4000-8000-000000000008','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000008','member','present'),
('e1000000-0000-4000-8000-000000000009','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000009','member','present'),
('e1000000-0000-4000-8000-000000000010','e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000010','member','present');
insert into public.study_session_speaker_seats(session_id,seat_number,participant_id,granted_by)
values
('e0000000-0000-4000-8000-000000000030',1,'e1000000-0000-4000-8000-000000000001','e0000000-0000-4000-8000-000000000001'),
('e0000000-0000-4000-8000-000000000030',2,'e1000000-0000-4000-8000-000000000004','e0000000-0000-4000-8000-000000000001'),
('e0000000-0000-4000-8000-000000000030',3,'e1000000-0000-4000-8000-000000000005','e0000000-0000-4000-8000-000000000001'),
('e0000000-0000-4000-8000-000000000030',4,'e1000000-0000-4000-8000-000000000006','e0000000-0000-4000-8000-000000000001'),
('e0000000-0000-4000-8000-000000000030',5,'e1000000-0000-4000-8000-000000000007','e0000000-0000-4000-8000-000000000001'),
('e0000000-0000-4000-8000-000000000030',6,'e1000000-0000-4000-8000-000000000008','e0000000-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select set_config('test.seat_request_1',public.request_speaker_seat('e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000001')::text,true);
select ok(current_setting('test.seat_request_1')<>'','a present non-speaker can request a current speaker seat');
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok($q$select public.respond_speaker_seat_request(current_setting('test.seat_request_1')::uuid,true)$q$,'42501','ONLY_SELECTED_SPEAKER_CAN_RESPOND','only the selected speaker can accept or reject the request');
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(public.respond_speaker_seat_request(current_setting('test.seat_request_1')::uuid,true),'accepted','the selected speaker can transfer their seat');
reset role;
select ok(exists(select 1 from public.study_session_speaker_seats where session_id='e0000000-0000-4000-8000-000000000030' and seat_number=1 and participant_id='e1000000-0000-4000-8000-000000000002')
 and not exists(select 1 from public.study_session_speaker_seats where session_id='e0000000-0000-4000-8000-000000000030' and participant_id='e1000000-0000-4000-8000-000000000001'),
 'the transferred seat remains the same seat and leaves the prior speaker');
set local role authenticated;
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($q$select public.request_speaker_seat('e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000004')$q$,'P0001','ALREADY_SPEAKER','a current speaker cannot request an additional microphone seat');
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select set_config('test.seat_request_2',public.request_speaker_seat('e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000002')::text,true);
select ok(current_setting('test.seat_request_2')<>'','another present participant can request the newly transferred speaker seat');
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(public.respond_speaker_seat_request(current_setting('test.seat_request_2')::uuid,true),'accepted','the second selected speaker can transfer the same seat onward');
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select lives_ok($q$select public.release_speaker_seat('e0000000-0000-4000-8000-000000000030')$q$,'a speaker can release their own seat');
select lives_ok($q$select public.release_speaker_seat('e0000000-0000-4000-8000-000000000030')$q$,'a non-speaker cannot remove another participant seat');
reset role;
select ok(not exists(select 1 from public.study_session_speaker_seats where session_id='e0000000-0000-4000-8000-000000000030' and participant_id='e1000000-0000-4000-8000-000000000003'),
 'releasing a seat removes only the current speaker seat');
select is((select count(*)::integer from public.study_session_speaker_seats where session_id='e0000000-0000-4000-8000-000000000030'),5,
 'a non-speaker cannot release another participant microphone');

set local role authenticated;
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select set_config('test.seat_request_3',public.request_speaker_seat('e0000000-0000-4000-8000-000000000030','e0000000-0000-4000-8000-000000000004')::text,true);
select ok(current_setting('test.seat_request_3')<>'','a participant can request another available speaker seat');
reset role;
update public.study_session_seat_requests set expires_at=clock_timestamp()-interval '1 second'
where id=current_setting('test.seat_request_3')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','e0000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"e0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select is(public.respond_speaker_seat_request(current_setting('test.seat_request_3')::uuid,true),'expired','an expired speaker request cannot transfer a seat');

reset role;
insert into public.study_session_speaker_seats(session_id,seat_number,participant_id,granted_by)
values('e0000000-0000-4000-8000-000000000030',1,'e1000000-0000-4000-8000-000000000009','e0000000-0000-4000-8000-000000000001');
select is((select count(*)::integer from public.study_session_speaker_seats where session_id='e0000000-0000-4000-8000-000000000030'),6,
 'the session can have at most six active speaker seats');
select throws_ok($q$insert into public.study_session_speaker_seats(session_id,seat_number,participant_id,granted_by)
 values('e0000000-0000-4000-8000-000000000030',7,'e1000000-0000-4000-8000-000000000010','e0000000-0000-4000-8000-000000000001')$q$,
 'P0001','SPEAKER_SEAT_CAP_REACHED','the database rejects a seventh microphone seat');
select * from finish();
rollback;
