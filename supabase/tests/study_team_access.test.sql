begin;

select plan(16);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('30000000-0000-4000-8000-000000000001','authenticated','authenticated','team-owner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('30000000-0000-4000-8000-000000000002','authenticated','authenticated','team-member@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('30000000-0000-4000-8000-000000000003','authenticated','authenticated','team-outsider@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.study_groups(id,name,created_by)
values('30000000-0000-4000-8000-000000000010','Team access test group','30000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role)
values
 ('30000000-0000-4000-8000-000000000010','30000000-0000-4000-8000-000000000001','owner'),
 ('30000000-0000-4000-8000-000000000010','30000000-0000-4000-8000-000000000002','member');

set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
 $$select public.create_study_team('Focused learners','Shared study accountability')$$,
 'an approved community member can create a team'
);
select set_config('test.team_id',(select id::text from public.study_teams limit 1),true);
select lives_ok(
 $$select public.create_study_challenge(
   current_setting('test.team_id')::uuid,'Weekly focus','',
   '{"metric":"sessions","target_count":2}'::jsonb,'{}'::jsonb,
   '{"points":null,"requires_approval":true}'::jsonb,
   now(),now()+interval '7 days'
 )$$,
 'a team owner can create a challenge without inventing a reward value'
);
select set_config('test.team_challenge_id',(select id::text from public.study_challenges where team_id=current_setting('test.team_id')::uuid limit 1),true);
select lives_ok(
 $$select public.create_study_challenge(
   null,'Private personal challenge','',
   '{"metric":"sessions","target_count":1}'::jsonb,'{}'::jsonb,'{"points":null,"requires_approval":true}'::jsonb,
   now(),now()+interval '7 days'
 )$$,
 'a member can create a private challenge'
);
select set_config('test.private_challenge_id',(select id::text from public.study_challenges where team_id is null limit 1),true);

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok(
 $$select public.join_study_team(current_setting('test.team_id')::uuid)$$,
 'an approved member of the same community can join the team'
);
select is((select count(*)::integer from public.study_teams),1,'an active team member can read the team');
select is((select count(*)::integer from public.study_team_members),2,'an active team member can read the team roster');
select is((select count(*)::integer from public.study_challenges where id=current_setting('test.team_challenge_id')::uuid),1,'a team member can read the team challenge');
select is((select count(*)::integer from public.study_challenge_participants),1,'the challenge participant policy can safely evaluate the team membership helper');
select is((select count(*)::integer from public.study_challenges where id=current_setting('test.private_challenge_id')::uuid),0,'a team member cannot read another member private challenge');
select lives_ok(
 $$select public.leave_study_team(current_setting('test.team_id')::uuid)$$,
 'a member can leave a team'
);
select is((select count(*)::integer from public.study_teams),0,'a former member loses team visibility immediately');
select is((select count(*)::integer from public.study_team_members),0,'a former member loses roster visibility immediately');
select is((select count(*)::integer from public.study_challenges where id=current_setting('test.team_challenge_id')::uuid),0,'a former member loses challenge visibility immediately');

select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::integer from public.list_visible_study_teams()),0,'an unrelated account cannot discover a private team');
select throws_ok(
 $$select public.join_study_team(current_setting('test.team_id')::uuid)$$,
 '42501','TEAM_COMMUNITY_MEMBERSHIP_REQUIRED',
 'an unrelated account cannot join a team by guessing its UUID'
);
select is((select count(*)::integer from public.study_teams),0,'an unrelated account cannot read the team');

select * from finish();
rollback;
