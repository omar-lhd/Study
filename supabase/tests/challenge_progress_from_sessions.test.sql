begin;
select plan(26);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('c0000000-0000-4000-8000-000000000001','authenticated','authenticated','challenge-owner@example.test','',now(),'{}','{}',now(),now()),
('c0000000-0000-4000-8000-000000000002','authenticated','authenticated','challenge-member@example.test','',now(),'{}','{}',now(),now()),
('c0000000-0000-4000-8000-000000000003','authenticated','authenticated','challenge-outsider@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('c0000000-0000-4000-8000-000000000010','Challenge progress test group','c0000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role)
values
('c0000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000001','owner'),
('c0000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000002','member');

set local role authenticated;
select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.create_study_team('Challenge team','Verified challenge progress')$$,'an approved member can create a team');
select set_config('test.team_id',(select id::text from public.study_teams limit 1),true);

select lives_ok($$select public.create_study_challenge(
 current_setting('test.team_id')::uuid,'Session target','',
 '{"metric":"sessions","target_count":2}'::jsonb,'{}'::jsonb,
 '{"points":null,"requires_approval":true}'::jsonb,now()-interval '1 minute',now()+interval '1 day')$$,
 'a team owner can create a target-based challenge with no invented rewards');
select set_config('test.team_challenge',(select id::text from public.study_challenges where team_id=current_setting('test.team_id')::uuid limit 1),true);
select is((select count(*)::integer from public.study_challenge_participants
 where challenge_id=current_setting('test.team_challenge')::uuid and user_id=auth.uid()),1,
 'the team challenge creator is automatically enrolled');

select lives_ok($$select public.create_study_challenge(
 null,'Shared minutes target','',
 '{"metric":"shared_study_minutes","target_minutes":30}'::jsonb,'{}'::jsonb,
 '{"points":null,"requires_approval":true}'::jsonb,now()-interval '1 minute',now()+interval '1 day')$$,
 'a member can create a personal shared-study goal');
select set_config('test.personal_challenge',(select id::text from public.study_challenges where team_id is null limit 1),true);
select is((select count(*)::integer from public.study_challenge_participants
 where challenge_id=current_setting('test.personal_challenge')::uuid and user_id=auth.uid()),1,
 'the personal challenge creator is automatically enrolled');
select ok((select reward_config->'points'='null'::jsonb and reward_config->>'requires_approval'='true'
 from public.study_challenges where id=current_setting('test.team_challenge')::uuid),
 'the stored reward configuration contains no client-supplied points');
select throws_ok($$select public.create_study_challenge(
 null,'Invalid target','',
 '{"metric":"sessions","target_count":0}'::jsonb,'{}'::jsonb,
 '{"points":null,"requires_approval":true}'::jsonb,now(),now()+interval '1 day')$$,
 '22023','CHALLENGE_GOAL_INVALID','the server rejects a zero challenge target');
select throws_ok($$select public.create_study_challenge(
 null,'Unapproved reward','',
 '{"metric":"sessions","target_count":1}'::jsonb,'{}'::jsonb,
 '{"points":999,"requires_approval":true}'::jsonb,now(),now()+interval '1 day')$$,
 '22023','CHALLENGE_REWARD_NOT_APPROVED','the server rejects arbitrary reward points');

select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok($$select public.join_study_team(current_setting('test.team_id')::uuid)$$,'an eligible member can join the team');
select lives_ok($$select public.join_study_challenge(current_setting('test.team_challenge')::uuid)$$,'a team member can join the challenge');

reset role;
insert into public.study_sessions(id,group_id,created_by,host_id,title,session_type,status,access_type,planned_duration_seconds,started_at,running_since,accumulated_study_seconds)
values
('c0000000-0000-4000-8000-000000000020','c0000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','Challenge session one','group','active','group',3600,now()-interval '30 minutes',now()-interval '30 minutes',0),
('c0000000-0000-4000-8000-000000000021','c0000000-0000-4000-8000-000000000010','c0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000001','Challenge session two','group','active','group',3600,now()-interval '30 minutes',now()-interval '30 minutes',0);
insert into public.study_session_participants(id,session_id,user_id,participant_role,attendance_state)
values
('c1000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000020','c0000000-0000-4000-8000-000000000001','host','present'),
('c1000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000020','c0000000-0000-4000-8000-000000000002','member','present'),
('c2000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000021','c0000000-0000-4000-8000-000000000001','host','present'),
('c2000000-0000-4000-8000-000000000002','c0000000-0000-4000-8000-000000000021','c0000000-0000-4000-8000-000000000002','member','present');
insert into public.study_session_intervals(session_id,participant_id,joined_at,left_at)
values
('c0000000-0000-4000-8000-000000000020','c1000000-0000-4000-8000-000000000001',now()-interval '15 minutes',now()-interval '5 minutes'),
('c0000000-0000-4000-8000-000000000020','c1000000-0000-4000-8000-000000000002',now()-interval '10 minutes',now()-interval '5 minutes'),
('c0000000-0000-4000-8000-000000000021','c2000000-0000-4000-8000-000000000001',now()-interval '30 minutes',now()-interval '5 minutes'),
('c0000000-0000-4000-8000-000000000021','c2000000-0000-4000-8000-000000000002',now()-interval '30 minutes',now()-interval '5 minutes');
update public.study_sessions set status='completed',ended_at=now(),running_since=null,accumulated_study_seconds=1800
where id='c0000000-0000-4000-8000-000000000020';
update public.study_sessions set status='completed',ended_at=now(),running_since=null,accumulated_study_seconds=1800
where id='c0000000-0000-4000-8000-000000000021';

set local role authenticated;
select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select progress->>'sessions_completed' from public.study_challenge_participants
 where challenge_id=current_setting('test.team_challenge')::uuid and user_id=auth.uid()),'2',
 'the host challenge progress counts verified completed sessions');
select ok((select completed_at is not null from public.study_challenge_participants
 where challenge_id=current_setting('test.team_challenge')::uuid and user_id=auth.uid()),
 'the host challenge is marked complete at its target');
select is((select progress->>'seconds_completed' from public.study_challenge_participants
 where challenge_id=current_setting('test.personal_challenge')::uuid and user_id=auth.uid()),'1800',
 'shared-study-minute progress uses verified attendance seconds and caps at the target');
select ok((select completed_at is not null from public.study_challenge_participants
 where challenge_id=current_setting('test.personal_challenge')::uuid and user_id=auth.uid()),
 'the personal challenge completes when verified minutes reach its target');

select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select progress->>'sessions_completed' from public.study_challenge_participants
 where challenge_id=current_setting('test.team_challenge')::uuid and user_id=auth.uid()),'2',
 'a joined team member receives their own verified challenge progress');
select is((select count(*)::integer from public.study_challenges where id=current_setting('test.personal_challenge')::uuid),0,
 'a team member cannot read another member personal challenge');
select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok($$select public.join_study_challenge(current_setting('test.team_challenge')::uuid)$$,
 '42501','TEAM_MEMBERSHIP_REQUIRED','an outsider cannot join a private team challenge');

reset role;
select is((select count(*)::integer from public.study_challenge_progress_events),6,'each challenge/member/session progress event is persisted once');
update public.study_sessions set status='completed' where id='c0000000-0000-4000-8000-000000000021';
select is((select count(*)::integer from public.study_challenge_progress_events),6,'replaying a completed session cannot double-count challenge progress');

set local role authenticated;
select set_config('request.jwt.claim.sub','c0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"c0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($$update public.study_challenge_participants set progress='{}'::jsonb
 where challenge_id=current_setting('test.team_challenge')::uuid and user_id=auth.uid()$$,
 '42501',null,'a participant cannot forge their challenge progress');

reset role;
select ok(not has_function_privilege('authenticated','public.advance_study_challenge_lifecycle()','EXECUTE'),
 'authenticated clients cannot run the server challenge scheduler');
update public.study_challenges set status='draft',starts_at=now()-interval '1 minute',ends_at=now()+interval '1 hour'
where id=current_setting('test.team_challenge')::uuid;
select lives_ok($$select public.advance_study_challenge_lifecycle()$$,'the server scheduler activates a due challenge');
select is((select status from public.study_challenges where id=current_setting('test.team_challenge')::uuid),'active',
 'a due challenge transitions from draft to active');
update public.study_challenges set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour'
where id=current_setting('test.team_challenge')::uuid;
select lives_ok($$select public.advance_study_challenge_lifecycle()$$,'the server scheduler completes an expired challenge');
select is((select status from public.study_challenges where id=current_setting('test.team_challenge')::uuid),'completed',
 'an expired challenge transitions to completed');


select is((select count(*)::integer from public.in_app_notifications
 where notification_type='study_challenge_completed'),3,
 'each member receives one notification when their verified challenge is completed');

select * from finish();
rollback;
