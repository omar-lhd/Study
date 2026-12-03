begin;

select plan(11);

insert into auth.users (id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
 ('10000000-0000-4000-8000-000000000001','authenticated','authenticated','bond-owner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('10000000-0000-4000-8000-000000000002','authenticated','authenticated','bond-partner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('10000000-0000-4000-8000-000000000003','authenticated','authenticated','bond-outsider@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

set local role authenticated;
do $$ begin perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true); perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',true); end $$;

select lives_ok(
  $$select public.create_study_bond('10000000-0000-4000-8000-000000000002'::uuid)$$,
  'a signed-in member can create a Study Bond invitation'
);
select is(
  (select count(*)::integer from public.study_bonds),
  1,
  'the inviter can read their pending bond'
);
do $$ begin perform set_config('test.study_bond_id',(select id::text from public.study_bonds limit 1),true); end $$;

do $$ begin perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true); perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',true); end $$;
select is(
  (select count(*)::integer from public.study_bonds),
  1,
  'the invited partner can discover the pending invitation'
);

do $$ begin perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true); perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated"}',true); end $$;
select is(
  (select count(*)::integer from public.study_bonds),
  0,
  'an unrelated account cannot read another pair invitation'
);
select throws_ok(
  $$select public.accept_study_bond(current_setting('test.study_bond_id')::uuid)$$,
  '42501',
  'BOND_INVITE_NOT_AVAILABLE',
  'an unrelated account cannot accept the invitation'
);

do $$ begin perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true); perform set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',true); end $$;
select lives_ok(
  $$select public.accept_study_bond((select id from public.study_bonds where member_low='10000000-0000-4000-8000-000000000001'::uuid and member_high='10000000-0000-4000-8000-000000000002'::uuid))$$,
  'only the invited partner can accept and activate the bond'
);
select is(
  (select status from public.study_bonds where member_low='10000000-0000-4000-8000-000000000001'::uuid and member_high='10000000-0000-4000-8000-000000000002'::uuid),
  'active',
  'acceptance persists the active bond state'
);
select is(
  (select count(*)::integer from public.study_bond_members),
  1,
  'an authenticated member can read only their own membership row'
);
select is(
  (select count(*)::integer from public.study_bond_events),
  2,
  'a bond member can read the pair-scoped invitation and acceptance events'
);
select is(
  (select count(*)::integer from public.study_bond_missions),
  0,
  'mission visibility policy evaluates safely for the authenticated bond member'
);
reset role;
select is(
  (select count(*)::integer from public.study_bond_members where bond_id=(select id from public.study_bonds where member_low='10000000-0000-4000-8000-000000000001'::uuid and member_high='10000000-0000-4000-8000-000000000002'::uuid) and accepted_at is not null and left_at is null),
  2,
  'both pair members have accepted membership records'
);

select * from finish();
rollback;
