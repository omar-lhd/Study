begin;
select plan(10);
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('52000000-0000-4000-8000-000000000001','authenticated','authenticated','economy-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('52000000-0000-4000-8000-000000000002','authenticated','authenticated','economy-b@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
insert into public.xp_ledger(user_id,points,category,source_event_type,source_event_id,reason,rule_key,rule_version)
values('52000000-0000-4000-8000-000000000001',200,'group_participation','economy_test',
 '52000000-0000-4000-8000-000000000010','Verified seed event','group_participation',1);

select ok((select enabled and points=15 and eligibility->>'min_attendance_seconds'='900'
  and eligibility->>'daily_cap'='3' from public.progression_rule_configs where rule_key='group_participation'),
  'group progression uses 15 XP, 15-minute verified attendance and a three-award rolling cap');
select is(public.get_progression_level(0),1,'level one starts at zero XP');
select is(public.get_progression_level(100),2,'level two starts at 100 XP');
select is(public.get_progression_level(3200),10,'level ten starts at 3200 XP');
select is((select count(*)::integer from public.achievement_definitions where enabled),4,'four progression achievements are enabled');
select is((select count(*)::integer from public.progression_reward_catalog where enabled),3,'three reward catalog items are enabled');
select is((select count(*)::integer from public.member_achievements where user_id='52000000-0000-4000-8000-000000000001'),1,'first verified shared session awards its achievement');

set local role authenticated;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"52000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select ok((public.claim_progression_reward('focused_title')).reward_key='focused_title','a user with enough earned XP can claim a reward');
select throws_ok($$select public.claim_progression_reward('scholar_badge')$$,'P0001','INSUFFICIENT_XP','reward claim rejects an insufficient balance');
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"52000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.member_reward_claims),0,'another account cannot read the first account reward claims');
select * from finish();
rollback;
