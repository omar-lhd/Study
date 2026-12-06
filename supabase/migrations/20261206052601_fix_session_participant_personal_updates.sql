begin;

-- Participants may update only their own per-user focus and whiteboard presence.
-- The row must belong to an active/present participant; shared session state
-- remains writable only through the existing trusted RPCs.
grant update (focus_mode, whiteboard_open)
  on public.study_session_participants to authenticated;

drop policy if exists study_session_participants_update_self_presence
  on public.study_session_participants;

create policy study_session_participants_update_self_presence
  on public.study_session_participants
  for update
  to authenticated
  using (
    user_id = (select auth.uid())
    and private.is_present_session_participant(session_id)
  )
  with check (
    user_id = (select auth.uid())
    and private.is_present_session_participant(session_id)
  );

notify pgrst, 'reload schema';
commit;