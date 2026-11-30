begin;

-- Private academic goals belong to one account and are never shared through group membership.
create table if not exists public.academic_study_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  target_date date,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists academic_study_goals_user_status_idx
  on public.academic_study_goals(user_id, completed_at, target_date);

alter table public.academic_study_goals enable row level security;

create policy academic_study_goals_owner_all on public.academic_study_goals
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.academic_study_goals from anon;
grant select, insert, update, delete on public.academic_study_goals to authenticated;

drop trigger if exists academic_study_goals_touch_updated_at on public.academic_study_goals;
create trigger academic_study_goals_touch_updated_at
  before update on public.academic_study_goals
  for each row execute function private.touch_academic_planner_timestamp();

notify pgrst, 'reload schema';
commit;
