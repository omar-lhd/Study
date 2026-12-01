-- LOCAL-ONLY bootstrap of the original four-table Supabase foundation.
-- This is intentionally outside supabase/migrations: it is not a hosted migration.
-- It recreates the pre-migration baseline required by the tracked Phase 1 migration.
-- Source: read-only catalog inspection of private-study-community (ref qoujujwecszmwcabevmv).

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'New member',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.study_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.study_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id,user_id)
);

create table if not exists public.invite_codes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.study_groups(id) on delete cascade,
  code_hash bytea not null unique,
  created_by uuid not null references auth.users(id),
  expires_at timestamptz,
  used_by uuid references auth.users(id),
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists study_groups_created_by_idx on public.study_groups(created_by);
create index if not exists group_members_user_idx on public.group_members(user_id);
create index if not exists invite_codes_group_idx on public.invite_codes(group_id);
create index if not exists invite_codes_created_by_idx on public.invite_codes(created_by);
create index if not exists invite_codes_created_at_idx on public.invite_codes(created_at desc);
create index if not exists invite_codes_used_by_idx on public.invite_codes(used_by);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Existing platform event trigger: every new public table is automatically protected by RLS.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $rls$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name is not null
       and cmd.schema_name in ('public')
       and cmd.schema_name not in ('pg_catalog', 'information_schema')
       and cmd.schema_name not like 'pg_toast%'
       and cmd.schema_name not like 'pg_temp%' then
      begin
        select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
        execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
    else
      raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
    end if;
  end loop;
end;
$rls$;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls
  on ddl_command_end
  execute function public.rls_auto_enable();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'New member'
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.group_members gm
    where gm.group_id = p_group_id and gm.user_id = auth.uid()
  );
$$;

create or replace function public.shares_group_with(p_other_user uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = auth.uid() and theirs.user_id = p_other_user
  );
$$;

create or replace function public.redeem_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $$
declare
  v_user_id uuid;
  v_code text;
  v_invite public.invite_codes%rowtype;
begin
  v_user_id := auth.uid();
  if v_user_id is null then raise exception 'Authentication required'; end if;
  v_code := upper(trim(coalesce(p_code, '')));
  if length(v_code) < 8 or length(v_code) > 80 then raise exception 'Invalid invitation code'; end if;

  select * into v_invite
  from public.invite_codes
  where code_hash = extensions.digest(convert_to(v_code, 'UTF8'), 'sha256')
  for update;

  if not found then raise exception 'Invalid invitation code'; end if;
  if v_invite.revoked_at is not null then raise exception 'Invitation code revoked'; end if;
  if v_invite.used_at is not null then raise exception 'Invitation code already used'; end if;
  if v_invite.expires_at is not null and v_invite.expires_at <= now() then raise exception 'Invitation code expired'; end if;
  if exists (
    select 1 from public.group_members
    where group_id = v_invite.group_id and user_id = v_user_id
  ) then raise exception 'Already a group member'; end if;

  insert into public.group_members (group_id,user_id,role)
  values (v_invite.group_id,v_user_id,'member');

  update public.invite_codes
  set used_by = v_user_id, used_at = now()
  where id = v_invite.id;

  return v_invite.group_id;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;
revoke all on function public.is_group_member(uuid), public.shares_group_with(uuid) from public, anon;
grant execute on function public.is_group_member(uuid), public.shares_group_with(uuid) to authenticated;
revoke all on function public.redeem_invite(text) from public, anon;
grant execute on function public.redeem_invite(text) to authenticated;

alter table public.profiles enable row level security;
alter table public.study_groups enable row level security;
alter table public.group_members enable row level security;
alter table public.invite_codes enable row level security;

grant select on public.profiles, public.study_groups, public.group_members to authenticated;
revoke all on public.invite_codes from public, anon, authenticated;
grant all on public.profiles, public.study_groups, public.group_members, public.invite_codes to service_role;

create policy profiles_insert_self on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy profiles_select_policy on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.shares_group_with(id));
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy groups_select_policy on public.study_groups
  for select to authenticated using (public.is_group_member(id));
create policy members_select_policy on public.group_members
  for select to authenticated using (user_id = (select auth.uid()) or public.is_group_member(group_id));

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
create trigger profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Local-only stand-in for the explicitly bootstrapped code-admin UUID.
-- The real hosted auth.users row is never read or copied into this disposable database.
insert into auth.users (id, aud, role, email, created_at, updated_at, is_sso_user, is_anonymous)
values (
  'dadf0268-9596-4b5f-b8a0-e38368b7496e',
  'authenticated',
  'authenticated',
  'local-bootstrap-admin@example.invalid',
  now(),
  now(),
  false,
  false
)
on conflict (id) do nothing;
