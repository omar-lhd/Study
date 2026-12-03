begin;

select plan(26);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('40000000-0000-4000-8000-000000000001','authenticated','authenticated','chat-owner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('40000000-0000-4000-8000-000000000002','authenticated','authenticated','chat-partner@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('40000000-0000-4000-8000-000000000003','authenticated','authenticated','chat-outsider@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.study_groups(id,name,created_by)
values('40000000-0000-4000-8000-000000000010','Chat privacy test group','40000000-0000-4000-8000-000000000001');
insert into public.group_members(group_id,user_id,role)
values
 ('40000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000001','owner'),
 ('40000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000002','member');

set local role authenticated;
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}',true);

select lives_ok(
 $$select public.start_direct_conversation('40000000-0000-4000-8000-000000000002'::uuid)$$,
 'a community member can open a persistent direct conversation with an eligible peer'
);
select set_config('test.conversation_id',(select id::text from public.conversations limit 1),true);
select is((select count(*)::integer from public.conversations),1,'the conversation persists for its first participant');
select lives_ok(
 $$insert into public.messages(conversation_id,sender_id,content,message_type)
   values(current_setting('test.conversation_id')::uuid,auth.uid(),'Hello from Nafas','text')$$,
 'a conversation member can persist a message'
);
select set_config('test.message_id',(select id::text from public.messages limit 1),true);
select is((select count(*)::integer from public.messages where id=current_setting('test.message_id')::uuid),1,'the sender can read the persisted message');

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.messages where id=current_setting('test.message_id')::uuid),1,'the other conversation participant can read the message');

select is((select count(*)::integer from public.message_receipts
 where message_id=current_setting('test.message_id')::uuid and user_id=auth.uid()
 and delivered_at is null and read_at is null),1,
 'new messages begin as sent rather than falsely delivered');
select is(public.mark_messages_delivered(array[current_setting('test.message_id')::uuid]),1,
 'the recipient can acknowledge delivery after loading the message');
select is((select count(*)::integer from public.message_receipts
 where message_id=current_setting('test.message_id')::uuid and user_id=auth.uid()
 and delivered_at is not null and read_at is null),1,
 'delivery is persisted separately from the seen state');
select is(public.mark_messages_delivered(array[current_setting('test.message_id')::uuid]),1,
 'repeated delivery acknowledgements are safe');
select is((select count(*)::integer from public.message_receipts
 where message_id=current_setting('test.message_id')::uuid and user_id=auth.uid()),1,
 'delivery acknowledgement never creates duplicate receipt rows');
select lives_ok(
 $$select public.mark_message_read(current_setting('test.message_id')::uuid)$$,
 'the recipient can persist a seen receipt'
);
select is(
 (select count(*)::integer from public.message_receipts where message_id=current_setting('test.message_id')::uuid and user_id=auth.uid() and delivered_at is not null and read_at is not null),
 1,
 'delivery and seen timestamps are stored for the recipient'
);
select is(
 (select count(*)::integer from public.in_app_notifications where recipient_id=auth.uid() and notification_type='private_message' and read_at is null),
 1,
 'message delivery creates a persistent unread notification'
);
select lives_ok(
 $upd$update public.in_app_notifications set read_at=now()
   where recipient_id=auth.uid() and notification_type='private_message' and read_at is null$upd$,
 'the recipient can mark the in-app notification as read'
);
select is(
 (select count(*)::integer from public.in_app_notifications where recipient_id=auth.uid() and notification_type='private_message' and read_at is not null),
 1,
 'notification read state is persisted for unread-count synchronization'
);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::integer from public.messages),0,'an unrelated account cannot read another conversation');
select is(public.mark_messages_delivered(array[current_setting('test.message_id')::uuid]),0,
 'an unrelated account cannot acknowledge delivery for a private message');
select throws_ok(
 $$select public.mark_message_read(current_setting('test.message_id')::uuid)$$,
 'P0001','Message not found',
 'an unrelated account cannot mark another member message as read'
);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(public.mark_messages_delivered(array[current_setting('test.message_id')::uuid]),0,
 'the sender cannot mark their own outgoing message as delivered');
select lives_ok(
 $$select public.publish_story(
   '40000000-0000-4000-8000-000000000020'::uuid,
   'text','Only for my selected partner',null,'selected-members',
   array['40000000-0000-4000-8000-000000000002'::uuid]
 )$$,
 'a member can publish a Story to an explicitly selected eligible audience'
);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
select is((select count(*)::integer from public.stories where id='40000000-0000-4000-8000-000000000020'::uuid),1,'a selected audience member can view the Story');
select lives_ok(
 $$select public.mark_story_view('40000000-0000-4000-8000-000000000020'::uuid)$$,
 'a selected audience member can persist a Story view'
);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
select is(
 (select count(*)::integer from public.story_views where story_id='40000000-0000-4000-8000-000000000020'::uuid and viewer_id='40000000-0000-4000-8000-000000000002'::uuid),
 1,
 'the Story owner can see the persisted viewer record'
);

select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000003',true);
select set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000003","role":"authenticated"}',true);
select is((select count(*)::integer from public.stories),0,'an unrelated account cannot discover a selected-audience Story');
select throws_ok(
 $$select public.mark_story_view('40000000-0000-4000-8000-000000000020'::uuid)$$,
 'P0001','Story not found',
 'an unrelated account cannot mark a private Story as viewed'
);
select is((select count(*)::integer from public.story_audience_members),0,'an unrelated account cannot inspect private Story audience membership');

select * from finish();
rollback;
