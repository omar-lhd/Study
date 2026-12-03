begin;

select plan(5);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values('50000000-0000-4000-8000-000000000001','authenticated','authenticated','progress-reader@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"50000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select is(
 (select count(*)::integer from public.progression_rule_configs),
 4,
 'authenticated members can read the four progression rule states'
);
select ok(
 has_table_privilege('authenticated','public.progression_rule_configs','SELECT'),
 'authenticated members have read-only access to progression rules'
);
select ok(
 not has_table_privilege('authenticated','public.progression_rule_configs','UPDATE'),
 'authenticated members cannot change reward values or enable rules'
);
select throws_ok(
 $$update public.progression_rule_configs set enabled=true,points=999 where rule_key='individual_study'$$,
 '42501',null,
 'a client cannot enable or manipulate progression rewards'
);
select throws_ok(
 $$insert into public.progression_rule_configs(rule_key,category) values('client_rule','individual_study')$$,
 '42501',null,
 'a client cannot create new progression rules'
);

select * from finish();
rollback;
