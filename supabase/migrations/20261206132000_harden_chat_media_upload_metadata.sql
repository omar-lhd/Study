-- Enforce media type and per-feature size limits at the Storage RLS boundary.
-- The bucket remains private; the existing 50 MiB bucket cap is retained.

drop policy if exists chat_media_insert_owner on storage.objects;
create policy chat_media_insert_owner on storage.objects
  for insert to authenticated with check (
    bucket_id = 'chat-media'
    and case
      when (storage.foldername(name))[1] = 'conversations' then
        ((storage.foldername(name))[3])::uuid = (select auth.uid())
        and private.is_conversation_member(((storage.foldername(name))[2])::uuid)
        and coalesce(metadata ->> 'mimetype', '') in (
          'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
          'application/pdf', 'text/plain', 'audio/webm', 'audio/ogg', 'audio/mp4'
        )
        and case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint between 1 and 52428800
          else false
        end
      when (storage.foldername(name))[1] = 'stories' then
        ((storage.foldername(name))[2])::uuid = (select auth.uid())
        and ((storage.foldername(name))[3])::uuid is not null
        and private.is_community_member((select auth.uid()))
        and coalesce(metadata ->> 'mimetype', '') in (
          'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'
        )
        and case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint between 1 and 10485760
          else false
        end
      else false
    end
  );

drop policy if exists chat_media_update_owner on storage.objects;
create policy chat_media_update_owner on storage.objects
  for update to authenticated
  using (
    bucket_id = 'chat-media' and (
      ((storage.foldername(name))[1] = 'conversations'
        and ((storage.foldername(name))[3])::uuid = (select auth.uid())
        and private.is_conversation_member(((storage.foldername(name))[2])::uuid))
      or
      ((storage.foldername(name))[1] = 'stories'
        and ((storage.foldername(name))[2])::uuid = (select auth.uid()))
    )
  )
  with check (
    bucket_id = 'chat-media'
    and case
      when (storage.foldername(name))[1] = 'conversations' then
        ((storage.foldername(name))[3])::uuid = (select auth.uid())
        and private.is_conversation_member(((storage.foldername(name))[2])::uuid)
        and coalesce(metadata ->> 'mimetype', '') in (
          'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
          'application/pdf', 'text/plain', 'audio/webm', 'audio/ogg', 'audio/mp4'
        )
        and case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint between 1 and 52428800
          else false
        end
      when (storage.foldername(name))[1] = 'stories' then
        ((storage.foldername(name))[2])::uuid = (select auth.uid())
        and coalesce(metadata ->> 'mimetype', '') in (
          'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'
        )
        and case
          when coalesce(metadata ->> 'size', '') ~ '^[0-9]+$'
            then (metadata ->> 'size')::bigint between 1 and 10485760
          else false
        end
      else false
    end
  );


-- Attachment records must reference the sender's own upload for the same message,
-- and the stored MIME/size metadata must agree with the message kind.
drop policy if exists message_attachments_insert_sender on public.message_attachments;
create policy message_attachments_insert_sender on public.message_attachments
  for insert to authenticated with check (
    exists (
      select 1
      from public.messages m
      where m.id = message_id
        and m.conversation_id = conversation_id
        and m.sender_id = (select auth.uid())
        and storage_path like (
          'conversations/' || conversation_id::text || '/' ||
          (select auth.uid())::text || '/' || message_id::text || '-%'
        )
        and file_size between 1 and 52428800
        and (
          (m.message_type = 'image' and mime_type in (
            'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'
          ))
          or
          (m.message_type = 'voice' and mime_type in (
            'audio/webm', 'audio/ogg', 'audio/mp4'
          ))
          or
          (m.message_type = 'file' and mime_type in (
            'application/pdf', 'text/plain'
          ))
        )
      )
  );
