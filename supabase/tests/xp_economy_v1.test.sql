begin;
select plan(7);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('71000000-0000-4000-8000-000000000001','authenticated','authenticated','xp-economy@example.test','',now(),'{}','{}',now(),now());

-- Four quick tasks are completed. The server grants at most three quick-task XP
-- awards per local study day, despite the client supplying an old created_at.
insert into public.academic_planner_items(
  id,user_id,item_type,status,priority,title,estimated_minutes,created_at
)
select
  ('71000000-0000-4000-8000-' || lpad(g::text,12,'0'))::uuid,
  '71000000-0000-4000-8000-000000000001',
  'task','pending','normal','Quick task '||g,5,'2000-01-01T00:00:00Z'::timestamptz
from generate_series(1,4) g;

update public.academic_planner_items
set status='completed', completed_at='2000-01-01T00:00:00Z'::timestamptz
where user_id='71000000-0000-4000-8000-000000000001';

select is(
  (select count(*)::integer from public.xp_ledger where user_id='71000000-0000-4000-8000-000000000001' and source_event_type='planner.task.completed'),
  3,
  'only three quick tasks per study day receive XP'
);
select is(
  (select sum(points)::integer from public.xp_ledger where user_id='71000000-0000-4000-8000-000000000001'),
  3,
  'quick task awards are calculated by the server'
);
select ok(
  (select completed_at > now()-interval '1 minute' and completed_at <= now()
   from public.academic_planner_items
   where user_id='71000000-0000-4000-8000-000000000001' and title='Quick task 1'),
  'completion timestamp is server-owned, not client-supplied'
);
select ok(
  (select created_at > now()-interval '1 minute'
   from public.academic_planner_items
   where user_id='71000000-0000-4000-8000-000000000001' and title='Quick task 1'),
  'task creation timestamp cannot be backdated by the client'
);

-- A long task completed immediately receives no task XP due to the dwell factor.
insert into public.academic_planner_items(id,user_id,item_type,status,priority,title,estimated_minutes)
values('71000000-0000-4000-8000-000000000099','71000000-0000-4000-8000-000000000001','task','pending','normal','Instant long task',120);
update public.academic_planner_items
set status='completed'
where id='71000000-0000-4000-8000-000000000099';
select is(
  (select count(*)::integer from public.xp_ledger where source_event_id='71000000-0000-4000-8000-000000000099'),
  0,
  'an implausibly instant long task does not earn XP'
);

select ok(
  not has_table_privilege('authenticated','public.xp_ledger','INSERT'),
  'authenticated clients cannot write directly to the XP ledger'
);
select is(
  (select level from private.get_progression_level(3)),
  1,
  'the level calculator starts a new member at level one'
);

select * from finish();
rollback;
