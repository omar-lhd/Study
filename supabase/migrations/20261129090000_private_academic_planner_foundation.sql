begin;

-- Personal academic planning is deliberately private.  Community membership never
-- grants another member access to a student's subjects, deadlines, or notes.
create table if not exists public.academic_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  stage text not null default '' check (char_length(stage) <= 80),
  description text not null default '' check (char_length(description) <= 1000),
  color text not null default '#6d5dfc' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  position integer not null default 0 check (position between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.academic_chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid not null references public.academic_subjects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  position integer not null default 0 check (position between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.academic_planner_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  subject_id uuid references public.academic_subjects(id) on delete set null,
  chapter_id uuid references public.academic_chapters(id) on delete set null,
  item_type text not null check (item_type in ('lesson', 'task', 'homework', 'exam')),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'completed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  category text not null default '' check (char_length(category) <= 60),
  remind_at timestamptz,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  details text not null default '' check (char_length(details) <= 5000),
  due_at timestamptz,
  completed_at timestamptz,
  constraint academic_planner_items_completion_status_check check ((status = 'completed') = (completed_at is not null)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((item_type in ('task', 'homework')) or completed_at is null)
);

create index if not exists academic_subjects_user_position_idx
  on public.academic_subjects(user_id, position, created_at);
create index if not exists academic_chapters_subject_position_idx on public.academic_chapters(subject_id, position, created_at);
create index if not exists academic_planner_items_reminder_idx on public.academic_planner_items(remind_at) where remind_at is not null and status <> 'completed';
create index if not exists academic_planner_items_chapter_idx on public.academic_planner_items(chapter_id, created_at desc);
create index if not exists academic_planner_items_user_due_idx
  on public.academic_planner_items(user_id, due_at) where completed_at is null;
create index if not exists academic_planner_items_subject_idx
  on public.academic_planner_items(subject_id, created_at desc);

alter table public.academic_subjects enable row level security;
alter table public.academic_chapters enable row level security;
alter table public.academic_planner_items enable row level security;

create policy academic_subjects_owner_all on public.academic_subjects
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy academic_chapters_owner_all on public.academic_chapters
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and exists (select 1 from public.academic_subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  )
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.academic_subjects s where s.id = subject_id and s.user_id = (select auth.uid()))
  );

create policy academic_planner_items_owner_all on public.academic_planner_items
  for all to authenticated
  using (
    user_id = (select auth.uid())
    and (subject_id is null or exists (
      select 1 from public.academic_subjects s
      where s.id = subject_id and s.user_id = (select auth.uid())
    ))
    and (chapter_id is null or exists (
      select 1 from public.academic_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
        and c.subject_id = academic_planner_items.subject_id
    ))
  )
  with check (
    user_id = (select auth.uid())
    and (subject_id is null or exists (
      select 1 from public.academic_subjects s
      where s.id = subject_id and s.user_id = (select auth.uid())
    ))
    and (chapter_id is null or exists (
      select 1 from public.academic_chapters c
      where c.id = chapter_id and c.user_id = (select auth.uid())
        and (subject_id is null or c.subject_id = subject_id)
    ))
  );

revoke all on public.academic_subjects, public.academic_chapters, public.academic_planner_items from anon;
grant select, insert, update, delete on public.academic_subjects, public.academic_chapters, public.academic_planner_items to authenticated;

create or replace function private.touch_academic_planner_timestamp()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

drop trigger if exists academic_subjects_touch_updated_at on public.academic_subjects;
create trigger academic_subjects_touch_updated_at
  before update on public.academic_subjects
  for each row execute function private.touch_academic_planner_timestamp();

drop trigger if exists academic_chapters_touch_updated_at on public.academic_chapters;
create trigger academic_chapters_touch_updated_at
  before update on public.academic_chapters
  for each row execute function private.touch_academic_planner_timestamp();

drop trigger if exists academic_planner_items_touch_updated_at on public.academic_planner_items;
create trigger academic_planner_items_touch_updated_at
  before update on public.academic_planner_items
  for each row execute function private.touch_academic_planner_timestamp();

revoke all on function private.touch_academic_planner_timestamp() from public, anon, authenticated;
notify pgrst, 'reload schema';

commit;
