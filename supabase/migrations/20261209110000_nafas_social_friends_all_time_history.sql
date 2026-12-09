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
 where m.deleted_for_everyone=false
 union all
 select case when c.author_id=(select id from me) then p.author_id else c.author_id end,c.created_at,4
 from public.homework_comments c join public.homework_posts p on p.id=c.post_id
 where (c.author_id=(select id from me) or p.author_id=(select id from me)) and c.author_id<>p.author_id
 union all
 select case when r.user_id=(select id from me) then p.author_id else r.user_id end,r.created_at,2
 from public.homework_post_reactions r join public.homework_posts p on p.id=r.post_id
 where (r.user_id=(select id from me) or p.author_id=(select id from me)) and r.user_id<>p.author_id
 union all
 select case when r.user_id=(select id from me) then c.author_id else r.user_id end,r.created_at,2
 from public.homework_comment_reactions r join public.homework_comments c on c.id=r.comment_id
 where (r.user_id=(select id from me) or c.author_id=(select id from me)) and r.user_id<>c.author_id
 union all
 select case when r.user_id=(select id from me) then s.owner_id else r.user_id end,r.created_at,2
 from public.story_reactions r join public.stories s on s.id=r.story_id
 where (r.user_id=(select id from me) or s.owner_id=(select id from me)) and r.user_id<>s.owner_id
 union all
 select case when v.viewer_id=(select id from me) then s.owner_id else v.viewer_id end,v.viewed_at,1
 from public.story_views v join public.stories s on s.id=v.story_id
 where (v.viewer_id=(select id from me) or s.owner_id=(select id from me)) and v.viewer_id<>s.owner_id
 union all
 select p2.user_id,greatest(coalesce(p1.first_joined_at,p1.created_at),coalesce(p2.first_joined_at,p2.created_at)),8
 from public.study_session_participants p1 join public.study_session_participants p2 on p2.session_id=p1.session_id and p2.user_id<>(select id from me)
 join public.study_sessions ss on ss.id=p1.session_id and ss.group_id is not null
 where p1.user_id=(select id from me)
),
agg as(select peer,max(at) last_at,count(*)::bigint total from events where peer is not null and peer<>(select id from me) group by peer),
recent as(select peer,sum(weight)::bigint score,count(distinct at::date)::bigint days from events where at>now()-interval '90 days' and peer is not null and peer<>(select id from me) group by peer)
select p.id,coalesce(p.display_name,'Nafas member'),p.username,p.avatar_url,a.last_at,coalesce(r.score,0),a.total,coalesce(r.days,0),(coalesce(r.score,0)>=18 and coalesce(r.days,0)>=3)
from agg a join public.profiles p on p.id=a.peer left join recent r on r.peer=a.peer
order by (coalesce(r.score,0)>=18 and coalesce(r.days,0)>=3) desc,coalesce(r.score,0) desc,a.last_at desc;
$$;
revoke all on function public.list_my_social_friends() from public,anon;
grant execute on function public.list_my_social_friends() to authenticated;