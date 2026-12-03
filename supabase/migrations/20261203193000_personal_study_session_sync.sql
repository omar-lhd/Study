begin;

-- Personal sessions are account-owned, unlike shared group sessions.
-- The JSON payload preserves the existing client session model while the
-- server controls ownership and rejects stale multi-device writes.
create table if not exists public.personal_study_sessions (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid not null,
  session_data jsonb not null,
  updated_at timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (user_id, session_id),
  constraint personal_study_sessions_payload_object
    check (jsonb_typeof(session_data) = 'object' and octet_length(session_data::text) <= 262144),
  constraint personal_study_sessions_payload_id
    check (session_data->>'id' = session_id::text),
  constraint personal_study_sessions_status
    check (coalesce(session_data->>'status' in ('scheduled','active','paused','completed','canceled'), false))
);

create index if not exists personal_study_sessions_user_updated_idx
  on public.personal_study_sessions(user_id, updated_at desc);

alter table public.personal_study_sessions enable row level security;
drop policy if exists personal_study_sessions_owner_select on public.personal_study_sessions;
create policy personal_study_sessions_owner_select
  on public.personal_study_sessions for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists personal_study_sessions_owner_insert on public.personal_study_sessions;
create policy personal_study_sessions_owner_insert
  on public.personal_study_sessions for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists personal_study_sessions_owner_update on public.personal_study_sessions;
create policy personal_study_sessions_owner_update
  on public.personal_study_sessions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists personal_study_sessions_owner_delete on public.personal_study_sessions;
create policy personal_study_sessions_owner_delete
  on public.personal_study_sessions for delete to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.personal_study_sessions from anon, authenticated;
grant select, insert, update, delete on public.personal_study_sessions to authenticated;

create or replace function public.save_personal_study_session(
  p_session_id uuid,
  p_session_data jsonb,
  p_updated_at timestamptz
) returns boolean
language plpgsql
volatile
security invoker
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_saved integer := 0;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_session_id is null or p_updated_at is null
     or p_session_data is null or jsonb_typeof(p_session_data) <> 'object'
     or p_session_data->>'id' is distinct from p_session_id::text
     or octet_length(p_session_data::text) > 262144
     or coalesce(p_session_data->>'status','') not in ('scheduled','active','paused','completed','canceled') then
    raise exception 'PERSONAL_SESSION_INVALID' using errcode='22023';
  end if;

  insert into public.personal_study_sessions(user_id,session_id,session_data,updated_at)
  values(v_user,p_session_id,p_session_data,p_updated_at)
  on conflict(user_id,session_id) do update
    set session_data=excluded.session_data,
        updated_at=excluded.updated_at
    where excluded.updated_at > public.personal_study_sessions.updated_at;

  get diagnostics v_saved = row_count;
  return v_saved > 0;
end;
$function$;

revoke all on function public.save_personal_study_session(uuid,jsonb,timestamptz) from public, anon;
grant execute on function public.save_personal_study_session(uuid,jsonb,timestamptz) to authenticated;

commit;
