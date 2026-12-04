begin;
select plan(14);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('b0000000-0000-4000-8000-000000000001','authenticated','authenticated','progress-host@example.test','',now(),'{}','{}',now(),now()),
('b0000000-0000-4000-8000-000000000002','authenticated','authenticated','progress-member@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('b0000000-0000-4000-8000-000000000010','Progress trigger test group','b0000000-0000-4000-8000-000000000001');

insert into public.study_sessions(id,group_id,created_by,host_id,title,session_type,status,access_type,planned_duration_seconds,started_at,running_since,accumulated_study_seconds)
values
('b0000000-0000-4000-8000-000000000020','b0000000-0000-4000-8000-000000000010','b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','Disabled rules','group','paused','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('b0000000-0000-4000-8000-000000000021','b0000000-0000-4000-8000-000000000010','b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','First qualifying session','group','paused','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('b0000000-0000-4000-8000-000000000022','b0000000-0000-4000-8000-000000000010','b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','Second qualifying session','group','paused','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('b0000000-0000-4000-8000-000000000023','b0000000-0000-4000-8000-000000000010','b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','After streak expiry','group','paused','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0),
('b0000000-0000-4000-8000-000000000024','b0000000-0000-4000-8000-000000000010','b0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','Below threshold','group','paused','group',3600,now()-interval '5 minutes',now()-interval '5 minutes',0);

insert into public.study_session_participants(id,session_id,user_id,participant_role,attendance_state)
values
('b1000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000020','b0000000-0000-4000-8000-000000000001','host','present'),
('b1000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000020','b0000000-0000-4000-8000-000000000002','member','present'),
('b2000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000021','b0000000-0000-4000-8000-000000000001','host','present'),
('b2000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000021','b0000000-0000-4000-8000-000000000002','member','present'),
('b3000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000022','b0000000-0000-4000-8000-000000000001','host','present'),
('b3000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000022','b0000000-0000-4000-8000-000000000002','member','present'),
('b4000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000023','b0000000-0000-4000-8000-000000000001','host','present'),
('b4000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000023','b0000000-0000-4000-8000-000000000002','member','present'),
('b5000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000024','b0000000-0000-4000-8000-000000000001','host','present'),
('b5000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000024','b0000000-0000-4000-8000-000000000002','member','present');

insert into public.study_session_intervals(session_id,participant_id,joined_at,left_at)
select p.session_id,p.id,now()-interval '3 minutes',now()-interval '1 minute'
from public.study_session_participants p
where p.session_id in (
 'b0000000-0000-4000-8000-000000000020','b0000000-0000-4000-8000-000000000021',
 'b0000000-0000-4000-8000-000000000022','b0000000-0000-4000-8000-000000000023'
);
insert into public.study_session_intervals(session_id,participant_id,joined_at,left_at)
select p.session_id,p.id,now()-interval '15 seconds',now()-interval '5 seconds'
from public.study_session_participants p
where p.session_id='b0000000-0000-4000-8000-000000000024';

-- Default rules are disabled, so verified attendance alone cannot mint XP or streaks.
update public.study_sessions set status='completed',ended_at=now(),running_since=null,accumulated_study_seconds=300
where id='b0000000-0000-4000-8000-000000000020';
select is((select count(*)::integer from public.xp_ledger where session_id='b0000000-0000-4000-8000-000000000020'),0,'disabled rules award no XP');
select is((select count(*)::integer from public.member_streak_events where source_event_id='b0000000-0000-4000-8000-000000000020'),0,'disabled rules do not create streak events');

-- Test-only approved values prove the engine uses configuration, not client input.
update public.progression_rule_configs
set enabled=true,points=10,eligibility='{"min_attendance_seconds":60,"track_streak":true}'::jsonb,version=version+1
where rule_key='group_participation';

update public.study_sessions set status='completed',ended_at=now(),running_since=null,accumulated_study_seconds=300
where id in ('b0000000-0000-4000-8000-000000000021','b0000000-0000-4000-8000-000000000022');
select is((select count(*)::integer from public.xp_ledger where session_id in ('b0000000-0000-4000-8000-000000000021','b0000000-0000-4000-8000-000000000022')),4,'the configured rule awards one ledger row per verified participant and session');
select is((select sum(points)::integer from public.xp_ledger),40,'the ledger uses the configured points value only');
select is((select count(*)::integer from public.in_app_notifications where notification_type='study_progress_earned'),4,
 'each server-calculated XP award creates one persisted progress notification');
select is((select sum((payload->>'points')::integer)::integer from public.in_app_notifications where notification_type='study_progress_earned'),40,
 'progress notifications report the server-owned XP amount');
select is((select count(*)::integer from public.member_streak_events),0,'legacy group reward rules cannot bypass the 48-hour cycle processor');
select is(coalesce((select current_streak::text||'/'||longest_streak::text||'/'||cycle_hours::text from public.member_streaks where user_id='b0000000-0000-4000-8000-000000000001'),'0/0/48'),'0/0/48','group participation rewards do not increment streaks before a full qualifying cycle closes');

-- Repeating a completed-state update cannot duplicate a reward.
update public.study_sessions set status='completed' where id='b0000000-0000-4000-8000-000000000022';
select is((select count(*)::integer from public.xp_ledger),4,'replaying the completion update does not duplicate XP');

-- An activity after the deadline resets current streak but preserves the best streak.
update public.member_streaks set next_deadline_at=now()-interval '1 minute'
where user_id='b0000000-0000-4000-8000-000000000001';
update public.study_sessions set status='completed',ended_at=now(),running_since=null,accumulated_study_seconds=300
where id='b0000000-0000-4000-8000-000000000023';
select is(coalesce((select current_streak::text||'/'||longest_streak::text from public.member_streaks where user_id='b0000000-0000-4000-8000-000000000001'),'0/0'),'0/0','legacy group rewards cannot create or reset the focus-cycle streak');
select is(coalesce((select current_streak::text||'/'||longest_streak::text from public.member_streaks where user_id='b0000000-0000-4000-8000-000000000002'),'0/0'),'0/0','another participant is not granted an unearned streak by group reward events');

-- Attendance below the configured threshold cannot award points or streak credit.
update public.study_sessions set status='completed',ended_at=now(),running_since=null,accumulated_study_seconds=10
where id='b0000000-0000-4000-8000-000000000024';
select is((select count(*)::integer from public.xp_ledger where session_id='b0000000-0000-4000-8000-000000000024'),0,'sub-threshold attendance earns no XP');
select is((select count(*)::integer from public.member_streak_events where source_event_id='b0000000-0000-4000-8000-000000000024'),0,'sub-threshold attendance earns no streak credit');

update public.member_streaks set next_deadline_at=now()-interval '1 minute'
where user_id='b0000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','b0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"b0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select current_streak::text||'/'||longest_streak::text from public.get_my_progress_summary()),'0/0','the personal summary does not fabricate a streak before a qualifying cycle exists');

select * from finish();
rollback;
