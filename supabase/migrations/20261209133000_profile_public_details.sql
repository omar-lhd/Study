create table if not exists public.profile_public_details (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  avatar_data text,
  banner_data text,
  social_links jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  constraint profile_public_details_social_links_array check (
    jsonb_typeof(social_links) = 'array' and jsonb_array_length(social_links) <= 7
  ),
  constraint profile_public_details_avatar_data_size check (
    avatar_data is null or (
      avatar_data ~ '^data:image/(webp|png|jpeg);base64,' and octet_length(avatar_data) <= 1000000
    )
  ),
  constraint profile_public_details_banner_data_size check (
    banner_data is null or (
      banner_data ~ '^data:image/(webp|png|jpeg);base64,' and octet_length(banner_data) <= 1000000
    )
  )
);

alter table public.profile_public_details enable row level security;

drop policy if exists profile_public_details_read_authenticated on public.profile_public_details;
create policy profile_public_details_read_authenticated
  on public.profile_public_details for select to authenticated using (true);

drop policy if exists profile_public_details_insert_self on public.profile_public_details;
create policy profile_public_details_insert_self
  on public.profile_public_details for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists profile_public_details_update_self on public.profile_public_details;
create policy profile_public_details_update_self
  on public.profile_public_details for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select on table public.profile_public_details to authenticated;
grant insert (user_id, avatar_data, banner_data, social_links) on table public.profile_public_details to authenticated;
grant update (avatar_data, banner_data, social_links, updated_at) on table public.profile_public_details to authenticated;
