begin;

select plan(6);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('60000000-0000-4000-8000-000000000001','authenticated','authenticated','progress-owner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('60000000-0000-4000-8000-000000000002','authenticated','authenticated','progress-other@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.xp_ledger(user_id,points,category,source_event_type,source_event_id,reason,rule_key,rule_version)
values('60000000-0000-4000-8000-000000000001',15,'individual_study','test.seed','60000000-0000-4000-8000-000000000010','Test seed','individual_study',1);
insert into public.member_streaks(user_id,current_streak,longest_streak,last_qualified_at,next_deadline_at,timezone,cycle_hours)
values('60000000-0000-4000-8000-000000000001',2,3,now()-interval '1 hour',now()+interval '47 hours','UTC',48);

set local role authenticated;
select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"60000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select xp_total from public.get_my_progress_summary()),15::bigint,'the summary returns the authenticated member total XP');
select is((select current_streak from public.get_my_progress_summary()),2::bigint,'the summary returns the authenticated member streak');
select is((select cycle_hours from public.get_my_progress_summary()),48,'the server reports the required 48-hour streak cycle');

select set_config('request.jwt.claim.sub','60000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"60000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select xp_total from public.get_my_progress_summary()),0::bigint,'a different member cannot inspect another account XP');
select is((select current_streak from public.get_my_progress_summary()),0::bigint,'a different member cannot inspect another account streak');
select ok(not has_function_privilege('anon','public.get_my_progress_summary()','EXECUTE'),'anonymous callers cannot execute the private progress summary');

select * from finish();
rollback;
