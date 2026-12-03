begin;
select plan(9);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('a0000000-0000-4000-8000-000000000001','authenticated','authenticated','invite-valid@example.test','',now(),'{}','{}',now(),now()),
('a0000000-0000-4000-8000-000000000002','authenticated','authenticated','invite-expired@example.test','',now(),'{}','{}',now(),now()),
('a0000000-0000-4000-8000-000000000003','authenticated','authenticated','invite-revoked@example.test','',now(),'{}','{}',now(),now()),
('a0000000-0000-4000-8000-000000000004','authenticated','authenticated','invite-invalid@example.test','',now(),'{}','{}',now(),now());

insert into public.study_groups(id,name,created_by)
values
('a0000000-0000-4000-8000-000000000010','Valid code group','a0000000-0000-4000-8000-000000000001'),
('a0000000-0000-4000-8000-000000000011','Expired code group','a0000000-0000-4000-8000-000000000001'),
('a0000000-0000-4000-8000-000000000012','Revoked code group','a0000000-0000-4000-8000-000000000001');

insert into public.invite_codes(group_id,code_hash,created_by,expires_at)
values
('a0000000-0000-4000-8000-000000000010',extensions.digest(convert_to('NAFAS-VALID-0001','UTF8'),'sha256'),'a0000000-0000-4000-8000-000000000001',now()+interval '1 day'),
('a0000000-0000-4000-8000-000000000010',extensions.digest(convert_to('NAFAS-ALREADY-0001','UTF8'),'sha256'),'a0000000-0000-4000-8000-000000000001',now()+interval '1 day'),
('a0000000-0000-4000-8000-000000000011',extensions.digest(convert_to('NAFAS-EXPIRED-0001','UTF8'),'sha256'),'a0000000-0000-4000-8000-000000000001',now()-interval '1 day'),
('a0000000-0000-4000-8000-000000000012',extensions.digest(convert_to('NAFAS-REVOKED-0001','UTF8'),'sha256'),'a0000000-0000-4000-8000-000000000001',now()+interval '1 day');

update public.invite_codes set revoked_at=now()
where code_hash=extensions.digest(convert_to('NAFAS-REVOKED-0001','UTF8'),'sha256');

select throws_ok(
 $$insert into public.invite_codes(group_id,code_hash,created_by)
 values('a0000000-0000-4000-8000-000000000010',extensions.digest(convert_to('NAFAS-VALID-0001','UTF8'),'sha256'),'a0000000-0000-4000-8000-000000000001')$$,
 '23505',null,
 'the same hashed invitation code cannot be issued twice'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(public.redeem_invite('NAFAS-VALID-0001'),'a0000000-0000-4000-8000-000000000010'::uuid,'a valid invitation code redeems into its target community');
select is((select count(*)::integer from public.group_members where group_id='a0000000-0000-4000-8000-000000000010' and user_id=auth.uid()),1,'redemption creates community membership atomically');
select throws_ok($$select public.redeem_invite('NAFAS-VALID-0001')$$,'P0001','Invitation code already used','a valid code can be redeemed only once');
select throws_ok($$select public.redeem_invite('NAFAS-ALREADY-0001')$$,'P0001','Already a group member','a member cannot redeem another code to duplicate membership');

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.redeem_invite('NAFAS-EXPIRED-0001')$$,'P0001','Invitation code expired','an expired code is rejected');

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select throws_ok($$select public.redeem_invite('NAFAS-REVOKED-0001')$$,'P0001','Invitation code revoked','a revoked code is rejected');

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000004',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000004","role":"authenticated"}',true);
select throws_ok($$select public.redeem_invite('NAFAS-NOT-ISSUED-0001')$$,'P0001','Invalid invitation code','an unknown code is rejected');

reset role;
select is((select count(*)::integer from public.invite_codes where used_by='a0000000-0000-4000-8000-000000000001' and used_at is not null),1,'successful redemption records the user and timestamp exactly once');

select * from finish();
rollback;
