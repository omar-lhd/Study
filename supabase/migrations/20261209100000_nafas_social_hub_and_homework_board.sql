create table if not exists public.homework_posts (
 id uuid primary key default gen_random_uuid(),
 author_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(btrim(title)) between 2 and 140),
 body text not null default '' check(char_length(body)<=5000),
 image_path text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint homework_post_content check(char_length(btrim(body))>0 or image_path is not null)
);
create index if not exists homework_posts_recent_idx on public.homework_posts(created_at desc);
create table if not exists public.homework_comments (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.homework_posts(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade,
 parent_comment_id uuid references public.homework_comments(id) on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 2000),
 created_at timestamptz not null default now()
);
create index if not exists homework_comments_post_idx on public.homework_comments(post_id,created_at);
create table if not exists public.homework_post_reactions (
 post_id uuid not null references public.homework_posts(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction text not null default '❤️' check(char_length(reaction) between 1 and 16),
 created_at timestamptz not null default now(),
 primary key(post_id,user_id,reaction)
);
create table if not exists public.homework_comment_reactions (
 comment_id uuid not null references public.homework_comments(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 reaction text not null default '❤️' check(char_length(reaction) between 1 and 16),
 created_at timestamptz not null default now(),
 primary key(comment_id,user_id,reaction)
);
alter table public.homework_posts enable row level security;
alter table public.homework_comments enable row level security;
alter table public.homework_post_reactions enable row level security;
alter table public.homework_comment_reactions enable row level security;
create policy homework_posts_read_community on public.homework_posts for select to authenticated using(private.is_community_member(auth.uid()));
create policy homework_posts_insert_self on public.homework_posts for insert to authenticated with check(author_id=auth.uid() and private.is_community_member(auth.uid()));
create policy homework_posts_update_self on public.homework_posts for update to authenticated using(author_id=auth.uid()) with check(author_id=auth.uid());
create policy homework_posts_delete_self on public.homework_posts for delete to authenticated using(author_id=auth.uid());
create policy homework_comments_read_community on public.homework_comments for select to authenticated using(exists(select 1 from public.homework_posts p where p.id=post_id));
create policy homework_comments_insert_self on public.homework_comments for insert to authenticated with check(author_id=auth.uid() and exists(select 1 from public.homework_posts p where p.id=post_id) and (parent_comment_id is null or exists(select 1 from public.homework_comments c where c.id=parent_comment_id and c.post_id=post_id)));
create policy homework_comments_update_self on public.homework_comments for update to authenticated using(author_id=auth.uid()) with check(author_id=auth.uid());
create policy homework_comments_delete_self on public.homework_comments for delete to authenticated using(author_id=auth.uid());
create policy homework_post_reactions_read on public.homework_post_reactions for select to authenticated using(exists(select 1 from public.homework_posts p where p.id=post_id));
create policy homework_post_reactions_self on public.homework_post_reactions for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and exists(select 1 from public.homework_posts p where p.id=post_id));
create policy homework_comment_reactions_read on public.homework_comment_reactions for select to authenticated using(exists(select 1 from public.homework_comments c where c.id=comment_id));
create policy homework_comment_reactions_self on public.homework_comment_reactions for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and exists(select 1 from public.homework_comments c where c.id=comment_id));
drop policy if exists stories_select_audience on public.stories;
create policy stories_select_audience on public.stories for select to authenticated using(owner_id=auth.uid() or private.can_view_story(id));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('homework-posts','homework-posts',false,8388608,array['image/jpeg','image/png','image/webp','image/heic'])
on conflict(id) do update set public=false,file_size_limit=8388608,allowed_mime_types=array['image/jpeg','image/png','image/webp','image/heic'];
create policy homework_post_image_upload on storage.objects for insert to authenticated with check(bucket_id='homework-posts' and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy homework_post_image_read on storage.objects for select to authenticated using(bucket_id='homework-posts' and private.is_community_member(auth.uid()));
create policy homework_post_image_delete on storage.objects for delete to authenticated using(bucket_id='homework-posts' and (storage.foldername(name))[1]=(select auth.uid()::text));
create or replace function public.list_my_social_friends()
returns table(user_id uuid,display_name text,username text,avatar_url text,last_interaction_at timestamptz,interaction_score bigint,interaction_count bigint,active_days bigint,is_best_friend boolean)
language sql stable security definer set search_path=''
as $$
with me as(select auth.uid() id),
events as(
 select case when m.sender_id=(select id from me) then cm2.user_id else m.sender_id end peer,m.created_at at,1::bigint weight
 from public.messages m join public.conversations c on c.id=m.conversation_id and c.kind='direct'
 join public.conversation_members cm1 on cm1.conversation_id=c.id and cm1.user_id=(select id from me)
 join public.conversation_members cm2 on cm2.conversation_id=c.id and cm2.user_id<>(select id from me)
 where m.deleted_for_everyone=false and m.created_at>now()-interval '90 days'
 union all
 select case when c.author_id=(select id from me) then p.author_id else c.author_id end,c.created_at,4
 from public.homework_comments c join public.homework_posts p on p.id=c.post_id
 where (c.author_id=(select id from me) or p.author_id=(select id from me)) and c.author_id<>p.author_id and c.created_at>now()-interval '90 days'
 union all
 select case when r.user_id=(select id from me) then p.author_id else r.user_id end,r.created_at,2
 from public.homework_post_reactions r join public.homework_posts p on p.id=r.post_id
 where (r.user_id=(select id from me) or p.author_id=(select id from me)) and r.user_id<>p.author_id and r.created_at>now()-interval '90 days'
 union all
 select case when r.user_id=(select id from me) then c.author_id else r.user_id end,r.created_at,2
 from public.homework_comment_reactions r join public.homework_comments c on c.id=r.comment_id
 where (r.user_id=(select id from me) or c.author_id=(select id from me)) and r.user_id<>c.author_id and r.created_at>now()-interval '90 days'
 union all
 select case when r.user_id=(select id from me) then s.owner_id else r.user_id end,r.created_at,2
 from public.story_reactions r join public.stories s on s.id=r.story_id
 where (r.user_id=(select id from me) or s.owner_id=(select id from me)) and r.user_id<>s.owner_id and r.created_at>now()-interval '90 days'
 union all
 select case when v.viewer_id=(select id from me) then s.owner_id else v.viewer_id end,v.viewed_at,1
 from public.story_views v join public.stories s on s.id=v.story_id
 where (v.viewer_id=(select id from me) or s.owner_id=(select id from me)) and v.viewer_id<>s.owner_id and v.viewed_at>now()-interval '90 days'
 union all
 select p2.user_id,greatest(coalesce(p1.first_joined_at,p1.created_at),coalesce(p2.first_joined_at,p2.created_at)),8
 from public.study_session_participants p1 join public.study_session_participants p2 on p2.session_id=p1.session_id and p2.user_id<>(select id from me)
 join public.study_sessions ss on ss.id=p1.session_id and ss.group_id is not null
 where p1.user_id=(select id from me) and ss.created_at>now()-interval '90 days'
),
agg as(select peer,max(at) last_at,sum(weight)::bigint score,count(*)::bigint total,count(distinct at::date)::bigint days from events where peer is not null and peer<>(select id from me) group by peer)
select p.id,coalesce(p.display_name,'Nafas member'),p.username,p.avatar_url,a.last_at,a.score,a.total,a.days,(a.score>=18 and a.days>=3)
from agg a join public.profiles p on p.id=a.peer order by (a.score>=18 and a.days>=3) desc,a.score desc,a.last_at desc;
$$;
revoke all on function public.list_my_social_friends() from public,anon;
grant execute on function public.list_my_social_friends() to authenticated;
create or replace function public.list_my_group_activity()
returns table(event_type text,entity_id uuid,actor_id uuid,actor_name text,title text,occurred_at timestamptz,participant_names text[])
language sql stable security definer set search_path=''
as $$
with me as(select auth.uid() id),
gc as(
 select 'group_chat'::text event_type,c.id entity_id,c.created_by actor_id,coalesce(p.display_name,'Nafas member') actor_name,coalesce(c.title,'Study group') title,c.created_at occurred_at,
 array(select coalesce(pp.display_name,'Nafas member') from public.conversation_members cm join public.profiles pp on pp.id=cm.user_id where cm.conversation_id=c.id order by pp.display_name) participant_names
 from public.conversations c join public.conversation_members mine on mine.conversation_id=c.id and mine.user_id=(select id from me)
 left join public.profiles p on p.id=c.created_by where c.kind='group'
),
gs as(
 select 'group_session'::text,ss.id,ss.created_by,coalesce(p.display_name,'Nafas member'),ss.title,ss.created_at,
 array(select coalesce(pp.display_name,'Nafas member') from public.study_session_participants sp join public.profiles pp on pp.id=sp.user_id where sp.session_id=ss.id order by pp.display_name)
 from public.study_sessions ss join public.study_session_participants mine on mine.session_id=ss.id and mine.user_id=(select id from me)
 left join public.profiles p on p.id=ss.created_by where ss.group_id is not null
)
select * from gc union all select * from gs order by occurred_at desc limit 100;
$$;
revoke all on function public.list_my_group_activity() from public,anon;
grant execute on function public.list_my_group_activity() to authenticated;
grant select,insert,update,delete on public.homework_posts,public.homework_comments,public.homework_post_reactions,public.homework_comment_reactions to authenticated;
notify pgrst,'reload schema';