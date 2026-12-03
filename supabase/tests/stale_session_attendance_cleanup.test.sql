begin;

select plan(6);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('20000000-0000-4000-8000-000000000001','authenticated','authenticated','presence-owner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.study_groups (id,name,created_by)
values ('20000000-0000-4000-8000-000000000010','Presence test group','20000000-0000-4000-8000-000000000001');

insert into public.group_members (group_id,user_id,role)
values ('20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000001','owner');

insert into public.study_sessions (
 id,group_id,created_by,host_id,title,session_type,status,access_type,
 planned_duration_seconds,started_at,running_since
) values (
 '20000000-0000-4000-8000-000000000020',
 '20000000-0000-4000-8000-000000000010',
 '20000000-0000-4000-8000-000000000001',
 '20000000-0000-4000-8000-000000000001',
 'Presence cleanup test','group','active','group',3600,now()-interval '10 minutes',now()-interval '10 minutes'
);

insert into public.study_session_participants (
 id,session_id,user_id,participant_role,attendance_state,first_joined_at
) values (
 '20000000-0000-4000-8000-000000000030',
 '20000000-0000-4000-8000-000000000020',
 '20000000-0000-4000-8000-000000000001',
 'host','present',now()-interval '10 minutes'
);

insert into public.study_session_devices (
 session_id,participant_id,device_id,last_seen_at,connection_state
) values (
 '20000000-0000-4000-8000-000000000020',
 '20000000-0000-4000-8000-000000000030',
 'presence-test-device',
 now()-interval '2 minutes','connected'
);

insert into public.study_session_intervals (
 session_id,participant_id,joined_at
) values (
 '20000000-0000-4000-8000-000000000020',
 '20000000-0000-4000-8000-000000000030',
 now()-interval '10 minutes'
);

insert into public.study_session_speaker_seats (
 session_id,seat_number,participant_id,granted_by
) values (
 '20000000-0000-4000-8000-000000000020',
 1,
 '20000000-0000-4000-8000-000000000030',
 '20000000-0000-4000-8000-000000000001'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select is(
 public.cleanup_stale_study_session_presence('20000000-0000-4000-8000-000000000020'::uuid),
 1,
 'stale participant cleanup reports the participant transition'
);

reset role;

select is(
 (select attendance_state from public.study_session_participants where id='20000000-0000-4000-8000-000000000030'),
 'left',
 'stale participant attendance is marked left'
);
select ok(
 (select last_left_at is not null from public.study_session_participants where id='20000000-0000-4000-8000-000000000030'),
 'stale participant receives a last-left timestamp'
);
select ok(
 (select left_at is not null from public.study_session_intervals where session_id='20000000-0000-4000-8000-000000000020' and participant_id='20000000-0000-4000-8000-000000000030'),
 'open attendance interval is closed during stale cleanup'
);
select is(
 (select connection_state from public.study_session_devices where session_id='20000000-0000-4000-8000-000000000020' and participant_id='20000000-0000-4000-8000-000000000030'),
 'disconnected',
 'stale device presence is marked disconnected'
);
select is(
 (select count(*)::integer from public.study_session_speaker_seats where session_id='20000000-0000-4000-8000-000000000020'),
 0,
 'stale participant audio seat is released'
);

select * from finish();
rollback;
