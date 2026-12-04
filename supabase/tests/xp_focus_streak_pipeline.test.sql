begin;
select plan(17);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('72000000-0000-4000-8000-000000000001','authenticated','authenticated','focus-a@example.test','',now(),'{}','{}',now(),now()),
 ('72000000-0000-4000-8000-000000000002','authenticated','authenticated','focus-b@example.test','',now(),'{}','{}',now(),now());

insert into public.achievement_definitions(achievement_key,title,description,eligibility,enabled)
values('test_focus_threshold','{"en":"Test Focus Milestone","ar":"إنجاز اختبار"}'::jsonb,
 '{"en":"Test-only milestone.","ar":"إنجاز للاختبار."}'::jsonb,
 '{"metric":"focus_minutes_total","threshold":20,"xp":5}'::jsonb,true)
on conflict(achievement_key) do update set eligibility=excluded.eligibility,enabled=true;

insert into public.study_groups(id,name,created_by)
values('72000000-0000-4000-8000-000000000010','XP focus test','72000000-0000-4000-8000-000000000001');

insert into public.study_sessions(id,group_id,created_by,host_id,title,session_type,status,access_type,planned_duration_seconds,started_at,running_since,accumulated_study_seconds)
values
 ('72000000-0000-4000-8000-000000000020','72000000-0000-4000-8000-000000000010','72000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','Quality focus','group','active','group',2700,now()-interval '50 minutes',now()-interval '50 minutes',0),
 ('72000000-0000-4000-8000-000000000021','72000000-0000-4000-8000-000000000010','72000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000002','Short focus','open_room','active','group',1140,now()-interval '25 minutes',now()-interval '25 minutes',0);

insert into public.study_session_participants(id,session_id,user_id,participant_role,attendance_state)
values
 ('72100000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000020','72000000-0000-4000-8000-000000000001','host','present'),
 ('72100000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000021','72000000-0000-4000-8000-000000000002','host','present');

insert into public.study_session_intervals(session_id,participant_id,joined_at,left_at)
values
 ('72000000-0000-4000-8000-000000000020','72100000-0000-4000-8000-000000000001',now()-interval '46 minutes',now()-interval '1 minute'),
 ('72000000-0000-4000-8000-000000000021','72100000-0000-4000-8000-000000000002',now()-interval '20 minutes',now()-interval '1 minute');

update public.study_sessions
set status='completed',ended_at=now(),running_since=null
where id in ('72000000-0000-4000-8000-000000000020','72000000-0000-4000-8000-000000000021');

select is(private.process_progression_event_outbox(),2,'the worker processes both verified group focus events');
select is((select sum(points)::integer from public.xp_ledger where user_id='72000000-0000-4000-8000-000000000001' and rule_key='focus_credit'),36,'45 active minutes earn the correct tapered focus XP');
select is((select sum(points)::integer from public.xp_ledger where user_id='72000000-0000-4000-8000-000000000002' and rule_key='focus_credit'),15,'19 active minutes earn the correct tapered focus XP');
select is((select points from public.xp_ledger where user_id='72000000-0000-4000-8000-000000000001' and source_event_type='session.goal.met'),6,'meeting a declared session goal earns the first daily goal reward');
select is((select points from public.xp_ledger where user_id='72000000-0000-4000-8000-000000000001' and source_event_type='session.quality'),6,'a 40-minute quality session earns its quality bonus');
select is((select count(*)::integer from public.xp_ledger where user_id='72000000-0000-4000-8000-000000000002' and source_event_type='session.quality'),0,'a session below 40 minutes does not earn a quality bonus');
select is((select focus_minutes from public.member_streak_cycles where user_id='72000000-0000-4000-8000-000000000001' and closed_at is null),45,'the 48-hour cycle accumulates verified focus minutes');
select is((select focus_minutes from public.member_streak_cycles where user_id='72000000-0000-4000-8000-000000000002' and closed_at is null),19,'the streak threshold is measured from accumulated focus, not session count');
select is((select count(*)::integer from public.member_streak_events),2,'each focus source event is recorded once for streak idempotency');
select is((select count(*)::integer from public.member_achievements ma join public.achievement_definitions d on d.id=ma.achievement_id where ma.user_id='72000000-0000-4000-8000-000000000001' and d.achievement_key='test_focus_threshold'),1,'a verified focus milestone unlocks exactly once');
select is((select count(*)::integer from public.member_achievements ma join public.achievement_definitions d on d.id=ma.achievement_id where ma.user_id='72000000-0000-4000-8000-000000000002' and d.achievement_key='test_focus_threshold'),0,'a member below the focus threshold does not unlock the achievement');
select is((select points from public.xp_ledger where user_id='72000000-0000-4000-8000-000000000001' and source_event_type='achievement.awarded'),5,'achievement XP is granted as a separate one-time ledger event');

update public.member_streak_cycles
set window_started_at=now()-interval '49 hours',window_ends_at=now()-interval '1 hour'
where user_id in ('72000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000002')
  and closed_at is null;
select is(private.close_expired_member_streak_cycles(null),2,'expired 48-hour cycles are closed by the server worker');
select is((select current_streak::text||'/'||longest_streak::text from public.member_streaks where user_id='72000000-0000-4000-8000-000000000001'),'1/1','a cycle with at least 20 focus minutes advances the streak once');
select is((select current_streak::text||'/'||longest_streak::text from public.member_streaks where user_id='72000000-0000-4000-8000-000000000002'),'0/0','a cycle below 20 focus minutes does not advance the streak');
select is((select count(*)::integer from public.xp_ledger where source_event_type='streak.cycle.completed'),1,'only the qualifying cycle receives a streak reward');
select is(private.process_progression_event_outbox(),0,'replaying the outbox cannot duplicate already processed XP');

select * from finish();
rollback;
