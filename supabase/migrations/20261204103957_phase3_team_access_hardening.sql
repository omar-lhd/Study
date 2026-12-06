-- Harden Phase 3 team and challenge authorization.
-- Team membership is valid only while the member remains active; access is limited
-- to users who share an approved study community with an active team member.

create or replace function private.is_study_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select exists(
    select 1
    from public.study_team_members m
    where m.team_id=p_team_id
      and m.user_id=(select auth.uid())
      and m.left_at is null
  )
$function$;

create or replace function private.is_study_team_manager(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select exists(
    select 1
    from public.study_team_members m
    where m.team_id=p_team_id
      and m.user_id=(select auth.uid())
      and m.left_at is null
      and m.member_role in ('owner','moderator')
  )
$function$;

create or replace function private.is_study_challenge_member(p_challenge_id uuid)
returns boolean
language sql
stable
security definer
set search_path=''
as $function$
  select exists(
    select 1
    from public.study_challenge_participants p
    where p.challenge_id=p_challenge_id
      and p.user_id=(select auth.uid())
  )
$function$;

-- These SECURITY DEFINER helpers are safe to call from RLS: they are bound to
-- auth.uid(), expose only a boolean, and run with an empty search_path.
revoke all on function private.is_study_team_member(uuid) from public,anon,authenticated;
revoke all on function private.is_study_team_manager(uuid) from public,anon,authenticated;
revoke all on function private.is_study_challenge_member(uuid) from public,anon,authenticated;
grant execute on function private.is_study_team_member(uuid) to authenticated;
grant execute on function private.is_study_team_manager(uuid) to authenticated;
grant execute on function private.is_study_challenge_member(uuid) to authenticated;

create or replace function public.create_study_team(p_name text,p_description text default '')
returns public.study_teams
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_team public.study_teams%rowtype;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 60
     or char_length(coalesce(p_description,''))>600 then
    raise exception 'TEAM_DETAILS_INVALID' using errcode='22023';
  end if;
  if not exists(select 1 from public.group_members gm where gm.user_id=v_user) then
    raise exception 'APPROVED_COMMUNITY_MEMBERSHIP_REQUIRED' using errcode='42501';
  end if;

  insert into public.study_teams(name,description,created_by)
  values(btrim(p_name),btrim(coalesce(p_description,'')),v_user)
  returning * into v_team;
  insert into public.study_team_members(team_id,user_id,member_role)
  values(v_team.id,v_user,'owner');
  return v_team;
end;
$function$;

create or replace function public.join_study_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
begin
  if v_user is null then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
  if p_team_id is null then raise exception 'TEAM_NOT_FOUND'; end if;

  perform 1 from public.study_teams where id=p_team_id for update;
  if not found then raise exception 'TEAM_NOT_FOUND'; end if;

  -- A team is discoverable/joinable only inside an approved study community
  -- shared with at least one current team member.
  if not exists(
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id=mine.group_id
    join public.study_team_members tm on tm.user_id=theirs.user_id
    where mine.user_id=v_user
      and tm.team_id=p_team_id
      and tm.left_at is null
  ) then
    raise exception 'TEAM_COMMUNITY_MEMBERSHIP_REQUIRED' using errcode='42501';
  end if;

  insert into public.study_team_members(team_id,user_id,member_role,left_at)
  values(p_team_id,v_user,'member',null)
  on conflict(team_id,user_id) do update
    set left_at=null,joined_at=now()
    where public.study_team_members.member_role<>'owner';
end;
$function$;

create or replace function public.list_visible_study_teams()
returns table(
  id uuid,
  name text,
  description text,
  created_by uuid,
  created_at timestamptz,
  member_count bigint,
  joined boolean
)
language sql
stable
security definer
set search_path=''
as $function$
  select t.id,t.name,t.description,t.created_by,t.created_at,
    (select count(*) from public.study_team_members active
      where active.team_id=t.id and active.left_at is null),
    exists(select 1 from public.study_team_members mine
      where mine.team_id=t.id and mine.user_id=(select auth.uid()) and mine.left_at is null)
  from public.study_teams t
  where exists(
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id=mine.group_id
    join public.study_team_members tm on tm.user_id=theirs.user_id
    where mine.user_id=(select auth.uid())
      and tm.team_id=t.id
      and tm.left_at is null
  )
  order by t.created_at desc
$function$;

revoke all on function public.create_study_team(text,text) from public,anon;
revoke all on function public.join_study_team(uuid) from public,anon;
revoke all on function public.list_visible_study_teams() from public,anon;
grant execute on function public.create_study_team(text,text) to authenticated;
grant execute on function public.join_study_team(uuid) to authenticated;
grant execute on function public.list_visible_study_teams() to authenticated;

notify pgrst,'reload schema';
