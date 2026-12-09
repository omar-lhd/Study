create or replace function public.homework_comment_parent_matches(p_post_id uuid,p_parent_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $$
  select exists (
    select 1
    from public.homework_comments c
    where c.id=p_parent_comment_id
      and c.post_id=p_post_id
  );
$$;

revoke all on function public.homework_comment_parent_matches(uuid,uuid) from public,anon;
grant execute on function public.homework_comment_parent_matches(uuid,uuid) to authenticated;

drop policy if exists homework_comments_insert_self on public.homework_comments;
create policy homework_comments_insert_self
on public.homework_comments
for insert to authenticated
with check (
  author_id=auth.uid()
  and exists(select 1 from public.homework_posts p where p.id=post_id)
  and (
    parent_comment_id is null
    or public.homework_comment_parent_matches(post_id,parent_comment_id)
  )
);

notify pgrst,'reload schema';
