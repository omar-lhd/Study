begin;
select plan(9);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('51000000-0000-4000-8000-000000000001','authenticated','authenticated','solo-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('51000000-0000-4000-8000-000000000002','authenticated','authenticated','solo-b@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select ok(
 public.save_personal_study_session(
  '51000000-0000-4000-8000-000000000010',
  '{"id":"51000000-0000-4000-8000-000000000010","title":"Focus","status":"active"}'::jsonb,
  '2026-12-03T10:00:00Z'::timestamptz
 ),
 'an authenticated user can persist their own personal session'
);
select ok(
 (select server_status='active' and server_running_since is not null and server_duration_seconds=3600
  from public.personal_study_sessions where session_id='51000000-0000-4000-8000-000000000010'),
 'the server initializes a trusted active timer and a bounded one-hour duration'
);

select ok(
 public.save_personal_study_session(
  '51000000-0000-4000-8000-000000000010',
  '{"id":"51000000-0000-4000-8000-000000000010","title":"Focus","status":"paused","durationMinutes":60,"accumulatedMs":3600000}'::jsonb,
  '2099-12-31T00:00:00Z'::timestamptz
 ),
 'an active personal session can be paused through the existing sync RPC'
);
select ok(
 (select server_status='paused' and server_accumulated_seconds<=60
    and (session_data->>'accumulatedMs')::bigint<=60000
  from public.personal_study_sessions where session_id='51000000-0000-4000-8000-000000000010'),
 'client-supplied timer totals are replaced by server-measured elapsed time'
);

select ok(
 not public.save_personal_study_session(
  '51000000-0000-4000-8000-000000000010',
  '{"id":"51000000-0000-4000-8000-000000000010","title":"Stale","status":"paused"}'::jsonb,
  '2026-12-03T09:00:00Z'::timestamptz
 ),
 'an older cross-device write cannot replace a newer snapshot'
);
select is(
 (select count(*)::integer from public.personal_study_sessions),
 1,
 'the session is stored exactly once for its owner'
);

select set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"51000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is(
 (select count(*)::integer from public.personal_study_sessions),
 0,
 'another authenticated account cannot read the first account personal sessions'
);

reset role;

select is(
 private.award_focus_credit(
  '51000000-0000-4000-8000-000000000001',
  'personal.session.progress',
  '51000000-0000-4000-8000-000000000099',
  2,
  now(),
  '51000000-0000-4000-8000-000000000010'
 ),
 1,
 'personal focus XP is awarded without using a shared-session foreign key'
);
select ok(
 (select session_id is null from public.xp_ledger
  where user_id='51000000-0000-4000-8000-000000000001'
    and source_event_type='personal.session.progress'
    and source_event_id='51000000-0000-4000-8000-000000000099'),
 'personal-session XP ledger rows keep the shared-session reference null'
);

select * from finish();
rollback;
