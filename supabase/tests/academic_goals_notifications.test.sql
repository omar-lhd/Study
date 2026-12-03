begin;
select plan(9);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('d0000000-0000-4000-8000-000000000001','authenticated','authenticated','goal-owner@example.test','',now(),'{}','{}',now(),now()),
('d0000000-0000-4000-8000-000000000002','authenticated','authenticated','goal-outsider@example.test','',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($$insert into public.academic_study_goals(id,user_id,title)
 values('d0000000-0000-4000-8000-000000000010',auth.uid(),'Complete biology revision')$$,
 'a member can create a private study goal');
select set_config('test.goal_id','d0000000-0000-4000-8000-000000000010',true);
select lives_ok($$update public.academic_study_goals set completed_at=now()
 where id=current_setting('test.goal_id')::uuid$$,
 'a member can complete their own study goal');
select is((select count(*)::integer from public.in_app_notifications
 where notification_type='study_goal_completed' and recipient_id=auth.uid()),1,
 'completing a goal creates one persisted notification for its owner');
select is((select payload->>'goal_id' from public.in_app_notifications
 where notification_type='study_goal_completed' and recipient_id=auth.uid()),
 current_setting('test.goal_id'),'the goal notification contains its destination id');
select lives_ok($$update public.academic_study_goals set updated_at=now()
 where id=current_setting('test.goal_id')::uuid$$,
 'editing an already completed goal remains allowed');
select is((select count(*)::integer from public.in_app_notifications
 where notification_type='study_goal_completed' and recipient_id=auth.uid()),1,
 'repeated updates do not duplicate the completion notification');

select set_config('request.jwt.claim.sub','d0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.academic_study_goals
 where id=current_setting('test.goal_id')::uuid),0,
 'an unrelated account cannot read another member study goal');
select is((select count(*)::integer from public.in_app_notifications
 where notification_type='study_goal_completed' and recipient_id='d0000000-0000-4000-8000-000000000001'),0,
 'an unrelated account cannot read another member goal notification');
select throws_ok($$insert into public.academic_study_goals(user_id,title)
 values('d0000000-0000-4000-8000-000000000001','Forged goal')$$,
 '42501',null,'an unrelated account cannot create a goal for another member');

select * from finish();
rollback;
