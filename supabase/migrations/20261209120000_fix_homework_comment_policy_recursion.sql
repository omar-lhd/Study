do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid='public.homework_comments'::regclass
      and conname='homework_comments_post_id_id_key'
  ) then
    alter table public.homework_comments
      add constraint homework_comments_post_id_id_key unique (post_id,id);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid='public.homework_comments'::regclass
      and conname='homework_comments_parent_same_post_fkey'
  ) then
    alter table public.homework_comments
      add constraint homework_comments_parent_same_post_fkey
      foreign key (post_id,parent_comment_id)
      references public.homework_comments(post_id,id)
      on delete cascade;
  end if;
end
$$;

drop policy if exists homework_comments_insert_self on public.homework_comments;
create policy homework_comments_insert_self
on public.homework_comments
for insert to authenticated
with check (
  author_id=auth.uid()
  and exists (
    select 1 from public.homework_posts p
    where p.id=homework_comments.post_id
  )
);

notify pgrst,'reload schema';
