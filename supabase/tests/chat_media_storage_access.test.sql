begin;
select plan(27);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
('a0000000-0000-4000-8000-000000000001','authenticated','authenticated','media-owner@example.test','',now(),'{}','{}',now(),now()),
('a0000000-0000-4000-8000-000000000002','authenticated','authenticated','media-partner@example.test','',now(),'{}','{}',now(),now()),
('a0000000-0000-4000-8000-000000000003','authenticated','authenticated','media-outsider@example.test','',now(),'{}','{}',now(),now());
insert into public.study_groups(id,name,created_by)
values('a0000000-0000-4000-8000-000000000010','Media privacy test group','a0000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role)
values
('a0000000-0000-4000-8000-000000000010','a0000000-0000-4000-8000-000000000001','owner'),
('a0000000-0000-4000-8000-000000000010','a0000000-0000-4000-8000-000000000002','member');

create function pg_temp.insert_chat_media_object(p_name text, p_mimetype text default 'image/png', p_size bigint default 128)
returns void language plpgsql as $helper$
declare
 v_owner uuid:=auth.uid();
 v_owner_type text;
 v_has_owner_id boolean;
 v_metadata jsonb:=jsonb_build_object('mimetype',p_mimetype,'size',p_size);
begin
 select data_type into v_owner_type from information_schema.columns
 where table_schema='storage' and table_name='objects' and column_name='owner';
 v_has_owner_id:=exists(select 1 from information_schema.columns
   where table_schema='storage' and table_name='objects' and column_name='owner_id');
 if v_owner_type='uuid' and v_has_owner_id then
  execute 'insert into storage.objects(bucket_id,name,owner,owner_id,metadata) values($1,$2,$3,$4,$5)'
   using 'chat-media',p_name,v_owner,v_owner::text,v_metadata;
 elsif v_owner_type='uuid' then
  execute 'insert into storage.objects(bucket_id,name,owner,metadata) values($1,$2,$3,$4)'
   using 'chat-media',p_name,v_owner,v_metadata;
 elsif v_owner_type='text' and v_has_owner_id then
  execute 'insert into storage.objects(bucket_id,name,owner,owner_id,metadata) values($1,$2,$3,$4,$5)'
   using 'chat-media',p_name,v_owner::text,v_owner::text,v_metadata;
 elsif v_owner_type='text' then
  execute 'insert into storage.objects(bucket_id,name,owner,metadata) values($1,$2,$3,$4)'
   using 'chat-media',p_name,v_owner::text,v_metadata;
 elsif v_has_owner_id then
  execute 'insert into storage.objects(bucket_id,name,owner_id,metadata) values($1,$2,$3,$4)'
   using 'chat-media',p_name,v_owner::text,v_metadata;
 else
  execute 'insert into storage.objects(bucket_id,name,metadata) values($1,$2,$3)'
   using 'chat-media',p_name,v_metadata;
 end if;
end;
$helper$;

set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select set_config('test.conversation',public.start_direct_conversation('a0000000-0000-4000-8000-000000000002')::text,true);
select ok(current_setting('test.conversation')<>'','eligible members can establish a persistent direct conversation');
select set_config('test.story',public.publish_story(
 'a0000000-0000-4000-8000-000000000020'::uuid,'image','',
 'stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/story.png',
 'selected-members',array['a0000000-0000-4000-8000-000000000002'::uuid])::text,true);
select ok(current_setting('test.story')='a0000000-0000-4000-8000-000000000020','the owner can publish an image Story for its selected audience');
select lives_ok($q$select pg_temp.insert_chat_media_object(
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/message.png')$q$,
 'a conversation member can upload media into their own conversation folder');
select lives_ok($q$select pg_temp.insert_chat_media_object(
 'stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/story.png')$q$,
 'a Story owner can upload media into their own private Story folder');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/invalid.bin',
 'application/octet-stream',1024)$q$,
 '42501',null,'conversation uploads reject unsupported declared media types');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/oversized.png',
 'image/png',52428801)$q$,
 '42501',null,'conversation uploads reject files above the 50 MiB limit');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/invalid.pdf',
 'application/pdf',1024)$q$,
 '42501',null,'Story uploads reject non-image media');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/oversized.png',
 'image/png',10485761)$q$,
 '42501',null,'Story uploads reject files above the 10 MiB limit');
select lives_ok($q$select pg_temp.insert_chat_media_object(
 'avatars/a0000000-0000-4000-8000-000000000001/profile/avatar.png','image/png',1024)$q$,
 'a member can upload a valid avatar within the 10 MiB limit');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'avatars/a0000000-0000-4000-8000-000000000001/profile/avatar.svg','image/svg+xml',1024)$q$,
 '42501',null,'avatar uploads reject unsupported vector or active content types');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'avatars/a0000000-0000-4000-8000-000000000001/profile/oversized.png','image/png',10485761)$q$,
 '42501',null,'avatar uploads reject files above the 10 MiB limit');

select set_config('test.message','a0000000-0000-4000-8000-000000000030',true);
insert into public.messages(id,conversation_id,sender_id,content,message_type)
values(current_setting('test.message')::uuid,current_setting('test.conversation')::uuid,
 'a0000000-0000-4000-8000-000000000001','Media policy test','image');
select lives_ok($q$select pg_temp.insert_chat_media_object(
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/'||current_setting('test.message')||'-image.png',
 'image/png',128)$q$,'message media object is uploaded under its sender and message namespace');
select lives_ok($q$insert into public.message_attachments(message_id,conversation_id,storage_path,file_name,mime_type,file_size)
 values(current_setting('test.message')::uuid,current_setting('test.conversation')::uuid,
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/'||current_setting('test.message')||'-image.png',
 'image.png','image/png',128)$q$,'sender can attach their own valid image to the matching message');
select throws_ok($q$insert into public.message_attachments(message_id,conversation_id,storage_path,file_name,mime_type,file_size)
 values(current_setting('test.message')::uuid,current_setting('test.conversation')::uuid,
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000002/'||current_setting('test.message')||'-image.png',
 'image.png','image/png',128)$q$,'42501',null,'sender cannot attach another member folder path');
select throws_ok($q$insert into public.message_attachments(message_id,conversation_id,storage_path,file_name,mime_type,file_size)
 values(current_setting('test.message')::uuid,current_setting('test.conversation')::uuid,
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/'||current_setting('test.message')||'-document.pdf',
 'document.pdf','application/pdf',128)$q$,'42501',null,'image messages cannot claim document MIME metadata');
select throws_ok($q$insert into public.message_attachments(message_id,conversation_id,storage_path,file_name,mime_type,file_size)
 values(current_setting('test.message')::uuid,current_setting('test.conversation')::uuid,
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/'||current_setting('test.message')||'-oversized.png',
 'oversized.png','image/png',52428801)$q$,'42501',null,'attachment records cannot exceed the 50 MiB limit');
reset role;
select is((select public from storage.buckets where id='chat-media'),false,'chat media is stored in a private bucket');

set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from storage.objects where bucket_id='chat-media' and name='conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/message.png'),1,
 'the conversation media owner can read their uploaded object');
select is((select count(*)::integer from storage.objects where bucket_id='chat-media' and name='stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/story.png'),1,
 'the Story owner can read their uploaded media');

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from storage.objects where bucket_id='chat-media' and name='conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/message.png'),1,
 'the other conversation participant can read shared message media');
select is((select count(*)::integer from storage.objects where bucket_id='chat-media' and name='stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/story.png'),1,
 'a selected audience member can read the actual Story media');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000001/forged.png')$q$,
 '42501',null,'a conversation member cannot upload into another member folder');
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::integer from storage.objects where bucket_id='chat-media' and name like 'conversations/'||current_setting('test.conversation')||'/%'),0,
 'an unrelated account cannot read conversation media');
select is((select count(*)::integer from storage.objects where bucket_id='chat-media' and name like 'stories/a0000000-0000-4000-8000-000000000001/%'),0,
 'an unrelated account cannot read selected-audience Story media');
select throws_ok($q$select pg_temp.insert_chat_media_object(
 'conversations/'||current_setting('test.conversation')||'/a0000000-0000-4000-8000-000000000003/outsider.png')$q$,
 '42501',null,'an unrelated account cannot upload into a private conversation');

reset role;
delete from public.story_audience_members
where story_id='a0000000-0000-4000-8000-000000000020' and user_id='a0000000-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from storage.objects where bucket_id='chat-media'
 and name='stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/story.png'),0,
 'revoking a Story audience member immediately blocks media access');
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is((select count(*)::integer from storage.objects where bucket_id='chat-media'
 and name='stories/a0000000-0000-4000-8000-000000000001/a0000000-0000-4000-8000-000000000020/story.png'),1,
 'the Story owner retains media access after audience revocation');

select * from finish();
rollback;
