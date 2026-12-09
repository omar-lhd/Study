create table if not exists public.nafas_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_key text not null check (char_length(device_key) between 16 and 80),
  device_type text not null check (device_type in ('mobile','tablet','desktop')),
  device_name text not null check (char_length(btrim(device_name)) between 1 and 40),
  user_agent text not null default '' check (char_length(user_agent) <= 500),
  last_seen_at timestamptz not null default now(),
  signed_out_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, device_key)
);

create index if not exists nafas_devices_user_last_seen_idx
  on public.nafas_devices (user_id, last_seen_at desc);

alter table public.nafas_devices enable row level security;

drop policy if exists "Users can view their own devices" on public.nafas_devices;
create policy "Users can view their own devices"
  on public.nafas_devices for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can register their own devices" on public.nafas_devices;
create policy "Users can register their own devices"
  on public.nafas_devices for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own devices" on public.nafas_devices;
create policy "Users can update their own devices"
  on public.nafas_devices for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own devices" on public.nafas_devices;
create policy "Users can delete their own devices"
  on public.nafas_devices for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.nafas_devices to authenticated;
notify pgrst, 'reload schema';
