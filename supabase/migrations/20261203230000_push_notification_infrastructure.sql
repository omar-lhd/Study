begin;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check(char_length(endpoint) between 1 and 2048),
  p256dh text not null check(char_length(p256dh) between 1 and 256),
  auth text not null check(char_length(auth) between 1 and 256),
  device_label text not null default '' check(char_length(device_label)<=80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_self_select on public.push_subscriptions;
create policy push_subscriptions_self_select on public.push_subscriptions
for select to authenticated using(user_id=(select auth.uid()));
drop policy if exists push_subscriptions_self_insert on public.push_subscriptions;
create policy push_subscriptions_self_insert on public.push_subscriptions
for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists push_subscriptions_self_update on public.push_subscriptions;
create policy push_subscriptions_self_update on public.push_subscriptions
for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
drop policy if exists push_subscriptions_self_delete on public.push_subscriptions;
create policy push_subscriptions_self_delete on public.push_subscriptions
for delete to authenticated using(user_id=(select auth.uid()));
revoke all on public.push_subscriptions from anon,authenticated;
grant select,insert,update,delete on public.push_subscriptions to authenticated;

-- Push is best-effort: missing Vault secrets or pg_net must never block an
-- in-app notification insert. Configure these Vault secrets to activate dispatch:
-- nafas_push_function_url and nafas_push_dispatch_secret.
create or replace function private.dispatch_in_app_notification_push()
returns trigger language plpgsql security definer set search_path=''
as $function$
declare
  v_url text;
  v_secret text;
  v_request_id bigint;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regnamespace('net') is null then return new; end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1'
    into v_url using 'nafas_push_function_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name=$1 limit 1'
    into v_secret using 'nafas_push_dispatch_secret';
  if nullif(v_url,'') is null or nullif(v_secret,'') is null then return new; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    into v_request_id
    using v_url,
      jsonb_build_object('notification_id',new.id),
      jsonb_build_object('Authorization','Bearer '||v_secret,'Content-Type','application/json');
  return new;
exception when others then
  -- In-app notifications remain the durable source of truth if push is offline.
  return new;
end;
$function$;
revoke all on function private.dispatch_in_app_notification_push() from public,anon,authenticated;
drop trigger if exists dispatch_in_app_notification_push on public.in_app_notifications;
create trigger dispatch_in_app_notification_push
after insert on public.in_app_notifications
for each row execute function private.dispatch_in_app_notification_push();

notify pgrst,'reload schema';
commit;
