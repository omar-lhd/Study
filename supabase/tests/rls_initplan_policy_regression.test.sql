begin;
select plan(9);

select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_notification_preferences'
 and policyname='study_session_notification_preferences_select'
 and qual ilike '%select auth.uid%'),1,
 'notification preference reads keep the same owner scope with initplan auth');
select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_notification_preferences'
 and policyname='study_session_notification_preferences_insert'
 and with_check ilike '%select auth.uid%'),1,
 'notification preference inserts remain owner-only with initplan auth');
select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_notification_preferences'
 and policyname='study_session_notification_preferences_update'
 and qual ilike '%select auth.uid%' and with_check ilike '%select auth.uid%'),1,
 'notification preference updates remain owner-only with initplan auth');

select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_whiteboard_elements'
 and policyname='study_session_whiteboard_elements_insert'
 and with_check ilike '%select auth.uid%'
 and with_check ilike '%private.is_present_session_participant%'),1,
 'whiteboard element inserts still require a present participant and the caller as creator');
select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_whiteboard_elements'
 and policyname='study_session_whiteboard_elements_update'
 and qual ilike '%select auth.uid%' and with_check ilike '%select auth.uid%'
 and qual ilike '%private.is_session_moderator%'),1,
 'whiteboard element edits preserve creator-or-moderator authorization');
select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_whiteboard_elements'
 and policyname='study_session_whiteboard_elements_delete'
 and qual ilike '%select auth.uid%' and qual ilike '%private.is_session_moderator%'),1,
 'whiteboard element deletion preserves creator-or-moderator authorization');

select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_whiteboard_pages'
 and policyname='study_session_whiteboard_pages_insert'
 and with_check ilike '%select auth.uid%'
 and with_check ilike '%private.is_present_session_participant%'),1,
 'whiteboard page inserts remain limited to the present caller');
select is((select count(*)::integer from pg_policies
 where schemaname='public' and tablename='study_session_whiteboard_pages'
 and policyname='study_session_whiteboard_pages_update'
 and with_check ilike '%select auth.uid%'
 and qual ilike '%private.is_present_session_participant%'),1,
 'whiteboard page updates preserve present-participant authorization');

select ok((select provolatile='v' from pg_proc where oid='public.get_study_session_snapshot(uuid)'::regprocedure),
 'the wall-clock session snapshot is declared volatile');

select * from finish();
rollback;
