-- Read-only, auth-scoped summary for the personal progression surface.
-- No client-supplied user id is accepted, so callers cannot inspect another member.

create or replace function public.get_my_progress_summary()
returns table(
  xp_total bigint,
  current_streak bigint,
  longest_streak bigint,
  next_deadline_at timestamptz,
  cycle_hours integer,
  achievements_count bigint
)
language plpgsql
stable
security definer
set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  return query
  select
    coalesce((select sum(x.points) from public.xp_ledger x where x.user_id=v_user),0)::bigint,
    coalesce((select s.current_streak from public.member_streaks s where s.user_id=v_user),0)::bigint,
    coalesce((select s.longest_streak from public.member_streaks s where s.user_id=v_user),0)::bigint,
    (select s.next_deadline_at from public.member_streaks s where s.user_id=v_user),
    48,
    coalesce((select count(*) from public.member_achievements a where a.user_id=v_user),0)::bigint;
end;
$function$;

revoke all on function public.get_my_progress_summary() from public,anon;
grant execute on function public.get_my_progress_summary() to authenticated;

notify pgrst,'reload schema';
