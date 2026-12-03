begin;
select plan(16);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('90000000-0000-4000-8000-000000000001','authenticated','authenticated','board-host@example.test','',now(),'{}','{}',now(),now()),
('90000000-0000-4000-8000-000000000002','authenticated','authenticated','board-member@example.test','',now(),'{}','{}',now(),now()),
('90000000-0000-4000-8000-000000000003','authenticated','authenticated','board-outsider@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('90000000-0000-4000-8000-000000000010','Whiteboard test group','90000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role) values
('90000000-0000-4000-8000-000000000010','90000000-0000-4000-8000-000000000001','owner'),
('90000000-0000-4000-8000-000000000010','90000000-0000-4000-8000-000000000002','member');

set local role authenticated;
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$select public.create_study_session('90000000-0000-4000-8000-000000000010'::uuid,'Shared board'::text,'Physics'::text,null::text,'Board authorization'::text,'group'::text,'active'::text,'group'::text,null::timestamptz,3600::integer,'{}'::uuid[],'{}'::text[])$$,
 'the host can create an active shared session'
);
select set_config('test.session_id',(select id::text from public.study_sessions order by created_at desc limit 1),true);
select lives_ok(
 $$insert into public.study_session_whiteboard_elements(session_id,page_index,created_by,element_type,data,client_event_id)
 values(current_setting('test.session_id')::uuid,0,auth.uid(),'stroke','{"points":[[1,2],[3,4]],"color":"#7867F7"}'::jsonb,'90000000-0000-4000-8000-000000000030'::uuid)$$,
 'the host can persist a whiteboard stroke'
);
select set_config('test.host_element',(select id::text from public.study_session_whiteboard_elements where created_by=auth.uid() limit 1),true);

select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"90000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select lives_ok(
 $$select public.join_study_session(current_setting('test.session_id')::uuid,'board-member-device-01')$$,
 'an eligible participant can join the shared board session'
);
select lives_ok(
 $$insert into public.study_session_whiteboard_pages(session_id,page_index,updated_by)
 values(current_setting('test.session_id')::uuid,0,auth.uid())$$,
 'a present participant can persist the shared board page'
);
select lives_ok(
 $$insert into public.study_session_whiteboard_elements(session_id,page_index,created_by,element_type,data,client_event_id)
 values(current_setting('test.session_id')::uuid,0,auth.uid(),'text','{"text":"مرحبا Nafas","x":24,"y":40}'::jsonb,'90000000-0000-4000-8000-000000000031'::uuid)$$,
 'a present participant can persist an Arabic text element'
);
select set_config('test.member_element',(select id::text from public.study_session_whiteboard_elements where created_by=auth.uid() limit 1),true);
select is((select count(*)::integer from public.study_session_whiteboard_elements where session_id=current_setting('test.session_id')::uuid),2,'both participants receive the persisted board elements');

select lives_ok(
 $$$delete from public.study_session_whiteboard_elements where id=current_setting('test.host_element')::uuid$$,
 'the member delete statement is accepted'
);
select is((select count(*)::integer from public.study_session_whiteboard_elements where id=current_setting('test.host_element')::uuid),1,'a member cannot delete another participant element');

select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"90000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::integer from public.study_session_whiteboard_elements),0,'an outsider cannot read a private session whiteboard');
select throws_ok(
 $$insert into public.study_session_whiteboard_elements(session_id,page_index,created_by,element_type,data,client_event_id)
 values(current_setting('test.session_id')::uuid,0,auth.uid(),'text','{"text":"intrusion"}'::jsonb,'90000000-0000-4000-8000-000000000032'::uuid)$$,
 '42501',null,
 'an outsider cannot write to a private session whiteboard'
);

select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$update public.study_session_whiteboard_elements set data='{"text":"host edited","x":24,"y":40}'::jsonb where id=current_setting('test.member_element')::uuid$$,
 'the session host can moderate another participant element'
);
select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"90000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select data->>'text' from public.study_session_whiteboard_elements where id=current_setting('test.member_element')::uuid),'host edited','the host edit is synchronized through persisted state');
select lives_ok(
 $$select count(*) from public.study_session_whiteboard_pages where session_id=current_setting('test.session_id')::uuid$$,
 'participants can read the shared whiteboard page'
);

select set_config('request.jwt.claim.sub','90000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select lives_ok(
 $$delete from public.study_session_whiteboard_elements where session_id=current_setting('test.session_id')::uuid$$,
 'the session host can clear the shared board');
select is((select count(*)::integer from public.study_session_whiteboard_elements where session_id=current_setting('test.session_id')::uuid),0,
 'the host clear operation persists for all participants');
reset role;
select ok((select count(*)::integer from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'
 and tablename in('study_session_whiteboard_pages','study_session_whiteboard_elements'))=2,
 'whiteboard pages and elements are published for realtime synchronization');

select * from finish();
rollback;
