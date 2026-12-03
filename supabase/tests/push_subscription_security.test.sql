begin;
select plan(4);
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('53000000-0000-4000-8000-000000000001','authenticated','authenticated','push-a@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('53000000-0000-4000-8000-000000000002','authenticated','authenticated','push-b@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());
set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"53000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok($$insert into public.push_subscriptions(endpoint,p256dh,auth,device_label)
 values('https://push.example.test/endpoint-a','p256dh-key','auth-key','test browser')$$,
 'an authenticated user can register their own push endpoint');
select is((select count(*)::integer from public.push_subscriptions),1,'the owner can read their own push subscription');
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"53000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.push_subscriptions),0,'another account cannot read a push endpoint');
select throws_ok($$insert into public.push_subscriptions(user_id,endpoint,p256dh,auth) values('53000000-0000-4000-8000-000000000001','https://push.example.test/endpoint-b','p256dh-key','auth-key')$$,
 '42501',null,'another account cannot register a subscription for the first user');
select * from finish();
rollback;
